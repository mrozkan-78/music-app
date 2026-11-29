import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { usePlayer } from '../context/PlayerContext';

export function ToastBanner() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { toastMessage } = usePlayer();
  const insets = useSafeAreaInsets();

  if (!toastMessage) return null;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrapper,
        { bottom: Math.max(insets.bottom, 16) + 92 },
      ]}
    >
      <View style={styles.pill}>
        <Ionicons
          name="checkmark-circle"
          size={16}
          color={theme.colors.accent}
        />
        <Text numberOfLines={1} style={styles.text}>
          {toastMessage}
        </Text>
      </View>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  text: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
});
}
