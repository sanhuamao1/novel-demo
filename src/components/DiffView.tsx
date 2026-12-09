import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Segment } from '../lib/diff';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { DiffBlock } from './DiffBlock';

type Props = {
  segments: Segment[];
  emptyHint?: string;
  /** Controlled "changes only" state. When provided, the built-in toggle hides. */
  changesOnly?: boolean;
  onChangeOnlyChange?: (value: boolean) => void;
  hideToggle?: boolean;
};

/** 仅变更开关；单栏 diff 与卡片详情页共用。 */
export function ChangesOnlyToggle({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.toggleInline}>
      <Text style={styles.toggleLabel}>仅变更</Text>
      <Pressable
        onPress={() => onChange(!value)}
        style={[styles.switch, value && styles.switchOn]}
        accessibilityRole="switch"
        accessibilityState={{ checked: value }}>
        <View style={[styles.knob, value && styles.knobOn]} />
      </Pressable>
    </View>
  );
}

/** Render a `buildDiff` segment list as a single-column inline diff. */
export function DiffView({
  segments,
  emptyHint,
  changesOnly,
  onChangeOnlyChange,
  hideToggle = false,
}: Props) {
  const [internalChangesOnly, setInternalChangesOnly] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());

  const onlyChanges = changesOnly ?? internalChangesOnly;
  const setOnlyChanges = (value: boolean) => {
    if (onChangeOnlyChange) {
      onChangeOnlyChange(value);
    } else {
      setInternalChangesOnly(value);
    }
  };

  const toggleExpanded = (index: number) => {
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  if (segments.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>{emptyHint ?? '没有差异'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {hideToggle ? null : (
        <View style={styles.toggleRow}>
          <ChangesOnlyToggle value={onlyChanges} onChange={setOnlyChanges} />
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        {segments.map((segment, index) => {
          if (onlyChanges && segment.kind !== 'change') {
            return null;
          }

          if (segment.kind === 'equal') {
            return (
              <View key={`equal-${index}`}>
                {segment.lines.map((line, lineIndex) => (
                  <Text key={`line-${lineIndex}`} style={styles.equalLine}>
                    {line.length > 0 ? line : ' '}
                  </Text>
                ))}
              </View>
            );
          }

          if (segment.kind === 'collapsed') {
            if (expanded.has(index)) {
              return (
                <View key={`collapsed-${index}`}>
                  {segment.lines.map((line, lineIndex) => (
                    <Text key={`line-${lineIndex}`} style={styles.equalLine}>
                      {line.length > 0 ? line : ' '}
                    </Text>
                  ))}
                  <Pressable onPress={() => toggleExpanded(index)} hitSlop={6}>
                    <Text style={styles.collapseAction}>▴ 收起 {segment.count} 段未变更</Text>
                  </Pressable>
                </View>
              );
            }
            return (
              <Pressable
                key={`collapsed-${index}`}
                onPress={() => toggleExpanded(index)}
                hitSlop={6}
                style={styles.collapsedRow}>
                <Text style={styles.collapsedText}>
                  …… {segment.count} 段未变更 …… ▸ 展开
                </Text>
              </Pressable>
            );
          }

          return <DiffBlock key={segment.block.id} block={segment.block} />;
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  toggleInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  toggleLabel: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  switch: {
    width: 40,
    height: 22,
    borderRadius: 11,
    padding: 2,
    backgroundColor: colors.surfaceAlt,
    justifyContent: 'center',
  },
  switchOn: {
    backgroundColor: colors.accent,
  },
  knob: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.text,
  },
  knobOn: {
    alignSelf: 'flex-end',
    backgroundColor: colors.onAccent,
  },
  equalLine: {
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  collapsedRow: {
    marginVertical: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  collapsedText: {
    color: colors.accent,
    fontSize: fontSize.sm,
  },
  collapseAction: {
    color: colors.accent,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
});
