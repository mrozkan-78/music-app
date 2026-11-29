import React, { useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { usePlayer } from '../context/PlayerContext';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
import { buildMiniPlayerTint } from '../utils/color';
import { formatDuration } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { CoverArt } from './CoverArt';
import { SeekBar } from './SeekBar';

export function MiniPlayer() {
  const { theme, isDark } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    currentSong,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    error,
    sleepTimerMode,
    sleepTimerRemainingSec,
    cancelSleepTimer,
    openFullPlayer,
    togglePlayPause,
    nextSong,
    prevSong,
    seekTo,
  } = usePlayer();
  const isScrubbingRef = useRef(false);

  const { translateX, panHandlers } = useHorizontalSwipe({
    threshold: 56,
    maxDrag: 88,
    canStartSwipe: () => !isScrubbingRef.current,
    onSwipeLeft: () => {
      triggerHaptic('medium');
      nextSong();
    },
    onSwipeRight: () => {
      triggerHaptic('medium');
      prevSong();
    },
  });

  if (!currentSong) return null;

  const tintedBg = buildMiniPlayerTint(
    currentSong.dominantColor,
    theme.colors.surfaceElevated,
    isDark
  );

  return (
    <View style={styles.wrapper}>
      <Animated.View
        collapsable={false}
        {...panHandlers}
        style={[
          styles.card,
          { backgroundColor: tintedBg, transform: [{ translateX }] },
        ]}
      >
        <View style={styles.content}>
          <Pressable
            onPress={openFullPlayer}
            style={({ pressed }) => [
              styles.trackTrigger,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Tam ekran oynatıcıyı aç"
          >
            <CoverArt
              backgroundColor={currentSong.coverBg}
              accentColor={currentSong.coverAccent}
              coverUrl={currentSong.coverUrl}
              icon={currentSong.icon}
              size={42}
              borderRadius={8}
              isActive={isPlaying}
            />

            <View style={styles.info}>
              <Text numberOfLines={1} style={styles.title}>
                {currentSong.title}
              </Text>
              <View style={styles.artistRow}>
                <Text numberOfLines={1} style={styles.artist}>
                  {error ? 'Bağlantı hatası · Tekrar dene' : currentSong.artist}
                </Text>
                {sleepTimerMode !== 'off' ? (
                  <Pressable
                    onPress={cancelSleepTimer}
                    hitSlop={6}
                    style={styles.sleepBadge}
                    accessibilityRole="button"
                    accessibilityLabel="Uyku zamanlayıcısını iptal et"
                  >
                    <Ionicons
                      name="moon"
                      size={10}
                      color={theme.colors.accent}
                    />
                    <Text style={styles.sleepBadgeText}>
                      {sleepTimerMode === 'end_of_track'
                        ? 'Sonu'
                        : formatDuration(sleepTimerRemainingSec ?? 0)}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </Pressable>

          <View style={styles.controls}>
            <Pressable
              onPress={prevSong}
              hitSlop={8}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Önceki şarkı"
            >
              <Ionicons
                name="play-skip-back"
                size={18}
                color={theme.colors.textPrimary}
              />
            </Pressable>

            <Pressable
              onPress={togglePlayPause}
              hitSlop={6}
              style={({ pressed }) => [styles.playBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
            >
              {isBuffering ? (
                <ActivityIndicator size="small" color={theme.colors.background} />
              ) : (
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={18}
                  color={theme.colors.background}
                  style={!isPlaying ? { marginLeft: 2 } : undefined}
                />
              )}
            </Pressable>

            <Pressable
              onPress={nextSong}
              hitSlop={8}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Sonraki şarkı"
            >
              <Ionicons
                name="play-skip-forward"
                size={18}
                color={theme.colors.textPrimary}
              />
            </Pressable>
          </View>
        </View>

        <SeekBar
          compact
          currentTime={currentTime}
          duration={duration}
          onSeek={seekTo}
          onDraggingChange={(dragging) => {
            isScrubbingRef.current = dragging;
          }}
        />
      </Animated.View>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  wrapper: {
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
    backgroundColor: 'transparent',
  },
  card: {
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: 6,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trackTrigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8,
  },
  info: {
    flex: 1,
    marginLeft: 10,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  artist: {
    flexShrink: 1,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  sleepBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
  },
  sleepBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: theme.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
}
