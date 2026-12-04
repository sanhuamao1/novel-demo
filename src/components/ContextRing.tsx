import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors } from '../theme/tokens';

type Props = {
  /** 0–1 fraction of the context window used (values outside are clamped). */
  ratio: number;
  size?: number;
  strokeWidth?: number;
};

function arcColor(ratio: number): string {
  if (ratio >= 0.9) {
    return colors.danger;
  }
  if (ratio >= 0.7) {
    return colors.warning;
  }
  return colors.accent;
}

/**
 * Small circular gauge for how much of the model's context window the current
 * conversation occupies. Fills clockwise from the top.
 */
export function ContextRing({ ratio, size = 22, strokeWidth = 2.5 }: Props) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * clamped;
  const center = size / 2;

  return (
    <View
      style={{ width: size, height: size }}
      accessibilityRole="progressbar"
      accessibilityLabel={`上下文已用 ${Math.round(clamped * 100)}%`}>
      <Svg width={size} height={size}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={colors.surfaceAlt}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {clamped > 0 ? (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={arcColor(clamped)}
            strokeWidth={strokeWidth}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
            transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
      </Svg>
    </View>
  );
}
