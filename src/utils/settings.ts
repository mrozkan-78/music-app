import type { ResolvedTheme, ThemeMode } from '../constants/theme';

export const SETTINGS_VERSION = 1;

export const SLEEP_TIMER_PRESETS = [5, 10, 15, 30, 45, 60] as const;
export type SleepTimerPreset = (typeof SLEEP_TIMER_PRESETS)[number];

export interface AppSettings {
  version: number;
  themeMode: ThemeMode;
  hapticsEnabled: boolean;
  continueWithRadio: boolean;
  defaultSleepTimerMinutes: SleepTimerPreset;
  wifiOnlyDownloads: boolean;
  recordListeningHistory: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  version: SETTINGS_VERSION,
  themeMode: 'dark',
  hapticsEnabled: true,
  continueWithRadio: true,
  defaultSleepTimerMinutes: 30,
  wifiOnlyDownloads: false,
  recordListeningHistory: true,
};

const VALID_THEME_MODES = new Set<ThemeMode>(['dark', 'light', 'system']);
const VALID_SLEEP_PRESETS = new Set<number>(SLEEP_TIMER_PRESETS);

export function getSettingsStorageKey(userId?: string | null): string {
  const safe = userId ? userId.replace(/[^a-zA-Z0-9._-]/g, '_') : 'guest';
  return `music_settings_v1:${safe}`;
}

export function resolveThemeMode(
  mode: ThemeMode,
  systemScheme: 'light' | 'dark' | null | undefined
): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return systemScheme === 'light' ? 'light' : 'dark';
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Safely parses and merges raw/partial/legacy settings data with `DEFAULT_SETTINGS`.
 * Always returns a complete, valid `AppSettings` object.
 */
export function parseAndMergeSettings(raw: unknown): AppSettings {
  let obj: Record<string, unknown> | null = null;

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  if (!obj) {
    return { ...DEFAULT_SETTINGS };
  }

  // Backward-compatible legacy alias: `theme` -> `themeMode`
  const rawTheme = obj.themeMode ?? obj.theme;
  const themeMode: ThemeMode =
    typeof rawTheme === 'string' && VALID_THEME_MODES.has(rawTheme as ThemeMode)
      ? (rawTheme as ThemeMode)
      : DEFAULT_SETTINGS.themeMode;

  const rawSleep = obj.defaultSleepTimerMinutes;
  const defaultSleepTimerMinutes: SleepTimerPreset =
    typeof rawSleep === 'number' && VALID_SLEEP_PRESETS.has(rawSleep)
      ? (rawSleep as SleepTimerPreset)
      : DEFAULT_SETTINGS.defaultSleepTimerMinutes;

  return {
    version: SETTINGS_VERSION,
    themeMode,
    hapticsEnabled: asBoolean(obj.hapticsEnabled, DEFAULT_SETTINGS.hapticsEnabled),
    continueWithRadio: asBoolean(
      obj.continueWithRadio,
      DEFAULT_SETTINGS.continueWithRadio
    ),
    defaultSleepTimerMinutes,
    wifiOnlyDownloads: asBoolean(
      obj.wifiOnlyDownloads,
      DEFAULT_SETTINGS.wifiOnlyDownloads
    ),
    recordListeningHistory: asBoolean(
      obj.recordListeningHistory,
      DEFAULT_SETTINGS.recordListeningHistory
    ),
  };
}

export function serializeSettings(settings: AppSettings): string {
  return JSON.stringify(parseAndMergeSettings(settings));
}
