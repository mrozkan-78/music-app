import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';
import { useDownloads } from '../context/DownloadContext';
import { usePlayer } from '../context/PlayerContext';
import { usePlaylists } from '../context/PlaylistContext';
import { useAppTheme } from '../context/SettingsContext';
import {
  SongActionHost,
  useSongActions,
} from '../context/SongActionsContext';
import { useSwipeToDismiss } from '../hooks/useSwipeToDismiss';
import { buildMiniPlayerTint } from '../utils/color';
import { triggerHaptic } from '../utils/haptics';
import { shareSong } from '../utils/share';
import { CoverArt } from './CoverArt';

interface SongActionSheetProps {
  host?: SongActionHost;
}

export function SongActionSheet({ host = 'root' }: SongActionSheetProps) {
  const { theme, isDark } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  const { activeSong, activeOptions, activeHost, closeSongActions } =
    useSongActions();
  const {
    playNext,
    addToQueue,
    startSongRadio,
    toggleFavorite,
    isFavorite,
    showToast,
  } = usePlayer();
  const { openAddToPlaylist } = usePlaylists();
  const {
    isOffline,
    isDownloaded,
    activeDownloads,
    downloadSong,
    cancelDownload,
    removeDownload,
    getLocalCoverUri,
  } = useDownloads();

  const visible = Boolean(activeSong) && activeHost === host;

  const { translateY, backdropOpacity, panHandlers, animateClose } =
    useSwipeToDismiss({
      visible,
      onClose: closeSongActions,
    });

  if (!visible || !activeSong) return null;

  const song = activeSong;
  const liked = isFavorite(song.id);
  const downloaded = isDownloaded(song.id);
  const downloadProgress = activeDownloads[song.id];
  const isDownloading = downloadProgress !== undefined;
  const effectiveCoverUrl = getLocalCoverUri(song.id) ?? song.coverUrl;
  const headerTint = buildMiniPlayerTint(
    song.dominantColor,
    theme.colors.surface,
    isDark
  );
  const hasAlbum = Boolean(song.album?.trim());

  const runAndClose = (fn: () => void) => {
    closeSongActions();
    fn();
  };

  const handleToggleFavorite = () => {
    const wasLiked = liked;
    triggerHaptic('success');
    void toggleFavorite(song.id, song);
    showToast(wasLiked ? 'Favorilerden çıkarıldı' : 'Favorilere eklendi');
  };

  const handleDownloadAction = () => {
    if (isDownloading) {
      cancelDownload(song.id);
      triggerHaptic('light');
      showToast('İndirme iptal edildi');
      closeSongActions();
      return;
    }
    if (downloaded) {
      closeSongActions();
      void removeDownload(song.id);
      triggerHaptic('medium');
      showToast('Cihazdan kaldırıldı');
      return;
    }
    if (isOffline) return;
    closeSongActions();
    triggerHaptic('light');
    showToast('İndirme başlatıldı');
    void downloadSong(song).then(({ error }) => {
      if (error) showToast(error);
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={animateClose}
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[styles.backdropWrap, { opacity: backdropOpacity }]}
        >
          {Platform.OS !== 'web' ? (
            <BlurView
              intensity={isDark ? 38 : 28}
              tint={isDark ? 'dark' : 'light'}
              style={styles.fill}
            />
          ) : null}
          <View style={styles.scrim} />
          <Pressable
            style={styles.fill}
            onPress={animateClose}
            accessibilityRole="button"
            accessibilityLabel="Menüyü kapat"
          />
        </Animated.View>

        <Animated.View
          collapsable={false}
          {...panHandlers}
          style={[
            styles.sheet,
            {
              paddingBottom: Math.max(insets.bottom, 16) + 8,
              transform: [{ translateY }],
            },
          ]}
        >
          <View style={[styles.headerSurface, { backgroundColor: headerTint }]}>
            <View style={styles.dragHandle} />

            <View style={styles.headerRow}>
              <CoverArt
                backgroundColor={song.coverBg}
                accentColor={song.coverAccent}
                coverUrl={effectiveCoverUrl}
                icon={song.icon}
                size={50}
                borderRadius={10}
              />

              <View style={styles.headerMeta}>
                <Text numberOfLines={1} style={styles.songTitle}>
                  {song.title}
                </Text>
                <Text numberOfLines={1} style={styles.songArtist}>
                  {song.artist}
                </Text>
              </View>

              <Pressable
                onPress={handleToggleFavorite}
                hitSlop={10}
                style={({ pressed }) => [
                  styles.headerIconBtn,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  liked ? 'Favorilerden çıkar' : 'Favorilere ekle'
                }
              >
                <Ionicons
                  name={liked ? 'heart' : 'heart-outline'}
                  size={22}
                  color={
                    liked ? theme.colors.accent : theme.colors.textSecondary
                  }
                />
              </Pressable>

              <Pressable
                onPress={animateClose}
                hitSlop={10}
                style={({ pressed }) => [
                  styles.headerIconBtn,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Kapat"
              >
                <Ionicons
                  name="close"
                  size={21}
                  color={theme.colors.textSecondary}
                />
              </Pressable>
            </View>
          </View>

          {/* 3 Quick Action Tiles */}
          <View style={styles.quickRow}>
            {!activeOptions.hidePlayNext ? (
              <Pressable
                onPress={() =>
                  runAndClose(() => {
                    triggerHaptic('light');
                    playNext(song);
                  })
                }
                style={({ pressed }) => [
                  styles.quickTile,
                  pressed && styles.quickTilePressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Sonra çal"
              >
                <Ionicons
                  name="play-forward-outline"
                  size={21}
                  color={theme.colors.textPrimary}
                />
                <Text numberOfLines={1} style={styles.quickLabel}>
                  Sonra çal
                </Text>
              </Pressable>
            ) : null}

            {!activeOptions.hideAddToPlaylist ? (
              <Pressable
                onPress={() =>
                  runAndClose(() => {
                    triggerHaptic('light');
                    activeOptions.onNavigateAway?.();
                    openAddToPlaylist(song);
                  })
                }
                style={({ pressed }) => [
                  styles.quickTile,
                  pressed && styles.quickTilePressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Playlist'e ekle"
              >
                <Ionicons
                  name="add-circle-outline"
                  size={21}
                  color={theme.colors.textPrimary}
                />
                <Text numberOfLines={1} style={styles.quickLabel}>
                  Playlist&apos;e ekle
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              disabled={isOffline}
              onPress={() =>
                runAndClose(() => {
                  triggerHaptic('light');
                  void shareSong(song);
                })
              }
              style={({ pressed }) => [
                styles.quickTile,
                isOffline && styles.disabled,
                pressed && !isOffline && styles.quickTilePressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Şarkıyı paylaş"
            >
              <Ionicons
                name="share-outline"
                size={21}
                color={theme.colors.textPrimary}
              />
              <Text numberOfLines={1} style={styles.quickLabel}>
                Paylaş
              </Text>
            </Pressable>
          </View>

          {/* Action List */}
          <View style={styles.list}>
            <Pressable
              onPress={() =>
                runAndClose(() => {
                  triggerHaptic('light');
                  addToQueue(song);
                })
              }
              style={({ pressed }) => [
                styles.listRow,
                pressed && styles.listRowPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Sıraya ekle (sona)"
            >
              <Ionicons
                name="list-outline"
                size={20}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.listRowText}>Sıraya ekle (sona)</Text>
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              disabled={isOffline && !downloaded && !isDownloading}
              onPress={handleDownloadAction}
              style={({ pressed }) => [
                styles.listRow,
                isOffline && !downloaded && !isDownloading && styles.disabled,
                pressed && styles.listRowPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                isDownloading
                  ? `İndiriliyor yüzde ${Math.round(downloadProgress * 100)}`
                  : downloaded
                    ? 'Cihazdan kaldır'
                    : 'Şarkıyı indir'
              }
            >
              {isDownloading ? (
                <ActivityIndicator size="small" color={theme.colors.accent} />
              ) : (
                <Ionicons
                  name={
                    downloaded ? 'trash-outline' : 'arrow-down-circle-outline'
                  }
                  size={20}
                  color={
                    downloaded ? theme.colors.danger : theme.colors.textPrimary
                  }
                />
              )}
              <Text
                style={[
                  styles.listRowText,
                  downloaded && { color: theme.colors.danger },
                ]}
              >
                {isDownloading
                  ? `İndiriliyor %${Math.round(downloadProgress * 100)}`
                  : downloaded
                    ? 'Cihazdan kaldır'
                    : 'İndir'}
              </Text>
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              onPress={() =>
                runAndClose(() => {
                  triggerHaptic('medium');
                  startSongRadio(song);
                })
              }
              style={({ pressed }) => [
                styles.listRow,
                pressed && styles.listRowPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Radyoyu başlat"
            >
              <Ionicons
                name="radio-outline"
                size={20}
                color={theme.colors.accent}
              />
              <Text style={styles.listRowText}>Radyoyu başlat</Text>
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              onPress={() =>
                runAndClose(() => {
                  activeOptions.onNavigateAway?.();
                  router.push({
                    pathname: '/artist/[name]',
                    params: { name: song.artist },
                  });
                })
              }
              style={({ pressed }) => [
                styles.listRow,
                pressed && styles.listRowPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Sanatçıya git"
            >
              <Ionicons
                name="person-outline"
                size={20}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.listRowText}>Sanatçıya git</Text>
            </Pressable>

            {hasAlbum ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  onPress={() =>
                    runAndClose(() => {
                      activeOptions.onNavigateAway?.();
                      router.push({
                        pathname: '/album/[name]',
                        params: {
                          name: song.album as string,
                          artist: song.artist,
                        },
                      });
                    })
                  }
                  style={({ pressed }) => [
                    styles.listRow,
                    pressed && styles.listRowPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Albüme git"
                >
                  <Ionicons
                    name="disc-outline"
                    size={20}
                    color={theme.colors.textPrimary}
                  />
                  <Text style={styles.listRowText}>Albüme git</Text>
                </Pressable>
              </>
            ) : null}

            {activeOptions.onRemoveFromPlaylist ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  onPress={() =>
                    runAndClose(() => {
                      triggerHaptic('warning');
                      activeOptions.onRemoveFromPlaylist?.();
                      showToast('Playlistten çıkarıldı');
                    })
                  }
                  style={({ pressed }) => [
                    styles.listRow,
                    pressed && styles.listRowPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Playlistten çıkar"
                >
                  <Ionicons
                    name="remove-circle-outline"
                    size={20}
                    color={theme.colors.danger}
                  />
                  <Text
                    style={[styles.listRowText, { color: theme.colors.danger }]}
                  >
                    Playlistten çıkar
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </Animated.View>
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
    backdropWrap: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    fill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    scrim: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
    },
    sheet: {
      backgroundColor: theme.colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: theme.colors.border,
      overflow: 'hidden',
    },
    headerSurface: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: 10,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.borderSubtle,
    },
    dragHandle: {
      alignSelf: 'center',
      width: 38,
      height: 4,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.border,
      marginBottom: 12,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    headerMeta: {
      flex: 1,
    },
    songTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    songArtist: {
      marginTop: 2,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    headerIconBtn: {
      width: 36,
      height: 36,
      borderRadius: theme.radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickRow: {
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: theme.spacing.lg,
      paddingTop: 14,
      paddingBottom: 10,
    },
    quickTile: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 12,
      paddingHorizontal: 8,
      borderRadius: 14,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
    },
    quickTilePressed: {
      backgroundColor: theme.colors.surfacePressed,
      transform: [{ scale: 0.97 }],
    },
    quickLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    list: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: 4,
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingVertical: 14,
      paddingHorizontal: 4,
      borderRadius: theme.radius.sm,
    },
    listRowPressed: {
      backgroundColor: theme.colors.surfaceElevated,
    },
    listRowText: {
      fontSize: 15,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.borderSubtle,
    },
    disabled: {
      opacity: 0.42,
    },
    pressed: {
      opacity: 0.72,
    },
  });
}
