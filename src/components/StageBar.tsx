import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type StageBarItem = {
  key: string;
  label: string;
  done: boolean;
  enabled: boolean;
};

type Props = {
  items: StageBarItem[];
  /** The currently selected item's key (highlighted). */
  activeKey: string;
  /** Tapping an enabled item selects it. */
  onSelect?: (key: string) => void;
};

/**
 * A horizontal view selector for the AI tab: 对话 + the 导向 stages. Done stages
 * show ✓; disabled (not-yet-wired) stages are greyed and not tappable.
 */
export function StageBar({ items, activeKey, onSelect }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.bar}>
      {items.map((item, index) => {
        const isActive = item.key === activeKey;
        const locked = !item.enabled;
        const pressable = !!onSelect && !locked;
        return (
          <View key={item.key} style={styles.segment}>
            <Pressable
              disabled={!pressable}
              onPress={() => onSelect?.(item.key)}
              style={[
                styles.chip,
                item.done && styles.chipDone,
                isActive && styles.chipActive,
                locked && styles.chipLocked,
              ]}>
              <Text
                style={[
                  styles.num,
                  item.done && styles.numDone,
                  isActive && styles.numActive,
                  locked && styles.numLocked,
                ]}>
                {item.done ? '✓' : index + 1}
              </Text>
              <Text
                style={[
                  styles.label,
                  item.done && styles.labelDone,
                  isActive && styles.labelActive,
                  locked && styles.labelLocked,
                ]}
                numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
            {index < items.length - 1 ? (
              <View style={[styles.link, item.done && styles.linkDone]} />
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  chipDone: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  chipActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.22)',
  },
  chipCurrent: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  chipLocked: {
    backgroundColor: colors.surfaceAlt,
  },
  num: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  numDone: {
    color: colors.accent,
  },
  numActive: {
    color: colors.accent,
  },
  numLocked: {
    color: colors.textMuted,
    opacity: 0.6,
  },
  label: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  labelDone: {
    color: colors.textMuted,
  },
  labelActive: {
    color: colors.accent,
  },
  labelLocked: {
    color: colors.textMuted,
    opacity: 0.6,
  },
  link: {
    width: 12,
    height: 1,
    backgroundColor: colors.border,
  },
  linkDone: {
    backgroundColor: colors.accent,
  },
});
