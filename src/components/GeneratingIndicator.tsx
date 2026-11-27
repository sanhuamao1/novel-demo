import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, spacing } from '../theme/tokens';

type Props = {
  /** Optional trailing label, e.g.「正在生成卡片」. */
  label?: string;
};

const DOT_COUNT = 3;
const CYCLE = 900;

/**
 * Three dots that breathe in sequence while an AI reply is streaming.
 * Uses the RN `Animated` API with the native driver (no extra dependency).
 */
export function GeneratingIndicator({ label }: Props) {
  // One value per dot; created once so the loops stay stable across renders.
  const values = useRef(
    Array.from({ length: DOT_COUNT }, () => new Animated.Value(0.3)),
  ).current;

  useEffect(() => {
    const animations = values.map((value, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * (CYCLE / DOT_COUNT / 2)),
          Animated.timing(value, {
            toValue: 1,
            duration: CYCLE / DOT_COUNT,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0.3,
            duration: CYCLE / DOT_COUNT,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.delay((DOT_COUNT - 1 - index) * (CYCLE / DOT_COUNT / 2)),
        ]),
      ),
    );
    const loop = Animated.parallel(animations);
    loop.start();
    return () => {
      loop.stop();
      values.forEach(value => value.setValue(0.3));
    };
  }, [values]);

  return (
    <View style={styles.row} accessibilityRole="progressbar" accessibilityLabel={label}>
      <View style={styles.dots}>
        {values.map((value, index) => (
          <Animated.View
            key={index}
            style={[
              styles.dot,
              {
                opacity: value,
                transform: [
                  {
                    scale: value.interpolate({
                      inputRange: [0.3, 1],
                      outputRange: [0.8, 1],
                    }),
                  },
                ],
              },
            ]}
          />
        ))}
      </View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
});
