import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { ChevronIcon } from './CopyIcon';

export function PropertyGroup({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

type Props = {
  label: string;
  value?: string;
  placeholder?: string;
  onPress?: () => void;
  multiline?: boolean;
};

export function PropertyRow({ label, value, placeholder = '未设置', onPress, multiline }: Props) {
  const longText = multiline && !!value;
  const content = <>
    <Text style={styles.label}>{label}</Text>
    <Text numberOfLines={longText ? 3 : 1} style={[styles.value, longText && styles.multiline, !value && styles.empty]}>
      {longText ? value : value?.replace(/\s*\n\s*/g, ' ') || placeholder}
    </Text>
    {onPress && <ChevronIcon size={16} color={colors.textMuted} open={false} />}
  </>;
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityValue={{ text: value || placeholder }}
      onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: {
    borderRadius: radius.md, overflow: 'hidden',
    backgroundColor: colors.border, gap: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', minHeight: 46,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    gap: spacing.sm, backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.surfaceAlt },
  label: { color: colors.text, fontSize: fontSize.sm, fontWeight: '600' },
  value: { flex: 1, textAlign: 'right', color: colors.text, fontSize: fontSize.sm },
  multiline: { flex: 0, flexShrink: 1, marginLeft: 'auto', paddingLeft: spacing.md, textAlign: 'left', lineHeight: 21 },
  empty: { color: colors.textMuted },
});
