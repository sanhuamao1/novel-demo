import { StyleSheet, Text, View } from 'react-native';
import type { StageStatus } from '../lib/stages';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  stages: StageStatus[];
  /** First unfinished stage; `stages.length` when all are done. */
  currentIndex: number;
};

/**
 * 「导向」四段进度条外壳。每段显示序号或 ✓，当前段高亮；未接通的环节置灰。
 * 纯展示，不处理点击——本轮只接通第一阶段。
 */
export function StageBar({ stages, currentIndex }: Props) {
  return (
    <View style={styles.bar}>
      {stages.map((stage, index) => {
        const done = stage.done;
        const current = !done && index === currentIndex;
        const locked = !done && !stage.enabled;
        return (
          <View key={stage.key} style={styles.segment}>
            <View
              style={[
                styles.chip,
                done && styles.chipDone,
                current && styles.chipCurrent,
                locked && styles.chipLocked,
              ]}>
              <Text
                style={[
                  styles.num,
                  done && styles.numDone,
                  current && styles.numCurrent,
                  locked && styles.numLocked,
                ]}>
                {done ? '✓' : index + 1}
              </Text>
              <Text
                style={[
                  styles.label,
                  done && styles.labelDone,
                  current && styles.labelCurrent,
                  locked && styles.labelLocked,
                ]}
                numberOfLines={1}>
                {stage.label}
              </Text>
            </View>
            {index < stages.length - 1 ? (
              <View style={[styles.link, done && styles.linkDone]} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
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
  numCurrent: {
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
  labelCurrent: {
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
