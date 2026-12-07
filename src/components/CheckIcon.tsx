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

/** Check mark — marks an adopted card (line style, no emoji). */
export function CheckIcon({ color = colors.accent, size = 16, strokeWidth = 2 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...BASE} d="M4 12.5l5 5L20 6.5" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}
