import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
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
  title?: string;
  items: ActionSheetItem[];
  onClose: () => void;
};

/** Bottom action sheet used for long-press menus (shelf / chapters / cards). */
export function ActionSheet({ visible, title, items, onClose }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}
          onPress={() => {}}>
          {title ? <Text style={styles.title}>{title}</Text> : null}
          <ScrollView style={styles.scroll} bounces={false}>
            {items.map((item, index) => (
              <Pressable
                key={`${item.label}-${index}`}
                style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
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
          <Pressable
            style={({ pressed }) => [styles.cancel, pressed && styles.itemPressed]}
            onPress={onClose}>
            <Text style={styles.cancelLabel}>取消</Text>
          </Pressable>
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
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  title: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  scroll: {
    maxHeight: '65%',
  },
  item: {
    paddingVertical: spacing.lg,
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
  cancel: {
    marginTop: spacing.md,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  cancelLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    textAlign: 'center',
    fontWeight: '700',
  },
});
