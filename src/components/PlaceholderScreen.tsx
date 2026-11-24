import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors, fontSize, spacing } from '../theme/tokens';

type Props = {
  title?: string;
  subtitle?: string;
  style?: ViewStyle;
  children?: React.ReactNode;
};

/**
 * Simple placeholder screen used by the M0 skeleton tabs.
 */
export function PlaceholderScreen({ title, subtitle, style, children }: Props) {
  return (
    <View style={[styles.container, style]}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
    marginTop: spacing.sm,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
});
