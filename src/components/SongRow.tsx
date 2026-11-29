import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useDownloads } from '../context/DownloadContext';
import { usePlayer } from '../context/PlayerContext';
import { useSongActions } from '../context/SongActionsContext';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
import { Song } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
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
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    currentSong,
    isPlaying,
    isBuffering,
    playSong,
    addToQueue,
    showToast,
    toggleFavorite,
    isFavorite,
  } = usePlayer();
  const { isOffline, isDownloaded, getLocalCoverUri } = useDownloads();
  const { openSongActions } = useSongActions();
  const [removeConfirmVisible, setRemoveConfirmVisible] = useState(false);

  const isCurrent = currentSong?.id === song.id;
  const liked = isFavorite(song.id);
  const downloaded = isDownloaded(song.id);
  const unavailableOffline = isOffline && !downloaded;
  const effectiveCoverUrl = getLocalCoverUri(song.id) ?? song.coverUrl;
  const isPlaylistRemoveMode = Boolean(onRemoveFromPlaylist);

  const { translateX, panHandlers } = useHorizontalSwipe({
    enabled: !unavailableOffline,
    threshold: 72,
    maxDrag: 112,
    onSwipeRight: () => {
      addToQueue(song);
      triggerHaptic('success');
    },
    onSwipeLeft: () => {
      if (isPlaylistRemoveMode) {
        triggerHaptic('warning');
        setRemoveConfirmVisible(true);
      } else {
        const wasLiked = liked;
        void toggleFavorite(song.id, song);
        triggerHaptic('success');
        showToast(wasLiked ? 'Favorilerden çıkarıldı' : 'Favorilere eklendi');
      }
    },
  });

  const rightRevealOpacity = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [0, 20, 72],
        outputRange: [0, 0.72, 1],
        extrapolate: 'clamp',
      }),
    [translateX]
  );

  const rightRevealScale = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [0, 72],
        outputRange: [0.85, 1],
        extrapolate: 'clamp',
      }),
    [translateX]
  );

  const leftRevealOpacity = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [-72, -20, 0],
        outputRange: [1, 0.72, 0],
        extrapolate: 'clamp',
      }),
    [translateX]
  );

  const leftRevealScale = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [-72, 0],
        outputRange: [1, 0.85],
        extrapolate: 'clamp',
      }),
    [translateX]
  );

  return (
    <View style={styles.swipeContainer}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.swipeActionBg,
          styles.swipeActionLeftBg,
          { opacity: rightRevealOpacity },
        ]}
      >
        <Animated.View
          style={[
            styles.swipeActionContent,
            { transform: [{ scale: rightRevealScale }] },
          ]}
        >
          <Ionicons name="list-outline" size={20} color="#FFFFFF" />
          <Text style={styles.swipeActionText}>Sıraya ekle</Text>
        </Animated.View>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.swipeActionBg,
          styles.swipeActionRightBg,
          isPlaylistRemoveMode
            ? styles.swipeRemoveBg
            : liked
              ? styles.swipeUnlikeBg
              : styles.swipeLikeBg,
          { opacity: leftRevealOpacity },
        ]}
      >
        <Animated.View
          style={[
            styles.swipeActionContent,
            { transform: [{ scale: leftRevealScale }] },
          ]}
        >
          <Text style={styles.swipeActionText}>
            {isPlaylistRemoveMode ? 'Çıkar' : liked ? 'Vazgeç' : 'Beğen'}
          </Text>
          <Ionicons
            name={
              isPlaylistRemoveMode
                ? 'trash-outline'
                : liked
                  ? 'heart-dislike-outline'
                  : 'heart'
            }
            size={20}
            color="#FFFFFF"
          />
        </Animated.View>
      </Animated.View>

      <Animated.View
        collapsable={false}
        {...panHandlers}
        style={[
          styles.rowSurface,
          isCurrent && styles.rowActive,
          { transform: [{ translateX }] },
        ]}
      >
        <Pressable
          onPress={
            unavailableOffline
              ? undefined
              : (onPressOverride ?? (() => playSong(song)))
          }
          onLongPress={() =>
            openSongActions(song, {
              onRemoveFromPlaylist,
              hideAddToPlaylist,
            })
          }
          delayLongPress={300}
          disabled={unavailableOffline}
          style={({ pressed }) => [
            styles.row,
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

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            openSongActions(song, {
              onRemoveFromPlaylist,
              hideAddToPlaylist,
            });
          }}
          hitSlop={8}
          style={styles.actionBtn}
          accessibilityRole="button"
          accessibilityLabel="Şarkı seçenekleri"
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={19}
            color={theme.colors.textSecondary}
          />
        </Pressable>
      </View>
        </Pressable>
      </Animated.View>

      {isPlaylistRemoveMode ? (
        <Modal
          visible={removeConfirmVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setRemoveConfirmVisible(false)}
        >
          <View style={styles.confirmOverlay}>
            <Pressable
              style={styles.menuBackdrop}
              onPress={() => setRemoveConfirmVisible(false)}
            />
            <View style={styles.confirmCard}>
              <Text style={styles.confirmTitle}>Playlistten çıkar</Text>
              <Text style={styles.confirmBody}>
                &ldquo;{song.title}&rdquo; bu playlistten çıkarılsın mı?
              </Text>
              <View style={styles.confirmActions}>
                <Pressable
                  onPress={() => setRemoveConfirmVisible(false)}
                  style={({ pressed }) => [
                    styles.confirmCancelBtn,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <Text style={styles.confirmCancelText}>Vazgeç</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setRemoveConfirmVisible(false);
                    onRemoveFromPlaylist?.();
                    showToast('Playlistten çıkarıldı');
                    triggerHaptic('medium');
                  }}
                  style={({ pressed }) => [
                    styles.confirmRemoveBtn,
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Text style={styles.confirmRemoveText}>Çıkar</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  swipeContainer: {
    position: 'relative',
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    marginBottom: 4,
  },
  swipeActionBg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  swipeActionLeftBg: {
    justifyContent: 'flex-start',
    backgroundColor: '#1DB954',
  },
  swipeActionRightBg: {
    justifyContent: 'flex-end',
  },
  swipeLikeBg: {
    backgroundColor: '#E11D48',
  },
  swipeUnlikeBg: {
    backgroundColor: '#475569',
  },
  swipeRemoveBg: {
    backgroundColor: theme.colors.danger,
  },
  swipeActionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  swipeActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  rowSurface: {
    backgroundColor: theme.colors.background,
    borderRadius: theme.radius.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: theme.radius.md,
  },
  rowActive: {
    backgroundColor: theme.colors.surface,
  },
  rowOfflineDisabled: {
    opacity: 0.42,
  },
  rowPressed: {
    backgroundColor: theme.colors.surfaceElevated,
    transform: [{ scale: 0.985 }],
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
  menuOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  menuBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  menuSheet: {
    backgroundColor: theme.colors.surfaceElevated,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: 32,
    gap: 4,
  },
  menuHeader: {
    paddingBottom: 12,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
  },
  menuTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  menuSubtitle: {
    marginTop: 2,
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderRadius: theme.radius.md,
  },
  menuItemText: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.textPrimary,
  },
  menuItemDanger: {
    color: theme.colors.danger,
  },
  confirmOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  confirmBody: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textSecondary,
  },
  confirmActions: {
    marginTop: 18,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  confirmCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
  },
  confirmCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  confirmRemoveBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.danger,
  },
  confirmRemoveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
}
