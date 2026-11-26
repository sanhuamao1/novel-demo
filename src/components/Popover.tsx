import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type PopoverItem = {
  key: string;
  label: string;
  /** Optional leading dot color. */
  color?: string;
  /** Optional leading icon (rendered before the label, in place of the dot). */
  icon?: ReactNode;
  /** Highlight the current selection. */
  active?: boolean;
  onPress: () => void;
};

type Props = {
  visible: boolean;
  items: PopoverItem[];
  onClose: () => void;
  /** Distance from the top of the screen to the popover's top edge. */
  top: number;
  /** Distance from the right edge of the screen. */
  right?: number;
};

/**
 * Small anchored floating menu (popover), not a bottom sheet. Renders a
 * transparent backdrop; the card floats near `top`/`right`. Tapping outside
 * closes it.
 */
export function Popover({ visible, items, onClose, top, right = spacing.lg }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={[styles.card, { top, right }]}>
          {items.map(item => (
            <Pressable
              key={item.key}
              onPress={() => {
                onClose();
                item.onPress();
              }}
              style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}>
              {item.icon ? (
                <View style={styles.icon}>{item.icon}</View>
              ) : item.color ? (
                <View style={[styles.dot, { backgroundColor: item.color }]} />
              ) : null}
              <Text
                style={[
                  styles.label,
                  item.active && styles.labelActive,
                  item.color && !item.active ? { color: item.color } : null,
                ]}>
                {item.label}
              </Text>
              {item.active ? <Text style={styles.check}>✓</Text> : null}
            </Pressable>
          ))}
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
    minWidth: 148,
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
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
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
  check: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
