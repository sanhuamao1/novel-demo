import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type PopoverItem = {
  key: string;
  label: string;
  /** Render as a non-interactive group heading (e.g. a provider name). */
  header?: boolean;
  /** Optional leading dot color. */
  color?: string;
  /** Optional leading icon (rendered before the label, in place of the dot). */
  icon?: ReactNode;
  /** Highlight the current selection. */
  active?: boolean;
  /** Render dimmed and ignore taps (e.g. a "coming soon" entry). */
  disabled?: boolean;
  onPress: () => void;
};

type Props = {
  visible: boolean;
  items: PopoverItem[];
  onClose: () => void;
  /** Distance from the top of the screen to the popover's top edge. */
  top?: number;
  /** Distance from the bottom of the screen to the popover's bottom edge (open upward). */
  bottom?: number;
  /** Distance from the right edge of the screen. */
  right?: number;
  /** Preferred card width (px); clamped to the screen. Defaults to 200–300. */
  width?: number;
};

/**
 * Small anchored floating menu (popover), not a bottom sheet. Renders a
 * transparent backdrop; the card floats near the given `top` or `bottom` edge.
 * Tapping outside closes it.
 */
export function Popover({
  visible,
  items,
  onClose,
  top,
  bottom,
  right = spacing.lg,
  width: preferredWidth,
}: Props) {
  const { width } = useWindowDimensions();
  const maxWidth = width - right - spacing.lg;
  const cardWidth = preferredWidth
    ? Math.min(preferredWidth, maxWidth)
    : Math.max(200, Math.min(300, maxWidth));
  const placement =
    bottom !== undefined
      ? { bottom, right, width: cardWidth }
      : { top: top ?? 0, right, width: cardWidth };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={[styles.card, placement]}>
          {items.map(item =>
            item.header ? (
              <Text key={item.key} style={styles.header}>
                {item.label}
              </Text>
            ) : (
              <Pressable
                key={item.key}
                onPress={() => {
                  if (item.disabled) {
                    return;
                  }
                  onClose();
                  item.onPress();
                }}
                style={({ pressed }) => [
                  styles.item,
                  pressed && !item.disabled && styles.itemPressed,
                ]}>
                {item.icon ? (
                  <View style={styles.icon}>{item.icon}</View>
                ) : item.color ? (
                  <View style={[styles.dot, { backgroundColor: item.color }]} />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={[
                    styles.label,
                    item.active && styles.labelActive,
                    item.disabled && styles.labelDisabled,
                    item.color && !item.active ? { color: item.color } : null,
                  ]}>
                  {item.label}
                </Text>
                {item.active ? <Text style={styles.check}>✓</Text> : null}
              </Pressable>
            ),
          )}
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  card: {
    position: 'absolute',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(148,163,184,0.45)',
    paddingVertical: spacing.xs,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  header: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  itemPressed: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  icon: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  labelActive: {
    color: colors.accent,
  },
  labelDisabled: {
    color: colors.textMuted,
    opacity: 0.5,
  },
  check: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
