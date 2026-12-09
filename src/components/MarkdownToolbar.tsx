import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { RefEnd } from '../lib/refs';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  onHeading: (level: 2 | 3) => void;
  onUnordered: () => void;
  onOrdered: () => void;
  onRef?: () => void;
  /** Refs already used in the body; shown as quick-insert chips above the row. */
  refs?: RefEnd[];
  /** Insert one of `refs` at the caret. */
  onInsertRef?: (ref: RefEnd) => void;
};

type Item = { key: string; label: string; onPress: () => void };

export function MarkdownToolbar({
  onHeading,
  onUnordered,
  onOrdered,
  onRef,
  refs,
  onInsertRef,
}: Props) {
  const items: Item[] = [
    { key: 'h2', label: '##', onPress: () => onHeading(2) },
    { key: 'h3', label: '###', onPress: () => onHeading(3) },
    { key: 'ul', label: '-', onPress: onUnordered },
    { key: 'ol', label: '1.', onPress: onOrdered },
  ];
  if (onRef) {
    items.push({ key: 'ref', label: '@', onPress: onRef });
  }

  const quickRefs = onInsertRef && refs && refs.length > 0 ? refs : null;

  return (
    <View style={styles.bar}>
      {quickRefs ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.refRow}>
          {quickRefs.map(ref => (
            <Pressable
              key={`${ref.kind}:${ref.id}`}
              onPress={() => onInsertRef?.(ref)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`插入引用 ${ref.name}`}
              style={({ pressed }) => [styles.refChip, pressed && styles.refChipPressed]}>
              <Text style={styles.refChipText} numberOfLines={1}>
                {ref.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.buttons}>
        {items.map(item => (
          <Pressable
            key={item.key}
            onPress={item.onPress}
            hitSlop={6}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
            <Text style={styles.label}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  refRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingRight: spacing.lg,
  },
  refChip: {
    maxWidth: 160,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.45)',
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  refChipPressed: {
    backgroundColor: 'rgba(56,189,248,0.28)',
  },
  refChipText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  buttons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  button: {
    minWidth: 38,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
  },
  buttonPressed: {
    backgroundColor: colors.accent,
  },
  label: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
});
