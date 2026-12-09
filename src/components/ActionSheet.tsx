import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { BottomSheet } from './BottomSheet';
import { colors, fontSize, spacing } from '../theme/tokens';

export type ActionSheetItem = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

type Props = {
  visible: boolean;
  items: ActionSheetItem[];
  onClose: () => void;
};

/**
 * Bottom action sheet. No title and no cancel button: tapping the backdrop
 * closes it. The sheet hugs its content up to ~70% of the screen height.
 */
export function ActionSheet({ visible, items, onClose }: Props) {
  const { height } = useWindowDimensions();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      animationType="fade"
      bottomInsetExtra={spacing.xs}
      style={styles.sheet}>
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
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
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
