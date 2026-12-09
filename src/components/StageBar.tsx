import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { StageStatus } from '../lib/stages';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  stages: StageStatus[];
  /** First unfinished stage; `stages.length` when all are done. */
  currentIndex: number;
  /** The stage actually being viewed (highlighted); defaults to `currentIndex`. */
  activeIndex?: number;
  /** Tapping a wired stage switches to it. */
  onSelect?: (index: number) => void;
};

/**
 * 「导向」五段进度条。每段显示序号或 ✓，当前段高亮；未接通的环节置灰。
 * 接通且已完成/已解锁的段落可点击切换。
 */
export function StageBar({ stages, currentIndex, activeIndex, onSelect }: Props) {
  const active = activeIndex ?? currentIndex;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.bar}>
      {stages.map((stage, index) => {
        const done = stage.done;
        const isActive = index === active;
        const locked = !stage.enabled;
        const pressable = !!onSelect && !locked;
        return (
          <View key={stage.key} style={styles.segment}>
            <Pressable
              disabled={!pressable}
              onPress={() => onSelect?.(index)}
              style={[
                styles.chip,
                done && styles.chipDone,
                isActive && styles.chipActive,
                isActive && !done && styles.chipCurrent,
                locked && styles.chipLocked,
              ]}>
              <Text
                style={[
                  styles.num,
                  done && styles.numDone,
                  isActive && styles.numActive,
                  locked && styles.numLocked,
                ]}>
                {done ? '✓' : index + 1}
              </Text>
              <Text
                style={[
                  styles.label,
                  done && styles.labelDone,
                  isActive && styles.labelActive,
                  locked && styles.labelLocked,
                ]}
                numberOfLines={1}>
                {stage.label}
              </Text>
            </Pressable>
            {index < stages.length - 1 ? (
              <View style={[styles.link, done && styles.linkDone]} />
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  chipDone: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  chipActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.22)',
  },
  chipCurrent: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  chipLocked: {
    backgroundColor: colors.surfaceAlt,
  },
  num: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  numDone: {
    color: colors.accent,
  },
  numActive: {
    color: colors.accent,
  },
  numLocked: {
    color: colors.textMuted,
    opacity: 0.6,
  },
  label: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  labelDone: {
    color: colors.textMuted,
  },
  labelActive: {
    color: colors.accent,
  },
  labelLocked: {
    color: colors.textMuted,
    opacity: 0.6,
  },
  link: {
    width: 12,
    height: 1,
    backgroundColor: colors.border,
  },
  linkDone: {
    backgroundColor: colors.accent,
  },
});
