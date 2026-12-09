import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

/**
 * Breathing skeleton primitives for AI "about to render" placeholders. The
 * opacity pulse is shared by every block through a single animated value so a
 * whole placeholder breathes in sync (and one driver drives the lot).
 */
function usePulse(): Animated.Value {
  const value = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 1,
          duration: 720,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 0.35,
          duration: 720,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      value.setValue(0.35);
    };
  }, [value]);
  return value;
}

type BlockProps = {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

/** A single pulsing placeholder bar/box. */
export function SkeletonBlock({ width = '100%', height = 12, radius: r = radius.sm, style }: BlockProps) {
  const opacity = usePulse();
  return (
    <Animated.View
      style={[
        styles.block,
        { width, height, borderRadius: r, opacity },
        style,
      ]}
    />
  );
}

/** A short caption shown above a skeleton to say what is being prepared. */
function SkeletonCaption({ label }: { label?: string }) {
  if (!label) {
    return null;
  }
  return <Text style={styles.caption}>{label}</Text>;
}

/** A small accent dot that breathes, marking the in-progress step. */
export function PulseDot({ size = 7 }: { size?: number }) {
  const opacity = usePulse();
  return (
    <Animated.View
      style={[styles.pulseDot, { width: size, height: size, borderRadius: size / 2, opacity }]}
    />
  );
}

/** Placeholder for a streaming plain-text answer (a few text lines). */
export function TextSkeleton({ label, lines = 3 }: { label?: string; lines?: number }) {
  const widths = ['96%', '88%', '92%', '70%', '84%'] as const;
  return (
    <View style={styles.stack}>
      <SkeletonCaption label={label} />
      {Array.from({ length: lines }).map((_, index) => (
        <SkeletonBlock key={index} width={widths[index % widths.length]} height={12} />
      ))}
    </View>
  );
}

/** Placeholder for an incoming card list: header stats + several card rows. */
export function CardListSkeleton({ label, rows = 3 }: { label?: string; rows?: number }) {
  return (
    <View style={styles.stack}>
      <SkeletonCaption label={label} />
      <SkeletonBlock width={120} height={10} />
      {Array.from({ length: rows }).map((_, index) => (
        <View key={index} style={styles.cardRow}>
          <SkeletonBlock width={18} height={18} radius={9} />
          <SkeletonBlock width={36} height={14} radius={6} />
          <SkeletonBlock width="55%" height={12} />
        </View>
      ))}
    </View>
  );
}

/** Placeholder for an incoming question: topic chip + prompt + choice rows. */
export function QuestionSkeleton({ label, options = 3 }: { label?: string; options?: number }) {
  return (
    <View style={styles.stack}>
      <SkeletonCaption label={label} />
      <SkeletonBlock width={72} height={16} radius={8} />
      <SkeletonBlock width="82%" height={14} />
      {Array.from({ length: options }).map((_, index) => (
        <View key={index} style={styles.optionRow}>
          <SkeletonBlock width={18} height={18} radius={9} />
          <SkeletonBlock width={index % 2 === 0 ? '70%' : '58%'} height={12} />
        </View>
      ))}
    </View>
  );
}

/** Placeholder for idea-seed chips (a few rounded pills). */
export function ChipSkeleton({ count = 4 }: { count?: number }) {
  const widths = [180, 140, 200, 160, 120] as const;
  return (
    <View style={styles.chipWrap}>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonBlock
          key={index}
          width={widths[index % widths.length]}
          height={34}
          radius={radius.md}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: colors.surfaceAlt,
  },
  pulseDot: {
    backgroundColor: colors.accent,
  },
  stack: {
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  caption: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
