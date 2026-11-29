import React, { useMemo, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePlaylists } from '../../context/PlaylistContext';

export default function JoinPlaylistScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { code } = useLocalSearchParams<{ code: string }>();
  const inviteCode = Array.isArray(code) ? code[0] : code;

  const { user, isLoading: authLoading } = useAuth();
  const { joinPlaylistByCode } = usePlaylists();

  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (authLoading || !user || attemptedRef.current) return;
    if (!inviteCode?.trim()) {
      setError('Geçersiz davet bağlantısı.');
      return;
    }

    attemptedRef.current = true;
    setJoining(true);
    setError(null);

    void joinPlaylistByCode(inviteCode).then(({ playlistId, error: joinErr }) => {
      setJoining(false);
      if (joinErr || !playlistId) {
        setError(joinErr || 'Playliste katılınamadı.');
        return;
      }
      router.replace({
        pathname: '/playlist/[id]',
        params: { id: playlistId },
      });
    });
  }, [authLoading, user, inviteCode, joinPlaylistByCode]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.centered}>
        {authLoading || joining ? (
          <>
            <ActivityIndicator size="large" color={theme.colors.accent} />
            <Text style={styles.subtitle}>Ortak playliste katılınıyor...</Text>
          </>
        ) : !user ? (
          <>
            <Ionicons
              name="people-outline"
              size={44}
              color={theme.colors.accent}
            />
            <Text style={styles.title}>Ortak Playlist Daveti</Text>
            <Text style={styles.subtitle}>
              Bu ortak playliste katılmak için önce hesabına giriş yapmalısın.
            </Text>
            <Pressable
              onPress={() => router.push('/(auth)/login')}
              style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
            >
              <Text style={styles.btnText}>Giriş Yap</Text>
            </Pressable>
          </>
        ) : error ? (
          <>
            <Ionicons
              name="alert-circle-outline"
              size={44}
              color={theme.colors.danger}
            />
            <Text style={styles.title}>Katılınamadı</Text>
            <Text style={styles.subtitle}>{error}</Text>
            <Pressable
              onPress={() => router.replace('/(tabs)/library')}
              style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
            >
              <Text style={styles.btnText}>Kitaplığa Dön</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
    gap: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  btn: {
    marginTop: 8,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accent,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  pressed: {
    opacity: 0.72,
  },
});
}
