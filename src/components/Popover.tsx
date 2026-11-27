import type { ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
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
  /** Distance from the right edge of the screen (the caller's preferred anchor). */
  right?: number;
  /** Preferred max card width (px); the card shrinks to its content. */
  width?: number;
};

const MAX_WIDTH = 300;

/** Approximate rendered width of a label in px (CJK ≈ 1em, ASCII ≈ 0.55em). */
function estimateTextWidth(text: string): number {
  let units = 0;
  for (const ch of text) {
    units += ch.charCodeAt(0) > 0xff ? 1 : 0.55;
  }
  return units * fontSize.sm;
}

/**
 * Small anchored floating menu (popover), not a bottom sheet. The card width is
 * estimated from its labels (clamped to `width` / the screen edges) so short
 * menus don't leave a wide empty strip. Horizontal position follows `right`
 * but is clamped to the screen, so a left-side anchor never pushes it
 * off-screen. Tall menus scroll. Tapping outside closes it.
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
  const { width, height } = useWindowDimensions();

  const maxWidth = Math.max(
    120,
    Math.min(preferredWidth ?? MAX_WIDTH, width - spacing.lg * 2),
  );

  const hasLeading = items.some(item => !item.header && (item.icon || item.color));
  const hasCheck = items.some(item => !item.header && item.active);
  const labelWidth = items.reduce(
    (widest, item) =>
      item.header
        ? widest
        : Math.max(widest, estimateTextWidth(item.label) + spacing.md * 2),
    spacing.lg * 2,
  );
  const estimate =
    labelWidth + (hasLeading ? 18 + spacing.sm : 0) + (hasCheck ? fontSize.sm : 0) + 8;
  const cardWidth = preferredWidth
    ? Math.min(preferredWidth, maxWidth)
    : Math.min(maxWidth, Math.max(120, Math.ceil(estimate)));

  const desiredLeft = width - right - cardWidth;
  const left = Math.min(
    Math.max(spacing.lg, desiredLeft),
    Math.max(spacing.lg, width - spacing.lg - cardWidth),
  );

  const preferredHeight = height * 0.6;
  const available =
    bottom !== undefined
      ? height - bottom - spacing.lg
      : height - (top ?? 0) - spacing.lg;
  const maxHeight = Math.max(120, Math.min(preferredHeight, available));

  const placement =
    bottom !== undefined
      ? { bottom, left, width: cardWidth, maxHeight }
      : { top: top ?? 0, left, width: cardWidth, maxHeight };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={[styles.card, placement]}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}>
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
          </ScrollView>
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
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  content: {
    alignItems: 'flex-start',
    paddingVertical: spacing.xs,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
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
    flexShrink: 1,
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
