import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChaptersIcon } from '../../nav/TabIcons';
import type { RootStackParamList, SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'SettingsHome'>;

export function SettingsHomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <Pressable
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
        onPress={() => rootNavigation.navigate('Shelf')}>
        <View style={styles.cardHeader}>
          <ChaptersIcon color={colors.accent} size={20} />
          <Text style={styles.cardTitle}>书架</Text>
        </View>
        <Text style={styles.cardBody}>切换或新建作品，返回书架总览。</Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [styles.card, styles.cardGap, pressed && styles.cardPressed]}
        onPress={() => navigation.navigate('TemplateList')}>
        <Text style={styles.cardTitle}>Markdown 模板</Text>
        <Text style={styles.cardBody}>
          骨架模板与提示词片段的列表、编辑与场景使用次数。
        </Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [styles.card, styles.cardGap, pressed && styles.cardPressed]}
        onPress={() => navigation.navigate('Poc')}>
        <Text style={styles.cardTitle}>PoC 实验台</Text>
        <Text style={styles.cardBody}>
          原生选中菜单 · 拖拽排序 · SVG 关系图 · SSE 流式 · 存储/Markdown/分享
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  cardPressed: {
    backgroundColor: colors.surfaceAlt,
  },
  cardGap: {
    marginTop: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  cardBody: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
    lineHeight: 18,
  },
});
