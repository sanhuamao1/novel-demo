import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ParsedCard } from '../lib/cards';
import { DEFAULT_CATEGORY_ICONS } from '../lib/categoryIcon';
import { PRESET_CATEGORIES } from '../db/presets';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';
import { ChevronIcon } from './CopyIcon';
import { MarkdownBlock } from './MarkdownView';

/** Preset category order and the icon key shown on each group header. */
const CATEGORY_ORDER = PRESET_CATEGORIES.map(category => category.name);
const ICON_BY_NAME: Record<string, string> = Object.fromEntries(
  PRESET_CATEGORIES.map(category => [category.name, DEFAULT_CATEGORY_ICONS[category.key] ?? 'file']),
);

const UNCATEGORIZED = '未分类';

type Group = { name: string; icon: string; indices: number[] };

type Props = {
  cards: ParsedCard[];
  /** Effective category name per card (defaults to `card.categoryName`). */
  categoryNameOf?: (index: number) => string;
  /** Show checkboxes and expose selection toggling. */
  selectable?: boolean;
  checked?: Set<number>;
  onToggle?: (index: number) => void;
  /** Called when a card whose category can't be resolved is tapped. */
  onPickCategory?: (index: number) => void;
  itemNameById?: Map<string, string>;
};

const EMPTY_NAMES: Map<string, string> = new Map();

function groupCards(cards: ParsedCard[], categoryNameOf: (index: number) => string): Group[] {
  const byName = new Map<string, number[]>();
  cards.forEach((_, index) => {
    const name = categoryNameOf(index).trim() || UNCATEGORIZED;
    const list = byName.get(name) ?? [];
    list.push(index);
    byName.set(name, list);
  });

  const groups: Group[] = [];
  for (const name of CATEGORY_ORDER) {
    const indices = byName.get(name);
    if (indices && indices.length > 0) {
      groups.push({ name, icon: ICON_BY_NAME[name] ?? 'file', indices });
      byName.delete(name);
    }
  }
  // Anything not matching a preset name (including 未分类) goes last.
  for (const [name, indices] of byName) {
    groups.push({ name, icon: ICON_BY_NAME[name] ?? 'file', indices });
  }
  return groups;
}

/**
 * Blueprint card list grouped under category sub-headings (each with a lore
 * icon). Each card is collapsible and shows its Markdown body when expanded.
 */
export function BlueprintCards({
  cards,
  categoryNameOf,
  selectable = false,
  checked,
  onToggle,
  onPickCategory,
  itemNameById = EMPTY_NAMES,
}: Props) {
  const nameOf = useMemo(
    () => categoryNameOf ?? ((index: number) => cards[index]?.categoryName ?? ''),
    [categoryNameOf, cards],
  );
  const groups = useMemo(() => groupCards(cards, nameOf), [cards, nameOf]);

  // Expanded by default so card content is visible; tap to collapse.
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());

  const toggleCollapse = (index: number) => {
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

  return (
    <View style={styles.container}>
      {groups.map(group => (
        <View key={group.name} style={styles.group}>
          <View style={styles.groupHeader}>
            <CategoryIcon name={group.icon} size={16} color={colors.accent} />
            <Text style={styles.groupTitle}>{group.name}</Text>
            <Text style={styles.groupCount}>{group.indices.length}</Text>
          </View>

          {group.indices.map(index => {
            const card = cards[index];
            if (!card) {
              return null;
            }
            const name = nameOf(index);
            const resolved = CATEGORY_ORDER.includes(name);
            const open = !collapsed.has(index);
            const isChecked = checked?.has(index) ?? false;
            const disabled = selectable && !resolved;
            return (
              <View key={`${index}-${card.title}`} style={styles.card}>
                <View style={styles.cardHeader}>
                  {selectable ? (
                    <Pressable
                      onPress={() => onToggle?.(index)}
                      disabled={disabled}
                      hitSlop={8}
                      style={styles.checkboxHit}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: isChecked }}>
                      <View
                        style={[
                          styles.checkbox,
                          isChecked && styles.checkboxOn,
                          disabled && styles.checkboxDisabled,
                        ]}>
                        {isChecked ? <Text style={styles.checkMark}>✓</Text> : null}
                      </View>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => toggleCollapse(index)}
                    style={({ pressed }) => [styles.cardHeaderMain, pressed && styles.pressed]}>
                    <View style={styles.cardTitleWrap}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {card.title}
                      </Text>
                      {selectable && !resolved ? (
                        <Pressable onPress={() => onPickCategory?.(index)} hitSlop={6}>
                          <Text style={styles.missing}>选择分类（{name || '未知'}）</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <ChevronIcon open={open} color={colors.textMuted} size={18} />
                  </Pressable>
                </View>
                {open && card.contentMd.trim() ? (
                  <View style={styles.body}>
                    <MarkdownBlock value={card.contentMd} itemNameById={itemNameById} selectable />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    alignSelf: 'stretch',
  },
  group: {
    gap: spacing.sm,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  groupTitle: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  groupCount: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    marginLeft: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardHeaderMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
    paddingLeft: spacing.md,
  },
  pressed: {
    opacity: 0.7,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  missing: {
    color: colors.danger,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  checkboxHit: {
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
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
  body: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
  },
});
