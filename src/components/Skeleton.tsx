import React, { useMemo, useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';

function usePulseOpacity() {
  const opacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.8,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.35,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return opacity;
}

export function SongListSkeleton({ count = 4 }: { count?: number }) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const opacity = usePulseOpacity();

  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View key={idx} style={[styles.songRow, { opacity }]}>
          <View style={styles.songCover} />
          <View style={styles.songMeta}>
            <View style={styles.linePrimary} />
            <View style={styles.lineSecondary} />
          </View>
          <View style={styles.iconCircle} />
        </Animated.View>
      ))}
    </View>
  );
}

export function FeaturedSkeleton({ count = 3 }: { count?: number }) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const opacity = usePulseOpacity();

  return (
    <View style={styles.featuredRow}>
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View key={idx} style={[styles.featuredCard, { opacity }]}>
          <View style={styles.featuredCover} />
          <View style={styles.featuredTitle} />
          <View style={styles.featuredSub} />
        </Animated.View>
      ))}
    </View>
  );
}

export function PlaylistListSkeleton({ count = 2 }: { count?: number }) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const opacity = usePulseOpacity();

  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View key={idx} style={[styles.playlistRow, { opacity }]}>
          <View style={styles.playlistCover} />
          <View style={styles.songMeta}>
            <View style={styles.linePrimary} />
            <View style={styles.lineShort} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  list: {
    gap: 8,
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  songCover: {
    width: 46,
    height: 46,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceElevated,
  },
  songMeta: {
    flex: 1,
    marginLeft: 12,
    gap: 7,
  },
  linePrimary: {
    width: '62%',
    height: 13,
    borderRadius: 6,
    backgroundColor: theme.colors.surfaceElevated,
  },
  lineSecondary: {
    width: '38%',
    height: 11,
    borderRadius: 6,
    backgroundColor: theme.colors.surfaceElevated,
  },
  lineShort: {
    width: '28%',
    height: 11,
    borderRadius: 6,
    backgroundColor: theme.colors.surfaceElevated,
  },
  iconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: theme.colors.surfaceElevated,
  },
  featuredRow: {
    flexDirection: 'row',
    gap: 14,
  },
  featuredCard: {
    width: 128,
  },
  featuredCover: {
    width: 128,
    height: 128,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  featuredTitle: {
    marginTop: 10,
    width: '78%',
    height: 13,
    borderRadius: 6,
    backgroundColor: theme.colors.surface,
  },
  featuredSub: {
    marginTop: 6,
    width: '50%',
    height: 11,
    borderRadius: 6,
    backgroundColor: theme.colors.surface,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  playlistCover: {
    width: 48,
    height: 48,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceElevated,
  },
});
}
