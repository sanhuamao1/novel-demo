import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { findRefs } from '../lib/refs';
import type { ParsedCard } from '../lib/cards';
import { resolveCardCategory, type CategoryLite } from '../lib/adoptCards';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';
import { ActionSheet, type ActionSheetItem } from './ActionSheet';
import { ChevronIcon } from './CopyIcon';
import { MarkdownBlock } from './MarkdownView';
import { iconFor } from '../lib/categoryIcon';

export type AdoptEntry = { card: ParsedCard; categoryId: string };

type Props = {
  cards: ParsedCard[];
  itemNameById: Map<string, string>;
  categories: CategoryLite[];
  /** Generator scene's bound target category (wins over the reply's name). */
  targetCategoryId: string | null;
  /** Once adopted, the card reply becomes read-only and dimmed. */
  adopted?: boolean;
  onAdopt?: (entries: AdoptEntry[]) => void;
};

type Resolved = { categoryId: string | null; categoryName: string | null; icon: string };

/**
 * Renders an assistant "cards" reply: each card is collapsible (expanded by
 * default), shows the resolved category as an icon, and can be checked for
 * adoption. Cards whose category cannot be resolved show a「选择分类」affordance
 * and stay un-adoptable until the user picks one.
 */
export function CardReply({
  cards,
  itemNameById,
  categories,
  targetCategoryId,
  adopted = false,
  onAdopt,
}: Props) {
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);
  /** Manual category overrides (session-only; reset when the reply changes). */
  const [overrides, setOverrides] = useState<Record<number, string>>({});

  const resolved = useMemo<Resolved[]>(() => {
    const byId = new Map(categories.map(category => [category.id, category]));
    return cards.map((card, index) => {
      const categoryId =
        overrides[index] ?? resolveCardCategory(card, categories, targetCategoryId);
      const category = categoryId ? byId.get(categoryId) ?? null : null;
      return {
        categoryId,
        categoryName: category?.name ?? null,
        icon: category ? iconFor(category) : 'file',
      };
    });
  }, [cards, categories, targetCategoryId, overrides]);

  const adoptable = useMemo(() => {
    const out: number[] = [];
    resolved.forEach((item, index) => {
      if (item.categoryId) {
        out.push(index);
      }
    });
    return out;
  }, [resolved]);

  // Default to selecting every adoptable card; reset when the reply changes.
  useEffect(() => {
    setSelected(new Set(adoptable));
    setCollapsed(new Set());
  }, [adoptable]);

  useEffect(() => {
    setOverrides({});
  }, [cards]);

  // Include names carried by the reply's own refs so unseen cards still render
  // as valid chips instead of "无效引用".
  const names = useMemo(() => {
    const map = new Map(itemNameById);
    for (const card of cards) {
      for (const ref of findRefs(card.contentMd)) {
        if (!map.has(ref.id)) {
          map.set(ref.id, ref.name);
        }
      }
    }
    return map;
  }, [cards, itemNameById]);

  const toggle = (index: number) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const toggleSelect = (index: number) => {
    if (!resolved[index]?.categoryId || adopted) {
      return;
    }
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handleAdopt = () => {
    if (!onAdopt || adopted) {
      return;
    }
    const entries: AdoptEntry[] = [];
    for (const index of selected) {
      const categoryId = resolved[index]?.categoryId;
      if (categoryId) {
        entries.push({ card: cards[index], categoryId });
      }
    }
    if (entries.length > 0) {
      onAdopt(entries);
    }
  };

  const categoryItems: ActionSheetItem[] = useMemo(
    () =>
      categories.map(category => ({
        label: category.name,
        onPress: () => {
          const index = pickerIndex;
          setPickerIndex(null);
          if (index === null) {
            return;
          }
          setOverrides(prev => ({ ...prev, [index]: category.id }));
          setSelected(prev => {
            const next = new Set(prev);
            next.add(index);
            return next;
          });
        },
      })),
    [categories, pickerIndex],
  );

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <Text style={styles.toolbarLabel}>
          已选 {selected.size}/{adoptable.length}
        </Text>
        {adopted ? (
          <Text style={styles.adoptedTag}>已采纳</Text>
        ) : (
          <View style={styles.toolbarActions}>
            <Pressable onPress={() => setSelected(new Set(adoptable))} hitSlop={6}>
              <Text style={styles.toolbarLink}>全选</Text>
            </Pressable>
            <Pressable onPress={() => setSelected(new Set())} hitSlop={6}>
              <Text style={styles.toolbarLink}>全不选</Text>
            </Pressable>
          </View>
        )}
      </View>

      {cards.map((card, index) => {
        const open = !collapsed.has(index);
        const target = resolved[index];
        const checked = selected.has(index);
        const missing = !target?.categoryId;
        const disabled = missing || adopted;
        return (
          <View key={`${index}-${card.title}`} style={styles.card}>
            <View style={styles.header}>
              <Pressable
                onPress={() => toggleSelect(index)}
                disabled={disabled}
                hitSlop={8}
                style={styles.checkboxHit}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}>
                <View
                  style={[
                    styles.checkbox,
                    checked && styles.checkboxOn,
                    disabled && styles.checkboxDisabled,
                  ]}>
                  {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
              </Pressable>
              <Pressable
                onPress={() => toggle(index)}
                style={({ pressed }) => [styles.headerMain, pressed && styles.pressed]}>
                <View style={styles.titleWrap}>
                  <View style={styles.titleRow}>
                    <CategoryIcon
                      name={target?.icon ?? 'file'}
                      size={15}
                      color={missing ? colors.danger : colors.textMuted}
                    />
                    <Text style={[styles.title, adopted && styles.titleAdopted]} numberOfLines={2}>
                      {card.title}
                    </Text>
                  </View>
                  {missing ? (
                    <Pressable
                      onPress={() => setPickerIndex(index)}
                      disabled={adopted}
                      hitSlop={6}>
                      <Text style={styles.categoryMissing}>选择分类</Text>
                    </Pressable>
                  ) : null}
                </View>
                <ChevronIcon open={open} color={colors.textMuted} size={18} />
              </Pressable>
            </View>
            {open && card.contentMd.trim() ? (
              <View style={styles.body}>
                <MarkdownBlock value={card.contentMd} itemNameById={names} selectable />
              </View>
            ) : null}
          </View>
        );
      })}

      <ActionSheet
        visible={pickerIndex !== null}
        items={categoryItems}
        onClose={() => setPickerIndex(null)}
      />

      {adopted ? null : (
        <Pressable
          onPress={handleAdopt}
          disabled={selected.size === 0}
          style={({ pressed }) => [
            styles.adoptButton,
            selected.size === 0 && styles.adoptDisabled,
            pressed && selected.size > 0 && styles.pressed,
          ]}>
          <Text style={styles.adoptLabel}>
            {selected.size === 0 ? '选择要采纳的卡片' : `采纳选中 ${selected.size} 张`}
          </Text>
        </Pressable>
      )}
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
  toolbarActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  toolbarLink: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingRight: spacing.md,
  },
  checkboxHit: {
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.md,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkboxDisabled: {
    opacity: 0.35,
  },
  checkMark: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 14,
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
  body: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
  },
  adoptButton: {
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  adoptDisabled: {
    backgroundColor: colors.surfaceAlt,
  },
  adoptLabel: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
