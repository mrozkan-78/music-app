import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { PlaylistCoverItem } from '../types/music';
import { useSignedMediaUrl } from '../utils/signedMedia';
import { CoverArt } from './CoverArt';

function CollageCell({
  cell,
  size,
  iconSize,
}: {
  cell: PlaylistCoverItem | null;
  size: number;
  iconSize: number;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const resolvedUri = useSignedMediaUrl(cell?.coverUrl);

  return (
    <View
      style={[
        styles.cell,
        {
          width: size,
          height: size,
          backgroundColor: cell ? cell.coverBg : theme.colors.surfaceElevated,
        },
      ]}
    >
      {resolvedUri ? (
        <Image
          source={{ uri: resolvedUri }}
          style={{ width: size, height: size }}
          resizeMode="cover"
        />
      ) : cell ? (
        <Ionicons name={cell.icon} size={iconSize} color={cell.coverAccent} />
      ) : (
        <Ionicons
          name="musical-note"
          size={Math.max(10, iconSize - 2)}
          color={theme.colors.textMuted}
        />
      )}
    </View>
  );
}

interface PlaylistCoverProps {
  covers: PlaylistCoverItem[];
  fallbackBg: string;
  fallbackAccent: string;
  size?: number;
  borderRadius?: number;
}

export function PlaylistCover({
  covers,
  fallbackBg,
  fallbackAccent,
  size = 48,
  borderRadius = 8,
}: PlaylistCoverProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  if (covers.length === 0) {
    return (
      <CoverArt
        backgroundColor={fallbackBg}
        accentColor={fallbackAccent}
        icon="musical-notes"
        size={size}
        borderRadius={borderRadius}
      />
    );
  }

  if (covers.length === 1) {
    const only = covers[0];
    return (
      <CoverArt
        backgroundColor={only.coverBg}
        accentColor={only.coverAccent}
        coverUrl={only.coverUrl}
        icon={only.icon}
        size={size}
        borderRadius={borderRadius}
      />
    );
  }

  const cells: (PlaylistCoverItem | null)[] = [
    covers[0] ?? null,
    covers[1] ?? null,
    covers[2] ?? null,
    covers[3] ?? null,
  ];
  const half = size / 2;
  const iconSize = Math.max(11, Math.round(half * 0.48));

  return (
    <View
      style={[
        styles.grid,
        {
          width: size,
          height: size,
          borderRadius,
        },
      ]}
    >
      {cells.map((cell, idx) => (
        <CollageCell key={idx} cell={cell} size={half} iconSize={iconSize} />
      ))}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: theme.colors.surfaceElevated,
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
}
