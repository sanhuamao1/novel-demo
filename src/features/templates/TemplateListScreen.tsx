import { useCallback, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { Popover, type PopoverItem } from '../../components/Popover';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import {
  deleteTemplate,
  listWithUsage,
  type TemplateKind,
  type TemplateWithUsage,
} from '../../db/repos/templates';
import { previewText } from '../../lib/plaintext';
import { AiIcon, LoreIcon } from '../../nav/TabIcons';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'TemplateList'>;

type Anchor = { x: number; y: number; w: number; h: number };

const KIND_TABS: { key: TemplateKind; label: string }[] = [
  { key: 'skeleton', label: '骨架' },
  { key: 'prompt', label: '提示词' },
  { key: 'output', label: '输出要求' },
];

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
  const { width } = useWindowDimensions();
  const toast = useToast();
  const addRef = useRef<ComponentRef<typeof Pressable>>(null);

  const [templates, setTemplates] = useState<TemplateWithUsage[]>([]);
  const [kind, setKind] = useState<TemplateKind>('skeleton');
  const [addAnchor, setAddAnchor] = useState<Anchor | null>(null);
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

  const visible = useMemo(
    () => templates.filter(template => template.kind === kind),
    [templates, kind],
  );

  const handleCreate = useCallback(
    (nextKind: TemplateKind) => {
      navigation.navigate('TemplateEdit', { kind: nextKind });
    },
    [navigation],
  );

  const openAddPopover = useCallback(() => {
    addRef.current?.measureInWindow((x, y, w, h) => setAddAnchor({ x, y, w, h }));
  }, []);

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

  const addItems: PopoverItem[] = [
    { key: 'skeleton', label: '骨架', onPress: () => handleCreate('skeleton') },
    { key: 'prompt', label: '提示词片段', onPress: () => handleCreate('prompt') },
    { key: 'output', label: '输出要求', onPress: () => handleCreate('output') },
  ];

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
        {item.kind === 'output' ? (
          <Text style={styles.preview} numberOfLines={2}>
            {previewText(item.content, 80)}
          </Text>
        ) : null}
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
        <Text style={styles.title}>Markdown 模板</Text>
        <Pressable
          ref={addRef}
          onPress={openAddPopover}
          hitSlop={10}
          style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>

      <View style={styles.tabs}>
        {KIND_TABS.map(tab => {
          const active = tab.key === kind;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setKind(tab.key)}
              style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {visible.length === 0 ? (
        <EmptyState
          title={
            kind === 'skeleton'
              ? '还没有骨架模板'
              : kind === 'output'
                ? '还没有输出要求模板'
                : '还没有提示词片段'
          }
          body="点击右上角 ＋ 新建。"
        />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          numColumns={2}
          columnWrapperStyle={styles.column}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <Popover
        visible={addAnchor !== null}
        items={addItems}
        onClose={() => setAddAnchor(null)}
        top={addAnchor ? addAnchor.y + addAnchor.h + 6 : 0}
        right={
          addAnchor
            ? Math.max(spacing.lg, width - (addAnchor.x + addAnchor.w))
            : spacing.lg
        }
      />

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
  preview: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 18,
    marginTop: spacing.xs,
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
