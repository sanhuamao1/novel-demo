import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { AddButton, ScreenHeader } from '../../components/ScreenHeader';
import { useToast } from '../../components/Toast';
import { getSetting, setSetting, SETTING_AUTO_TEMPLATE } from '../../db/repos/settings';
import { getDb } from '../../db/db';
import {
  deleteTemplate,
  listWithUsage,
  type TemplateWithUsage,
} from '../../db/repos/templates';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'TemplateList'>;

export function TemplateListScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const toast = useToast();

  const [autoTemplate, setAutoTemplate] = useState(true);
  const [templates, setTemplates] = useState<TemplateWithUsage[]>([]);
  const [deleting, setDeleting] = useState<TemplateWithUsage | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    const [rows, preference] = await Promise.all([
      listWithUsage(db),
      getSetting(db, SETTING_AUTO_TEMPLATE),
    ]);
    setAutoTemplate(preference !== 'off');
    setTemplates(rows);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load templates failed', error));
    }, [load]),
  );

  async function toggleTemplate(enabled: boolean) {
    try {
      await setSetting(await getDb(), SETTING_AUTO_TEMPLATE, enabled ? 'on' : 'off');
      setAutoTemplate(enabled);
    } catch {
      toast.error('保存模板设置失败。');
    }
  }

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
      if (template.key !== null) {
        toast.info('内置模板不可删除，只可编辑内容与名称。');
        return;
      }
      setDeleting(template);
    },
    [toast],
  );

  const groups = useMemo(
    () => [
      { key: 'skeleton', title: '骨架', items: templates.filter(t => t.kind === 'skeleton') },
      { key: 'rule', title: '规则', items: templates.filter(t => t.kind === 'rule') },
    ],
    [templates],
  );

  const renderItem = (item: TemplateWithUsage) => {
    return (
      <Pressable
        key={item.id}
        onPress={() => navigation.navigate('TemplateEdit', { templateId: item.id })}
        onLongPress={() => requestDelete(item)}
        delayLongPress={350}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
        <Text style={styles.name} numberOfLines={1}>
          {item.name}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <ScreenHeader title="骨架模板" right={<AddButton onPress={handleCreate} />} />

      <View style={styles.preference}>
        <Text style={styles.name}>新建卡片时自动插入模板</Text>
        <Switch accessibilityLabel="新建卡片时自动插入模板" value={autoTemplate} onValueChange={toggleTemplate} />
      </View>
      {templates.length === 0 ? (
        <EmptyState title="还没有模板" body="点击右上角 ＋ 新建。" />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}>
          {groups.map(group => {
            if (group.items.length === 0) {
              return null;
            }
            return (
              <View key={group.key} style={styles.group}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <View style={styles.grid}>{group.items.map(renderItem)}</View>
              </View>
            );
          })}
        </ScrollView>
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
  preference: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  group: {
    gap: spacing.sm,
  },
  groupTitle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  row: {
    width: '48%',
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
});
