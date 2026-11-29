import React, { useMemo, useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CoverArt } from '../../components/CoverArt';
import { DynamicBackdrop } from '../../components/DynamicBackdrop';
import { MiniPlayer } from '../../components/MiniPlayer';
import { SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { usePlayer } from '../../context/PlayerContext';
import { supabase } from '../../lib/supabase';
import { Song } from '../../types/music';
import { DbSongRow, mapDbSongRow } from '../../utils/format';

export default function AlbumScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { name, artist } = useLocalSearchParams<{
    name: string;
    artist?: string;
  }>();
  const rawAlbum = Array.isArray(name) ? name[0] : name;
  const rawArtist = Array.isArray(artist) ? artist[0] : artist;
  const albumName = rawAlbum ? decodeURIComponent(rawAlbum) : '';
  const artistParam = rawArtist ? decodeURIComponent(rawArtist) : '';

  const { playQueue, addManyToQueue } = usePlayer();
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadAlbum = useCallback(async () => {
    if (!albumName) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    let query = supabase
      .from('songs')
      .select(
        'id, title, artist, album, track_number, audio_url, cover_url, dominant_color, created_at'
      )
      .ilike('album', albumName);

    if (artistParam) {
      query = query.ilike('artist', artistParam);
    }

    const { data, error } = await query
      .order('track_number', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true });

    if (error) {
      setErrorMessage(
        'Albüm şarkıları yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.'
      );
      setLoading(false);
      return;
    }

    setSongs(((data ?? []) as DbSongRow[]).map(mapDbSongRow));
    setLoading(false);
  }, [albumName, artistParam]);

  useEffect(() => {
    void loadAlbum();
  }, [loadAlbum]);

  const firstSong = songs[0];
  const displayArtist = firstSong?.artist ?? artistParam ?? 'Bilinmiyor';
  const heroDominantColor =
    songs.find((s) => Boolean(s.dominantColor))?.dominantColor ?? null;
  const heroFallbackCover = firstSong?.coverUrl ?? null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <DynamicBackdrop
        color={heroDominantColor}
        fallbackCoverUrl={heroFallbackCover}
        variant="header"
        headerHeight={340}
      />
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
        <Text style={styles.topTitle}>Albüm</Text>
        <View style={styles.topSpacer} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading && songs.length > 0}
            onRefresh={() => void loadAlbum()}
            tintColor={theme.colors.accent}
          />
        }
      >
        <View style={styles.hero}>
          <CoverArt
            backgroundColor={firstSong?.coverBg ?? '#1B2A24'}
            accentColor={firstSong?.coverAccent ?? theme.colors.accent}
            coverUrl={firstSong?.coverUrl ?? null}
            icon={firstSong?.icon ?? 'disc'}
            size={156}
            borderRadius={theme.radius.lg}
          />

          <Text style={styles.albumTitle}>{albumName}</Text>

          <Pressable
            onPress={() =>
              router.push({
                pathname: '/artist/[name]',
                params: { name: displayArtist },
              })
            }
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text style={styles.artistLink}>{displayArtist}</Text>
          </Pressable>

          <Text style={styles.albumMeta}>
            {songs.length} şarkı · Süre çalarken hesaplanır
          </Text>

          <View style={styles.heroActions}>
            <Pressable
              onPress={() => playQueue(songs, 0, undefined, albumName)}
              disabled={songs.length === 0}
              style={({ pressed }) => [
                styles.playBtn,
                songs.length === 0 && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="play"
                size={16}
                color={theme.colors.background}
                style={{ marginLeft: 2 }}
              />
              <Text style={styles.playBtnText}>Tümünü çal</Text>
            </Pressable>

            <Pressable
              onPress={() => addManyToQueue(songs, albumName)}
              disabled={songs.length === 0}
              style={({ pressed }) => [
                styles.queueAllBtn,
                songs.length === 0 && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="list-outline"
                size={16}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.queueAllText}>Tümünü sıraya ekle</Text>
            </Pressable>
          </View>
        </View>

        {loading && songs.length === 0 ? (
          <SongListSkeleton count={4} />
        ) : errorMessage ? (
          <StateView
            icon="cloud-offline-outline"
            title="Bağlantı Sorunu"
            subtitle={errorMessage}
            actionLabel="Tekrar dene"
            onAction={() => void loadAlbum()}
            tone="error"
          />
        ) : songs.length === 0 ? (
          <StateView
            icon="disc-outline"
            title="Albümde şarkı bulunamadı"
            subtitle="Bu albüme henüz parça eklenmemiş."
          />
        ) : (
          songs.map((song, index) => (
            <View key={song.id} style={styles.trackRowWrap}>
              <Text style={styles.trackNum}>
                {song.trackNumber ?? index + 1}
              </Text>
              <View style={styles.trackRowInner}>
                <SongRow
                  song={song}
                  onPressOverride={() =>
                    playQueue(songs, index, undefined, albumName)
                  }
                />
              </View>
            </View>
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
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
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
  topTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  topSpacer: {
    width: 38,
  },
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xl,
  },
  hero: {
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  albumTitle: {
    marginTop: 16,
    fontSize: 22,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  artistLink: {
    marginTop: 6,
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  albumMeta: {
    marginTop: 6,
    fontSize: theme.typography.micro,
    color: theme.colors.textMuted,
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
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: theme.radius.full,
  },
  queueAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: theme.radius.full,
  },
  queueAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  playBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  trackRowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trackNum: {
    width: 24,
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textMuted,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    marginRight: 4,
  },
  trackRowInner: {
    flex: 1,
  },
  pressed: {
    opacity: 0.72,
  },
});
}
