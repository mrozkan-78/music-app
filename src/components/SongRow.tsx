import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';
import { useDownloads } from '../context/DownloadContext';
import { usePlayer } from '../context/PlayerContext';
import { usePlaylists } from '../context/PlaylistContext';
import { Song } from '../types/music';
import { shareSong } from '../utils/share';
import { CoverArt } from './CoverArt';
import { DownloadButton } from './DownloadButton';

interface SongRowProps {
  song: Song;
  onPressOverride?: () => void;
  onRemoveFromPlaylist?: () => void;
  hideAddToPlaylist?: boolean;
  hideDownloadButton?: boolean;
}

export function SongRow({
  song,
  onPressOverride,
  onRemoveFromPlaylist,
  hideAddToPlaylist = false,
  hideDownloadButton = false,
}: SongRowProps) {
  const {
    currentSong,
    isPlaying,
    isBuffering,
    playSong,
    toggleFavorite,
    isFavorite,
  } = usePlayer();
  const { isOffline, isDownloaded, getLocalCoverUri } = useDownloads();
  const { openAddToPlaylist } = usePlaylists();

  const isCurrent = currentSong?.id === song.id;
  const liked = isFavorite(song.id);
  const downloaded = isDownloaded(song.id);
  const unavailableOffline = isOffline && !downloaded;
  const effectiveCoverUrl = getLocalCoverUri(song.id) ?? song.coverUrl;

  return (
    <Pressable
      onPress={
        unavailableOffline ? undefined : (onPressOverride ?? (() => playSong(song)))
      }
      disabled={unavailableOffline}
      style={({ pressed }) => [
        styles.row,
        isCurrent && styles.rowActive,
        unavailableOffline && styles.rowOfflineDisabled,
        pressed && !unavailableOffline && styles.rowPressed,
      ]}
    >
      <CoverArt
        backgroundColor={song.coverBg}
        accentColor={song.coverAccent}
        coverUrl={effectiveCoverUrl}
        icon={song.icon}
        size={46}
        isActive={isCurrent}
      />

      <View style={styles.meta}>
        <View style={styles.titleLine}>
          {isCurrent ? (
            isBuffering ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.accent}
                style={styles.activeSpinner}
              />
            ) : (
              <Ionicons
                name={isPlaying ? 'volume-high' : 'pause'}
                size={14}
                color={theme.colors.accent}
                style={styles.activeIcon}
              />
            )
          ) : null}
          <Text
            numberOfLines={1}
            style={[styles.title, isCurrent && styles.titleActive]}
          >
            {song.title}
          </Text>
        </View>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            router.push({
              pathname: '/artist/[name]',
              params: { name: song.artist },
            });
          }}
          hitSlop={4}
          style={styles.artistLink}
        >
          <Text numberOfLines={1} style={styles.subtitle}>
            {song.artist}
          </Text>
        </Pressable>
      </View>

      <View style={styles.actions}>
        {!hideDownloadButton ? <DownloadButton song={song} /> : null}

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            void shareSong(song);
          }}
          hitSlop={8}
          style={styles.actionBtn}
          accessibilityRole="button"
          accessibilityLabel="Şarkıyı paylaş"
        >
          <Ionicons
            name="share-outline"
            size={18}
            color={theme.colors.textSecondary}
          />
        </Pressable>

        <Pressable
          onPress={() => void toggleFavorite(song.id, song)}
          hitSlop={8}
          style={styles.actionBtn}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Favorilerden çıkar' : 'Favorilere ekle'}
        >
          <Ionicons
            name={liked ? 'heart' : 'heart-outline'}
            size={19}
            color={liked ? theme.colors.accent : theme.colors.textMuted}
          />
        </Pressable>

        {onRemoveFromPlaylist ? (
          <Pressable
            onPress={onRemoveFromPlaylist}
            hitSlop={8}
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel="Playlistten çıkar"
          >
            <Ionicons
              name="remove-circle-outline"
              size={20}
              color={theme.colors.danger}
            />
          </Pressable>
        ) : !hideAddToPlaylist ? (
          <Pressable
            onPress={() => openAddToPlaylist(song)}
            hitSlop={8}
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel="Playlist'e ekle"
          >
            <Ionicons
              name="add-circle-outline"
              size={20}
              color={theme.colors.textSecondary}
            />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: theme.radius.md,
    marginBottom: 4,
  },
  rowActive: {
    backgroundColor: theme.colors.surface,
  },
  rowOfflineDisabled: {
    opacity: 0.42,
  },
  rowPressed: {
    backgroundColor: theme.colors.surfaceElevated,
  },
  meta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeIcon: {
    marginRight: 5,
  },
  activeSpinner: {
    marginRight: 6,
    transform: [{ scale: 0.72 }],
  },
  title: {
    flexShrink: 1,
    fontSize: theme.typography.body,
    fontWeight: '500',
    color: theme.colors.textPrimary,
  },
  titleActive: {
    color: theme.colors.accent,
  },
  artistLink: {
    alignSelf: 'flex-start',
  },
  subtitle: {
    marginTop: 2,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    padding: 4,
  },
});
