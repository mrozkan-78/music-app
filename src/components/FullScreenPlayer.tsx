import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useDownloads } from '../context/DownloadContext';
import { usePlayer } from '../context/PlayerContext';
import { usePlaylists } from '../context/PlaylistContext';
import { useSongActions } from '../context/SongActionsContext';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
import { useSwipeToDismiss } from '../hooks/useSwipeToDismiss';
import { supabase } from '../lib/supabase';
import { triggerHaptic } from '../utils/haptics';
import { CoverArt } from './CoverArt';
import { DownloadButton } from './DownloadButton';
import { DynamicBackdrop } from './DynamicBackdrop';
import { LyricsModal } from './LyricsModal';
import { QueueModal } from './QueueModal';
import { SeekBar } from './SeekBar';
import { SleepTimerModal } from './SleepTimerModal';
import { SongActionSheet } from './SongActionSheet';
import { formatDuration } from '../utils/format';
import { findActiveLyricIndex, parseLyrics } from '../utils/lyrics';
import { shareSong } from '../utils/share';

interface LyricPreviewLineProps {
  text: string;
  dimmed?: boolean;
  onPress: () => void;
}

const LyricPreviewLine = memo(function LyricPreviewLine({
  text,
  dimmed,
  onPress,
}: LyricPreviewLineProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.lyricPreviewWrap,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel="Şarkı sözlerini aç"
    >
      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[
          styles.lyricPreviewText,
          dimmed && styles.lyricPreviewTextDimmed,
        ]}
      >
        {text}
      </Text>
    </Pressable>
  );
});

export function FullScreenPlayer() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    currentSong,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    error,
    isShuffle,
    repeatMode,
    sleepTimerMode,
    sleepTimerRemainingSec,
    cancelSleepTimer,
    isFullPlayerOpen,
    closeFullPlayer,
    togglePlayPause,
    nextSong,
    prevSong,
    seekTo,
    toggleShuffle,
    cycleRepeatMode,
    toggleFavorite,
    isFavorite,
    manualQueueSongs,
    addToQueue,
  } = usePlayer();
  const { openAddToPlaylist } = usePlaylists();
  const { openSongActions } = useSongActions();
  const { isOffline, getLocalCoverUri, getOfflineLyrics } = useDownloads();
  const [sleepModalVisible, setSleepModalVisible] = useState(false);
  const [lyricsModalVisible, setLyricsModalVisible] = useState(false);
  const [queueModalVisible, setQueueModalVisible] = useState(false);
  const [resolvedLyrics, setResolvedLyrics] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const lyricsCacheRef = useRef<Map<string, string | null>>(new Map());

  const currentSongId = currentSong?.id ?? null;
  const currentSongInlineLyrics = currentSong?.lyrics;
  const offlineSongLyrics = currentSongId
    ? getOfflineLyrics(currentSongId)
    : undefined;

  useEffect(() => {
    if (!currentSongId) {
      setResolvedLyrics(null);
      setLyricsLoading(false);
      return;
    }

    if (offlineSongLyrics !== undefined) {
      lyricsCacheRef.current.set(currentSongId, offlineSongLyrics);
      setResolvedLyrics(offlineSongLyrics);
      setLyricsLoading(false);
      return;
    }

    if (currentSongInlineLyrics !== undefined) {
      lyricsCacheRef.current.set(currentSongId, currentSongInlineLyrics);
      setResolvedLyrics(currentSongInlineLyrics);
      setLyricsLoading(false);
      return;
    }

    if (lyricsCacheRef.current.has(currentSongId)) {
      setResolvedLyrics(lyricsCacheRef.current.get(currentSongId) ?? null);
      setLyricsLoading(false);
      return;
    }

    if (isOffline) {
      setResolvedLyrics(null);
      setLyricsLoading(false);
      return;
    }

    let cancelled = false;
    setLyricsLoading(true);
    setResolvedLyrics(null);

    void supabase
      .from('songs')
      .select('lyrics')
      .eq('id', currentSongId)
      .maybeSingle()
      .then(({ data, error: fetchError }) => {
        if (cancelled) return;
        const fetched =
          !fetchError && data
            ? ((data as { lyrics: string | null }).lyrics ?? null)
            : null;
        if (!fetchError) {
          lyricsCacheRef.current.set(currentSongId, fetched);
        }
        setResolvedLyrics(fetched);
        setLyricsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentSongId, currentSongInlineLyrics, offlineSongLyrics, isOffline]);

  const parsedLyrics = useMemo(
    () => parseLyrics(resolvedLyrics),
    [resolvedLyrics]
  );

  const activeLyricIndex = useMemo(() => {
    if (parsedLyrics.mode !== 'synced') return -1;
    return findActiveLyricIndex(parsedLyrics.lines, currentTime);
  }, [parsedLyrics, currentTime]);

  const openLyricsModal = useCallback(() => {
    setLyricsModalVisible(true);
  }, []);

  const closeLyricsModal = useCallback(() => {
    setLyricsModalVisible(false);
  }, []);

  const previewLyric = useMemo<{ text: string; dimmed: boolean } | null>(() => {
    if (parsedLyrics.mode === 'synced') {
      if (activeLyricIndex < 0) {
        return { text: '♪', dimmed: true };
      }
      const line = parsedLyrics.lines[activeLyricIndex];
      if (!line || line.text.length === 0) {
        return { text: '• • •', dimmed: true };
      }
      return { text: line.text, dimmed: false };
    }
    if (parsedLyrics.mode === 'plain') {
      return { text: 'Şarkı sözlerini gör', dimmed: true };
    }
    return null;
  }, [parsedLyrics, activeLyricIndex]);

  const isScrubbingRef = useRef(false);
  const isCoverSwipingRef = useRef(false);
  const { translateY, backdropOpacity, panHandlers, animateClose } =
    useSwipeToDismiss({
      visible: isFullPlayerOpen,
      onClose: closeFullPlayer,
      canStartDismiss: () =>
        !isScrubbingRef.current && !isCoverSwipingRef.current,
    });

  const { translateX: coverTranslateX, panHandlers: coverPanHandlers } =
    useHorizontalSwipe({
      threshold: 64,
      maxDrag: 130,
      onSwipeLeft: () => {
        triggerHaptic('medium');
        nextSong();
      },
      onSwipeRight: () => {
        triggerHaptic('medium');
        prevSong();
      },
      onSwipeActiveChange: (active) => {
        isCoverSwipingRef.current = active;
      },
    });

  const coverOpacity = useMemo(
    () =>
      coverTranslateX.interpolate({
        inputRange: [-130, 0, 130],
        outputRange: [0.78, 1, 0.78],
        extrapolate: 'clamp',
      }),
    [coverTranslateX]
  );

  const coverScale = useMemo(
    () =>
      coverTranslateX.interpolate({
        inputRange: [-130, 0, 130],
        outputRange: [0.95, 1, 0.95],
        extrapolate: 'clamp',
      }),
    [coverTranslateX]
  );

  if (!currentSong) return null;

  const liked = isFavorite(currentSong.id);
  const repeatActive = repeatMode !== 'off';
  const repeatLabel =
    repeatMode === 'one'
      ? 'Tekrar: Tek Şarkı'
      : repeatMode === 'all'
        ? 'Tekrar: Tüm Liste'
        : 'Tekrar: Kapalı';

  return (
    <Modal
      visible={isFullPlayerOpen}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={animateClose}
    >
      <View style={styles.modalContainer}>
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: backdropOpacity }]}
        />

        <Animated.View
          collapsable={false}
          {...panHandlers}
          style={[styles.animatedRoot, { transform: [{ translateY }] }]}
        >
          <DynamicBackdrop
            color={currentSong.dominantColor}
            fallbackCoverUrl={
              getLocalCoverUri(currentSong.id) ?? currentSong.coverUrl
            }
            variant="full"
          />
          <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
            <View style={styles.topSection}>
              <View style={styles.dragHandle} />

              <View style={styles.topBar}>
                <Pressable
                  onPress={animateClose}
                  hitSlop={12}
                  style={({ pressed }) => [
                    styles.topBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Kapat"
                >
                  <Ionicons
                    name="chevron-down"
                    size={24}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>

                <Text style={styles.headerTitle}>Şimdi Çalıyor</Text>

                <Pressable
                  onPress={() =>
                    openSongActions(currentSong, {
                      host: 'player',
                      hidePlayNext: true,
                      onNavigateAway: closeFullPlayer,
                    })
                  }
                  hitSlop={12}
                  style={({ pressed }) => [
                    styles.topBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Şarkı seçenekleri"
                >
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={22}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>
              </View>

              <View style={styles.artworkWrap}>
                <Animated.View
                  collapsable={false}
                  {...coverPanHandlers}
                  style={{
                    transform: [
                      { translateX: coverTranslateX },
                      { scale: coverScale },
                    ],
                    opacity: coverOpacity,
                  }}
                >
                  <CoverArt
                    backgroundColor={currentSong.coverBg}
                    accentColor={currentSong.coverAccent}
                    coverUrl={
                      getLocalCoverUri(currentSong.id) ?? currentSong.coverUrl
                    }
                    icon={currentSong.icon}
                    size={256}
                    borderRadius={20}
                    isActive={isPlaying}
                  />
                </Animated.View>

                {previewLyric ? (
                  <LyricPreviewLine
                    text={previewLyric.text}
                    dimmed={previewLyric.dimmed}
                    onPress={openLyricsModal}
                  />
                ) : null}
              </View>
            </View>

            <View style={styles.bottomSection}>
              <View style={styles.trackHeader}>
                <View style={styles.trackMeta}>
                  <Text numberOfLines={1} style={styles.songTitle}>
                    {currentSong.title}
                  </Text>
                  <Pressable
                    onPress={() => {
                      closeFullPlayer();
                      router.push({
                        pathname: '/artist/[name]',
                        params: { name: currentSong.artist },
                      });
                    }}
                    hitSlop={6}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <Text numberOfLines={1} style={styles.songArtist}>
                      {error ? 'Bağlantı hatası · Tekrar dene' : currentSong.artist}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.trackActions}>
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light');
                      addToQueue(currentSong);
                    }}
                    hitSlop={10}
                    style={({ pressed }) => [
                      styles.heartBtn,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Sıraya ekle"
                  >
                    <Ionicons
                      name="add-outline"
                      size={26}
                      color={theme.colors.textSecondary}
                    />
                  </Pressable>

                  <Pressable
                    onPress={() => void toggleFavorite(currentSong.id, currentSong)}
                    hitSlop={12}
                    style={({ pressed }) => [
                      styles.heartBtn,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      liked ? 'Favorilerden çıkar' : 'Favorilere ekle'
                    }
                  >
                    <Ionicons
                      name={liked ? 'heart' : 'heart-outline'}
                      size={26}
                      color={liked ? theme.colors.accent : theme.colors.textSecondary}
                    />
                  </Pressable>
                </View>
              </View>

              <View style={styles.seekWrap}>
                <SeekBar
                  currentTime={currentTime}
                  duration={duration}
                  onSeek={seekTo}
                  showTimestamps
                  onDraggingChange={(dragging) => {
                    isScrubbingRef.current = dragging;
                  }}
                />
              </View>

              <View style={styles.controlsRow}>
                <Pressable
                  onPress={toggleShuffle}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.modeBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isShuffle ? 'Karıştırma açık' : 'Karıştırma kapalı'
                  }
                >
                  <Ionicons
                    name="shuffle"
                    size={22}
                    color={
                      isShuffle ? theme.colors.accent : theme.colors.textMuted
                    }
                  />
                  {isShuffle ? <View style={styles.activeDot} /> : null}
                </Pressable>

                <Pressable
                  onPress={prevSong}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.skipBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Önceki şarkı"
                >
                  <Ionicons
                    name="play-skip-back"
                    size={28}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>

                <Pressable
                  onPress={togglePlayPause}
                  style={({ pressed }) => [
                    styles.mainPlayBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
                >
                  {isBuffering ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.background}
                    />
                  ) : (
                    <Ionicons
                      name={isPlaying ? 'pause' : 'play'}
                      size={28}
                      color={theme.colors.background}
                      style={!isPlaying ? { marginLeft: 3 } : undefined}
                    />
                  )}
                </Pressable>

                <Pressable
                  onPress={nextSong}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.skipBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Sonraki şarkı"
                >
                  <Ionicons
                    name="play-skip-forward"
                    size={28}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>

                <Pressable
                  onPress={cycleRepeatMode}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.modeBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={repeatLabel}
                >
                  <View style={styles.repeatIconWrap}>
                    <Ionicons
                      name="repeat"
                      size={22}
                      color={
                        repeatActive
                          ? theme.colors.accent
                          : theme.colors.textMuted
                      }
                    />
                    {repeatMode === 'one' ? (
                      <View style={styles.repeatOneBadge}>
                        <Text style={styles.repeatOneText}>1</Text>
                      </View>
                    ) : null}
                  </View>
                  {repeatActive ? <View style={styles.activeDot} /> : null}
                </Pressable>
              </View>

              <View style={styles.secondaryControlsRow}>
                <Pressable
                  onPress={() => void shareSong(currentSong)}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.modeBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Şarkıyı paylaş"
                >
                  <Ionicons
                    name="share-outline"
                    size={21}
                    color={theme.colors.textSecondary}
                  />
                </Pressable>

                <Pressable
                  onPress={() => setQueueModalVisible(true)}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.modeBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Çalma sırası"
                >
                  <Ionicons
                    name="list-outline"
                    size={23}
                    color={
                      manualQueueSongs.length > 0
                        ? theme.colors.accent
                        : theme.colors.textSecondary
                    }
                  />
                  {manualQueueSongs.length > 0 ? (
                    <View style={styles.activeDot} />
                  ) : null}
                </Pressable>
              </View>

              <View style={styles.footerRow}>
                <Text style={styles.modeCaption}>
                  {isShuffle ? 'Karıştır Açık' : 'Sıralı Çalma'} · {repeatLabel}
                </Text>

                <View style={styles.timerRow}>
                  <DownloadButton song={currentSong} variant="pill" />

                  <Pressable
                    onPress={openLyricsModal}
                    style={({ pressed }) => [
                      styles.timerPill,
                      parsedLyrics.mode !== 'empty' && styles.lyricsPillAvailable,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Şarkı sözleri"
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={14}
                      color={
                        parsedLyrics.mode !== 'empty'
                          ? theme.colors.textPrimary
                          : theme.colors.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.timerPillText,
                        parsedLyrics.mode !== 'empty' &&
                          styles.lyricsPillTextAvailable,
                      ]}
                    >
                      Sözler
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setSleepModalVisible(true)}
                    style={({ pressed }) => [
                      styles.timerPill,
                      sleepTimerMode !== 'off' && styles.timerPillActive,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Uyku zamanlayıcısı"
                  >
                    <Ionicons
                      name={sleepTimerMode !== 'off' ? 'moon' : 'moon-outline'}
                      size={14}
                      color={
                        sleepTimerMode !== 'off'
                          ? theme.colors.accent
                          : theme.colors.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.timerPillText,
                        sleepTimerMode !== 'off' && styles.timerPillTextActive,
                      ]}
                    >
                      {sleepTimerMode === 'end_of_track'
                        ? 'Şarkı bitince'
                        : sleepTimerMode === 'timed'
                          ? formatDuration(sleepTimerRemainingSec ?? 0)
                          : 'Uyku Zamanlayıcısı'}
                    </Text>
                  </Pressable>

                  {sleepTimerMode !== 'off' ? (
                    <Pressable
                      onPress={cancelSleepTimer}
                      hitSlop={8}
                      style={({ pressed }) => [
                        styles.timerCancelBtn,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Uyku zamanlayıcısını iptal et"
                    >
                      <Ionicons
                        name="close"
                        size={14}
                        color={theme.colors.textSecondary}
                      />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>

      <SleepTimerModal
        visible={sleepModalVisible}
        onClose={() => setSleepModalVisible(false)}
      />

      <QueueModal
        visible={queueModalVisible}
        onClose={() => setQueueModalVisible(false)}
      />

      <LyricsModal
        visible={lyricsModalVisible}
        onClose={closeLyricsModal}
        songTitle={currentSong.title}
        songArtist={currentSong.artist}
        dominantColor={currentSong.dominantColor}
        coverUrl={getLocalCoverUri(currentSong.id) ?? currentSong.coverUrl}
        parsedLyrics={parsedLyrics}
        loading={lyricsLoading}
        activeIndex={activeLyricIndex}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        onSeek={seekTo}
        onTogglePlayPause={togglePlayPause}
      />
      <SongActionSheet host="player" />
    </Modal>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  modalContainer: {
    flex: 1,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  animatedRoot: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.lg,
  },
  topSection: {
    alignItems: 'center',
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.border,
    marginTop: 8,
    marginBottom: 12,
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBtn: {
    width: 40,
    height: 40,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  artworkWrap: {
    marginTop: 20,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricPreviewWrap: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    maxWidth: '94%',
    minHeight: 30,
    justifyContent: 'center',
  },
  lyricPreviewText: {
    fontSize: 13,
    fontWeight: '500',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  lyricPreviewTextDimmed: {
    color: theme.colors.textSecondary,
  },
  bottomSection: {
    width: '100%',
  },
  trackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  trackMeta: {
    flex: 1,
    marginRight: 14,
  },
  songTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.4,
  },
  songArtist: {
    marginTop: 4,
    fontSize: 15,
    color: theme.colors.textSecondary,
  },
  heartBtn: {
    padding: 6,
  },
  trackActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  seekWrap: {
    marginBottom: 22,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  secondaryControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 14,
  },
  modeBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainPlayBtn: {
    width: 66,
    height: 66,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    position: 'absolute',
    bottom: 2,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.accent,
  },
  repeatIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatOneBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatOneText: {
    fontSize: 9,
    fontWeight: '800',
    color: theme.colors.background,
  },
  footerRow: {
    alignItems: 'center',
    gap: 10,
  },
  modeCaption: {
    textAlign: 'center',
    fontSize: theme.typography.micro,
    color: theme.colors.textMuted,
  },
  timerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  lyricsPillAvailable: {
    borderColor: theme.colors.border,
  },
  lyricsPillTextAvailable: {
    color: theme.colors.textPrimary,
  },
  timerPill: {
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
  timerPillActive: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  timerPillText: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  timerPillTextActive: {
    color: theme.colors.accent,
    fontWeight: '600',
  },
  timerCancelBtn: {
    width: 26,
    height: 26,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
}
