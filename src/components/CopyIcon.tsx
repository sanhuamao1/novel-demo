import Svg, { Path, Rect } from 'react-native-svg';

type Props = { color: string; size?: number };

const BASE = {
  fill: 'none',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function CopyIcon({ color, size = 16 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect {...BASE} x="9" y="9" width="11" height="11" rx="2" stroke={color} />
      <Path {...BASE} d="M5 15V6a2 2 0 0 1 2-2h9" stroke={color} />
    </Svg>
  );
}

export function CheckIcon({ color, size = 16 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...BASE} d="M5 12.5l4.5 4.5L19 7" stroke={color} />
    </Svg>
  );
}

/** Disclosure chevron: points down when open, right when collapsed. */
export function ChevronIcon({ color, size = 18, open }: Props & { open: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d={open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'}
        stroke={color}
      />
    </Svg>
  );
}
