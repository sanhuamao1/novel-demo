import Svg, { Circle, Line, Path } from 'react-native-svg';
import { colors } from '../theme/tokens';

type Props = {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

const BASE = {
  fill: 'none',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/**
 * Single-colour line icons for lore categories (no emoji). `name` is the icon
 * key stored in `lore_categories.icon` (see `DEFAULT_CATEGORY_ICONS`).
 */
export function CategoryIcon({ name, size = 24, color = colors.text, strokeWidth = 1.75 }: Props) {
  const base = { ...BASE, strokeWidth };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {renderIcon(name, color, base)}
    </Svg>
  );
}

type LineBase = typeof BASE & { strokeWidth: number };

function renderIcon(name: string, color: string, base: LineBase) {
  const p = { ...base, stroke: color };
  switch (name) {
    case 'book':
      return (
        <>
          <Path {...p} d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <Path {...p} d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </>
      );
    case 'user':
      return (
        <>
          <Circle {...p} cx="12" cy="8" r="4" />
          <Path {...p} d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
        </>
      );
    case 'users':
      return (
        <>
          <Circle {...p} cx="9" cy="8" r="3.5" />
          <Path {...p} d="M2.5 20a6.5 6.5 0 0 1 13 0" />
          <Circle {...p} cx="17.5" cy="8" r="3" />
          <Path {...p} d="M16.5 13.5A5.5 5.5 0 0 1 22 19" />
        </>
      );
    case 'sword':
      return (
        <>
          <Path {...p} d="M18 3l3 3-9 9-3-3z" />
          <Line {...p} x1="5" y1="15" x2="9" y2="19" />
          <Line {...p} x1="7" y1="17" x2="3" y2="21" />
        </>
      );
    case 'shield':
      return <Path {...p} d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z" />;
    case 'landmark':
      return (
        <>
          <Path {...p} d="M12 3l9 7H3z" />
          <Line {...p} x1="5" y1="10" x2="5" y2="20" />
          <Line {...p} x1="9.5" y1="10" x2="9.5" y2="20" />
          <Line {...p} x1="14.5" y1="10" x2="14.5" y2="20" />
          <Line {...p} x1="19" y1="10" x2="19" y2="20" />
          <Line {...p} x1="3" y1="20" x2="21" y2="20" />
        </>
      );
    case 'map':
      return (
        <>
          <Path {...p} d="M9 4 3 6v15l6-2 6 2 6-2V4l-6 2z" />
          <Line {...p} x1="9" y1="4" x2="9" y2="19" />
          <Line {...p} x1="15" y1="6" x2="15" y2="21" />
        </>
      );
    case 'globe':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="9" />
          <Line {...p} x1="3" y1="12" x2="21" y2="12" />
          <Path {...p} d="M12 3c2.5 3.5 2.5 14 0 18" />
          <Path {...p} d="M12 3c-2.5 3.5-2.5 14 0 18" />
        </>
      );
    case 'tree':
      return (
        <>
          <Path {...p} d="M12 3l4 6h-2.5l3 5h-9l3-5H8z" />
          <Line {...p} x1="12" y1="14" x2="12" y2="21" />
        </>
      );
    case 'flame':
      return (
        <Path
          {...p}
          d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2.5 1.5-4 3-5-.3 2 .7 3 2 3-.5-2.5-.8-4.5 0-7z"
        />
      );
    case 'zap':
      return <Path {...p} d="M13 2 4 14h6l-1 8 9-12h-6z" />;
    case 'gem':
      return (
        <>
          <Path {...p} d="M12 3l7 6-7 12-7-12z" />
          <Line {...p} x1="5" y1="9" x2="19" y2="9" />
        </>
      );
    case 'star':
      return (
        <Path
          {...p}
          d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.4 6-5.5-3.2-5.5 3.2 1.4-6L3.3 9.2l6.1-.6z"
        />
      );
    case 'moon':
      return <Path {...p} d="M20.5 13.5A8.5 8.5 0 1 1 10.5 3a6.5 6.5 0 0 0 10 10.5z" />;
    case 'key':
      return (
        <>
          <Circle {...p} cx="8" cy="8" r="4" />
          <Path {...p} d="M11 11l9 9" />
          <Path {...p} d="M16 16l2-2" />
          <Path {...p} d="M19 19l-2 2" />
        </>
      );
    case 'list':
      return (
        <>
          <Line {...p} x1="8" y1="6" x2="21" y2="6" />
          <Line {...p} x1="8" y1="12" x2="21" y2="12" />
          <Line {...p} x1="8" y1="18" x2="21" y2="18" />
          <Circle {...p} cx="4" cy="6" r="1.2" />
          <Circle {...p} cx="4" cy="12" r="1.2" />
          <Circle {...p} cx="4" cy="18" r="1.2" />
        </>
      );
    case 'file':
    default:
      return (
        <>
          <Path {...p} d="M7 3h7l4 4v14H7z" />
          <Path {...p} d="M14 3v4h4" />
          <Line {...p} x1="10" y1="13" x2="16" y2="13" />
          <Line {...p} x1="10" y1="17" x2="16" y2="17" />
        </>
      );
  }
}
