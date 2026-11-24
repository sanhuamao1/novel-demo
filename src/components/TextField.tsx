import { StyleSheet, TextInput, type TextInputProps } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = TextInputProps & {
  multilineHeight?: number;
};

export function TextField({ style, multiline, multilineHeight, ...rest }: Props) {
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      selectionColor={colors.accent}
      multiline={multiline}
      style={[
        styles.input,
        multiline && styles.multiline,
        multilineHeight ? { minHeight: multilineHeight } : null,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: colors.surface,
  },
  multiline: {
    textAlignVertical: 'top',
  },
});
