import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '../context/SettingsContext';
import { buildGradientColors, isValidHexColor } from '../utils/color';
import { useSignedMediaUrl } from '../utils/signedMedia';

interface DynamicBackdropProps {
  color?: string | null;
  fallbackCoverUrl?: string | null;
  variant?: 'full' | 'header';
  headerHeight?: number;
}

/**
 * Renders a smooth cross-fading vertical gradient from `color` into the active theme background.
 * When `color` is absent and `fallbackCoverUrl` is provided, renders a blurred cover image
 * under a theme-appropriate vertical scrim so foreground text always maintains >= 4.5 contrast.
 */
export function DynamicBackdrop({
  color,
  fallbackCoverUrl,
  variant = 'full',
  headerHeight = 320,
}: DynamicBackdropProps) {
  const { theme, isDark } = useAppTheme();
  const validColor = isValidHexColor(color) ? color : null;
  const resolvedFallbackUri = useSignedMediaUrl(
    validColor ? null : fallbackCoverUrl
  );

  const [prevColor, setPrevColor] = useState<string | null>(validColor);
  const [activeColor, setActiveColor] = useState<string | null>(validColor);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (validColor === activeColor) return;
    setPrevColor(activeColor);
    setActiveColor(validColor);
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 360,
      useNativeDriver: true,
    }).start();
  }, [validColor, activeColor, fadeAnim]);

  const prevGradient = useMemo(
    () => buildGradientColors(prevColor, theme.colors.background, isDark),
    [prevColor, theme.colors.background, isDark]
  );
  const activeGradient = useMemo(
    () => buildGradientColors(activeColor, theme.colors.background, isDark),
    [activeColor, theme.colors.background, isDark]
  );

  const containerStyle =
    variant === 'header'
      ? [styles.headerContainer, { height: headerHeight }]
      : styles.fullContainer;

  const locations =
    variant === 'header'
      ? ([0, 0.55, 1] as const)
      : ([0, 0.48, 0.92] as const);

  const scrimColors = isDark
    ? ([
        'rgba(10, 10, 12, 0.42)',
        'rgba(10, 10, 12, 0.84)',
        theme.colors.background,
      ] as const)
    : ([
        'rgba(246, 247, 249, 0.68)',
        'rgba(246, 247, 249, 0.9)',
        theme.colors.background,
      ] as const);

  return (
    <View pointerEvents="none" style={containerStyle}>
      {!activeColor && resolvedFallbackUri ? (
        <>
          <Image
            source={{ uri: resolvedFallbackUri }}
            blurRadius={Platform.OS === 'ios' ? 42 : 24}
            resizeMode="cover"
            style={styles.fill}
          />
          <LinearGradient
            colors={scrimColors}
            locations={locations}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.fill}
          />
        </>
      ) : (
        <>
          <LinearGradient
            colors={prevGradient}
            locations={locations}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.fill}
          />
          <Animated.View style={[styles.fill, { opacity: fadeAnim }]}>
            <LinearGradient
              colors={activeGradient}
              locations={locations}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.fill}
            />
          </Animated.View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fullContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  headerContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});
