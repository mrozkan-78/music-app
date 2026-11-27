import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '../constants/theme';
import { usePlayer } from '../context/PlayerContext';
import { usePlaylists } from '../context/PlaylistContext';
import { CoverArt } from './CoverArt';
import { SeekBar } from './SeekBar';

const SCREEN_HEIGHT = Dimensions.get('window').height;

export function FullScreenPlayer() {
  const {
    currentSong,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    error,
    isShuffle,
    repeatMode,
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
  } = usePlayer();
  const { openAddToPlaylist } = usePlaylists();

  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const isScrubbingRef = useRef(false);
  const closeRef = useRef(closeFullPlayer);
  closeRef.current = closeFullPlayer;

  const animateClose = useCallback(() => {
    Animated.timing(translateY, {
      toValue: SCREEN_HEIGHT,
      duration: 210,
      useNativeDriver: true,
    }).start(() => {
      closeRef.current();
    });
  }, [translateY]);

  const animateCloseRef = useRef(animateClose);
  animateCloseRef.current = animateClose;

  useEffect(() => {
    if (isFullPlayerOpen) {
      translateY.setValue(SCREEN_HEIGHT);
      Animated.timing(translateY, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }).start();
    }
  }, [isFullPlayerOpen, translateY]);

  const dismissPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isScrubbingRef.current,
        onMoveShouldSetPanResponder: (_evt, gestureState) =>
          !isScrubbingRef.current &&
          gestureState.dy > 8 &&
          Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.2,
        onMoveShouldSetPanResponderCapture: (_evt, gestureState) =>
          !isScrubbingRef.current &&
          gestureState.dy > 12 &&
          Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.4,
        onPanResponderMove: (_evt, gestureState) => {
          if (gestureState.dy > 0) {
            translateY.setValue(gestureState.dy);
          } else {
            translateY.setValue(0);
          }
        },
        onPanResponderRelease: (_evt, gestureState) => {
          if (gestureState.dy > 80 || gestureState.vy > 0.5) {
            animateCloseRef.current();
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 5,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [translateY]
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

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, SCREEN_HEIGHT],
    outputRange: [0.85, 0],
    extrapolate: 'clamp',
  });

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
          {...dismissPanResponder.panHandlers}
          style={[styles.animatedRoot, { transform: [{ translateY }] }]}
        >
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
                  onPress={() => {
                    closeFullPlayer();
                    openAddToPlaylist(currentSong);
                  }}
                  hitSlop={12}
                  style={({ pressed }) => [
                    styles.topBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Playlist'e ekle"
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={22}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>
              </View>

              <View style={styles.artworkWrap}>
                <CoverArt
                  backgroundColor={currentSong.coverBg}
                  accentColor={currentSong.coverAccent}
                  coverUrl={currentSong.coverUrl}
                  icon={currentSong.icon}
                  size={272}
                  borderRadius={20}
                  isActive={isPlaying}
                />
              </View>
            </View>

            <View style={styles.bottomSection}>
              <View style={styles.trackHeader}>
                <View style={styles.trackMeta}>
                  <Text numberOfLines={1} style={styles.songTitle}>
                    {currentSong.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.songArtist}>
                    {error ? 'Bağlantı hatası · Tekrar dene' : currentSong.artist}
                  </Text>
                </View>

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

              <Text style={styles.modeCaption}>
                {isShuffle ? 'Karıştır Açık' : 'Sıralı Çalma'} · {repeatLabel}
              </Text>
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: theme.colors.background,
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
    marginTop: 32,
    alignItems: 'center',
    justifyContent: 'center',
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
  seekWrap: {
    marginBottom: 22,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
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
  modeCaption: {
    textAlign: 'center',
    fontSize: theme.typography.micro,
    color: theme.colors.textMuted,
  },
  pressed: {
    opacity: 0.72,
  },
});
