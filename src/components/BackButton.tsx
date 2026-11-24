import { Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme/tokens';

type Props = {
  onPress: () => void;
  size?: number;
  color?: string;
  hitSlop?: number;
};

/** Chevron-left header back button (matches the bottom-tabs line-icon style). */
export function BackButton({ onPress, size = 26, color = colors.text, hitSlop = 12 }: Props) {
  return (
    <Pressable onPress={onPress} hitSlop={hitSlop} style={styles.button} accessibilityRole="button">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          d="M15 4l-8 8 8 8"
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
