import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export type SettingIconName =
  | 'book'
  | 'scene'
  | 'template'
  | 'category'
  | 'ai'
  | 'version'
  | 'export'
  | 'import'
  | 'delete'
  | 'info'
  | 'test';

type Props = {
  name: SettingIconName;
  color: string;
  size?: number;
};

const BASE = {
  fill: 'none',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function SettingIcon({ name, color, size = 22 }: Props) {
  const p = { ...BASE, stroke: color };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {render(name, p)}
    </Svg>
  );
}

function render(name: SettingIconName, p: typeof BASE & { stroke: string }) {
  switch (name) {
    case 'book':
      return (
        <>
          <Path {...p} d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <Path {...p} d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </>
      );
    case 'scene':
      return <Path {...p} d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 4z" />;
    case 'template':
      return (
        <>
          <Path {...p} d="M7 3h7l4 4v14H7z" />
          <Path {...p} d="M14 3v4h4" />
          <Line {...p} x1="10" y1="13" x2="16" y2="13" />
          <Line {...p} x1="10" y1="17" x2="16" y2="17" />
        </>
      );
    case 'category':
      return (
        <>
          <Rect {...p} x="3" y="3" width="7" height="7" rx="1.5" />
          <Rect {...p} x="14" y="3" width="7" height="7" rx="1.5" />
          <Rect {...p} x="3" y="14" width="7" height="7" rx="1.5" />
          <Rect {...p} x="14" y="14" width="7" height="7" rx="1.5" />
        </>
      );
    case 'ai':
      return (
        <>
          <Rect {...p} x="6.5" y="6.5" width="11" height="11" rx="2.5" />
          <Rect {...p} x="10" y="10" width="4" height="4" rx="1" />
          <Line {...p} x1="9" y1="3.5" x2="9" y2="6.5" />
          <Line {...p} x1="15" y1="3.5" x2="15" y2="6.5" />
          <Line {...p} x1="9" y1="17.5" x2="9" y2="20.5" />
          <Line {...p} x1="15" y1="17.5" x2="15" y2="20.5" />
          <Line {...p} x1="3.5" y1="9" x2="6.5" y2="9" />
          <Line {...p} x1="3.5" y1="15" x2="6.5" y2="15" />
          <Line {...p} x1="17.5" y1="9" x2="20.5" y2="9" />
          <Line {...p} x1="17.5" y1="15" x2="20.5" y2="15" />
        </>
      );
    case 'version':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="9" />
          <Path {...p} d="M12 7v5l3 2" />
        </>
      );
    case 'export':
      return (
        <>
          <Path {...p} d="M12 15V3" />
          <Path {...p} d="M8 7l4-4 4 4" />
          <Path {...p} d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
        </>
      );
    case 'import':
      return (
        <>
          <Path {...p} d="M12 3v12" />
          <Path {...p} d="M8 11l4 4 4-4" />
          <Path {...p} d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
        </>
      );
    case 'delete':
      return (
        <>
          <Line {...p} x1="4" y1="7" x2="20" y2="7" />
          <Path {...p} d="M9 7V5h6v2" />
          <Path {...p} d="M6 7l1 13h10l1-13" />
          <Line {...p} x1="10" y1="11" x2="10" y2="16" />
          <Line {...p} x1="14" y1="11" x2="14" y2="16" />
        </>
      );
    case 'info':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="9" />
          <Line {...p} x1="12" y1="11" x2="12" y2="16" />
          <Circle cx="12" cy="8" r="1" fill={p.stroke} />
        </>
      );
    case 'test':
      return (
        <>
          <Path {...p} d="M9 2v6l-5.2 9a2 2 0 0 0 1.7 3h13a2 2 0 0 0 1.7-3L15 8V2" />
          <Line {...p} x1="8" y1="2" x2="16" y2="2" />
          <Line {...p} x1="7" y1="15" x2="17" y2="15" />
        </>
      );
  }
}
