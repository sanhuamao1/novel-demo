import { Platform } from 'react-native';

export const colors = {
  bg: '#0f172a',
  surface: '#1e293b',
  surfaceAlt: '#334155',
  border: '#334155',
  text: '#f8fafc',
  textMuted: '#94a3b8',
  accent: '#38bdf8',
  accentPressed: '#0ea5e9',
  success: '#34d399',
  warning: '#fbbf24',
  danger: '#f87171',
  onAccent: '#0f172a',
  /** Dimmed backdrop behind modals / sheets. */
  overlay: 'rgba(0,0,0,0.55)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
} as const;

export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 22,
} as const;

/**
 * Serif (Song) family for long-form reading/preview text. Android resolves the
 * generic `serif` to Noto Serif CJK; iOS prefers Songti when available.
 */
export const fonts = {
  serif: Platform.select({ ios: 'Songti SC', default: 'serif' }) as string,
} as const;
