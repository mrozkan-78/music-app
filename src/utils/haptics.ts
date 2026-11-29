import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export type HapticKind =
  | 'light'
  | 'medium'
  | 'selection'
  | 'success'
  | 'warning';

let hapticsEnabled = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabled;
}

/**
 * Centralized haptic feedback helper.
 * All haptics in the app go through here so a future Settings toggle can disable them globally.
 */
export function triggerHaptic(kind: HapticKind = 'light'): void {
  if (!hapticsEnabled || Platform.OS === 'web') return;

  void (async () => {
    try {
      switch (kind) {
        case 'light':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          break;
        case 'medium':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          break;
        case 'selection':
          await Haptics.selectionAsync();
          break;
        case 'success':
          await Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          );
          break;
        case 'warning':
          await Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning
          );
          break;
      }
    } catch {
      // Ignore haptics errors on unsupported simulators/devices
    }
  })();
}
