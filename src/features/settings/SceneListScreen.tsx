import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { getDb } from '../../db/db';
import { listCategories } from '../../db/repos/categories';
import {
  deleteScene,
  listAllScenes,
  listUsageCounts,
  setBookIdeaScene,
  setCategoryScene,
  setUsageMenu,
} from '../../db/repos/scenes';
import type { CategoryRow, SceneRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import { SettingIcon } from './SettingsIcons';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'SceneList'>;
type TabKey = 'scenes' | 'config';

const TYPE_LABEL: Record<SceneRow['type'], string> = {
  menu: '菜单',
  card_gen: '卡片',
  book_idea: '灵感起书',
  summary: '摘要',
  chat: '',
};

function LockIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect
        x="5"
        y="10"
        width="14"
        height="10"
        rx="2"
        fill="none"
        stroke={color}
        strokeWidth={1.75}
      />
      <Path
        d="M8 10V7a4 4 0 0 1 8 0v3"
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function SceneTag({ scene, usage }: { scene: SceneRow; usage: number }) {
  const label = TYPE_LABEL[scene.type];
  if (!label && usage <= 0) {
    return null;
  }
  return (
    <View style={styles.tags}>
      {label ? (
        <View style={styles.tag}>
          <Text style={styles.tagText}>{label}</Text>
        </View>
      ) : null}
      {usage > 0 ? (
        <View style={[styles.tag, styles.usageTag]}>
          <Text style={styles.usageText}>{usage}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function SceneListScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();

  const [tab, setTab] = useState<TabKey>('scenes');
  const [scenes, setScenes] = useState<SceneRow[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [categoryPicker, setCategoryPicker] = useState<CategoryRow | null>(null);
  const [bookIdeaSheet, setBookIdeaSheet] = useState(false);
  const [deleting, setDeleting] = useState<SceneRow | null>(null);

  const load = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [sceneRows, counts, categoryRows] = await Promise.all([
      listAllScenes(db, bookId),
      listUsageCounts(db, bookId),
      listCategories(db, bookId),
    ]);
    setScenes(sceneRows);
    setUsage(counts);
    setCategories(
      categoryRows.filter(
        category => category.placement === 'lore' && category.view === 'card',
      ),
    );
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load scenes failed', error));
    }, [load]),
  );

  const menuIds = useMemo(
    () => scenes.filter(scene => scene.type === 'menu').map(scene => scene.id),
    [scenes],
  );
  const globalScenes = useMemo(() => scenes.filter(scene => scene.book_id === null), [scenes]);
  /** Scenes that can be toggled as menu (AI-bar) actions: menu + plain chat. */
  const menuSelectable = useMemo(
    () => scenes.filter(scene => scene.type === 'menu' || scene.type === 'chat'),
    [scenes],
  );
  /** Generator scenes selectable for a category (exclude summary/book idea). */
  const cardGeneratorScenes = useMemo(
    () => scenes.filter(scene => scene.type !== 'summary' && scene.type !== 'book_idea'),
    [scenes],
  );

  const run = useCallback(
    (action: () => Promise<void>) => {
      action()
        .then(load)
        .catch(error => console.log('[Moxia] update scene usage failed', error));
    },
    [load],
  );

  const toggleMenu = useCallback(
    (scene: SceneRow) => {
      if (!bookId) {
        return;
      }
      const next = menuIds.includes(scene.id)
        ? menuIds.filter(id => id !== scene.id)
        : [...menuIds, scene.id];
      run(async () => {
        const db = await getDb();
        await setUsageMenu(db, bookId, next);
      });
    },
    [bookId, menuIds, run],
  );

  const chooseCategoryScene = useCallback(
    (sceneId: string | null) => {
      const category = categoryPicker;
      setCategoryPicker(null);
      if (!category) {
        return;
      }
      run(async () => {
        const db = await getDb();
        await setCategoryScene(db, category.id, sceneId);
      });
    },
    [categoryPicker, run],
  );

  const chooseBookIdea = useCallback(
    (sceneId: string | null) => {
      setBookIdeaSheet(false);
      run(async () => {
        const db = await getDb();
        await setBookIdeaScene(db, sceneId);
      });
    },
    [run],
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    const ok = await deleteScene(db, deleting.id);
    setDeleting(null);
    if (ok) {
      await load();
    }
  }, [deleting, load]);

  const categoryItems: ActionSheetItem[] = [
    { label: '未设置', onPress: () => chooseCategoryScene(null) },
    ...cardGeneratorScenes.map(scene => ({
      label: scene.name,
      onPress: () => chooseCategoryScene(scene.id),
    })),
  ];

  const bookIdeaItems: ActionSheetItem[] = [
    { label: '未设置', onPress: () => chooseBookIdea(null) },
    ...globalScenes
      .filter(scene => scene.type !== 'summary')
      .map(scene => ({
        label: scene.name,
        onPress: () => chooseBookIdea(scene.id),
      })),
  ];

  if (!bookId) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.muted}>没有打开的作品。</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>场景</Text>
        {tab === 'scenes' ? (
          <Pressable
            onPress={() => navigation.navigate('SceneEdit')}
            hitSlop={10}
            style={styles.addButton}>
            <Text style={styles.addButtonText}>＋</Text>
          </Pressable>
        ) : (
          <View style={styles.addSpacer} />
        )}
      </View>

      <View style={styles.tabs}>
        {(
          [
            { key: 'scenes', label: '场景' },
            { key: 'config', label: '配置' },
          ] as { key: TabKey; label: string }[]
        ).map(item => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'scenes' ? (
        scenes.length === 0 ? (
          <EmptyState title="还没有场景" body="点击右上角 ＋ 新建自定义场景。" />
        ) : (
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
            showsVerticalScrollIndicator={false}>
            {scenes.map(scene => {
              const builtin = scene.is_builtin === 1;
              const used = usage[scene.id] ?? 0;
              return (
                <Pressable
                  key={scene.id}
                  onPress={() => navigation.navigate('SceneEdit', { sceneId: scene.id })}
                  onLongPress={() => {
                    if (!builtin) {
                      setDeleting(scene);
                    }
                  }}
                  delayLongPress={350}
                  style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
                  <View style={styles.cardHeader}>
                    {builtin ? (
                      <LockIcon color={colors.textMuted} />
                    ) : (
                      <SettingIcon name="scene" color={colors.accent} size={16} />
                    )}
                    <Text style={styles.cardName} numberOfLines={1}>
                      {scene.name}
                    </Text>
                    <Text style={styles.cardScope}>
                      {scene.book_id === null ? '全局' : '本书'}
                    </Text>
                    <SceneTag scene={scene} usage={used} />
                  </View>
                  <Text style={styles.cardBody} numberOfLines={2}>
                    {previewText(scene.system_prompt, 90) || '（提示词为空）'}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionTitle}>AI 行（选中文字时出现）</Text>
          {menuSelectable.map(scene => {
            const checked = menuIds.includes(scene.id);
            return (
              <Pressable
                key={scene.id}
                onPress={() => toggleMenu(scene)}
                style={({ pressed }) => [styles.checkRow, pressed && styles.cardPressed]}>
                <View style={[styles.checkbox, checked && styles.checkboxOn]}>
                  {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
                <Text style={styles.checkLabel} numberOfLines={1}>
                  {scene.name}
                </Text>
                {scene.is_builtin === 1 ? <LockIcon color={colors.textMuted} size={13} /> : null}
              </Pressable>
            );
          })}

          <Text style={styles.sectionTitle}>卡片（每个分类用哪个场景生成）</Text>
          {categories.length === 0 ? (
            <Text style={styles.muted}>没有可配置的卡片分类。</Text>
          ) : (
            categories.map(category => {
              const bound = scenes.find(scene => scene.id === category.scene_id);
              return (
                <Pressable
                  key={category.id}
                  onPress={() => setCategoryPicker(category)}
                  style={({ pressed }) => [styles.pickerRow, pressed && styles.cardPressed]}>
                  <Text style={styles.pickerLabel} numberOfLines={1}>
                    {category.name}
                  </Text>
                  <Text style={styles.pickerValue} numberOfLines={1}>
                    {bound?.name ?? '未设置'}
                  </Text>
                  <Text style={styles.pickerChevron}>▾</Text>
                </Pressable>
              );
            })
          )}

          <Text style={styles.sectionTitle}>灵感起书（全局）</Text>
          <Pressable
            onPress={() => setBookIdeaSheet(true)}
            style={({ pressed }) => [styles.pickerRow, pressed && styles.cardPressed]}>
            <Text style={styles.pickerLabel}>灵感起书</Text>
            <Text style={styles.pickerValue} numberOfLines={1}>
              {scenes.find(scene => scene.type === 'book_idea')?.name ?? '未设置'}
            </Text>
            <Text style={styles.pickerChevron}>▾</Text>
          </Pressable>
        </ScrollView>
      )}

      <ActionSheet
        visible={categoryPicker !== null}
        title={categoryPicker ? `${categoryPicker.name} · 生成场景` : '生成场景'}
        items={categoryItems}
        onClose={() => setCategoryPicker(null)}
      />

      <ActionSheet
        visible={bookIdeaSheet}
        title="灵感起书场景"
        items={bookIdeaItems}
        onClose={() => setBookIdeaSheet(false)}
      />

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting?.name ?? ''}」？`}
        message="该自定义场景将被永久删除，已绑定的分类会变为未设置。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  muted: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    paddingVertical: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  addButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  addButtonText: {
    color: colors.onAccent,
    fontSize: fontSize.lg,
    fontWeight: '800',
    lineHeight: 20,
  },
  addSpacer: {
    width: 34,
  },
  tabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  tab: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  tabActive: {
    backgroundColor: colors.accent,
  },
  tabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.onAccent,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  cardPressed: {
    opacity: 0.85,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardName: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
    flexShrink: 1,
  },
  cardScope: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  tags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginLeft: 'auto',
  },
  tag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
  },
  tagText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  usageTag: {
    backgroundColor: 'rgba(56,189,248,0.2)',
  },
  usageText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  cardBody: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
    marginTop: spacing.lg,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkMark: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  checkLabel: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  pickerLabel: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  pickerValue: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
    maxWidth: '50%',
  },
  pickerChevron: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
});
