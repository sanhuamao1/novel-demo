import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { getDb } from '../../db/db';
import { getCapabilityOverrides } from '../../db/repos/capabilityOverrides';
import { deletePreset, listPresets } from '../../db/repos/presets';
import type { PresetRow } from '../../db/types';
import { CAPABILITIES } from '../../lib/capabilities';
import { previewText } from '../../lib/plaintext';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'PresetCapability'>;

type TabKey = 'presets' | 'capabilities';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'presets', label: '预设' },
  { key: 'capabilities', label: '能力' },
];

/** Presets and built-in capabilities share one menu with a tab switch. */
export function PresetCapabilityScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { bookId } = useCurrentBook();

  const [tab, setTab] = useState<TabKey>('presets');
  const [presets, setPresets] = useState<PresetRow[]>([]);
  const [overridden, setOverridden] = useState<Set<string>>(() => new Set());
  const [deleting, setDeleting] = useState<PresetRow | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    const overrides = await getCapabilityOverrides(db);
    setOverridden(new Set(Object.keys(overrides)));
    setPresets(bookId ? await listPresets(db, bookId) : []);
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load presets/capabilities failed', error));
    }, [load]),
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    await deletePreset(db, deleting.id);
    setDeleting(null);
    await load();
  }, [deleting, load]);

  const renderPreset = ({ item }: { item: PresetRow }) => {
    const summary = previewText(item.instruction, 40) || '自定义';
    return (
      <Pressable
        onPress={() => navigation.navigate('PresetEdit', { presetId: item.id })}
        onLongPress={() => setDeleting(item)}
        delayLongPress={350}
        style={({ pressed }) => [styles.cell, pressed && styles.cellPressed]}>
        <Text style={styles.cellTitle} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.cellMeta} numberOfLines={2}>
          {summary}
        </Text>
      </Pressable>
    );
  };

  const renderCapability = ({
    item,
  }: {
    item: (typeof CAPABILITIES)[number];
  }) => {
    return (
      <Pressable
        onPress={() => navigation.navigate('CapabilityEdit', { capabilityKey: item.key })}
        style={({ pressed }) => [styles.cell, pressed && styles.cellPressed]}>
        <View style={styles.cellTitleRow}>
          <Text style={styles.cellTitle} numberOfLines={1}>
            {item.name}
          </Text>
          {overridden.has(item.key) ? <Text style={styles.badge}>已覆盖</Text> : null}
        </View>
        <Text style={styles.cellMeta} numberOfLines={2}>
          输出 {item.output}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>预设与能力</Text>
        {tab === 'presets' ? (
          <Pressable
            onPress={() => navigation.navigate('PresetEdit', {})}
            hitSlop={10}
            style={styles.addButton}>
            <Text style={styles.addButtonText}>＋</Text>
          </Pressable>
        ) : (
          <View style={styles.addPlaceholder} />
        )}
      </View>

      <View style={styles.tabRow}>
        {TABS.map(item => {
          const active = item.key === tab;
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

      {tab === 'presets' ? (
        presets.length === 0 ? (
          <EmptyState
            title="还没有预设"
            body="在 AI 对话里配置好关联内容后保存，或点右上角 ＋ 新建。"
          />
        ) : (
          <FlatList
            key="presets"
            data={presets}
            keyExtractor={item => item.id}
            renderItem={renderPreset}
            numColumns={2}
            columnWrapperStyle={styles.row}
            contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.xl }]}
            showsVerticalScrollIndicator={false}
          />
        )
      ) : (
        <FlatList
          key="capabilities"
          data={CAPABILITIES}
          keyExtractor={item => item.key}
          renderItem={renderCapability}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting?.name ?? ''}」？`}
        message="该预设将被永久删除，不影响已有会话。"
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
  addPlaceholder: {
    width: 34,
    height: 34,
  },
  tabRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  tab: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  tabActive: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  tabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.accent,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  row: {
    gap: spacing.sm,
  },
  cell: {
    flex: 1,
    maxWidth: '50%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  cellPressed: {
    opacity: 0.85,
  },
  cellTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  cellTitle: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  cellMeta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 4,
  },
  badge: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
});
