import Svg, { Circle, Line } from 'react-native-svg';
import { colors } from '../theme/tokens';

type Props = {
  color?: string;
  size?: number;
  strokeWidth?: number;
};

/** Magnifier icon for the header search toggle (line style, no emoji). */
export function SearchIcon({ color = colors.textMuted, size = 22, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle
        cx="10.5"
        cy="10.5"
        r="6.5"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Line
        x1="15.5"
        y1="15.5"
        x2="21"
        y2="21"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
}
