import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../constants/theme';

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
  borderRadius = theme.radius.sm,
  isActive = false,
}: CoverArtProps) {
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
      {coverUrl ? (
        <Image
          source={{ uri: coverUrl }}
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

const styles = StyleSheet.create({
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
