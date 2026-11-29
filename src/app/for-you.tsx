import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MiniPlayer } from '../components/MiniPlayer';
import { PlaylistCover } from '../components/PlaylistCover';
import { SongRow } from '../components/SongRow';
import { StateView } from '../components/StateView';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { usePlaylists } from '../context/PlaylistContext';
import { PlaylistCoverItem } from '../types/music';
import { triggerHaptic } from '../utils/haptics';

function formatTurkishDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export default function ForYouScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuth();
  const {
    dailyMixSongs,
    dailyMixDateKey,
    refreshDailyMix,
    playQueue,
    playShuffledQueue,
    showToast,
  } = usePlayer();
  const { createPlaylistWithSongs } = usePlaylists();
  const [saving, setSaving] = useState(false);

  const previewCovers = useMemo<PlaylistCoverItem[]>(
    () =>
      dailyMixSongs.slice(0, 4).map((s) => ({
        coverUrl: s.coverUrl,
        coverBg: s.coverBg,
        coverAccent: s.coverAccent,
        icon: s.icon,
      })),
    [dailyMixSongs]
  );

  const handleSaveAsPlaylist = async () => {
    if (!user) {
      router.push('/(auth)/login');
      return;
    }
    if (dailyMixSongs.length === 0 || saving) return;

    setSaving(true);
    const shortDate = dailyMixDateKey.split('-').slice(1).reverse().join('.');
    const name = `Senin için · ${shortDate}`;
    const { playlist, error } = await createPlaylistWithSongs(
      name,
      dailyMixSongs.map((s) => s.id)
    );
    setSaving(false);

    if (error || !playlist) {
      showToast(error ?? 'Playlist kaydedilemedi');
      return;
    }

    triggerHaptic('success');
    showToast(`"${playlist.name}" kaydedildi`);
    router.push({ pathname: '/playlist/[id]', params: { id: playlist.id } });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Geri dön"
        >
          <Ionicons
            name="chevron-back"
            size={22}
            color={theme.colors.textPrimary}
          />
        </Pressable>

        <Text style={styles.topTitle}>Senin için</Text>

        <Pressable
          onPress={() => {
            triggerHaptic('light');
            refreshDailyMix();
          }}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Listeyi yenile"
        >
          <Ionicons
            name="refresh-outline"
            size={20}
            color={theme.colors.textPrimary}
          />
        </Pressable>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <PlaylistCover
            covers={previewCovers}
            fallbackBg="#1A2421"
            fallbackAccent={theme.colors.accent}
            size={156}
            borderRadius={theme.radius.lg}
          />

          <View style={styles.badge}>
            <Ionicons name="sparkles" size={12} color={theme.colors.accent} />
            <Text style={styles.badgeText}>Günlük Karışık</Text>
          </View>

          <Text style={styles.title}>Senin için</Text>
          <Text style={styles.subtitle}>
            {formatTurkishDate(dailyMixDateKey)} · {dailyMixSongs.length} şarkı
          </Text>
          <Text style={styles.caption}>
            Dinleme geçmişin, favorilerin ve yeni eklenenlere göre hazırlandı.
          </Text>

          <View style={styles.heroActions}>
            <Pressable
              onPress={() => playQueue(dailyMixSongs, 0, undefined, 'Senin için')}
              disabled={dailyMixSongs.length === 0}
              style={({ pressed }) => [
                styles.playBtn,
                dailyMixSongs.length === 0 && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="play"
                size={16}
                color={theme.colors.background}
                style={{ marginLeft: 2 }}
              />
              <Text style={styles.playBtnText}>Çal</Text>
            </Pressable>

            <Pressable
              onPress={() => playShuffledQueue(dailyMixSongs, 'Senin için')}
              disabled={dailyMixSongs.length === 0}
              style={({ pressed }) => [
                styles.secondaryBtn,
                dailyMixSongs.length === 0 && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="shuffle"
                size={16}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.secondaryBtnText}>Karıştır</Text>
            </Pressable>

            <Pressable
              onPress={() => void handleSaveAsPlaylist()}
              disabled={dailyMixSongs.length === 0 || saving}
              style={({ pressed }) => [
                styles.secondaryBtn,
                (dailyMixSongs.length === 0 || saving) && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={theme.colors.accent} />
              ) : (
                <Ionicons
                  name="bookmark-outline"
                  size={16}
                  color={theme.colors.textPrimary}
                />
              )}
              <Text style={styles.secondaryBtnText}>
                Playlist olarak kaydet
              </Text>
            </Pressable>
          </View>
        </View>

        {dailyMixSongs.length === 0 ? (
          <StateView
            icon="sparkles-outline"
            title="Henüz öneri yok"
            subtitle="Katalogda şarkı eklendiğinde sana özel günlük karışık burada görünecek."
          />
        ) : (
          dailyMixSongs.map((song, index) => (
            <SongRow
              key={song.id}
              song={song}
              onPressOverride={() =>
                playQueue(dailyMixSongs, index, undefined, 'Senin için')
              }
            />
          ))
        )}
      </ScrollView>

      <MiniPlayer />
    </SafeAreaView>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.xs,
    paddingBottom: theme.spacing.sm,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: theme.spacing.md,
    paddingBottom: 24,
  },
  hero: {
    alignItems: 'center',
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.lg,
  },
  badge: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  title: {
    marginTop: 10,
    fontSize: 24,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  caption: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.textMuted,
    textAlign: 'center',
    maxWidth: 300,
  },
  heroActions: {
    marginTop: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: theme.radius.full,
  },
  playBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.full,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  disabledBtn: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.72,
  },
});
}
