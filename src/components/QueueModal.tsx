import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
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
import { usePlayer } from '../context/PlayerContext';
import { useSwipeToDismiss } from '../hooks/useSwipeToDismiss';
import { Song } from '../types/music';
import { CoverArt } from './CoverArt';
import { SongActionSheet } from './SongActionSheet';
import { useSongActions } from '../context/SongActionsContext';

const ROW_HEIGHT = 64;

interface DraggableQueueRowProps {
  song: Song;
  index: number;
  totalCount: number;
  isSmartRecommended?: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragEnd: (fromIndex: number, toIndex: number) => void;
}

function DraggableQueueRow({
  song,
  index,
  totalCount,
  isSmartRecommended = false,
  onPress,
  onLongPress,
  onRemove,
  onDragStart,
  onDragEnd,
}: DraggableQueueRowProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { openSongActions } = useSongActions();
  const dragY = useRef(new Animated.Value(0)).current;
  const [dragging, setDragging] = useState(false);

  const indexRef = useRef(index);
  indexRef.current = index;
  const totalRef = useRef(totalCount);
  totalRef.current = totalCount;
  const onDragStartRef = useRef(onDragStart);
  onDragStartRef.current = onDragStart;
  const onDragEndRef = useRef(onDragEnd);
  onDragEndRef.current = onDragEnd;

  const handlePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          setDragging(true);
          onDragStartRef.current();
        },
        onPanResponderMove: (_evt, gestureState) => {
          dragY.setValue(gestureState.dy);
        },
        onPanResponderRelease: (_evt, gestureState) => {
          const delta = Math.round(gestureState.dy / ROW_HEIGHT);
          const from = indexRef.current;
          const to = Math.max(0, Math.min(totalRef.current - 1, from + delta));
          dragY.setValue(0);
          setDragging(false);
          onDragEndRef.current(from, to);
        },
        onPanResponderTerminate: () => {
          dragY.setValue(0);
          setDragging(false);
          onDragEndRef.current(indexRef.current, indexRef.current);
        },
      }),
    [dragY]
  );

  return (
    <Animated.View
      style={[
        styles.queueRow,
        dragging && styles.queueRowDragging,
        { transform: [{ translateY: dragY }] },
      ]}
    >
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={300}
        style={({ pressed }) => [
          styles.queueRowMain,
          pressed && styles.pressed,
        ]}
      >
        <CoverArt
          backgroundColor={song.coverBg}
          accentColor={song.coverAccent}
          coverUrl={song.coverUrl}
          icon={song.icon}
          size={42}
          borderRadius={8}
        />
        <View style={styles.rowMeta}>
          <View style={styles.rowTitleLine}>
            <Text numberOfLines={1} style={styles.rowTitle}>
              {song.title}
            </Text>
            {isSmartRecommended ? (
              <View style={styles.smartBadge}>
                <Ionicons
                  name="sparkles"
                  size={10}
                  color={theme.colors.accent}
                />
                <Text style={styles.smartBadgeText}>akıllı öneri</Text>
              </View>
            ) : null}
          </View>
          <Text numberOfLines={1} style={styles.rowArtist}>
            {song.artist}
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={onRemove}
        hitSlop={8}
        style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${song.title} sıradan kaldır`}
      >
        <Ionicons name="close" size={17} color={theme.colors.textMuted} />
      </Pressable>

      <View
        {...handlePanResponder.panHandlers}
        style={styles.dragHandleBtn}
        accessibilityRole="adjustable"
        accessibilityLabel={`${song.title} sürükleyerek sırala`}
      >
        <Ionicons
          name="reorder-three-outline"
          size={22}
          color={dragging ? theme.colors.accent : theme.colors.textSecondary}
        />
      </View>
    </Animated.View>
  );
}

interface QueueModalProps {
  visible: boolean;
  onClose: () => void;
}

export function QueueModal({ visible, onClose }: QueueModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { openSongActions } = useSongActions();
  const {
    currentSong,
    isPlaying,
    manualQueueSongs,
    upcomingSourceSongs,
    queueSourceLabel,
    smartRecommendedIds,
    moveManualQueueItem,
    moveUpcomingSourceItem,
    removeFromManualQueue,
    removeFromUpcomingSource,
    clearManualQueue,
    jumpToManualQueue,
    jumpToUpcomingSource,
  } = usePlayer();

  const isAtTopRef = useRef(true);
  const isHeaderTouchRef = useRef(false);
  const isDraggingRowRef = useRef(false);
  const [isDraggingRow, setIsDraggingRow] = useState(false);

  const { translateY, backdropOpacity, panHandlers, animateClose } =
    useSwipeToDismiss({
      visible,
      onClose,
      canStartDismiss: () =>
        !isDraggingRowRef.current &&
        (isHeaderTouchRef.current || isAtTopRef.current),
      claimOnStart: false,
    });

  useEffect(() => {
    if (!visible) {
      isAtTopRef.current = true;
      isHeaderTouchRef.current = false;
      isDraggingRowRef.current = false;
      setIsDraggingRow(false);
    }
  }, [visible]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      isAtTopRef.current = e.nativeEvent.contentOffset.y <= 4;
    },
    []
  );

  const handleRowDragStart = useCallback(() => {
    isDraggingRowRef.current = true;
    setIsDraggingRow(true);
  }, []);

  const handleManualDragEnd = useCallback(
    (from: number, to: number) => {
      isDraggingRowRef.current = false;
      setIsDraggingRow(false);
      if (from !== to) {
        moveManualQueueItem(from, to);
      }
    },
    [moveManualQueueItem]
  );

  const handleSourceDragEnd = useCallback(
    (from: number, to: number) => {
      isDraggingRowRef.current = false;
      setIsDraggingRow(false);
      if (from !== to) {
        moveUpcomingSourceItem(from, to);
      }
    },
    [moveUpcomingSourceItem]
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
                <Text style={styles.headerTitle}>Sıra</Text>
                <Pressable
                  onPress={animateClose}
                  hitSlop={12}
                  style={({ pressed }) => [
                    styles.closeBtn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Sırayı kapat"
                >
                  <Ionicons
                    name="close"
                    size={22}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>
              </View>
            </View>

            <ScrollView
              scrollEnabled={!isDraggingRow}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              onScroll={handleScroll}
              scrollEventThrottle={16}
            >
              {currentSong ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Şimdi Çalıyor</Text>
                  <Pressable
                    onLongPress={() =>
                      openSongActions(currentSong, {
                        host: 'queue',
                        hidePlayNext: true,
                        onNavigateAway: animateClose,
                      })
                    }
                    delayLongPress={300}
                    style={({ pressed }) => [
                      styles.currentCard,
                      pressed && styles.pressed,
                    ]}
                  >
                    <CoverArt
                      backgroundColor={currentSong.coverBg}
                      accentColor={currentSong.coverAccent}
                      coverUrl={currentSong.coverUrl}
                      icon={currentSong.icon}
                      size={46}
                      borderRadius={8}
                      isActive={isPlaying}
                    />
                    <View style={styles.rowMeta}>
                      <View style={styles.rowTitleLine}>
                        <Text
                          numberOfLines={1}
                          style={[styles.rowTitle, styles.currentTitle]}
                        >
                          {currentSong.title}
                        </Text>
                        {smartRecommendedIds.has(currentSong.id) ? (
                          <View style={styles.smartBadge}>
                            <Ionicons
                              name="sparkles"
                              size={10}
                              color={theme.colors.accent}
                            />
                            <Text style={styles.smartBadgeText}>
                              akıllı öneri
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text numberOfLines={1} style={styles.rowArtist}>
                        {currentSong.artist}
                      </Text>
                    </View>
                    <Ionicons
                      name={isPlaying ? 'volume-high' : 'pause'}
                      size={16}
                      color={theme.colors.accent}
                    />
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.section}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>
                    Sıradakiler ({manualQueueSongs.length})
                  </Text>
                  {manualQueueSongs.length > 0 ? (
                    <Pressable
                      onPress={clearManualQueue}
                      hitSlop={8}
                      style={({ pressed }) => pressed && styles.pressed}
                    >
                      <Text style={styles.clearBtnText}>Sırayı temizle</Text>
                    </Pressable>
                  ) : null}
                </View>

                {manualQueueSongs.length === 0 ? (
                  <Text style={styles.emptyHint}>
                    Henüz sıraya şarkı eklemedin. Şarkı menüsünden &quot;Sonra
                    çal&quot; veya &quot;Sıraya ekle&quot; ile ekleyebilirsin.
                  </Text>
                ) : (
                  manualQueueSongs.map((song, idx) => (
                    <DraggableQueueRow
                      key={`manual-${song.id}-${idx}`}
                      song={song}
                      index={idx}
                      totalCount={manualQueueSongs.length}
                      onPress={() => jumpToManualQueue(idx)}
                      onLongPress={() =>
                        openSongActions(song, {
                          host: 'queue',
                          onNavigateAway: animateClose,
                        })
                      }
                      onRemove={() => removeFromManualQueue(idx)}
                      onDragStart={handleRowDragStart}
                      onDragEnd={handleManualDragEnd}
                    />
                  ))
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {queueSourceLabel}&apos;ndan sonrası (
                  {upcomingSourceSongs.length})
                </Text>

                {upcomingSourceSongs.length === 0 ? (
                  <Text style={styles.emptyHint}>
                    Bu kaynaktan sırada bekleyen başka şarkı yok.
                  </Text>
                ) : (
                  upcomingSourceSongs.map((song, idx) => (
                    <DraggableQueueRow
                      key={`source-${song.id}-${idx}`}
                      song={song}
                      index={idx}
                      totalCount={upcomingSourceSongs.length}
                      isSmartRecommended={smartRecommendedIds.has(song.id)}
                      onPress={() => jumpToUpcomingSource(idx)}
                      onLongPress={() =>
                        openSongActions(song, {
                          host: 'queue',
                          onNavigateAway: animateClose,
                        })
                      }
                      onRemove={() => removeFromUpcomingSource(idx)}
                      onDragStart={handleRowDragStart}
                      onDragEnd={handleSourceDragEnd}
                    />
                  ))
                )}
              </View>
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </View>
      <SongActionSheet host="queue" />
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
    backgroundColor: theme.colors.background,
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
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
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
  scrollContent: {
    padding: theme.spacing.lg,
    paddingBottom: 56,
    gap: 24,
  },
  section: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  clearBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.danger,
  },
  currentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  currentTitle: {
    color: theme.colors.accent,
  },
  queueRow: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    zIndex: 1,
  },
  queueRowDragging: {
    zIndex: 50,
    elevation: 6,
    backgroundColor: theme.colors.surfaceElevated,
    borderColor: 'rgba(34, 197, 94, 0.55)',
  },
  queueRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 4,
  },
  rowMeta: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  rowArtist: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  removeBtn: {
    padding: 6,
  },
  dragHandleBtn: {
    paddingLeft: 6,
    paddingRight: 2,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyHint: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.textMuted,
    paddingVertical: 6,
  },
  pressed: {
    opacity: 0.72,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smartBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
  },
  smartBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: theme.colors.accent,
  },
});
}
