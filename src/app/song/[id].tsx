import React, { useMemo, useEffect, useState } from 'react';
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
import { usePlayer } from '../../context/PlayerContext';
import { supabase } from '../../lib/supabase';
import { DbSongRow, mapDbSongRow } from '../../utils/format';

export default function SongDeepLinkScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const songId = Array.isArray(id) ? id[0] : id;

  const { songs, playSong, openFullPlayer } = usePlayer();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const openSong = async () => {
      if (!songId) {
        setError('Geçersiz şarkı bağlantısı.');
        return;
      }

      const existing = songs.find((s) => s.id === songId);
      if (existing) {
        playSong(existing);
        router.replace('/(tabs)');
        setTimeout(() => openFullPlayer(), 150);
        return;
      }

      const { data, error: fetchError } = await supabase
        .from('songs')
        .select(
          'id, title, artist, album, track_number, audio_url, cover_url, lyrics, created_at'
        )
        .eq('id', songId)
        .maybeSingle();

      if (cancelled) return;

      if (fetchError || !data) {
        setError('Şarkı bulunamadı veya kaldırılmış olabilir.');
        return;
      }

      const mapped = mapDbSongRow(data as DbSongRow, 0);
      playSong(mapped);
      router.replace('/(tabs)');
      setTimeout(() => openFullPlayer(), 150);
    };

    void openSong();
    return () => {
      cancelled = true;
    };
  }, [songId, songs, playSong, openFullPlayer]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {error ? (
        <View style={styles.centered}>
          <Ionicons
            name="musical-notes-outline"
            size={42}
            color={theme.colors.textMuted}
          />
          <Text style={styles.title}>Şarkı Açılamadı</Text>
          <Text style={styles.subtitle}>{error}</Text>
          <Pressable
            onPress={() => router.replace('/(tabs)')}
            style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
          >
            <Text style={styles.btnText}>Ana Sayfaya Dön</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.accent} />
          <Text style={styles.subtitle}>Şarkı açılıyor...</Text>
        </View>
      )}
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
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  subtitle: {
    fontSize: 14,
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
