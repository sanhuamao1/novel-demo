import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { CopyButton } from '../../components/CopyButton';
import { getDb } from '../../db/db';
import { SCHEMA_VERSION } from '../../db/migrations';
import { PRESET_VERSION } from '../../db/presets';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import appPackage from '../../../package.json';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'About'>;

type Row = { key: string; label: string; value: string; copyable?: boolean };

export function AboutScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [dbPath, setDbPath] = useState('');

  const load = useCallback(async () => {
    try {
      const db = await getDb();
      setDbPath(db.getDbPath());
    } catch (error) {
      console.log('[Moxia] read db path failed', error);
      setDbPath('未知');
    }
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const rows: Row[] = [
    { key: 'version', label: '版本', value: appPackage.version },
    { key: 'dbPath', label: '数据存储位置', value: dbPath || '读取中…', copyable: true },
    { key: 'schema', label: '数据结构版本', value: String(SCHEMA_VERSION) },
    { key: 'preset', label: '预设数据版本', value: String(PRESET_VERSION) },
  ];

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>关于</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          {rows.map((row, index) => (
            <View
              key={row.key}
              style={[styles.row, index > 0 && styles.rowBorder]}>
              <View style={styles.rowMain}>
                <Text style={styles.label}>{row.label}</Text>
                <Text style={styles.value} selectable>
                  {row.value}
                </Text>
              </View>
              {row.copyable ? <CopyButton text={row.value} label={`复制${row.label}`} /> : null}
            </View>
          ))}
        </View>
      </ScrollView>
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
  headerSpacer: {
    width: 26,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowMain: {
    flex: 1,
    gap: spacing.xs,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  value: {
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
