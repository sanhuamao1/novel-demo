import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { CategoryRow } from '../db/types';
import { iconFor } from '../lib/categoryIcon';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';

const COLUMNS = 5;

function Chevron({ color, open }: { color: string; open: boolean }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Path
        d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

type TriggerProps = {
  categories: CategoryRow[];
  activeId: string;
  open: boolean;
  onToggle: () => void;
};

/**
 * Inline trigger (icon + name + disclosure chevron) shown in the header. Tapping
 * it toggles the {@link CategorySwitcherPanel} rendered just below the header.
 */
export function CategorySwitcher({ categories, activeId, open, onToggle }: TriggerProps) {
  const active = categories.find(c => c.id === activeId);

  return (
    <Pressable
      onPress={onToggle}
      hitSlop={8}
      style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}>
      {active ? <CategoryIcon name={iconFor(active)} size={20} color={colors.accent} /> : null}
      <Text style={styles.triggerLabel} numberOfLines={1}>
        {active?.name ?? '分类'}
      </Text>
      <Chevron color={colors.textMuted} open={open} />
    </Pressable>
  );
}

type PanelProps = {
  categories: CategoryRow[];
  activeId: string;
  counts: Record<string, number>;
  onChange: (id: string) => void;
  /** Called when the dashed「新建分类」tile is tapped. */
  onAdd?: () => void;
};

/**
 * Compact grid of categories that expands inline below the header, pushing the
 * content down. Picking a category switches but keeps the panel open.
 */
export function CategorySwitcherPanel({
  categories,
  activeId,
  counts,
  onChange,
  onAdd,
}: PanelProps) {
  const { width } = useWindowDimensions();
  // Screen margins (lg) + panel padding (sm) on both sides, minus gaps + border.
  // Floor the tile width so four tiles always fit on one row instead of the
  // last one wrapping and leaving an empty column.
  const gridWidth = width - spacing.lg * 2 - spacing.sm * 2 - 2;
  const tileWidth = Math.floor((gridWidth - spacing.xs * (COLUMNS - 1)) / COLUMNS);

  return (
    <View style={styles.panel}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.grid} bounces={false}>
        {categories.map(category => {
          const count = counts[category.id] ?? 0;
          const isActive = category.id === activeId;
          const showCount = category.view === 'card' && count > 0;
          return (
            <Pressable
              key={category.id}
              onPress={() => onChange(category.id)}
              style={[
                styles.tile,
                { width: tileWidth },
                isActive && styles.tileActive,
              ]}>
              <CategoryIcon
                name={iconFor(category)}
                size={18}
                color={isActive ? colors.accent : colors.text}
              />
              <View style={styles.tileMeta}>
                <Text
                  style={[styles.tileName, isActive && styles.tileNameActive]}
                  numberOfLines={1}>
                  {category.name}
                </Text>
                {showCount ? <Text style={styles.tileCount}>{count}</Text> : null}
              </View>
            </Pressable>
          );
        })}
        {onAdd ? (
          <Pressable
            onPress={onAdd}
            style={({ pressed }) => [
              styles.tile,
              styles.addTile,
              { width: tileWidth },
              pressed && styles.tilePressed,
            ]}>
            <Text style={styles.addGlyph}>＋</Text>
            <View style={styles.tileMeta}>
              <Text style={[styles.tileName, styles.addLabel]} numberOfLines={1}>
                新建分类
              </Text>
            </View>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingVertical: spacing.xs,
  },
  triggerPressed: {
    opacity: 0.7,
  },
  triggerLabel: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
    flexShrink: 1,
  },
  panel: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm,
  },
  scroll: {
    maxHeight: 280,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.xs,
    rowGap: spacing.sm,
  },
  tile: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: spacing.sm,
    gap: 2,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tilePressed: {
    opacity: 0.7,
  },
  tileActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  addTile: {
    backgroundColor: 'transparent',
    borderStyle: 'dashed',
    borderColor: colors.accent,
  },
  addGlyph: {
    color: colors.accent,
    fontSize: 18,
    fontWeight: '800',
  },
  addLabel: {
    color: colors.textMuted,
  },
  tileMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 1,
    maxWidth: '100%',
  },
  tileName: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
    flexShrink: 1,
  },
  tileNameActive: {
    color: colors.accent,
  },
  tileCount: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
});
