import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type RailItem = { id: string; title: string };

type Props = {
  items: RailItem[];
  activeId: string;
  width: number;
  onSelect: (id: string) => void;
  onAdd: () => void;
};

/**
 * Fixed left card rail shown beside the preview: a content-sized column listing
 * every card in the category for quick switching. Tapping a title swaps the
 * current preview in place; the active card is marked with a subtle background.
 */
export function CardRail({ items, activeId, width, onSelect, onAdd }: Props) {
  return (
    <View style={[styles.rail, { width }]}>
      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}>
        {items.map(item => {
          const active = item.id === activeId;
          return (
            <Pressable
              key={item.id}
              onPress={() => onSelect(item.id)}
              style={({ pressed }) => [
                styles.row,
                active && styles.rowActive,
                pressed && styles.rowPressed,
              ]}>
              <Text
                style={[styles.rowText, active && styles.rowTextActive]}
                numberOfLines={1}>
                {item.title}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={onAdd}
          style={({ pressed }) => [styles.row, styles.addRow, pressed && styles.rowPressed]}>
          <Text style={styles.addText}>＋ 新建</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
    backgroundColor: colors.bg,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    gap: 2,
  },
  row: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
  },
  rowActive: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowText: {
    color: colors.text,
    fontSize: fontSize.sm,
  },
  rowTextActive: {
    color: colors.accent,
    fontWeight: '700',
  },
  addRow: {
    marginTop: spacing.xs,
  },
  addText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
});
