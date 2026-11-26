import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { getDb } from '../../db/db';
import { deleteConfig, listConfigs } from '../../db/repos/aiConfigs';
import type { AiConfigRow } from '../../db/types';
import {
  getProvider,
  inferProviderByBaseUrl,
  parseExtra,
  parseModels,
} from '../../lib/aiProviders';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'AiConfigList'>;

function providerNameFor(config: AiConfigRow): string {
  if (config.name.trim()) {
    return config.name;
  }
  return getProvider(parseExtra(config.extra_json).provider ?? inferProviderByBaseUrl(config.base_url))
    .name;
}

export function AiConfigListScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [menuConfig, setMenuConfig] = useState<AiConfigRow | null>(null);
  const [deleting, setDeleting] = useState<AiConfigRow | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    setConfigs(await listConfigs(db));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load AI configs failed', error));
    }, [load]),
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    await deleteConfig(db, deleting.id);
    setDeleting(null);
    await load();
  }, [deleting, load]);

  const menuItems: ActionSheetItem[] = menuConfig
    ? [{ label: '删除', onPress: () => setDeleting(menuConfig), destructive: true }]
    : [];

  const renderItem = ({ item }: { item: AiConfigRow }) => {
    const models = parseModels(item.models_json);
    const count = models.length > 0 ? models.length : item.model ? 1 : 0;
    return (
      <View style={styles.row}>
        <Pressable
          style={styles.rowMain}
          onPress={() => navigation.navigate('AiConfigEdit', { configId: item.id })}>
          <View style={styles.rowTop}>
            <Text style={styles.name} numberOfLines={1}>
              {providerNameFor(item)}
            </Text>
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {count} 个模型
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setMenuConfig(item)}
          hitSlop={10}
          style={styles.moreButton}>
          <Text style={styles.moreText}>⋯</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>AI 配置</Text>
        <Pressable
          onPress={() => navigation.navigate('AiConfigEdit', {})}
          hitSlop={10}
          style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>

      {configs.length === 0 ? (
        <EmptyState title="还没有厂商配置，点右上角＋添加" />
      ) : (
        <FlatList
          data={configs}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={menuConfig !== null}
        title={menuConfig ? providerNameFor(menuConfig) : undefined}
        items={menuItems}
        onClose={() => setMenuConfig(null)}
      />

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting ? providerNameFor(deleting) : ''}」？`}
        message="该厂商及其全部模型将被永久删除。"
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
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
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
  listContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
  },
  rowMain: {
    flex: 1,
    padding: spacing.md,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  meta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 4,
  },
  moreButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  moreText: {
    color: colors.textMuted,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
});
