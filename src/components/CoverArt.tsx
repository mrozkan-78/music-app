import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useSignedMediaUrl } from '../utils/signedMedia';

interface CoverArtProps {
  backgroundColor: string;
  accentColor: string;
  coverUrl?: string | null;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: number;
  borderRadius?: number;
  isActive?: boolean;
}

export function CoverArt({
  backgroundColor,
  accentColor,
  coverUrl,
  icon = 'musical-notes',
  size = 48,
  borderRadius = 8,
  isActive = false,
}: CoverArtProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const resolvedCoverUrl = useSignedMediaUrl(coverUrl);

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor,
          borderColor: isActive ? theme.colors.accent : 'rgba(255,255,255,0.08)',
        },
      ]}
    >
      {resolvedCoverUrl ? (
        <Image
          source={{ uri: resolvedCoverUrl }}
          style={{ width: size, height: size, borderRadius }}
          resizeMode="cover"
        />
      ) : (
        <>
          <View
            style={[
              styles.glow,
              {
                width: size * 0.62,
                height: size * 0.62,
                borderRadius: size,
                backgroundColor: accentColor,
              },
            ]}
          />
          <Ionicons
            name={icon}
            size={Math.round(size * 0.44)}
            color={accentColor}
          />
        </>
      )}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    opacity: 0.14,
  },
});
}
