import Svg, { Path } from 'react-native-svg';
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

/** Disk/save icon — "保存并返回" (line style, no emoji). */
export function SaveIcon({ color = colors.text, size = 20, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path {...BASE} d="M8 4v4h7V4" stroke={color} strokeWidth={strokeWidth} />
      <Path {...BASE} d="M8 20v-6h8v6" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}
