import React, { useMemo } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme, useSettings } from '../context/SettingsContext';
import { formatDuration } from '../utils/format';
import { SLEEP_TIMER_PRESETS } from '../utils/settings';

interface SleepTimerModalProps {
  visible: boolean;
  onClose: () => void;
}

const MINUTE_OPTIONS = SLEEP_TIMER_PRESETS;

export function SleepTimerModal({ visible, onClose }: SleepTimerModalProps) {
  const { theme } = useAppTheme();
  const { settings } = useSettings();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    sleepTimerMode,
    sleepTimerRemainingSec,
    setSleepTimerMinutes,
    setSleepTimerEndOfTrack,
    cancelSleepTimer,
  } = usePlayer();

  const isActive = sleepTimerMode !== 'off';

  const handleSelectMinutes = (minutes: number) => {
    setSleepTimerMinutes(minutes);
    onClose();
  };

  const handleSelectEndOfTrack = () => {
    setSleepTimerEndOfTrack();
    onClose();
  };

  const handleCancel = () => {
    cancelSleepTimer();
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons
                name="moon-outline"
                size={20}
                color={theme.colors.accent}
              />
              <Text style={styles.title}>Uyku Zamanlayıcısı</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons
                name="close"
                size={22}
                color={theme.colors.textSecondary}
              />
            </Pressable>
          </View>

          {isActive ? (
            <View style={styles.activeBanner}>
              <View style={styles.activeInfo}>
                <Text style={styles.activeLabel}>Aktif zamanlayıcı</Text>
                <Text style={styles.activeValue}>
                  {sleepTimerMode === 'end_of_track'
                    ? 'Şarkı bitince duraklayacak'
                    : `Kalan süre: ${formatDuration(sleepTimerRemainingSec ?? 0)}`}
                </Text>
              </View>
              <Pressable
                onPress={handleCancel}
                style={({ pressed }) => [
                  styles.cancelPill,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.cancelPillText}>İptal Et</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.subtitle}>
              Süre dolduğunda ses son 10 saniyede yavaşça kısılıp duraklatılır.
            </Text>
          )}

          <View style={styles.optionsList}>
            {MINUTE_OPTIONS.map((minutes) => {
              const isDefault = minutes === settings.defaultSleepTimerMinutes;
              return (
                <Pressable
                  key={minutes}
                  onPress={() => handleSelectMinutes(minutes)}
                  style={({ pressed }) => [
                    styles.optionRow,
                    isDefault && styles.optionRowActive,
                    pressed && styles.optionRowPressed,
                  ]}
                >
                  <View style={styles.optionLeft}>
                    <Text
                      style={[
                        styles.optionText,
                        isDefault && styles.optionTextActive,
                      ]}
                    >
                      {minutes} dakika
                    </Text>
                    {isDefault ? (
                      <Text style={styles.defaultBadge}>Varsayılan</Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={17}
                    color={
                      isDefault ? theme.colors.accent : theme.colors.textMuted
                    }
                  />
                </Pressable>
              );
            })}

            <Pressable
              onPress={handleSelectEndOfTrack}
              style={({ pressed }) => [
                styles.optionRow,
                sleepTimerMode === 'end_of_track' && styles.optionRowActive,
                pressed && styles.optionRowPressed,
              ]}
            >
              <View style={styles.optionLeft}>
                <Ionicons
                  name="musical-note-outline"
                  size={17}
                  color={
                    sleepTimerMode === 'end_of_track'
                      ? theme.colors.accent
                      : theme.colors.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.optionText,
                    sleepTimerMode === 'end_of_track' && styles.optionTextActive,
                  ]}
                >
                  Şarkı bitince
                </Text>
              </View>
              {sleepTimerMode === 'end_of_track' ? (
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={theme.colors.accent}
                />
              ) : (
                <Ionicons
                  name="chevron-forward"
                  size={17}
                  color={theme.colors.textMuted}
                />
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  sheet: {
    backgroundColor: theme.colors.surfaceElevated,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    paddingBottom: 28,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  subtitle: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    lineHeight: 19,
  },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  activeInfo: {
    flex: 1,
  },
  activeLabel: {
    fontSize: 11,
    color: theme.colors.accent,
    fontWeight: '600',
  },
  activeValue: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  cancelPill: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
  },
  cancelPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FCA5A5',
  },
  optionsList: {
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  optionRowActive: {
    borderColor: 'rgba(34, 197, 94, 0.4)',
    backgroundColor: theme.colors.accentSoft,
  },
  optionRowPressed: {
    backgroundColor: theme.colors.surfacePressed,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  optionText: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.textPrimary,
  },
  optionTextActive: {
    color: theme.colors.accent,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.72,
  },
  defaultBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.full,
  },
});
}
