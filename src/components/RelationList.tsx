import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LoreRelationWithPosition } from '../db/types';
import {
  RELATION_DIRECTION_SYMBOL,
  otherEndpoint,
} from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  relations: LoreRelationWithPosition[];
  onOpenItem: (itemId: string) => void;
  onAdd: () => void;
  onEdit: (relation: LoreRelationWithPosition) => void;
  onDelete: (relation: LoreRelationWithPosition) => void;
};

/** Card-detail relation list. Original source → target orientation is kept. */
export function RelationList({
  relations,
  onOpenItem,
  onAdd,
  onEdit,
  onDelete,
}: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>关联关系</Text>
      {relations.length === 0 ? (
        <Text style={styles.empty}>暂无关联</Text>
      ) : (
        <View style={styles.list}>
          {relations.map(relation => {
            const otherId = otherEndpoint(relation);
            const otherTitle =
              relation.position === 'source'
                ? relation.target_title
                : relation.source_title;
            return (
              <View key={relation.id} style={styles.row}>
                <Pressable
                  onPress={() => onOpenItem(otherId)}
                  style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
                  <Text style={styles.titles} numberOfLines={1}>
                    {relation.source_title}{' '}
                    <Text style={styles.symbol}>
                      {RELATION_DIRECTION_SYMBOL[relation.direction]}
                    </Text>{' '}
                    {relation.target_title}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {otherTitle} ·{' '}
                    {relation.description.trim() || '未填写关系描述'}
                    {relation.note ? ` · ${relation.note}` : ''}
                  </Text>
                </Pressable>
                <View style={styles.actions}>
                  <Pressable onPress={() => onEdit(relation)} hitSlop={8}>
                    <Text style={styles.action}>编辑</Text>
                  </Pressable>
                  <Pressable onPress={() => onDelete(relation)} hitSlop={8}>
                    <Text style={styles.delete}>删除</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}
      <Pressable onPress={onAdd} style={styles.addButton} accessibilityRole="button">
        <Text style={styles.addText}>＋ 添加关联</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  heading: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    letterSpacing: 1,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  list: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  main: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  titles: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  symbol: {
    color: colors.accent,
    fontWeight: '800',
  },
  meta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  action: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  delete: {
    color: colors.danger,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  addButton: {
    alignSelf: 'flex-start',
    paddingVertical: spacing.xs,
  },
  addText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
});
