import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AddToPlaylistModal } from '../components/AddToPlaylistModal';
import { FullScreenPlayer } from '../components/FullScreenPlayer';
import { theme } from '../constants/theme';
import { AuthProvider } from '../context/AuthContext';
import { PlayerProvider } from '../context/PlayerContext';
import { PlaylistProvider } from '../context/PlaylistContext';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <PlayerProvider>
          <PlaylistProvider>
            <StatusBar style="light" />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: theme.colors.background },
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="(auth)" options={{ headerShown: false }} />
              <Stack.Screen
                name="playlist/[id]"
                options={{ headerShown: false }}
              />
            </Stack>
            <AddToPlaylistModal />
            <FullScreenPlayer />
          </PlaylistProvider>
        </PlayerProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
