import { StyleSheet, TextInput, type TextInputProps } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = TextInputProps;

/** Inline header search input with a subtle border (used in list headers). */
export function SearchInput({ style, ...rest }: Props) {
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      selectionColor={colors.accent}
      numberOfLines={1}
      style={[styles.input, style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    height: 36,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 0,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: 'transparent',
  },
});
