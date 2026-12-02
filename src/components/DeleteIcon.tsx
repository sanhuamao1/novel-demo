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

/** Trash-can icon for destructive actions (line style, no emoji). */
export function DeleteIcon({ color = colors.danger, size = 22, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line {...BASE} x1="4" y1="7" x2="20" y2="7" stroke={color} strokeWidth={strokeWidth} />
      <Path {...BASE} d="M9 7V5h6v2" stroke={color} strokeWidth={strokeWidth} />
      <Path {...BASE} d="M6 7l1 13h10l1-13" stroke={color} strokeWidth={strokeWidth} />
      <Line {...BASE} x1="10" y1="11" x2="10" y2="16" stroke={color} strokeWidth={strokeWidth} />
      <Line {...BASE} x1="14" y1="11" x2="14" y2="16" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}
