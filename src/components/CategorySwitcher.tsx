import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CategoryRow } from '../db/types';
import { iconFor } from '../lib/categoryIcon';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';

type Props = {
  categories: CategoryRow[];
  activeId: string;
  counts: Record<string, number>;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (id: string) => void;
};

const COLUMNS = 4;

function ChevronDown({ color }: { color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Path
        d="M6 9l6 6 6-6"
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * Category switcher: an inline trigger (icon + name + chevron) that opens a
 * bottom-sheet grid of all categories. Reuses the settings-grid tile style so
 * switching reads like the home grid, and scales to any number of categories.
 */
export function CategorySwitcher({
  categories,
  activeId,
  counts,
  open,
  onOpen,
  onClose,
  onChange,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const active = categories.find(c => c.id === activeId);
  // Tiles sit inside sheet padding (lg each side) with (COLUMNS-1) md gaps.
  const tileSize = (width - spacing.lg * 2 - spacing.md * (COLUMNS - 1)) / COLUMNS;

  return (
    <>
      <Pressable
        onPress={onOpen}
        hitSlop={8}
        style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}>
        {active ? (
          <CategoryIcon name={iconFor(active)} size={20} color={colors.accent} />
        ) : null}
        <Text style={styles.triggerLabel} numberOfLines={1}>
          {active?.name ?? '分类'}
        </Text>
        <ChevronDown color={colors.textMuted} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable
            style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}
            onPress={() => {}}>
            <Text style={styles.title}>切换分类</Text>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.grid}
              bounces={false}>
              {categories.map(category => {
                const count = counts[category.id] ?? 0;
                const isActive = category.id === activeId;
                const showCount = category.view === 'card' && count > 0;
                return (
                  <Pressable
                    key={category.id}
                    onPress={() => {
                      onChange(category.id);
                      onClose();
                    }}
                    style={[
                      styles.tile,
                      { width: tileSize, height: tileSize },
                      isActive && styles.tileActive,
                    ]}>
                    <CategoryIcon
                      name={iconFor(category)}
                      size={24}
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
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  title: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  scroll: {
    maxHeight: 360,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  tile: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    gap: 2,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tileActive: {
    borderColor: colors.accent,
  },
  tileMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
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
