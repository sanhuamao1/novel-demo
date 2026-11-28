import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  setBookIdeaScene,
  setSceneTargetCategory,
} from '../../db/repos/scenes';
import type { CategoryRow, SceneGroup, SceneRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import { SettingIcon } from './SettingsIcons';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'SceneList'>;
type TabKey = 'scenes' | 'config';

const GROUPS: { key: SceneGroup; label: string }[] = [
  { key: 'card', label: '卡片' },
  { key: 'menu', label: '菜单' },
  { key: 'idea', label: '灵感起书' },
];

const COLUMNS = 2;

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

export function SceneListScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();

  const [tab, setTab] = useState<TabKey>('scenes');
  const [scenes, setScenes] = useState<SceneRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [targetPicker, setTargetPicker] = useState<SceneRow | null>(null);
  const [bookIdeaSheet, setBookIdeaSheet] = useState(false);
  const [deleting, setDeleting] = useState<SceneRow | null>(null);

  const load = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [sceneRows, categoryRows] = await Promise.all([
      listAllScenes(db, bookId),
      listCategories(db, bookId),
    ]);
    setScenes(sceneRows);
    setCategories(categoryRows);
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load scenes failed', error));
    }, [load]),
  );

  const tileWidth = (width - spacing.lg * 2 - spacing.sm * (COLUMNS - 1)) / COLUMNS;

  const globalScenes = useMemo(() => scenes.filter(scene => scene.book_id === null), [scenes]);

  /** Scene groups for the two-column grid; empty groups are skipped. */
  const grouped = useMemo(
    () =>
      GROUPS.map(group => ({
        ...group,
        items: scenes.filter(scene => scene.group === group.key),
      })).filter(group => group.items.length > 0),
    [scenes],
  );

  /** Generator scenes selectable for a category (exclude the summary executor). */
  const cardGeneratorScenes = useMemo(
    () => scenes.filter(scene => scene.run_mode !== 'summary'),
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

  const chooseTargetCategory = useCallback(
    (categoryId: string | null) => {
      const scene = targetPicker;
      setTargetPicker(null);
      if (!scene) {
        return;
      }
      run(async () => {
        const db = await getDb();
        await setSceneTargetCategory(db, scene.id, categoryId);
      });
    },
    [targetPicker, run],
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
    { label: '未绑定', onPress: () => chooseTargetCategory(null) },
    ...categories.map(category => ({
      label: category.name,
      onPress: () => chooseTargetCategory(category.id),
    })),
  ];

  const bookIdeaItems: ActionSheetItem[] = [
    { label: '未设置', onPress: () => chooseBookIdea(null) },
    ...globalScenes
      .filter(scene => scene.run_mode !== 'summary')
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
            {grouped.map(group => (
              <View key={group.key} style={styles.group}>
                <Text style={styles.groupTitle}>{group.label}</Text>
                <View style={styles.grid}>
                  {group.items.map(scene => {
                    const builtin = scene.is_builtin === 1;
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
                        style={({ pressed }) => [
                          styles.card,
                          { width: tileWidth },
                          pressed && styles.cardPressed,
                        ]}>
                        <View style={styles.cardHeader}>
                          {builtin ? (
                            <LockIcon color={colors.textMuted} />
                          ) : (
                            <SettingIcon name="scene" color={colors.accent} size={16} />
                          )}
                          <Text style={styles.cardName} numberOfLines={1}>
                            {scene.name}
                          </Text>
                        </View>
                        <Text style={styles.cardBody} numberOfLines={3}>
                          {previewText(scene.system_prompt, 90) || '（提示词为空）'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        )
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionTitle}>卡片生成（每个场景输出到哪个分类）</Text>
          {cardGeneratorScenes.length === 0 ? (
            <Text style={styles.muted}>没有可用的生成场景。</Text>
          ) : (
            cardGeneratorScenes.map(scene => {
              const target = categories.find(
                category => category.id === scene.target_category_id,
              );
              return (
                <Pressable
                  key={scene.id}
                  onPress={() => setTargetPicker(scene)}
                  style={({ pressed }) => [styles.pickerRow, pressed && styles.cardPressed]}>
                  <Text style={styles.pickerLabel} numberOfLines={1}>
                    {scene.name}
                  </Text>
                  <Text style={styles.pickerValue} numberOfLines={1}>
                    {target?.name ?? '未绑定'}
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
              {scenes.find(scene => scene.group === 'idea')?.name ?? '未设置'}
            </Text>
            <Text style={styles.pickerChevron}>▾</Text>
          </Pressable>
        </ScrollView>
      )}

      <ActionSheet
        visible={targetPicker !== null}
        title={targetPicker ? `${targetPicker.name} · 输出分类` : '输出分类'}
        items={categoryItems}
        onClose={() => setTargetPicker(null)}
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
  },
  group: {
    marginBottom: spacing.lg,
  },
  groupTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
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
    marginBottom: spacing.sm,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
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
