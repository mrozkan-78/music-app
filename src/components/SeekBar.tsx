import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { formatDuration } from '../utils/format';

interface SeekBarProps {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  compact?: boolean;
  showTimestamps?: boolean;
  onDraggingChange?: (dragging: boolean) => void;
}

export function SeekBar({
  currentTime,
  duration,
  onSeek,
  compact = false,
  showTimestamps = false,
  onDraggingChange,
}: SeekBarProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [isDragging, setIsDragging] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);

  const trackWidthRef = useRef(0);
  const grantXRef = useRef(0);
  const durationRef = useRef(duration);
  const onSeekRef = useRef(onSeek);
  const onDraggingChangeRef = useRef(onDraggingChange);
  const scrubTimeRef = useRef(0);

  durationRef.current = duration;
  onSeekRef.current = onSeek;
  onDraggingChangeRef.current = onDraggingChange;

  const computeTimeFromX = (x: number) => {
    const width = trackWidthRef.current;
    const total = durationRef.current;
    if (width <= 0 || total <= 0) return 0;
    const clampedX = Math.max(0, Math.min(width, x));
    return (clampedX / width) * total;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => durationRef.current > 0,
        onMoveShouldSetPanResponder: () => durationRef.current > 0,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const locX = evt.nativeEvent.locationX ?? 0;
          grantXRef.current = locX;
          const next = computeTimeFromX(locX);
          scrubTimeRef.current = next;
          setScrubTime(next);
          setIsDragging(true);
          onDraggingChangeRef.current?.(true);
        },
        onPanResponderMove: (_evt, gestureState) => {
          const next = computeTimeFromX(grantXRef.current + gestureState.dx);
          scrubTimeRef.current = next;
          setScrubTime(next);
        },
        onPanResponderRelease: () => {
          const finalTime = scrubTimeRef.current;
          setIsDragging(false);
          onDraggingChangeRef.current?.(false);
          onSeekRef.current(finalTime);
        },
        onPanResponderTerminate: () => {
          setIsDragging(false);
          onDraggingChangeRef.current?.(false);
        },
      }),
    []
  );

  const displayTime = isDragging ? scrubTime : currentTime;
  const ratio =
    duration > 0 ? Math.max(0, Math.min(1, displayTime / duration)) : 0;

  const handleLayout = (event: LayoutChangeEvent) => {
    trackWidthRef.current = event.nativeEvent.layout.width;
  };

  if (compact) {
    return (
      <View style={styles.compactRow}>
        <Text style={styles.compactTime}>{formatDuration(displayTime)}</Text>
        <View
          onLayout={handleLayout}
          {...panResponder.panHandlers}
          style={styles.compactTouchArea}
          accessibilityRole="adjustable"
          accessibilityLabel="İlerleme çubuğu"
        >
          <View style={styles.compactTrack}>
            <View
              style={[styles.compactFill, { width: `${ratio * 100}%` }]}
            />
          </View>
          <View
            pointerEvents="none"
            style={[
              styles.compactThumb,
              isDragging && styles.compactThumbActive,
              { left: `${ratio * 100}%` },
            ]}
          />
        </View>
        <Text style={styles.compactTime}>{formatDuration(duration)}</Text>
      </View>
    );
  }

  return (
    <View style={styles.fullContainer}>
      <View
        onLayout={handleLayout}
        {...panResponder.panHandlers}
        style={styles.fullTouchArea}
        accessibilityRole="adjustable"
        accessibilityLabel="Şarkı ilerleme çubuğu"
      >
        <View style={styles.fullTrack}>
          <View style={[styles.fullFill, { width: `${ratio * 100}%` }]} />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.fullThumb,
            isDragging && styles.fullThumbActive,
            { left: `${ratio * 100}%` },
          ]}
        />
      </View>

      {showTimestamps ? (
        <View style={styles.fullTimestamps}>
          <Text style={styles.fullTimeText}>{formatDuration(displayTime)}</Text>
          <Text style={styles.fullTimeText}>{formatDuration(duration)}</Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  compactTime: {
    fontSize: 10,
    color: theme.colors.textMuted,
    fontVariant: ['tabular-nums'],
    minWidth: 28,
    textAlign: 'center',
  },
  compactTouchArea: {
    flex: 1,
    height: 22,
    justifyContent: 'center',
  },
  compactTrack: {
    height: 3,
    borderRadius: theme.radius.full,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
  },
  compactFill: {
    height: '100%',
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accent,
  },
  compactThumb: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    marginLeft: -5,
    backgroundColor: theme.colors.textPrimary,
  },
  compactThumbActive: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    backgroundColor: theme.colors.accent,
  },
  fullContainer: {
    width: '100%',
  },
  fullTouchArea: {
    height: 34,
    justifyContent: 'center',
  },
  fullTrack: {
    height: 4,
    borderRadius: theme.radius.full,
    backgroundColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  },
  fullFill: {
    height: '100%',
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accent,
  },
  fullThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    backgroundColor: theme.colors.textPrimary,
  },
  fullThumbActive: {
    width: 18,
    height: 18,
    borderRadius: 9,
    marginLeft: -9,
    backgroundColor: theme.colors.accent,
  },
  fullTimestamps: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  fullTimeText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
});
}
