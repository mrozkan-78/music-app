import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../constants/theme';
import { useDownloads } from '../context/DownloadContext';

export function OfflineBanner() {
  const { isOffline } = useDownloads();
  const insets = useSafeAreaInsets();

  if (!isOffline) return null;

  return (
    <View
      style={[
        styles.banner,
        { paddingTop: Math.max(insets.top, 8) },
      ]}
      accessibilityRole="alert"
    >
      <Ionicons name="cloud-offline-outline" size={14} color="#FDE68A" />
      <Text numberOfLines={1} style={styles.text}>
        Çevrimdışısın · Sadece indirilen şarkılar çalınabilir
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: 7,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: '#2A2112',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(251, 191, 36, 0.28)',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FDE68A',
  },
});
