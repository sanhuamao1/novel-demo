import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BottomSheet } from '../../components/BottomSheet';
import { CategoryIcon } from '../../components/CategoryIcon';
import { iconFor } from '../../lib/categoryIcon';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Props = {
  visible: boolean;
  tabs: { id: string; name: string; icon: string | null }[];
  activeId: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onEdit?: () => void;
};

export function CategorySheet({ visible, tabs, activeId, onClose, onSelect, onAdd, onEdit }: Props) {
  const { height } = useWindowDimensions();
  const run = (action: () => void) => {
    onClose();
    action();
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} handle>
      <View style={styles.header}>
        <Text style={styles.title}>全部分类</Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onClose}>
          <Text style={styles.action}>关闭</Text>
        </Pressable>
      </View>
      <ScrollView style={{ maxHeight: height * 0.5 }} contentContainerStyle={styles.grid}>
        {tabs.map(tab => {
          const selected = activeId === tab.id;
          const color = selected ? colors.accent : colors.text;
          return (
            <Pressable key={tab.id} accessibilityRole="button" accessibilityState={{ selected }}
              onPress={() => run(() => onSelect(tab.id))} style={[styles.tile, selected && styles.selected]}>
              <CategoryIcon name={iconFor(tab)} color={color} size={20} />
              <Text numberOfLines={2} style={[styles.name, { color }]}>{tab.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => run(onAdd)}>
          <Text style={styles.action}>＋ 添加分类</Text>
        </Pressable>
        {onEdit && (
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => run(onEdit)}>
            <Text style={styles.action}>编辑当前分类</Text>
          </Pressable>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.md },
  title: { color: colors.text, fontSize: fontSize.lg, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.md },
  tile: {
    width: '31%', minHeight: 72, alignItems: 'center', justifyContent: 'center',
    padding: spacing.sm, gap: spacing.xs, borderRadius: radius.md, backgroundColor: colors.surfaceAlt,
    borderWidth: 1, borderColor: 'transparent',
  },
  selected: { borderColor: colors.accent, backgroundColor: 'rgba(56,189,248,0.12)' },
  name: { textAlign: 'center', fontSize: fontSize.sm },
  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  action: { color: colors.accent, fontSize: fontSize.sm, fontWeight: '600' },
});
