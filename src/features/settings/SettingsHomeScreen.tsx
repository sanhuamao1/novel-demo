import { useCallback, useState } from 'react';
import {
  Alert,
  DevSettings,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookTitle } from '../../components/BookTitle';
import { ChevronIcon } from '../../components/CopyIcon';
import { useToast } from '../../components/Toast';
import { getDb, resetDb } from '../../db/db';
import { listConfigs } from '../../db/repos/aiConfigs';
import { countPresetsForBook } from '../../db/repos/presets';
import { CAPABILITIES } from '../../ai';
import { listWithUsage } from '../../db/repos/templates';
import type { RootStackParamList, SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import { SettingIcon, type SettingIconName } from './SettingsIcons';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'SettingsHome'>;
type RootNav = NativeStackNavigationProp<RootStackParamList>;

type GridItem = {
  key: string;
  label: string;
  /** Accent number shown inline next to the label. */
  count?: string;
  icon: SettingIconName;
  danger?: boolean;
  onPress: () => void;
};

type Section = {
  title: string;
  items: GridItem[];
};

const COLUMNS = 2;

export function SettingsHomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const navigation = useNavigation<Nav>();
  const rootNavigation = useNavigation<RootNav>();
  const { bookId } = useCurrentBook();
  const toast = useToast();

  const [presetCount, setPresetCount] = useState(0);
  const [templateCount, setTemplateCount] = useState(0);
  const [configCount, setConfigCount] = useState(0);

  const load = useCallback(async () => {
    const db = await getDb();
    const [presets, templates, configs] = await Promise.all([
      bookId ? countPresetsForBook(db, bookId) : Promise.resolve(0),
      listWithUsage(db),
      listConfigs(db),
    ]);
    setPresetCount(presets);
    setTemplateCount(templates.length);
    setConfigCount(configs.length);
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load settings failed', error));
    }, [load]),
  );

  const comingSoon = useCallback(
    (title: string) => {
      toast.info(`${title} 将在后续版本提供。`);
    },
    [toast],
  );

  const itemWidth = (width - spacing.lg * 2 - spacing.md * (COLUMNS - 1)) / COLUMNS;

  const rebuildDatabase = () => {
    Alert.alert('重建本地数据库', '将清除所有作品、章节、卡片、会话、模板、模型配置和应用设置。此操作无法撤销。', [
      { text: '取消', style: 'cancel' },
      { text: '清空并重建', style: 'destructive', onPress: () => {
        try {
          resetDb();
          DevSettings.reload();
        } catch (error) {
          toast.info(error instanceof Error ? error.message : String(error));
        }
      } },
    ]);
  };

  const sections: Section[] = [
    {
      title: '写作资源',
      items: [
        {
          key: 'presets',
          label: '预设与能力',
          count: `${presetCount + CAPABILITIES.length}`,
          icon: 'scene',
          onPress: () => navigation.navigate('PresetCapability'),
        },
        {
          key: 'templates',
          label: '模板',
          count: `${templateCount}`,
          icon: 'template',
          onPress: () => navigation.navigate('TemplateList'),
        },
        {
          key: 'ai',
          label: 'AI',
          count: `${configCount}`,
          icon: 'ai',
          onPress: () => navigation.navigate('AiConfigList'),
        },
      ],
    },
    {
      title: '书籍与数据',
      items: [
        {
          key: 'export',
          label: '导出',
          icon: 'export',
          onPress: () => comingSoon('导出'),
        },
        {
          key: 'import',
          label: '导入',
          icon: 'import',
          onPress: () => comingSoon('导入'),
        },
      ],
    },
  ];

  if (__DEV__) {
    sections.push({
      title: '开发',
      items: [
        {
          key: 'aiWire',
          label: '请求检查器',
          icon: 'test',
          onPress: () => navigation.navigate('AiWire'),
        },
        {
          key: 'rebuildDatabase',
          label: '重建数据库',
          icon: 'test',
          danger: true,
          onPress: rebuildDatabase,
        },
      ],
    });
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => rootNavigation.navigate('Shelf')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="切换作品"
          style={({ pressed }) => [styles.titleRow, pressed && styles.titleRowPressed]}>
          <BookTitle style={styles.title} />
          <ChevronIcon color={colors.textMuted} size={18} open={true} />
        </Pressable>
        <View style={styles.headerSpacer} />
        <Pressable
          onPress={() => navigation.navigate('About')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="关于">
          <SettingIcon name="info" size={22} color={colors.textMuted} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        showsVerticalScrollIndicator={false}>
        {sections.map(section => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.grid}>
              {section.items.map(item => (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  style={({ pressed }) => [
                    styles.item,
                    { width: itemWidth },
                    pressed && styles.itemPressed,
                  ]}>
                  <View
                    style={[
                      styles.itemIconWrap,
                      item.danger ? styles.itemIconWrapDanger : styles.itemIconWrapPrimary,
                    ]}>
                    <SettingIcon
                      name={item.icon}
                      size={18}
                      color={item.danger ? colors.danger : colors.accent}
                    />
                  </View>
                  <Text
                    style={[styles.itemName, item.danger && styles.itemDanger]}
                    numberOfLines={1}>
                    {item.label}
                  </Text>
                  {item.count ? <Text style={styles.itemCount}>{item.count}</Text> : null}
                  <View style={styles.itemSpacer} />
                  <ChevronIcon color={colors.textMuted} size={16} open={false} />
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: spacing.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
  },
  titleRowPressed: {
    opacity: 0.6,
  },
  title: {
    flexShrink: 1,
  },
  headerSpacer: {
    flex: 1,
  },
  section: {
    marginBottom: spacing.xl,
  },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.md,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  itemPressed: {
    opacity: 0.85,
  },
  itemIconWrap: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemIconWrapPrimary: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  itemIconWrapDanger: {
    backgroundColor: 'rgba(239,68,68,0.14)',
  },
  itemName: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
    flexShrink: 1,
  },
  itemDanger: {
    color: colors.danger,
  },
  itemCount: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  itemSpacer: {
    flex: 1,
  },
});
