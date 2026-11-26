import { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookTitle } from '../../components/BookTitle';
import { getDb } from '../../db/db';
import { listConfigs } from '../../db/repos/aiConfigs';
import { listCategories } from '../../db/repos/categories';
import { countScenesForBook } from '../../db/repos/scenes';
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
  /** Accent number shown inline next to the label (lore-tile style). */
  count?: string;
  /** Muted secondary line (e.g. the current book title). */
  sub?: string;
  icon: SettingIconName;
  danger?: boolean;
  onPress: () => void;
};

const COLUMNS = 4;

export function SettingsHomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const navigation = useNavigation<Nav>();
  const rootNavigation = useNavigation<RootNav>();
  const { bookId } = useCurrentBook();

  const [sceneCount, setSceneCount] = useState(0);
  const [templateCount, setTemplateCount] = useState(0);
  const [categoryCount, setCategoryCount] = useState(0);
  const [configCount, setConfigCount] = useState(0);

  const load = useCallback(async () => {
    const db = await getDb();
    const [scenes, templates, categories, configs] = await Promise.all([
      bookId ? countScenesForBook(db, bookId) : Promise.resolve(0),
      listWithUsage(db),
      bookId ? listCategories(db, bookId) : Promise.resolve([]),
      listConfigs(db),
    ]);
    setSceneCount(scenes);
    setTemplateCount(templates.length);
    setCategoryCount(categories.length);
    setConfigCount(configs.length);
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load settings failed', error));
    }, [load]),
  );

  const comingSoon = useCallback((title: string) => {
    Alert.alert('即将开放', `${title}将在后续版本提供。`);
  }, []);

  const itemWidth = (width - spacing.lg * 2 - spacing.md * (COLUMNS - 1)) / COLUMNS;

  const items: GridItem[] = [
    {
      key: 'shelf',
      label: '书架',
      icon: 'book',
      onPress: () => rootNavigation.navigate('Shelf'),
    },
    {
      key: 'scenes',
      label: '场景',
      count: `${sceneCount}`,
      icon: 'scene',
      onPress: () => comingSoon('场景管理'),
    },
    {
      key: 'templates',
      label: '模板',
      count: `${templateCount}`,
      icon: 'template',
      onPress: () => navigation.navigate('TemplateList'),
    },
    {
      key: 'categories',
      label: '分类',
      count: `${categoryCount}`,
      icon: 'category',
      onPress: () => comingSoon('分类管理'),
    },
    {
      key: 'ai',
      label: 'AI',
      count: `${configCount}`,
      icon: 'ai',
      onPress: () => navigation.navigate('AiConfigList'),
    },
    {
      key: 'versions',
      label: '版本',
      icon: 'version',
      onPress: () => comingSoon('版本管理'),
    },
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
    {
      key: 'delete',
      label: '删除',
      icon: 'delete',
      danger: true,
      onPress: () => comingSoon('删除本书'),
    },
    {
      key: 'about',
      label: '关于',
      icon: 'info',
      onPress: () => comingSoon('关于'),
    },
    {
      key: 'lab',
      label: '实验台',
      icon: 'lab',
      onPress: () => navigation.navigate('Poc'),
    },
  ];

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BookTitle />
      </View>
      <View style={styles.grid}>
        {items.map(item => (
          <Pressable
            key={item.key}
            onPress={item.onPress}
            style={({ pressed }) => [
              styles.tile,
              { width: itemWidth, height: itemWidth },
              pressed && styles.tilePressed,
            ]}>
            <SettingIcon
              name={item.icon}
              size={26}
              color={item.danger ? colors.danger : colors.accent}
            />
            <View style={styles.tileMeta}>
              <Text style={styles.tileName} numberOfLines={1}>
                {item.label}
              </Text>
              {item.count ? <Text style={styles.tileCount}>{item.count}</Text> : null}
            </View>
            {item.sub ? (
              <Text style={styles.tileSub} numberOfLines={1}>
                {item.sub}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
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
    paddingBottom: spacing.lg,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  tile: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    gap: 2,
  },
  tilePressed: {
    opacity: 0.8,
  },
  tileMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    maxWidth: '100%',
  },
  tileName: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
    flexShrink: 1,
  },
  tileCount: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  tileSub: {
    color: colors.textMuted,
    fontSize: 10,
    maxWidth: '100%',
  },
});
