import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme/tokens';

type Props = {
  children: React.ReactNode;
  /** Apply the top safe-area inset (use for screens without a nav header). */
  withTopInset?: boolean;
  /** Apply the bottom safe-area inset. */
  withBottomInset?: boolean;
  style?: ViewStyle;
};

/** Full-height screen container on the app background. */
export function Screen({ children, withTopInset = true, withBottomInset, style }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.container,
        withTopInset && { paddingTop: insets.top },
        withBottomInset && { paddingBottom: insets.bottom },
        style,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.lg,
  },
});
