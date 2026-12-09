import Svg, { Circle, Line, Path } from 'react-native-svg';
import { colors } from '../theme/tokens';

type IconProps = {
  color: string;
  size?: number;
  focused?: boolean;
};

const BASE = {
  fill: 'none',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Active tabs get a faint tinted fill so the state reads even without color. */
function fillFor(focused?: boolean) {
  return focused ? 0.16 : 0;
}

export function ChaptersIcon({ color, size = 24, focused }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"
        stroke={color}
        fill={color}
        fillOpacity={fillFor(focused)}
      />
      <Path
        {...BASE}
        d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"
        stroke={color}
        fill={color}
        fillOpacity={fillFor(focused)}
      />
    </Svg>
  );
}

export function LoreIcon({ color, size = 24, focused }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"
        stroke={color}
        fill={color}
        fillOpacity={fillFor(focused)}
      />
      <Path {...BASE} d="M2 12.18l8.58 3.91a2 2 0 0 0 1.66 0L22 12.18" stroke={color} />
      <Path {...BASE} d="M2 17.18l8.58 3.91a2 2 0 0 0 1.66 0L22 17.18" stroke={color} />
    </Svg>
  );
}

export function OutlineIcon({ color, size = 24, focused }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line {...BASE} x1="9" y1="6" x2="21" y2="6" stroke={color} />
      <Line {...BASE} x1="9" y1="12" x2="21" y2="12" stroke={color} />
      <Line {...BASE} x1="9" y1="18" x2="21" y2="18" stroke={color} />
      <Circle {...BASE} cx="4" cy="6" r="1.3" stroke={color} fill={color} fillOpacity={focused ? 1 : 0.7} />
      <Circle
        {...BASE}
        cx="4"
        cy="12"
        r="1.3"
        stroke={color}
        fill={color}
        fillOpacity={focused ? 1 : 0.7}
      />
      <Circle
        {...BASE}
        cx="4"
        cy="18"
        r="1.3"
        stroke={color}
        fill={color}
        fillOpacity={focused ? 1 : 0.7}
      />
    </Svg>
  );
}

/** 叙事 (narrative): a winding line threading through nodes. */
export function NarrativeIcon({ color, size = 24, focused }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...BASE} d="M4 19c5 0 5-7 10-7s6-5 6-7" stroke={color} />
      <Circle
        {...BASE}
        cx="4"
        cy="19"
        r="1.6"
        stroke={color}
        fill={color}
        fillOpacity={focused ? 1 : 0.7}
      />
      <Circle
        {...BASE}
        cx="20"
        cy="5"
        r="1.6"
        stroke={color}
        fill={color}
        fillOpacity={focused ? 1 : 0.7}
      />
    </Svg>
  );
}

/** 事件 (events): a milestone / lightning mark. */
export function EventIcon({ color, size = 24, focused }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M13 2 4 14h6l-1 8 9-12h-6z"
        stroke={color}
        fill={color}
        fillOpacity={fillFor(focused)}
      />
    </Svg>
  );
}

export function AiIcon({ color, size = 24, focused }: IconProps) {  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M12 3l1.9 5.8a2 2 0 0 0 1.29 1.29L21 12l-5.8 1.9a2 2 0 0 0-1.29 1.29L12 21l-1.9-5.8a2 2 0 0 0-1.29-1.29L3 12l5.8-1.9A2 2 0 0 0 10.1 8.8z"
        stroke={color}
        fill={color}
        fillOpacity={fillFor(focused)}
      />
      <Path {...BASE} d="M19 3v3M17.5 4.5h3" stroke={color} />
    </Svg>
  );
}

/** 导向 (guided stages): a folded map, matching the staged "route" concept. */
export function GuideIcon({ color, size = 24, focused }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M9 3L3 5v15l6-2 6 2 6-2V3l-6 2z"
        stroke={color}
        fill={color}
        fillOpacity={fillFor(focused)}
      />
      <Path {...BASE} d="M9 3v15M15 5v15" stroke={color} />
    </Svg>
  );
}

export function SettingsIcon({ color, size = 24, focused }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        {...BASE}
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        stroke={color}
        fill={color}
        fillOpacity={fillFor(focused)}
      />
      <Circle {...BASE} cx="12" cy="12" r="3" stroke={color} fill={colors.surface} />
    </Svg>
  );
}
