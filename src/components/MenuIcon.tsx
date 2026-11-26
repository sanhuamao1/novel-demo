import Svg, { Line } from 'react-native-svg';
import { colors } from '../theme/tokens';

type Props = {
  color?: string;
  size?: number;
  strokeWidth?: number;
};

/** Hamburger menu icon for the chapter editor header. */
export function MenuIcon({ color = colors.textMuted, size = 22, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1="4" y1="7" x2="20" y2="7" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Line x1="4" y1="12" x2="20" y2="12" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Line x1="4" y1="17" x2="20" y2="17" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}
