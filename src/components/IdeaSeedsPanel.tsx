import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { ChipSkeleton } from './Skeleton';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  seeds: string[];
  loading: boolean;
  disabled?: boolean;
  onSelect: (seed: string) => void;
  onReroll: () => void;
  style?: StyleProp<ViewStyle>;
};

/** One-line story idea suggestions with a reroll action. */
export function IdeaSeedsPanel({
  seeds,
  loading,
  disabled,
  onSelect,
  onReroll,
  style,
}: Props) {
  return (
    <View style={[styles.seeds, style]}>
      {loading ? (
        <ChipSkeleton />
      ) : seeds.length > 0 ? (
        seeds.map((seed, index) => (
          <Pressable
            key={`${index}-${seed}`}
            onPress={() => onSelect(seed)}
            disabled={disabled}
            style={({ pressed }) => [
              styles.seedChip,
              disabled && styles.disabled,
              pressed && styles.seedPressed,
            ]}>
            <Text style={styles.seedText}>{seed}</Text>
          </Pressable>
        ))
      ) : (
        <Text style={styles.emptyText}>暂时没有灵感，点「换一组」重试。</Text>
      )}
      <Pressable
        onPress={onReroll}
        disabled={loading}
        hitSlop={6}
        style={styles.reroll}>
        <Text style={[styles.rerollText, loading && styles.disabled]}>
          {loading ? '生成中…' : '换一组'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  seeds: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  seedChip: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  seedPressed: {
    opacity: 0.7,
  },
  seedText: {
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  reroll: {
    alignSelf: 'flex-end',
  },
  rerollText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.4,
  },
});
