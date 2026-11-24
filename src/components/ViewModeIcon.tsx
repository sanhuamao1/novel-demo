import Svg, { Circle, Line, Rect } from 'react-native-svg';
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

/** Card-list icon (a card with a header line). */
export function CardsIcon({ color = colors.text, size = 20, strokeWidth = 1.8 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect
        {...BASE}
        x="3"
        y="4"
        width="18"
        height="16"
        rx="2"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Line {...BASE} x1="3" y1="9" x2="21" y2="9" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

/** Relation graph icon (three linked nodes). */
export function RelationIcon({ color = colors.text, size = 20, strokeWidth = 1.8 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle {...BASE} cx="5.5" cy="6" r="2.5" stroke={color} strokeWidth={strokeWidth} />
      <Circle {...BASE} cx="18.5" cy="6" r="2.5" stroke={color} strokeWidth={strokeWidth} />
      <Circle {...BASE} cx="12" cy="19" r="2.5" stroke={color} strokeWidth={strokeWidth} />
      <Line {...BASE} x1="8" y1="6" x2="16" y2="6" stroke={color} strokeWidth={strokeWidth} />
      <Line {...BASE} x1="6.5" y1="8.2" x2="10.5" y2="16.8" stroke={color} strokeWidth={strokeWidth} />
      <Line {...BASE} x1="17.5" y1="8.2" x2="13.5" y2="16.8" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}
