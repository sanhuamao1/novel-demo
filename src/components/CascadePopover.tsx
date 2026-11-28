import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

/** A selectable item shown in the right column of an expanded parent. */
export type CascadeLeaf = {
  key: string;
  label: string;
  active?: boolean;
  onPress: () => void;
};

/** A root row: either a leaf (has `onPress`) or a parent (has `children`). */
export type CascadeRoot = {
  key: string;
  label: string;
  active?: boolean;
  /** When present, tapping the row expands these items in the right column. */
  children?: CascadeLeaf[];
  /** Leaf action (ignored when `children` is present). */
  onPress?: () => void;
};

type Props = {
  visible: boolean;
  roots: CascadeRoot[];
  onClose: () => void;
  /** Distance from the top of the screen to the popover's top edge. */
  top?: number;
  /** Distance from the bottom of the screen to the popover's bottom edge (open upward). */
  bottom?: number;
  /** Distance from the right edge of the screen (the caller's preferred anchor). */
  right?: number;
  /** Preferred max card width (px). */
  width?: number;
};

const MAX_WIDTH = 360;
const MIN_COLUMN = 132;
const CHECK = fontSize.sm;
const CHEVRON = spacing.md;

/** Approximate rendered width of a label in px (CJK ≈ 1em, ASCII ≈ 0.55em). */
function estimateTextWidth(text: string): number {
  let units = 0;
  for (const ch of text) {
    units += ch.charCodeAt(0) > 0xff ? 1 : 0.55;
  }
  return units * fontSize.sm;
}

function columnWidth(
  labels: { label: string; active?: boolean; chevron?: boolean }[],
): number {
  return labels.reduce((widest, item) => {
    const extras = (item.active ? CHECK : 0) + (item.chevron ? CHEVRON : 0);
    return Math.max(widest, estimateTextWidth(item.label) + spacing.md * 2 + extras);
  }, MIN_COLUMN);
}

/**
 * A cascade (two-column) popover. The left column lists root rows; tapping a
 * parent expands its children in a right column that appears alongside it (no
 * navigation, no back button). Leaf rows and children select and close.
 */
export function CascadePopover({
  visible,
  roots,
  onClose,
  top,
  bottom,
  right = spacing.lg,
  width: preferredWidth,
}: Props) {
  const { width, height } = useWindowDimensions();
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // On open, expand the parent that owns the current selection (if any).
  useEffect(() => {
    if (!visible) {
      return;
    }
    const activeParent = roots.find(root =>
      root.children?.some(child => child.active),
    );
    setExpandedKey(activeParent ? activeParent.key : null);
  }, [visible, roots]);

  const expandedRoot = useMemo(
    () => roots.find(root => root.key === expandedKey) ?? null,
    [roots, expandedKey],
  );
  const children = expandedRoot?.children ?? null;

  const maxCardWidth = Math.max(
    120,
    Math.min(preferredWidth ?? MAX_WIDTH, width - spacing.lg * 2),
  );

  let leftWidth = columnWidth(
    roots.map(root => ({
      label: root.label,
      active: root.active,
      chevron: !!root.children?.length,
    })),
  );
  let rightWidth = children
    ? columnWidth(children.map(child => ({ label: child.label, active: child.active })))
    : 0;

  if (leftWidth + rightWidth > maxCardWidth) {
    const ratio = maxCardWidth / (leftWidth + rightWidth);
    leftWidth = Math.max(MIN_COLUMN, Math.floor(leftWidth * ratio));
    rightWidth = Math.max(0, Math.floor(rightWidth * ratio));
  }
  const cardWidth = leftWidth + rightWidth;

  const desiredLeft = width - right - cardWidth;
  const left = Math.min(
    Math.max(spacing.lg, desiredLeft),
    Math.max(spacing.lg, width - spacing.lg - cardWidth),
  );

  const preferredHeight = height * 0.6;
  const available =
    bottom !== undefined
      ? height - bottom - spacing.lg
      : height - (top ?? 0) - spacing.lg;
  const maxHeight = Math.max(120, Math.min(preferredHeight, available));

  const placement =
    bottom !== undefined
      ? { bottom, left, width: cardWidth, maxHeight }
      : { top: top ?? 0, left, width: cardWidth, maxHeight };

  const select = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={[styles.card, placement]}>
          <View style={styles.columns}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              style={{ width: leftWidth, maxHeight }}
              contentContainerStyle={styles.content}>
              {roots.map(root => {
                const isParent = !!root.children?.length;
                const expanded = isParent && root.key === expandedKey;
                return (
                  <Pressable
                    key={root.key}
                    onPress={() => {
                      if (isParent) {
                        setExpandedKey(expanded ? null : root.key);
                        return;
                      }
                      select(() => root.onPress?.());
                    }}
                    style={({ pressed }) => [
                      styles.item,
                      { width: leftWidth },
                      expanded && styles.itemExpanded,
                      pressed && styles.itemPressed,
                    ]}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.label,
                        styles.labelGrow,
                        root.active && styles.labelActive,
                      ]}>
                      {root.label}
                    </Text>
                    {root.active ? <Text style={styles.check}>✓</Text> : null}
                    {isParent ? <Text style={styles.chevron}>›</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {children ? (
              <ScrollView
                bounces={false}
                showsVerticalScrollIndicator={false}
                style={[styles.rightColumn, { width: rightWidth, maxHeight }]}
                contentContainerStyle={styles.content}>
                {children.map(child => (
                  <Pressable
                    key={child.key}
                    onPress={() => select(child.onPress)}
                    style={({ pressed }) => [
                      styles.item,
                      { width: rightWidth },
                      pressed && styles.itemPressed,
                    ]}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.label,
                        styles.labelGrow,
                        child.active && styles.labelActive,
                      ]}>
                      {child.label}
                    </Text>
                    {child.active ? <Text style={styles.check}>✓</Text> : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  card: {
    position: 'absolute',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(148,163,184,0.45)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  columns: {
    flexDirection: 'row',
  },
  rightColumn: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: 'rgba(148,163,184,0.35)',
  },
  content: {
    paddingVertical: spacing.xs,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  itemExpanded: {
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  itemPressed: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  label: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  labelGrow: {
    flex: 1,
  },
  labelActive: {
    color: colors.accent,
  },
  check: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  chevron: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
});
