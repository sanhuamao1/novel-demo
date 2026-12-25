import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

export type AiAction = { key: string; label: string; onPress: () => void; active?: boolean };

type Props = {
  actions: AiAction[];
  leading?: ReactNode;
  /** Pinned to the right edge of the row (e.g. the mention drawer entry). */
  trailing?: ReactNode;
};

/**
 * Fixed action row pinned just below the chapter editor header. Hosts the
 * AI-related entry points (menu scenes such as 「润色」 plus the built-in
 * 「摘要」 panel toggle) and is meant to grow as more AI features are added.
 * Horizontally scrollable so a growing set of actions never overflows.
 */
export function EditorAiBar({ actions, leading, trailing }: Props) {
  return (
    <View style={styles.bar}>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        style={styles.scroll}
        contentContainerStyle={styles.content}>
        {actions.map(action => (
          <Pressable
            key={action.key}
            onPress={action.onPress}
            style={({ pressed }) => [
              styles.action,
              action.active && styles.actionActive,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.label}>{action.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  scroll: {
    flex: 1,
  },
  leading: {
    paddingLeft: spacing.lg,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  trailing: {
    paddingRight: spacing.lg,
  },
  action: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(56,189,248,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  actionActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.3)',
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
});
