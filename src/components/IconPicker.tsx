import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { CATEGORY_ICON_CHOICES } from '../lib/categoryIcon';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';

type Props = {
  visible: boolean;
  value: string;
  onSelect: (icon: string) => void;
  onClose: () => void;
};

/** Line-icon grid used by the category editor's icon field (no emoji). */
export function IconPicker({ visible, value, onSelect, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>选择图标</Text>
          <ScrollView contentContainerStyle={styles.grid}>
            {CATEGORY_ICON_CHOICES.map(icon => {
              const active = icon === value;
              return (
                <Pressable
                  key={icon}
                  onPress={() => {
                    onSelect(icon);
                    onClose();
                  }}
                  style={[styles.cell, active && styles.cellActive]}>
                  <CategoryIcon name={icon} size={24} color={active ? colors.accent : colors.text} />
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable onPress={onClose} style={styles.cancel}>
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
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
    marginBottom: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  cell: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  cellActive: {
    borderColor: colors.accent,
  },
  cancel: {
    marginTop: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
  },
  cancelLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
});
