import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppTheme,
  darkTheme,
  lightTheme,
  ResolvedTheme,
  ThemeColors,
  ThemeMode,
} from '../constants/theme';
import { clearDominantColorCache } from '../utils/color';
import { setHapticsEnabled } from '../utils/haptics';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  getSettingsStorageKey,
  parseAndMergeSettings,
  resolveThemeMode,
  serializeSettings,
} from '../utils/settings';
import { clearSignedMediaCache } from '../utils/signedMedia';
import { useAuth } from './AuthContext';

interface SettingsContextValue {
  settings: AppSettings;
  settingsLoaded: boolean;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetSettings: () => void;
  clearAppCaches: () => Promise<{ clearedKeys: number }>;
  resolvedTheme: ResolvedTheme;
  theme: AppTheme;
  colors: ThemeColors;
  isDark: boolean;
}

const SettingsContext = createContext<SettingsContextValue | undefined>(
  undefined
);

const CACHE_KEY_PREFIXES = [
  'music_cache_songs',
  'music_cache_favorites:',
  'music_cache_playlists:',
  'music_cache_playlist_songs:',
  'music_daily_mix_nonce:',
];

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const systemScheme = useColorScheme();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const storageKey = getSettingsStorageKey(user?.id);

  // Load user-scoped settings from AsyncStorage
  useEffect(() => {
    let cancelled = false;
    setSettingsLoaded(false);

    void AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (cancelled) return;
        setSettings(parseAndMergeSettings(raw));
        setSettingsLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setSettings(DEFAULT_SETTINGS);
        setSettingsLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  // Apply haptics preference immediately to centralized haptics helper
  useEffect(() => {
    setHapticsEnabled(settings.hapticsEnabled);
  }, [settings.hapticsEnabled]);

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = parseAndMergeSettings({ ...prev, ...patch });
        void AsyncStorage.setItem(storageKey, serializeSettings(next)).catch(
          () => {}
        );
        return next;
      });
    },
    [storageKey]
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    void AsyncStorage.setItem(
      storageKey,
      serializeSettings(DEFAULT_SETTINGS)
    ).catch(() => {});
  }, [storageKey]);

  /**
   * Clears in-memory signed URL cache, dominant color cache, and non-essential
   * AsyncStorage metadata caches (songs, playlists, favorites, daily mix nonce).
   * Explicitly preserves offline downloads, saved accounts, auth session, and settings.
   */
  const clearAppCaches = useCallback(async (): Promise<{
    clearedKeys: number;
  }> => {
    clearSignedMediaCache();
    clearDominantColorCache();

    let clearedKeys = 0;
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const cacheKeys = allKeys.filter((key) =>
        CACHE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
      );
      if (cacheKeys.length > 0) {
        await AsyncStorage.multiRemove(cacheKeys);
        clearedKeys = cacheKeys.length;
      }
    } catch {
      // Ignore storage errors
    }

    return { clearedKeys };
  }, []);

  const resolvedTheme = resolveThemeMode(settings.themeMode, systemScheme);
  const activeTheme = resolvedTheme === 'light' ? lightTheme : darkTheme;

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      settingsLoaded,
      updateSettings,
      resetSettings,
      clearAppCaches,
      resolvedTheme,
      theme: activeTheme,
      colors: activeTheme.colors,
      isDark: activeTheme.isDark,
    }),
    [
      settings,
      settingsLoaded,
      updateSettings,
      resetSettings,
      clearAppCaches,
      resolvedTheme,
      activeTheme,
    ]
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return ctx;
}

export function useAppTheme(): {
  theme: AppTheme;
  colors: ThemeColors;
  isDark: boolean;
  resolvedTheme: ResolvedTheme;
  themeMode: ThemeMode;
} {
  const { theme, colors, isDark, resolvedTheme, settings } = useSettings();
  return {
    theme,
    colors,
    isDark,
    resolvedTheme,
    themeMode: settings.themeMode,
  };
}
