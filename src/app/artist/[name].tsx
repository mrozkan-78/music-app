import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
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
import { SectionHeader } from '../../components/SectionHeader';
import { SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { supabase } from '../../lib/supabase';
import { ArtistProfile, Song } from '../../types/music';
import { DbSongRow, mapDbSongRow } from '../../utils/format';
import { useSignedMediaUrl } from '../../utils/signedMedia';

interface AlbumSummary {
  name: string;
  songs: Song[];
  coverUrl: string | null;
  coverBg: string;
  coverAccent: string;
  icon: Song['icon'];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'S').toUpperCase();
}

export default function ArtistScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { name } = useLocalSearchParams<{ name: string }>();
  const rawName = Array.isArray(name) ? name[0] : name;
  const artistName = rawName ? decodeURIComponent(rawName) : '';

  const { user } = useAuth();
  const { playQueue, playShuffledQueue, startArtistRadio } = usePlayer();

  const [artistProfile, setArtistProfile] = useState<ArtistProfile | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadArtist = useCallback(async () => {
    if (!artistName) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    const [profileRes, songsRes] = await Promise.all([
      supabase
        .from('artists')
        .select('id, name, image_url, bio, dominant_color')
        .ilike('name', artistName)
        .maybeSingle(),
      supabase
        .from('songs')
        .select(
          'id, title, artist, album, track_number, audio_url, cover_url, dominant_color, created_at'
        )
        .ilike('artist', artistName)
        .order('created_at', { ascending: true }),
    ]);

    if (songsRes.error) {
      setErrorMessage(
        'Sanatçı bilgileri yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.'
      );
      setLoading(false);
      return;
    }

    const mappedSongs = ((songsRes.data ?? []) as DbSongRow[]).map(mapDbSongRow);
    setSongs(mappedSongs);

    if (profileRes.data) {
      setArtistProfile({
        id: profileRes.data.id,
        name: profileRes.data.name,
        imageUrl: profileRes.data.image_url,
        bio: profileRes.data.bio,
        dominantColor: profileRes.data.dominant_color ?? null,
      });
    } else {
      setArtistProfile({
        name: mappedSongs[0]?.artist ?? artistName,
        imageUrl: null,
        bio: null,
        dominantColor: null,
      });
    }

    if (user && mappedSongs.length > 0) {
      const songIds = mappedSongs.map((s) => s.id);
      const { data: historyRows } = await supabase
        .from('listening_history')
        .select('song_id')
        .eq('user_id', user.id)
        .in('song_id', songIds);

      const counts: Record<string, number> = {};
      (historyRows ?? []).forEach((row: { song_id: string }) => {
        counts[row.song_id] = (counts[row.song_id] ?? 0) + 1;
      });
      setPlayCounts(counts);
    } else {
      setPlayCounts({});
    }

    setLoading(false);
  }, [artistName, user]);

  useEffect(() => {
    void loadArtist();
  }, [loadArtist]);

  const popularSongs = useMemo(() => {
    const hasPlays = Object.keys(playCounts).length > 0;
    if (!hasPlays) return songs;
    return [...songs].sort((a, b) => {
      const diff = (playCounts[b.id] ?? 0) - (playCounts[a.id] ?? 0);
      if (diff !== 0) return diff;
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      return aTime - bTime;
    });
  }, [songs, playCounts]);

  const albums = useMemo<AlbumSummary[]>(() => {
    const map = new Map<string, AlbumSummary>();
    for (const song of songs) {
      const albumName = song.album?.trim();
      if (!albumName) continue;
      const key = albumName.toLocaleLowerCase('tr-TR');
      const existing = map.get(key);
      if (existing) {
        existing.songs.push(song);
        if (!existing.coverUrl && song.coverUrl) {
          existing.coverUrl = song.coverUrl;
        }
      } else {
        map.set(key, {
          name: albumName,
          songs: [song],
          coverUrl: song.coverUrl,
          coverBg: song.coverBg,
          coverAccent: song.coverAccent,
          icon: song.icon,
        });
      }
    }
    return Array.from(map.values());
  }, [songs]);

  const displayName = artistProfile?.name ?? artistName;
  const resolvedArtistImageUri = useSignedMediaUrl(
    artistProfile?.imageUrl ?? null
  );
  const heroDominantColor =
    artistProfile?.dominantColor ??
    popularSongs.find((s) => Boolean(s.dominantColor))?.dominantColor ??
    null;
  const heroFallbackCover =
    artistProfile?.imageUrl ??
    popularSongs.find((s) => Boolean(s.coverUrl))?.coverUrl ??
    null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <DynamicBackdrop
        color={heroDominantColor}
        fallbackCoverUrl={heroFallbackCover}
        variant="header"
        headerHeight={320}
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
        <Text numberOfLines={1} style={styles.topTitle}>
          Sanatçı
        </Text>
        <View style={styles.topSpacer} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading && songs.length > 0}
            onRefresh={() => void loadArtist()}
            tintColor={theme.colors.accent}
          />
        }
      >
        <View style={styles.hero}>
          {resolvedArtistImageUri ? (
            <Image
              source={{ uri: resolvedArtistImageUri }}
              style={styles.artistImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitials}>
                {getInitials(displayName)}
              </Text>
              <View style={styles.avatarBadge}>
                <Ionicons
                  name="musical-notes"
                  size={13}
                  color={theme.colors.background}
                />
              </View>
            </View>
          )}

          <Text style={styles.artistName}>{displayName}</Text>
          <Text style={styles.artistStats}>
            {songs.length} şarkı
            {albums.length > 0 ? ` · ${albums.length} albüm` : ''}
          </Text>

          {artistProfile?.bio ? (
            <Text style={styles.artistBio}>{artistProfile.bio}</Text>
          ) : null}

          <View style={styles.actionRow}>
            <Pressable
              onPress={() => playQueue(popularSongs, 0)}
              disabled={popularSongs.length === 0}
              style={({ pressed }) => [
                styles.playBtn,
                popularSongs.length === 0 && styles.disabledBtn,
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
              onPress={() => playShuffledQueue(popularSongs)}
              disabled={popularSongs.length === 0}
              style={({ pressed }) => [
                styles.shuffleBtn,
                popularSongs.length === 0 && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="shuffle"
                size={16}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.shuffleBtnText}>Karıştır</Text>
            </Pressable>

            <Pressable
              onPress={() => startArtistRadio(displayName)}
              disabled={popularSongs.length === 0}
              style={({ pressed }) => [
                styles.shuffleBtn,
                popularSongs.length === 0 && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Sanatçı radyosunu başlat"
            >
              <Ionicons
                name="radio-outline"
                size={16}
                color={theme.colors.accent}
              />
              <Text style={styles.shuffleBtnText}>Radyo</Text>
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
            onAction={() => void loadArtist()}
            tone="error"
          />
        ) : popularSongs.length === 0 ? (
          <StateView
            icon="musical-note-outline"
            title="Şarkı bulunamadı"
            subtitle="Bu sanatçıya ait henüz kayıtlı şarkı yok."
          />
        ) : (
          <>
            <View style={styles.section}>
              <SectionHeader
                title="Popüler Şarkılar"
                subtitle={`${popularSongs.length} parça`}
              />
              {popularSongs.map((song, index) => (
                <SongRow
                  key={song.id}
                  song={song}
                  onPressOverride={() => playQueue(popularSongs, index)}
                />
              ))}
            </View>

            {albums.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Albümler"
                  subtitle={`${albums.length} albüm`}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.albumList}
                >
                  {albums.map((album) => (
                    <Pressable
                      key={album.name}
                      onPress={() =>
                        router.push({
                          pathname: '/album/[name]',
                          params: { name: album.name, artist: displayName },
                        })
                      }
                      style={({ pressed }) => [
                        styles.albumCard,
                        pressed && styles.pressed,
                      ]}
                    >
                      <CoverArt
                        backgroundColor={album.coverBg}
                        accentColor={album.coverAccent}
                        coverUrl={album.coverUrl}
                        icon={album.icon}
                        size={128}
                        borderRadius={theme.radius.md}
                      />
                      <Text numberOfLines={1} style={styles.albumTitle}>
                        {album.name}
                      </Text>
                      <Text style={styles.albumMeta}>
                        {album.songs.length} şarkı
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </>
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
  artistImage: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  avatarPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 38,
    fontWeight: '700',
    color: theme.colors.accent,
  },
  avatarBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.colors.background,
  },
  artistName: {
    marginTop: 14,
    fontSize: 24,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  artistStats: {
    marginTop: 4,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  artistBio: {
    marginTop: 10,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: theme.spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: theme.radius.full,
  },
  playBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  shuffleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: theme.radius.full,
  },
  shuffleBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  section: {
    marginBottom: theme.spacing.xl,
  },
  albumList: {
    gap: 14,
  },
  albumCard: {
    width: 128,
  },
  albumTitle: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  albumMeta: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  pressed: {
    opacity: 0.72,
  },
});
}
