import React, { useEffect } from 'react';
import * as Linking from 'expo-linking';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AddToPlaylistModal } from '../components/AddToPlaylistModal';
import { FullScreenPlayer } from '../components/FullScreenPlayer';
import { OfflineBanner } from '../components/OfflineBanner';
import { SongActionSheet } from '../components/SongActionSheet';
import { ToastBanner } from '../components/ToastBanner';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { DownloadProvider } from '../context/DownloadContext';
import { PlayerProvider } from '../context/PlayerContext';
import { PlaylistProvider } from '../context/PlaylistContext';
import { SettingsProvider, useAppTheme } from '../context/SettingsContext';
import { SongActionsProvider } from '../context/SongActionsContext';
import { isResetPasswordUrl } from '../utils/recoveryUrl';

function RecoveryLinkHandler() {
  const { processRecoveryUrl } = useAuth();

  useEffect(() => {
    const handleIncomingUrl = async (url: string | null) => {
      if (!url || !isResetPasswordUrl(url)) return;
      await processRecoveryUrl(url);
      router.replace('/reset-password');
    };

    void Linking.getInitialURL()
      .then((initialUrl) => handleIncomingUrl(initialUrl))
      .catch(() => {});

    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleIncomingUrl(url);
    });

    return () => {
      sub.remove();
    };
  }, [processRecoveryUrl]);

  return null;
}

function ThemedRootNavigator() {
  const { theme, isDark } = useAppTheme();

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <OfflineBanner />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="playlist/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="stats" options={{ headerShown: false }} />
        <Stack.Screen name="artist/[name]" options={{ headerShown: false }} />
        <Stack.Screen name="album/[name]" options={{ headerShown: false }} />
        <Stack.Screen name="admin/music" options={{ headerShown: false }} />
        <Stack.Screen name="song/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="join/[code]" options={{ headerShown: false }} />
        <Stack.Screen name="reset-password" options={{ headerShown: false }} />
        <Stack.Screen name="for-you" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="edit-profile" options={{ headerShown: false }} />
      </Stack>
      <AddToPlaylistModal />
      <FullScreenPlayer />
      <SongActionSheet host="root" />
      <ToastBanner />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <SettingsProvider>
          <RecoveryLinkHandler />
          <DownloadProvider>
            <PlayerProvider>
              <PlaylistProvider>
                <SongActionsProvider>
                  <ThemedRootNavigator />
                </SongActionsProvider>
              </PlaylistProvider>
            </PlayerProvider>
          </DownloadProvider>
        </SettingsProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
