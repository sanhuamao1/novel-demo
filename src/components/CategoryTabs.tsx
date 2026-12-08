import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { CategoryRow } from '../db/types';
import { iconFor } from '../lib/categoryIcon';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';

const ADD_ID = '__add__';
const MORE_ID = '__more__';
const GAP = spacing.xs;

export const ADD_TAB_ID = ADD_ID;

export type TabItem = { id: string; name: string; icon: string };
export type TabAnchor = { x: number; y: number; w: number; h: number };

type Props = {
  categories: CategoryRow[];
  activeId: string;
  onChange: (id: string) => void;
  onAdd: () => void;
  /** Fired with the 更多 button's window anchor + the tabs it hides. */
  onOpenMore: (anchor: TabAnchor, hidden: TabItem[]) => void;
};

function MoreGlyph({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Circle cx="5" cy="12" r="1.6" fill={color} />
      <Circle cx="12" cy="12" r="1.6" fill={color} />
      <Circle cx="19" cy="12" r="1.6" fill={color} />
    </Svg>
  );
}

/**
 * Horizontal category tabs (icon over name), no horizontal scroll. Measures each
 * tab and shows as many as fit; the rest collapse into a 更多 tab that opens a
 * popover listing the hidden ones. The 添加分类 tab is always the last entry.
 * The active tab is marked with a background tint (no underline).
 */
export function CategoryTabs({ categories, activeId, onChange, onAdd, onOpenMore }: Props) {
  const [containerWidth, setContainerWidth] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const moreRef = useRef<ComponentRef<typeof Pressable>>(null);

  const recordWidth = useCallback((id: string, w: number) => {
    if (w <= 0) {
      return;
    }
    setWidths(prev => (prev[id] === w ? prev : { ...prev, [id]: w }));
  }, []);

  const items = useMemo<TabItem[]>(
    () => [
      ...categories.map(category => ({
        id: category.id,
        name: category.name,
        icon: iconFor(category),
      })),
      { id: ADD_ID, name: '添加分类', icon: '' },
    ],
    [categories],
  );

  const layout = useMemo(() => {
    const widthOf = (id: string) => widths[id] ?? 0;
    const allMeasured =
      containerWidth > 0 &&
      widths[MORE_ID] !== undefined &&
      items.every(item => widths[item.id] !== undefined);
    if (!allMeasured) {
      return { visible: [] as TabItem[], hidden: [] as TabItem[], showMore: false, ready: false };
    }
    const widthsList = items.map(item => widthOf(item.id));
    const total = widthsList.reduce((sum, w) => sum + w, 0) + GAP * (items.length - 1);
    if (total <= containerWidth) {
      return { visible: items, hidden: [] as TabItem[], showMore: false, ready: true };
    }
    const budget = containerWidth - widthOf(MORE_ID) - GAP;
    let used = 0;
    const visible: TabItem[] = [];
    const hidden: TabItem[] = [];
    for (const item of items) {
      const w = widthOf(item.id);
      const next = used === 0 ? w : used + GAP + w;
      if (next <= budget) {
        visible.push(item);
        used = next;
      } else {
        hidden.push(item);
      }
    }
    return { visible, hidden, showMore: hidden.length > 0, ready: true };
  }, [items, containerWidth, widths]);

  const handleContainerLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    setContainerWidth(current => (current === nextWidth ? current : nextWidth));
  }, []);

  const handleMorePress = useCallback(() => {
    const hidden = layout.hidden;
    moreRef.current?.measureInWindow((x, y, w, h) => {
      onOpenMore({ x, y, w, h }, hidden);
    });
  }, [layout.hidden, onOpenMore]);

  const tabContent = (tab: TabItem, active: boolean) => (
    <>
      {tab.id === ADD_ID ? (
        <Text style={[styles.addGlyph, active && styles.tabActiveText]}>＋</Text>
      ) : (
        <CategoryIcon name={tab.icon} size={18} color={active ? colors.accent : colors.text} />
      )}
      <Text numberOfLines={1} style={[styles.name, active && styles.tabActiveText]}>
        {tab.name}
      </Text>
    </>
  );

  const moreContent = (
    <>
      <MoreGlyph color={colors.text} />
      <Text numberOfLines={1} style={styles.name}>
        更多
      </Text>
    </>
  );

  return (
    <View style={styles.wrap} onLayout={handleContainerLayout}>
      {/* Invisible measuring row: same visuals, no padding between, natural width. */}
      <View style={styles.measureRow} pointerEvents="none">
        {items.map(item => (
          <View
            key={item.id}
            style={styles.tab}
            onLayout={event => recordWidth(item.id, event.nativeEvent.layout.width)}>
            {tabContent(item, false)}
          </View>
        ))}
        <View
          style={styles.tab}
          onLayout={event => recordWidth(MORE_ID, event.nativeEvent.layout.width)}>
          {moreContent}
        </View>
      </View>

      {layout.ready ? (
        <View style={styles.row}>
          {layout.visible.map(item => {
            const active = item.id === activeId;
            return (
              <Pressable
                key={item.id}
                onPress={() => (item.id === ADD_ID ? onAdd() : onChange(item.id))}
                style={({ pressed }) => [
                  styles.tab,
                  active && styles.tabActive,
                  pressed && styles.tabPressed,
                ]}>
                {tabContent(item, active)}
              </Pressable>
            );
          })}
          {layout.showMore ? (
            <Pressable
              ref={moreRef}
              onPress={handleMorePress}
              style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}>
              {moreContent}
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.row} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    position: 'relative',
  },
  measureRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    flexDirection: 'row',
    opacity: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: GAP,
    overflow: 'hidden',
  },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    maxWidth: 92,
  },
  tabActive: {
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  tabPressed: {
    opacity: 0.7,
  },
  tabActiveText: {
    color: colors.accent,
  },
  addGlyph: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 20,
  },
  name: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
});
