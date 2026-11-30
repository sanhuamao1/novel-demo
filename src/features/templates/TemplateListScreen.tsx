import { useCallback, useState, type ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import {
  deleteTemplate,
  listWithUsage,
  type TemplateWithUsage,
} from '../../db/repos/templates';
import { AiIcon, LoreIcon } from '../../nav/TabIcons';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'TemplateList'>;

/** Small pill summarising one usage type as an icon + count (no emoji). */
function UsagePill({ icon, count }: { icon: ReactNode; count: number }) {
  return (
    <View style={styles.pill}>
      {icon}
      <Text style={styles.pillCount}>{count}</Text>
    </View>
  );
}

export function TemplateListScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const toast = useToast();

  const [templates, setTemplates] = useState<TemplateWithUsage[]>([]);
  const [deleting, setDeleting] = useState<TemplateWithUsage | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    const rows = await listWithUsage(db);
    setTemplates(rows);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load templates failed', error));
    }, [load]),
  );

  const handleCreate = useCallback(() => {
    navigation.navigate('TemplateEdit', {});
  }, [navigation]);

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    const ok = await deleteTemplate(db, deleting.id);
    setDeleting(null);
    if (!ok) {
      toast.info('预设模板不可删除，可在设置里重建。');
      return;
    }
    await load();
  }, [deleting, load, toast]);

  const requestDelete = useCallback(
    (template: TemplateWithUsage) => {
      if (template.is_preset === 1) {
        toast.info('预设模板不可删除，只可编辑内容与名称。');
        return;
      }
      setDeleting(template);
    },
    [toast],
  );

  const renderItem = ({ item }: { item: TemplateWithUsage }) => {
    const hasUsage = item.categories.length > 0 || item.scenes.length > 0;
    return (
      <Pressable
        onPress={() => navigation.navigate('TemplateEdit', { templateId: item.id })}
        onLongPress={() => requestDelete(item)}
        delayLongPress={350}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
        <Text style={styles.name} numberOfLines={1}>
          {item.name}
        </Text>
        {hasUsage ? (
          <View style={styles.pills}>
            {item.categories.length > 0 ? (
              <UsagePill
                icon={<LoreIcon color={colors.accent} size={13} />}
                count={item.categories.length}
              />
            ) : null}
            {item.scenes.length > 0 ? (
              <UsagePill
                icon={<AiIcon color={colors.accent} size={13} />}
                count={item.scenes.length}
              />
            ) : null}
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>骨架模板</Text>
        <Pressable onPress={handleCreate} hitSlop={10} style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>

      {templates.length === 0 ? (
        <EmptyState title="还没有骨架模板" body="点击右上角 ＋ 新建。" />
      ) : (
        <FlatList
          data={templates}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          numColumns={2}
          columnWrapperStyle={styles.column}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting?.name ?? ''}」？`}
        message="该自定义模板将被永久删除。"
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
  column: {
    gap: spacing.sm,
  },
  row: {
    flex: 1,
    maxWidth: '50%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rowPressed: {
    opacity: 0.85,
  },
  name: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
  },
  pillCount: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
});
