import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  onHeading: (level: 2 | 3) => void;
  onUnordered: () => void;
  onOrdered: () => void;
};

type Item = { key: string; label: string; onPress: () => void };

export function MarkdownToolbar({ onHeading, onUnordered, onOrdered }: Props) {
  const items: Item[] = [
    { key: 'h2', label: '##', onPress: () => onHeading(2) },
    { key: 'h3', label: '###', onPress: () => onHeading(3) },
    { key: 'ul', label: '-', onPress: onUnordered },
    { key: 'ol', label: '1.', onPress: onOrdered },
  ];

  return (
    <View style={styles.bar}>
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
