import Svg, { Line, Path } from 'react-native-svg';
import { colors } from '../theme/tokens';

type Props = {
  color?: string;
  size?: number;
  strokeWidth?: number;
};

const BASE = {
  fill: 'none',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Pushpin — marks a pinned session (line style, no emoji). */
export function PinIcon({ color = colors.accent, size = 14, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M14.5 3.5l6 6-3 1-3.5 3.5.5 4-2.5 2.5-3-3-3.5 3.5-1.5-1.5L8.5 15l-3-3L8 9.5l4 .5L15.5 6z"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Line {...BASE} x1="3" y1="21" x2="9" y2="15" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}
