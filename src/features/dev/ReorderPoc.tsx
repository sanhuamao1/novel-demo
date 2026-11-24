import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReorderableList, { reorderItems, useReorderableDrag } from 'react-native-reorderable-list';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

const INITIAL = ['第一章 · 雨夜', '第二章 · 旧刀', '第三章 · 落雁城', '第四章 · 对峙', '第五章 · 归途'];

function Row({ label }: { label: string }) {
  const drag = useReorderableDrag();
  return (
    <View style={styles.row}>
      <Text style={styles.rowText}>{label}</Text>
      <Pressable onLongPress={drag} delayLongPress={120} style={styles.handle}>
        <Text style={styles.handleText}>拖动</Text>
      </Pressable>
    </View>
  );
}

export function ReorderPoc() {
  const [items, setItems] = useState(INITIAL);

  return (
    <View style={styles.container}>
      <Text style={styles.hint}>长按右侧「拖动」并上下移动，验证 reorderable-list。</Text>
      <ReorderableList
        data={items}
        onReorder={({ from, to }) => setItems(prev => reorderItems(prev, from, to))}
        renderItem={({ item }) => <Row label={item} />}
        keyExtractor={item => item}
        style={styles.list}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  hint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginVertical: spacing.md,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    marginBottom: spacing.sm,
  },
  rowText: {
    color: colors.text,
    fontSize: fontSize.md,
  },
  handle: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  handleText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
});
