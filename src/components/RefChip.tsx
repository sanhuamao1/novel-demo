import { StyleSheet, Text } from 'react-native';
import { colors, fontSize } from '../theme/tokens';

type Props = {
  name: string;
  invalid?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
};

export function RefChip({ name, invalid, onPress, onRemove }: Props) {
  return (
    <Text style={[styles.chip, invalid ? styles.invalidChip : styles.validChip]}>
      <Text
        suppressHighlighting
        onPress={invalid ? undefined : onPress}
        style={invalid ? styles.invalidText : styles.validText}>
        {invalid ? '无效引用' : name}
      </Text>
      {!invalid && onRemove ? (
        <Text suppressHighlighting onPress={onRemove} style={styles.remove}>
          {' ✕'}
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: 11,
    paddingHorizontal: 9,
    paddingVertical: 3,
    lineHeight: 20,
    overflow: 'hidden',
    includeFontPadding: false,
    fontSize: fontSize.sm,
  },
  validChip: {
    backgroundColor: 'rgba(56,189,248,0.18)',
  },
  invalidChip: {
    backgroundColor: 'rgba(148,163,184,0.2)',
  },
  validText: {
    color: colors.accent,
    fontWeight: '700',
  },
  invalidText: {
    color: colors.textMuted,
  },
  remove: {
    color: colors.accentPressed,
    fontWeight: '700',
  },
});
