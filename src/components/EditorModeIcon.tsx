import Svg, { Circle, Path } from 'react-native-svg';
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

/** Code brackets icon — "源码" edit mode (line style, no emoji). */
export function SourceIcon({ color = colors.text, size = 16, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...BASE} d="M8 8l-4 4 4 4" stroke={color} strokeWidth={strokeWidth} />
      <Path {...BASE} d="M16 8l4 4-4 4" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

/** Eye icon — "预览" read mode (line style, no emoji). */
export function PreviewIcon({ color = colors.text, size = 16, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Circle cx="12" cy="12" r="3" fill="none" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

/** Pencil icon — "编辑" (enter source edit mode). */
export function EditIcon({ color = colors.text, size = 16, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path {...BASE} d="M14 6l3 3" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

/** Sidebar/panel toggle icon — collapse or expand the card rail. */
export function SidebarIcon({ color = colors.text, size = 16, strokeWidth = 1.9 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        {...BASE}
        d="M9 4v16"
        stroke={color}
        strokeWidth={strokeWidth}
      />
    </Svg>
  );
}
