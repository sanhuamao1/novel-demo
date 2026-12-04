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

/** Counter-clockwise arrow — "恢复默认" (line style, no emoji). */
export function ResetIcon({ color = colors.textMuted, size = 22, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...BASE} d="M4 4v5h5" stroke={color} strokeWidth={strokeWidth} />
      <Path
        {...BASE}
        d="M4.5 9a8 8 0 1 1-1 5"
        stroke={color}
        strokeWidth={strokeWidth}
      />
    </Svg>
  );
}
