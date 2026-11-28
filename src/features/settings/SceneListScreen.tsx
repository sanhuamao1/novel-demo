import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { getDb } from '../../db/db';
import { deleteScene, listAllScenes } from '../../db/repos/scenes';
import type { SceneRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import { entryGroupOf, type SceneEntryGroup } from '../../lib/sceneRole';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import { SettingIcon } from './SettingsIcons';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'SceneList'>;

const GROUPS: { key: SceneEntryGroup; label: string }[] = [
  { key: 'card', label: '卡片生成' },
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

  const [scenes, setScenes] = useState<SceneRow[]>([]);
  const [deleting, setDeleting] = useState<SceneRow | null>(null);

  const load = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    setScenes(await listAllScenes(db, bookId));
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load scenes failed', error));
    }, [load]),
  );

  const tileWidth = (width - spacing.lg * 2 - spacing.sm * (COLUMNS - 1)) / COLUMNS;

  /** Scenes grouped by their entry group; empty groups are skipped. */
  const grouped = useMemo(
    () =>
      GROUPS.map(group => ({
        ...group,
        items: scenes.filter(scene => entryGroupOf(scene.role) === group.key),
      })).filter(group => group.items.length > 0),
    [scenes],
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
        <Pressable
          onPress={() => navigation.navigate('SceneEdit')}
          hitSlop={10}
          style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>

      {scenes.length === 0 ? (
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
      )}

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting?.name ?? ''}」？`}
        message="该自定义场景将被永久删除。"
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
});
