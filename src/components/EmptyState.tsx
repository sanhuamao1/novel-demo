import { StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, spacing } from '../theme/tokens';

type Props = {
  title: string;
  /** Preferred single-line hint; falls back to `title` when omitted. */
  body?: string;
};

/**
 * Minimal empty state: just one muted, centered line. Action buttons are
 * intentionally omitted — screens already expose their primary action
 * elsewhere (e.g. the header ＋ button).
 */
export function EmptyState({ title, body }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>{body ?? title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  text: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    textAlign: 'center',
  },
});
