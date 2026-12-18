import { StyleSheet, Text } from 'react-native';
import { colors, fontSize } from '../theme/tokens';

type Props = {
  name: string;
  onPress?: () => void;
  onRemove?: () => void;
};

/** A body mention rendered as a clickable chip. */
export function RefChip({ name, onPress, onRemove }: Props) {
  return (
    <Text style={[styles.chip, styles.validChip]}>
      <Text
        suppressHighlighting
        onPress={onPress}
        style={styles.validText}>
        {`\u00a0${name}\u00a0`}
      </Text>
      {onRemove ? (
        <Text suppressHighlighting onPress={onRemove} style={styles.remove}>
          {'✕\u00a0'}
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: 12,
    overflow: 'hidden',
    fontSize: fontSize.sm,
  },
  validChip: {
    backgroundColor: 'rgba(56,189,248,0.18)',
  },
  validText: {
    color: colors.accent,
    fontWeight: '700',
  },
  remove: {
    color: colors.accentPressed,
    fontWeight: '700',
  },
});
