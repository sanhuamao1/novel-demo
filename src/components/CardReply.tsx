import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ParsedCard } from '../lib/cards';
import { resolveCardCategory, type CategoryLite } from '../lib/adoptCards';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';
import { iconFor } from '../lib/categoryIcon';

type Props = {
  cards: ParsedCard[];
  categories: CategoryLite[];
  /** Card ids present in this session's associations; ids outside it are "new". */
  allowedCardIds?: Set<string>;
  /** Once adopted, the reply becomes a read-only summary. */
  adopted?: boolean;
  /** Open the full review page (diff + per-card accept). */
  onReview?: () => void;
};

type Resolved = {
  categoryId: string | null;
  icon: string;
  isUpdate: boolean;
  invalidId: boolean;
};

/**
 * Renders an assistant "cards" reply as a header-only summary: each card shows
 * its category icon, 新建 / 更新 tag and title. No inline body or collapse —
 * full content and diffs live on the CardReview page, reached via a single
 * 审核 button.
 */
export function CardReply({
  cards,
  categories,
  allowedCardIds,
  adopted = false,
  onReview,
}: Props) {
  const resolved = useMemo<Resolved[]>(() => {
    const byId = new Map(categories.map(category => [category.id, category]));
    return cards.map(card => {
      const categoryId = resolveCardCategory(card, categories);
      const category = categoryId ? byId.get(categoryId) ?? null : null;
      const hasId = !!card.id;
      const validId = hasId && !!allowedCardIds?.has(card.id as string);
      return {
        categoryId,
        icon: category ? iconFor(category) : 'file',
        isUpdate: validId,
        invalidId: hasId && allowedCardIds !== undefined && !validId,
      };
    });
  }, [cards, categories, allowedCardIds]);

  const stats = useMemo(() => {
    let updates = 0;
    for (const item of resolved) {
      if (item.isUpdate) {
        updates += 1;
      }
    }
    return { total: cards.length, updates, creates: cards.length - updates };
  }, [cards.length, resolved]);

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <Text style={styles.toolbarLabel}>
          共 {stats.total} 张 · 新建 {stats.creates} · 更新 {stats.updates}
        </Text>
        {adopted ? <Text style={styles.adoptedTag}>已采纳</Text> : null}
      </View>

      {cards.map((card, index) => {
        const target = resolved[index];
        const missing = !target?.categoryId;
        return (
          <View key={`${index}-${card.title}`} style={styles.card}>
            <View style={styles.headerMain}>
              <View style={styles.titleWrap}>
                <View style={styles.titleRow}>
                  <CategoryIcon
                    name={target?.icon ?? 'file'}
                    size={15}
                    color={missing ? colors.danger : colors.textMuted}
                  />
                  <Text style={[styles.tag, target?.isUpdate ? styles.tagUpdate : styles.tagNew]}>
                    {target?.isUpdate ? '更新' : '新建'}
                  </Text>
                  <Text style={[styles.title, adopted && styles.titleAdopted]} numberOfLines={1}>
                    {card.title}
                  </Text>
                </View>
                {missing ? (
                  <Text style={styles.categoryMissing}>未匹配分类，审核时选择</Text>
                ) : target?.invalidId ? (
                  <Text style={styles.categoryMissing}>id 不在关联中，将按新建处理</Text>
                ) : null}
              </View>
            </View>
          </View>
        );
      })}

      {adopted ? null : onReview ? (
        <Pressable
          onPress={onReview}
          style={({ pressed }) => [styles.reviewButton, pressed && styles.pressed]}>
          <Text style={styles.reviewLabel}>审核</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toolbarLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  adoptedTag: {
    color: colors.success,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  headerMain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  pressed: {
    opacity: 0.7,
  },
  titleWrap: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  tag: {
    fontSize: fontSize.xs,
    fontWeight: '800',
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  tagNew: {
    color: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  tagUpdate: {
    color: colors.warning,
    backgroundColor: 'rgba(251,191,36,0.16)',
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  titleAdopted: {
    color: colors.textMuted,
  },
  categoryMissing: {
    color: colors.danger,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  reviewButton: {
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  reviewLabel: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
