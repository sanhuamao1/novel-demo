import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { findRefs } from '../lib/refs';
import type { ParsedCard } from '../lib/cards';
import { colors, fontSize, spacing } from '../theme/tokens';
import { ChevronIcon } from './CopyIcon';
import { MarkdownBlock } from './MarkdownView';

type Props = {
  cards: ParsedCard[];
  itemNameById: Map<string, string>;
};

/**
 * Renders an assistant "cards" reply: each card is a collapsible row showing
 * its title (chevron on the right); the body renders as Markdown (refs become
 * chips). All cards start expanded. Display-only — adopting is handled in M8.
 */
export function CardReply({ cards, itemNameById }: Props) {
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());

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

  return (
    <View style={styles.container}>
      {cards.map((card, index) => {
        const open = !collapsed.has(index);
        return (
          <View key={`${index}-${card.title}`} style={styles.card}>
            <Pressable
              onPress={() => toggle(index)}
              style={({ pressed }) => [styles.header, pressed && styles.pressed]}>
              <Text style={styles.title} numberOfLines={2}>
                {card.title}
              </Text>
              <ChevronIcon
                open={open}
                color={colors.textMuted}
                size={18}
              />
            </Pressable>
            {open && card.contentMd.trim() ? (
              <View style={styles.body}>
                <MarkdownBlock
                  value={card.contentMd}
                  itemNameById={names}
                  selectable
                />
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  pressed: {
    opacity: 0.7,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  body: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
  },
});
