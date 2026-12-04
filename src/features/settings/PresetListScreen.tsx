import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { getDb } from '../../db/db';
import { deletePreset, listPresets } from '../../db/repos/presets';
import type { PresetRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'PresetList'>;

export function PresetListScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { bookId } = useCurrentBook();

  const [presets, setPresets] = useState<PresetRow[]>([]);
  const [deleting, setDeleting] = useState<PresetRow | null>(null);

  const load = useCallback(async () => {
    if (!bookId) {
      setPresets([]);
      return;
    }
    const db = await getDb();
    setPresets(await listPresets(db, bookId));
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load presets failed', error));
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

  const renderItem = ({ item }: { item: PresetRow }) => {
    const summary = previewText(item.instruction, 40) || '自定义';
    return (
      <Pressable
        onPress={() => navigation.navigate('PresetEdit', { presetId: item.id })}
        onLongPress={() => setDeleting(item)}
        delayLongPress={350}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
        <View style={styles.rowMain}>
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {summary}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>预设</Text>
        <Pressable
          onPress={() => navigation.navigate('PresetEdit', {})}
          hitSlop={10}
          style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>

      {presets.length === 0 ? (
        <EmptyState title="还没有预设" body="在 AI 对话里配置好关联内容后保存，或点右上角 ＋ 新建。" />
      ) : (
        <FlatList
          data={presets}
          keyExtractor={item => item.id}
          renderItem={renderItem}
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
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rowPressed: {
    opacity: 0.85,
  },
  rowMain: {
    flex: 1,
  },
  name: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  meta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 4,
  },
});
