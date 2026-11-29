export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfacePressed: string;
  border: string;
  borderSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  danger: string;
  white: string;
}

export const darkColors: ThemeColors = {
  background: '#0A0A0C',
  surface: '#141418',
  surfaceElevated: '#1C1C22',
  surfacePressed: '#24242D',
  border: '#23232B',
  borderSubtle: '#1A1A20',
  textPrimary: '#F5F5F7',
  textSecondary: '#9A9AA3',
  textMuted: '#7C7C88',
  accent: '#22C55E',
  accentSoft: 'rgba(34, 197, 94, 0.14)',
  onAccent: '#0A0A0C',
  danger: '#EF4444',
  white: '#FFFFFF',
};

/**
 * Light theme palette verified for WCAG AA >= 4.5:1 text contrast on background & surfaces.
 */
export const lightColors: ThemeColors = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceElevated: '#EDEFF3',
  surfacePressed: '#E2E5EC',
  border: '#D5DAE2',
  borderSubtle: '#E5E8EE',
  textPrimary: '#111217',
  textSecondary: '#4B5563',
  textMuted: '#596270',
  accent: '#15803D',
  accentSoft: 'rgba(21, 128, 61, 0.12)',
  onAccent: '#FFFFFF',
  danger: '#DC2626',
  white: '#FFFFFF',
};

const sharedMetrics = {
  spacing: {
    xs: 4,
    sm: 8,
    md: 14,
    lg: 20,
    xl: 28,
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    full: 999,
  },
  typography: {
    title: 26,
    section: 18,
    body: 15,
    caption: 13,
    micro: 11,
  },
} as const;

export interface AppTheme {
  mode: ResolvedTheme;
  isDark: boolean;
  colors: ThemeColors;
  spacing: typeof sharedMetrics.spacing;
  radius: typeof sharedMetrics.radius;
  typography: typeof sharedMetrics.typography;
}

export const darkTheme: AppTheme = {
  mode: 'dark',
  isDark: true,
  colors: darkColors,
  ...sharedMetrics,
};

export const lightTheme: AppTheme = {
  mode: 'light',
  isDark: false,
  colors: lightColors,
  ...sharedMetrics,
};

/**
 * Static default theme reference (dark) kept for fallback / non-hook callers.
 * Components should prefer `useAppTheme()` so they react immediately to theme changes.
 */
export const theme: AppTheme = darkTheme;
