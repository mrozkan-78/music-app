import assert from 'node:assert/strict';
import test from 'node:test';
import { darkColors, lightColors } from '../constants/theme.ts';
import { getContrastRatio } from './color.ts';
import {
  DEFAULT_SETTINGS,
  getSettingsStorageKey,
  parseAndMergeSettings,
  resolveThemeMode,
  serializeSettings,
} from './settings.ts';

test('parseAndMergeSettings returns defaults for null, undefined, or corrupt JSON', () => {
  assert.deepEqual(parseAndMergeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(parseAndMergeSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(parseAndMergeSettings('{bad json'), DEFAULT_SETTINGS);
  assert.deepEqual(parseAndMergeSettings([]), DEFAULT_SETTINGS);
});

test('parseAndMergeSettings merges partial objects, migrates legacy keys, and rejects invalid values', () => {
  const merged = parseAndMergeSettings({
    theme: 'light', // legacy key
    hapticsEnabled: false,
    defaultSleepTimerMinutes: 999, // invalid -> fallback to 30
    wifiOnlyDownloads: 'yes', // wrong type -> fallback to false
    recordListeningHistory: false,
    unknownExtraField: 123,
  });

  assert.equal(merged.themeMode, 'light');
  assert.equal(merged.hapticsEnabled, false);
  assert.equal(merged.defaultSleepTimerMinutes, 30);
  assert.equal(merged.wifiOnlyDownloads, false);
  assert.equal(merged.recordListeningHistory, false);
  assert.equal(merged.continueWithRadio, true);
  assert.equal('unknownExtraField' in merged, false);

  const roundTripped = parseAndMergeSettings(serializeSettings(merged));
  assert.deepEqual(roundTripped, merged);
});

test('resolveThemeMode resolves dark, light, and system modes accurately', () => {
  assert.equal(resolveThemeMode('dark', 'light'), 'dark');
  assert.equal(resolveThemeMode('light', 'dark'), 'light');
  assert.equal(resolveThemeMode('system', 'light'), 'light');
  assert.equal(resolveThemeMode('system', 'dark'), 'dark');
  assert.equal(resolveThemeMode('system', null), 'dark');
  assert.equal(getSettingsStorageKey('user-1'), 'music_settings_v1:user-1');
  assert.equal(getSettingsStorageKey(null), 'music_settings_v1:guest');
});

test('lightColors and darkColors meet WCAG AA >= 4.5 contrast for primary/secondary/muted/accent text', () => {
  // Light theme checks
  assert.ok(getContrastRatio(lightColors.textPrimary, lightColors.background) >= 4.5);
  assert.ok(getContrastRatio(lightColors.textSecondary, lightColors.background) >= 4.5);
  assert.ok(getContrastRatio(lightColors.textMuted, lightColors.background) >= 4.5);
  assert.ok(getContrastRatio(lightColors.textSecondary, lightColors.surface) >= 4.5);
  assert.ok(getContrastRatio(lightColors.accent, lightColors.surface) >= 4.5);
  assert.ok(getContrastRatio(lightColors.onAccent, lightColors.accent) >= 4.5);
  assert.ok(getContrastRatio(lightColors.danger, lightColors.surface) >= 4.5);

  // Dark theme checks
  assert.ok(getContrastRatio(darkColors.textPrimary, darkColors.background) >= 4.5);
  assert.ok(getContrastRatio(darkColors.textSecondary, darkColors.background) >= 4.5);
  assert.ok(getContrastRatio(darkColors.textMuted, darkColors.background) >= 4.5);
  assert.ok(getContrastRatio(darkColors.onAccent, darkColors.accent) >= 4.5);
});
