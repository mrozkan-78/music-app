import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useDownloads } from '../context/DownloadContext';
import { Song } from '../types/music';

interface DownloadButtonProps {
  song: Song;
  variant?: 'icon' | 'pill';
}

export function DownloadButton({
  song,
  variant = 'icon',
}: DownloadButtonProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    isOffline,
    activeDownloads,
    isDownloaded,
    downloadSong,
    cancelDownload,
    removeDownload,
  } = useDownloads();

  const downloaded = isDownloaded(song.id);
  const progress = activeDownloads[song.id];
  const isDownloading = progress !== undefined;

  const handlePress = () => {
    if (isDownloading) {
      cancelDownload(song.id);
      return;
    }
    if (downloaded) {
      void removeDownload(song.id);
      return;
    }
    if (isOffline) return;
    void downloadSong(song);
  };

  if (variant === 'pill') {
    return (
      <Pressable
        onPress={handlePress}
        disabled={!downloaded && !isDownloading && isOffline}
        style={({ pressed }) => [
          styles.pill,
          downloaded && styles.pillDownloaded,
          isDownloading && styles.pillDownloading,
          !downloaded && !isDownloading && isOffline && styles.disabled,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={
          isDownloading
            ? `İndirmeyi iptal et (%${progress})`
            : downloaded
              ? 'İndirilenlerden kaldır'
              : 'Çevrimdışı indir'
        }
      >
        <Ionicons
          name={
            isDownloading
              ? 'close-circle-outline'
              : downloaded
                ? 'checkmark-circle'
                : 'arrow-down-circle-outline'
          }
          size={15}
          color={
            downloaded || isDownloading
              ? theme.colors.accent
              : theme.colors.textSecondary
          }
        />
        <Text
          style={[
            styles.pillText,
            (downloaded || isDownloading) && styles.pillTextActive,
          ]}
        >
          {isDownloading
            ? `%${progress} · İptal`
            : downloaded
              ? 'İndirildi'
              : 'İndir'}
        </Text>
      </Pressable>
    );
  }

  if (isDownloading) {
    return (
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          cancelDownload(song.id);
        }}
        hitSlop={8}
        style={({ pressed }) => [styles.progressChip, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`İndirmeyi iptal et (%${progress})`}
      >
        <Text style={styles.progressText}>%{progress}</Text>
        <Ionicons name="close" size={12} color={theme.colors.accent} />
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={(e) => {
        e.stopPropagation();
        handlePress();
      }}
      disabled={!downloaded && isOffline}
      hitSlop={8}
      style={({ pressed }) => [
        styles.iconBtn,
        !downloaded && isOffline && styles.disabled,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        downloaded ? 'İndirilenlerden kaldır' : 'Çevrimdışı indir'
      }
    >
      <View>
        <Ionicons
          name={
            downloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'
          }
          size={19}
          color={downloaded ? theme.colors.accent : theme.colors.textSecondary}
        />
      </View>
    </Pressable>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  iconBtn: {
    padding: 4,
  },
  progressChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  progressText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  pillDownloaded: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  pillDownloading: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: 'rgba(34, 197, 94, 0.45)',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  pillTextActive: {
    color: theme.colors.accent,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.35,
  },
  pressed: {
    opacity: 0.72,
  },
});
}
