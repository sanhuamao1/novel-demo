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

/** Clock + counter-clockwise loop — "会话历史" (line style, no emoji). */
export function HistoryIcon({ color = colors.textMuted, size = 22, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M3.05 11a9 9 0 1 1 .5 4"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path {...BASE} d="M3 4v4h4" stroke={color} strokeWidth={strokeWidth} />
      <Path {...BASE} d="M12 8v4l3 2" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}
