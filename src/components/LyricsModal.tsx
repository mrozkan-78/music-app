import React, { useMemo, memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  ListRenderItemInfo,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useSwipeToDismiss } from '../hooks/useSwipeToDismiss';
import { formatDuration } from '../utils/format';
import { LyricLine, ParsedLyrics } from '../utils/lyrics';
import { DynamicBackdrop } from './DynamicBackdrop';

const AUTO_SCROLL_RESUME_MS = 4000;

interface SyncedLyricRowProps {
  item: LyricLine;
  isActive: boolean;
  isPast: boolean;
  onSelect: (timeSec: number) => void;
}

const SyncedLyricRow = memo(function SyncedLyricRow({
  item,
  isActive,
  isPast,
  onSelect,
}: SyncedLyricRowProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const handlePress = useCallback(() => {
    onSelect(item.timeSec);
  }, [item.timeSec, onSelect]);

  const isBlank = item.text.length === 0;

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.syncedRow,
        isActive && styles.syncedRowActive,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        isBlank
          ? `${formatDuration(item.timeSec)} enstrümantal ara`
          : item.text
      }
    >
      {isBlank ? (
        <Text
          style={[
            styles.instrumentalDots,
            isActive && styles.instrumentalDotsActive,
          ]}
        >
          • • •
        </Text>
      ) : (
        <Text
          style={[
            styles.syncedText,
            isActive
              ? styles.syncedTextActive
              : isPast
                ? styles.syncedTextPast
                : styles.syncedTextUpcoming,
          ]}
        >
          {item.text}
        </Text>
      )}
    </Pressable>
  );
});

interface LyricsModalProps {
  visible: boolean;
  onClose: () => void;
  songTitle: string;
  songArtist: string;
  dominantColor?: string | null;
  coverUrl?: string | null;
  parsedLyrics: ParsedLyrics;
  loading: boolean;
  activeIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  onTogglePlayPause: () => void;
}

export function LyricsModal({
  visible,
  onClose,
  songTitle,
  songArtist,
  dominantColor,
  coverUrl,
  parsedLyrics,
  loading,
  activeIndex,
  isPlaying,
  currentTime,
  duration,
  onSeek,
  onTogglePlayPause,
}: LyricsModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const listRef = useRef<FlatList<LyricLine>>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasVisibleRef = useRef(false);
  const isAtTopRef = useRef(true);
  const isHeaderTouchRef = useRef(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);

  const { translateY, backdropOpacity, panHandlers, animateClose } =
    useSwipeToDismiss({
      visible,
      onClose,
      canStartDismiss: () => isHeaderTouchRef.current || isAtTopRef.current,
      claimOnStart: false,
    });

  const handleListScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      isAtTopRef.current = e.nativeEvent.contentOffset.y <= 4;
    },
    []
  );

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearResumeTimer();
    };
  }, [clearResumeTimer]);

  // Reset manual scroll pause when modal closes
  useEffect(() => {
    if (!visible) {
      clearResumeTimer();
      setAutoScrollPaused(false);
      wasVisibleRef.current = false;
      isAtTopRef.current = true;
      isHeaderTouchRef.current = false;
    }
  }, [visible, clearResumeTimer]);

  const scrollToLine = useCallback((index: number, animated: boolean) => {
    if (index < 0 || !listRef.current) return;
    try {
      listRef.current.scrollToIndex({
        index,
        animated,
        viewPosition: 0.5,
      });
    } catch {
      // Handled by onScrollToIndexFailed
    }
  }, []);

  // Auto-scroll active line to center whenever activeIndex changes (unless user manually scrolled)
  useEffect(() => {
    if (!visible || parsedLyrics.mode !== 'synced' || autoScrollPaused) return;
    if (activeIndex < 0 || activeIndex >= parsedLyrics.lines.length) return;

    const isInitialOpen = !wasVisibleRef.current;
    wasVisibleRef.current = true;

    if (isInitialOpen) {
      const timer = setTimeout(() => {
        scrollToLine(activeIndex, false);
      }, 60);
      return () => clearTimeout(timer);
    }

    scrollToLine(activeIndex, true);
  }, [visible, parsedLyrics, activeIndex, autoScrollPaused, scrollToLine]);

  const handleScrollBeginDrag = useCallback(() => {
    clearResumeTimer();
    setAutoScrollPaused(true);
  }, [clearResumeTimer]);

  const handleScrollEnd = useCallback(() => {
    clearResumeTimer();
    resumeTimerRef.current = setTimeout(() => {
      setAutoScrollPaused(false);
    }, AUTO_SCROLL_RESUME_MS);
  }, [clearResumeTimer]);

  const handleSelectLine = useCallback(
    (timeSec: number) => {
      clearResumeTimer();
      setAutoScrollPaused(false);
      onSeek(timeSec);
    },
    [clearResumeTimer, onSeek]
  );

  const handleResumeAutoScroll = useCallback(() => {
    clearResumeTimer();
    setAutoScrollPaused(false);
    if (activeIndex >= 0) {
      scrollToLine(activeIndex, true);
    }
  }, [clearResumeTimer, activeIndex, scrollToLine]);

  const handleScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      listRef.current?.scrollToOffset({
        offset: Math.max(0, info.averageItemLength * info.index - 160),
        animated: true,
      });
      setTimeout(() => {
        scrollToLine(info.index, true);
      }, 120);
    },
    [scrollToLine]
  );

  const renderSyncedItem = useCallback(
    ({ item, index }: ListRenderItemInfo<LyricLine>) => (
      <SyncedLyricRow
        item={item}
        isActive={index === activeIndex}
        isPast={activeIndex >= 0 && index < activeIndex}
        onSelect={handleSelectLine}
      />
    ),
    [activeIndex, handleSelectLine]
  );

  const keyExtractor = useCallback(
    (item: LyricLine, index: number) => `${item.timeSec}-${index}`,
    []
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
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
            color={dominantColor}
            fallbackCoverUrl={coverUrl}
            variant="full"
          />
          <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
            <View
              onTouchStart={() => {
                isHeaderTouchRef.current = true;
              }}
              onTouchEnd={() => {
                isHeaderTouchRef.current = false;
              }}
              onTouchCancel={() => {
                isHeaderTouchRef.current = false;
              }}
              style={styles.headerWrap}
            >
              <View style={styles.dragHandle} />
              <View style={styles.header}>
                <View style={styles.headerMeta}>
                  <Text numberOfLines={1} style={styles.songTitle}>
                    {songTitle}
                  </Text>
                  <Text numberOfLines={1} style={styles.songArtist}>
                    {songArtist}
                  </Text>
                </View>

                <Pressable
                  onPress={animateClose}
                  hitSlop={12}
                  style={({ pressed }) => [
                    styles.closeBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Sözleri kapat"
                >
                  <Ionicons
                    name="close"
                    size={22}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>
              </View>
            </View>

            <View style={styles.body}>
              {loading ? (
                <View style={styles.centerState}>
                  <ActivityIndicator color={theme.colors.accent} size="small" />
                  <Text style={styles.emptyText}>Sözler yükleniyor...</Text>
                </View>
              ) : parsedLyrics.mode === 'synced' ? (
                <>
                  <FlatList
                    ref={listRef}
                    data={parsedLyrics.lines}
                    keyExtractor={keyExtractor}
                    renderItem={renderSyncedItem}
                    extraData={activeIndex}
                    contentContainerStyle={styles.syncedContent}
                    showsVerticalScrollIndicator={false}
                    onScroll={handleListScroll}
                    scrollEventThrottle={16}
                    onScrollBeginDrag={handleScrollBeginDrag}
                    onScrollEndDrag={handleScrollEnd}
                    onMomentumScrollEnd={handleScrollEnd}
                    onScrollToIndexFailed={handleScrollToIndexFailed}
                    initialNumToRender={16}
                    maxToRenderPerBatch={12}
                    windowSize={7}
                  />

                  {autoScrollPaused && activeIndex >= 0 ? (
                    <Pressable
                      onPress={handleResumeAutoScroll}
                      style={({ pressed }) => [
                        styles.resyncPill,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Senkrona dön"
                    >
                      <Ionicons
                        name="locate-outline"
                        size={14}
                        color={theme.colors.accent}
                      />
                      <Text style={styles.resyncPillText}>Senkrona dön</Text>
                    </Pressable>
                  ) : null}
                </>
              ) : parsedLyrics.mode === 'plain' ? (
                <ScrollView
                  contentContainerStyle={styles.plainContent}
                  showsVerticalScrollIndicator={false}
                  onScroll={handleListScroll}
                  scrollEventThrottle={16}
                >
                  {parsedLyrics.lines.map((line, index) =>
                    line.trim().length === 0 ? (
                      <View key={`sp-${index}`} style={styles.stanzaSpacer} />
                    ) : (
                      <Text key={`pl-${index}`} style={styles.plainText}>
                        {line}
                      </Text>
                    )
                  )}
                </ScrollView>
              ) : (
                <View style={styles.centerState}>
                  <Ionicons
                    name="document-text-outline"
                    size={40}
                    color={theme.colors.textMuted}
                  />
                  <Text style={styles.emptyText}>Bu şarkı için söz yok</Text>
                </View>
              )}
            </View>

            <View style={styles.footer}>
              <Text style={styles.timeText}>
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </Text>

              <Pressable
                onPress={onTogglePlayPause}
                style={({ pressed }) => [
                  styles.playBtn,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={isPlaying ? 'Duraklat' : 'Oynat'}
              >
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={22}
                  color={theme.colors.background}
                  style={!isPlaying ? { marginLeft: 2 } : undefined}
                />
              </Pressable>
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>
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
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  headerWrap: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.border,
    marginTop: 8,
    marginBottom: 4,
  },
  header: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    gap: 12,
  },
  headerMeta: {
    flex: 1,
  },
  songTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.2,
  },
  songArtist: {
    marginTop: 2,
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
  },
  syncedContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 140,
  },
  syncedRow: {
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: theme.radius.md,
    marginVertical: 2,
  },
  syncedRowActive: {
    backgroundColor: 'rgba(34, 197, 94, 0.10)',
  },
  rowPressed: {
    opacity: 0.65,
  },
  syncedText: {
    fontSize: 21,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  syncedTextActive: {
    color: theme.colors.textPrimary,
    fontSize: 23,
    lineHeight: 32,
    fontWeight: '700',
  },
  syncedTextPast: {
    color: 'rgba(245, 245, 247, 0.36)',
  },
  syncedTextUpcoming: {
    color: 'rgba(245, 245, 247, 0.60)',
  },
  instrumentalDots: {
    fontSize: 16,
    letterSpacing: 4,
    color: 'rgba(245, 245, 247, 0.25)',
    fontWeight: '700',
  },
  instrumentalDotsActive: {
    color: theme.colors.accent,
  },
  resyncPill: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.40)',
  },
  resyncPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  plainContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.lg,
    paddingBottom: 48,
  },
  plainText: {
    fontSize: 18,
    lineHeight: 28,
    color: theme.colors.textPrimary,
    marginBottom: 6,
  },
  stanzaSpacer: {
    height: 16,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
    gap: 12,
  },
  emptyText: {
    fontSize: 15,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
  },
  timeText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  playBtn: {
    width: 46,
    height: 46,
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
