import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type ActionSheetItem = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

type Props = {
  visible: boolean;
  /** @deprecated The sheet no longer renders a title; tap the backdrop to dismiss. */
  title?: string;
  items: ActionSheetItem[];
  onClose: () => void;
};

/**
 * Bottom action sheet. No title and no cancel button: tapping the backdrop
 * closes it. The sheet hugs its content up to ~70% of the screen height.
 */
export function ActionSheet({ visible, items, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xs }]}
          onPress={() => {}}>
          <ScrollView
            bounces={false}
            style={{ maxHeight: height * 0.7 }}
            contentContainerStyle={styles.list}>
            {items.map((item, index) => (
              <Pressable
                key={`${item.label}-${index}`}
                style={({ pressed }) => [
                  styles.item,
                  index > 0 && styles.itemBorder,
                  pressed && styles.itemPressed,
                ]}
                onPress={() => {
                  onClose();
                  if (!item.disabled) {
                    item.onPress();
                  }
                }}>
                <Text
                  style={[
                    styles.itemLabel,
                    item.destructive && styles.destructive,
                    item.disabled && styles.disabled,
                  ]}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  list: {
    paddingBottom: spacing.xs,
  },
  item: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  itemBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  itemPressed: {
    opacity: 0.6,
  },
  itemLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    textAlign: 'center',
    fontWeight: '600',
  },
  destructive: {
    color: colors.danger,
  },
  disabled: {
    color: colors.textMuted,
    opacity: 0.5,
  },
});
