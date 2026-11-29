import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CoverArt } from '../../components/CoverArt';
import { PlaylistCover } from '../../components/PlaylistCover';
import { SectionHeader } from '../../components/SectionHeader';
import { SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { usePlaylists } from '../../context/PlaylistContext';
import { useSongActions } from '../../context/SongActionsContext';
import { supabase } from '../../lib/supabase';
import { Playlist, Song } from '../../types/music';
import { DbSongRow, mapDbSongRow } from '../../utils/format';
import {
  addRecentQuery,
  addRecentSong,
  ArtistGroup,
  BestResult,
  clearRecentSearches,
  groupArtistsFromSongs,
  loadRecentSearches,
  normalizeTurkish,
  pickBestResult,
  RecentSearchItem,
  removeRecentItem,
} from '../../utils/search';

type SearchFilter = 'all' | 'songs' | 'artists' | 'playlists';

const FILTER_CHIPS: { key: SearchFilter; label: string }[] = [
  { key: 'all', label: 'Tümü' },
  { key: 'songs', label: 'Şarkılar' },
  { key: 'artists', label: 'Sanatçılar' },
  { key: 'playlists', label: 'Playlistler' },
];

export default function SearchScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuth();
  const {
    songs: catalogSongs,
    songsLoading,
    songsError,
    refreshSongs,
    playSong,
    playQueue,
  } = usePlayer();
  const { playlists } = usePlaylists();
  const { openSongActions } = useSongActions();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [fetchedSongs, setFetchedSongs] = useState<Song[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentItems, setRecentItems] = useState<RecentSearchItem[]>([]);
  const requestIdRef = useRef(0);

  const trimmedQuery = query.trim();
  const normalizedDebounced = normalizeTurkish(debouncedQuery);

  const reloadRecents = useCallback(async () => {
    const items = await loadRecentSearches(user?.id);
    setRecentItems(items);
  }, [user?.id]);

  useEffect(() => {
    void reloadRecents();
  }, [reloadRecents]);

  useFocusEffect(
    useCallback(() => {
      void reloadRecents();
    }, [reloadRecents])
  );

  const runSearch = useCallback(async (rawQuery: string) => {
    const norm = normalizeTurkish(rawQuery);
    if (!norm) {
      setFetchedSongs([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    const requestId = ++requestIdRef.current;
    setSearching(true);
    setSearchError(null);

    const { data, error } = await supabase
      .from('songs')
      .select(
        'id, title, artist, album, track_number, audio_url, cover_url, created_at'
      )
      .order('title', { ascending: true });

    if (requestId !== requestIdRef.current) return;

    if (error) {
      setSearchError(
        'Arama yapılamadı. İnternet bağlantını kontrol edip tekrar dene.'
      );
      setFetchedSongs([]);
      setSearching(false);
      return;
    }

    const mapped = ((data ?? []) as DbSongRow[]).map(mapDbSongRow);
    setFetchedSongs(mapped);
    setSearching(false);
  }, []);

  useEffect(() => {
    if (!trimmedQuery) {
      requestIdRef.current += 1;
      setDebouncedQuery('');
      setFetchedSongs([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(() => {
      setDebouncedQuery(trimmedQuery);
      void runSearch(trimmedQuery);
    }, 300);

    return () => clearTimeout(timer);
  }, [trimmedQuery, runSearch]);

  const allSearchableSongs =
    fetchedSongs.length > 0 ? fetchedSongs : catalogSongs;

  const matchedSongs = useMemo(() => {
    if (!normalizedDebounced) return [];
    return allSearchableSongs.filter(
      (song) =>
        normalizeTurkish(song.title).includes(normalizedDebounced) ||
        normalizeTurkish(song.artist).includes(normalizedDebounced)
    );
  }, [allSearchableSongs, normalizedDebounced]);

  const matchedArtists = useMemo<ArtistGroup[]>(() => {
    if (!normalizedDebounced) return [];
    const grouped = groupArtistsFromSongs(allSearchableSongs);
    return grouped.filter((group) =>
      normalizeTurkish(group.name).includes(normalizedDebounced)
    );
  }, [allSearchableSongs, normalizedDebounced]);

  const matchedPlaylists = useMemo<Playlist[]>(() => {
    if (!normalizedDebounced || !user) return [];
    return playlists.filter(
      (pl) =>
        normalizeTurkish(pl.name).includes(normalizedDebounced) ||
        normalizeTurkish(pl.description ?? '').includes(normalizedDebounced)
    );
  }, [playlists, normalizedDebounced, user]);

  const bestResult = useMemo<BestResult | null>(
    () =>
      pickBestResult(
        debouncedQuery,
        matchedSongs,
        matchedArtists,
        matchedPlaylists
      ),
    [debouncedQuery, matchedSongs, matchedArtists, matchedPlaylists]
  );

  const handleRecordQuery = useCallback(
    async (text: string) => {
      const updated = await addRecentQuery(user?.id, text);
      setRecentItems(updated);
    },
    [user?.id]
  );

  const handlePlaySearchedSong = useCallback(
    (song: Song) => {
      playSong(song);
      void addRecentSong(user?.id, song).then(setRecentItems);
    },
    [playSong, user?.id]
  );

  const handleOpenArtist = useCallback(
    (artist: ArtistGroup) => {
      if (trimmedQuery) {
        void handleRecordQuery(trimmedQuery);
      }
      router.push({
        pathname: '/artist/[name]',
        params: { name: artist.name },
      });
    },
    [trimmedQuery, handleRecordQuery]
  );

  const handlePlayArtist = useCallback(
    (artist: ArtistGroup) => {
      if (trimmedQuery) {
        void handleRecordQuery(trimmedQuery);
      }
      playQueue(artist.songs, 0);
    },
    [trimmedQuery, handleRecordQuery, playQueue]
  );

  const handleOpenPlaylist = useCallback(
    (playlist: Playlist) => {
      if (trimmedQuery) {
        void handleRecordQuery(trimmedQuery);
      }
      router.push({
        pathname: '/playlist/[id]',
        params: { id: playlist.id },
      });
    },
    [trimmedQuery, handleRecordQuery]
  );

  const handleRemoveRecent = async (itemId: string) => {
    const updated = await removeRecentItem(user?.id, itemId);
    setRecentItems(updated);
  };

  const handleClearRecents = async () => {
    await clearRecentSearches(user?.id);
    setRecentItems([]);
  };

  const handleRefresh = () => {
    if (trimmedQuery) {
      void runSearch(trimmedQuery);
    } else {
      void refreshSongs();
      void reloadRecents();
    }
  };

  const isActiveSearch = trimmedQuery.length > 0;
  const isWaitingForDebounce =
    isActiveSearch && trimmedQuery !== debouncedQuery;
  const isBusy = isActiveSearch
    ? searching || isWaitingForDebounce
    : songsLoading && catalogSongs.length === 0;
  const activeError = isActiveSearch ? searchError : songsError;
  const totalMatchCount =
    matchedSongs.length + matchedArtists.length + matchedPlaylists.length;

  const renderBestResultCard = (item: BestResult) => {
    if (item.kind === 'song') {
      return (
        <Pressable
          onPress={() => handlePlaySearchedSong(item.song)}
          onLongPress={() => openSongActions(item.song)}
          delayLongPress={300}
          style={({ pressed }) => [
            styles.bestCard,
            pressed && styles.bestCardPressed,
          ]}
        >
          <CoverArt
            backgroundColor={item.song.coverBg}
            accentColor={item.song.coverAccent}
            coverUrl={item.song.coverUrl}
            icon={item.song.icon}
            size={76}
            borderRadius={theme.radius.md}
          />
          <View style={styles.bestMeta}>
            <Text style={styles.bestBadge}>EN İYİ SONUÇ · ŞARKI</Text>
            <Text numberOfLines={1} style={styles.bestTitle}>
              {item.song.title}
            </Text>
            <Text numberOfLines={1} style={styles.bestSubtitle}>
              {item.song.artist}
            </Text>
          </View>
          <View style={styles.bestPlayBtn}>
            <Ionicons
              name="play"
              size={20}
              color={theme.colors.background}
              style={{ marginLeft: 2 }}
            />
          </View>
        </Pressable>
      );
    }

    if (item.kind === 'artist') {
      return (
        <Pressable
          onPress={() => handleOpenArtist(item.artist)}
          style={({ pressed }) => [
            styles.bestCard,
            pressed && styles.bestCardPressed,
          ]}
        >
          <View
            style={[
              styles.bestArtistAvatar,
              { backgroundColor: item.artist.coverBg },
            ]}
          >
            <Ionicons
              name="person"
              size={30}
              color={item.artist.coverAccent}
            />
          </View>
          <View style={styles.bestMeta}>
            <Text style={styles.bestBadge}>EN İYİ SONUÇ · SANATÇI</Text>
            <Text numberOfLines={1} style={styles.bestTitle}>
              {item.artist.name}
            </Text>
            <Text numberOfLines={1} style={styles.bestSubtitle}>
              {item.artist.songCount} şarkı
            </Text>
          </View>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              handlePlayArtist(item.artist);
            }}
            hitSlop={8}
            style={styles.bestPlayBtn}
          >
            <Ionicons
              name="play"
              size={20}
              color={theme.colors.background}
              style={{ marginLeft: 2 }}
            />
          </Pressable>
        </Pressable>
      );
    }

    return (
      <Pressable
        onPress={() => handleOpenPlaylist(item.playlist)}
        style={({ pressed }) => [
          styles.bestCard,
          pressed && styles.bestCardPressed,
        ]}
      >
        <PlaylistCover
          covers={item.playlist.previewCovers}
          fallbackBg={item.playlist.coverBg}
          fallbackAccent={item.playlist.coverAccent}
          size={76}
          borderRadius={theme.radius.md}
        />
        <View style={styles.bestMeta}>
          <Text style={styles.bestBadge}>EN İYİ SONUÇ · PLAYLİST</Text>
          <Text numberOfLines={1} style={styles.bestTitle}>
            {item.playlist.name}
          </Text>
          <Text numberOfLines={1} style={styles.bestSubtitle}>
            {item.playlist.songCount} şarkı
          </Text>
        </View>
        <Ionicons
          name="chevron-forward"
          size={22}
          color={theme.colors.textSecondary}
        />
      </Pressable>
    );
  };

  const renderArtistRow = (artist: ArtistGroup) => (
    <Pressable
      key={artist.key}
      onPress={() => handleOpenArtist(artist)}
      style={({ pressed }) => [
        styles.entityRow,
        pressed && styles.entityRowPressed,
      ]}
    >
      <View style={[styles.artistAvatar, { backgroundColor: artist.coverBg }]}>
        <Ionicons name="person" size={20} color={artist.coverAccent} />
      </View>
      <View style={styles.entityMeta}>
        <Text numberOfLines={1} style={styles.entityTitle}>
          {artist.name}
        </Text>
        <Text style={styles.entitySubtitle}>
          Sanatçı · {artist.songCount} şarkı
        </Text>
      </View>
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          handlePlayArtist(artist);
        }}
        hitSlop={8}
      >
        <Ionicons name="play-circle" size={26} color={theme.colors.accent} />
      </Pressable>
    </Pressable>
  );

  const renderPlaylistRow = (playlist: Playlist) => (
    <Pressable
      key={playlist.id}
      onPress={() => handleOpenPlaylist(playlist)}
      style={({ pressed }) => [
        styles.entityRow,
        pressed && styles.entityRowPressed,
      ]}
    >
      <PlaylistCover
        covers={playlist.previewCovers}
        fallbackBg={playlist.coverBg}
        fallbackAccent={playlist.coverAccent}
        size={46}
        borderRadius={theme.radius.sm}
      />
      <View style={styles.entityMeta}>
        <Text numberOfLines={1} style={styles.entityTitle}>
          {playlist.name}
        </Text>
        <Text numberOfLines={1} style={styles.entitySubtitle}>
          Playlist · {playlist.songCount} şarkı
        </Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={18}
        color={theme.colors.textMuted}
      />
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={
              isActiveSearch
                ? searching && fetchedSongs.length > 0
                : songsLoading && catalogSongs.length > 0
            }
            onRefresh={handleRefresh}
            tintColor={theme.colors.accent}
          />
        }
      >
        <Text style={styles.pageTitle}>Ara</Text>

        <View style={styles.searchBox}>
          <Ionicons
            name="search"
            size={18}
            color={theme.colors.textSecondary}
            style={styles.searchIcon}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (trimmedQuery) {
                void handleRecordQuery(trimmedQuery);
              }
            }}
            placeholder="Şarkı, sanatçı veya playlist ara..."
            placeholderTextColor={theme.colors.textMuted}
            style={styles.input}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
          />
          {searching ? (
            <ActivityIndicator
              size="small"
              color={theme.colors.accent}
              style={styles.trailingIcon}
            />
          ) : query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Aramayı temizle"
            >
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.colors.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>

        {!isActiveSearch ? (
          <>
            {recentItems.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.recentHeader}>
                  <Text style={styles.recentTitle}>Son Aramalar</Text>
                  <Pressable
                    onPress={() => void handleClearRecents()}
                    hitSlop={8}
                  >
                    <Text style={styles.clearAllText}>Tümünü temizle</Text>
                  </Pressable>
                </View>

                {recentItems.map((item) =>
                  item.type === 'query' ? (
                    <Pressable
                      key={item.id}
                      onPress={() => setQuery(item.query)}
                      style={({ pressed }) => [
                        styles.recentRow,
                        pressed && styles.entityRowPressed,
                      ]}
                    >
                      <View style={styles.recentIconWrap}>
                        <Ionicons
                          name="time-outline"
                          size={18}
                          color={theme.colors.textSecondary}
                        />
                      </View>
                      <View style={styles.entityMeta}>
                        <Text numberOfLines={1} style={styles.entityTitle}>
                          {item.query}
                        </Text>
                        <Text style={styles.entitySubtitle}>Arama</Text>
                      </View>
                      <Pressable
                        onPress={() => void handleRemoveRecent(item.id)}
                        hitSlop={10}
                        style={styles.removeBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Geçmişten sil"
                      >
                        <Ionicons
                          name="close"
                          size={17}
                          color={theme.colors.textMuted}
                        />
                      </Pressable>
                    </Pressable>
                  ) : (
                    <Pressable
                      key={item.id}
                      onPress={() => handlePlaySearchedSong(item.song)}
                      style={({ pressed }) => [
                        styles.recentRow,
                        pressed && styles.entityRowPressed,
                      ]}
                    >
                      <CoverArt
                        backgroundColor={item.song.coverBg}
                        accentColor={item.song.coverAccent}
                        coverUrl={item.song.coverUrl}
                        icon={item.song.icon}
                        size={42}
                        borderRadius={8}
                      />
                      <View style={styles.entityMeta}>
                        <Text numberOfLines={1} style={styles.entityTitle}>
                          {item.song.title}
                        </Text>
                        <Text numberOfLines={1} style={styles.entitySubtitle}>
                          Şarkı · {item.song.artist}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => void handleRemoveRecent(item.id)}
                        hitSlop={10}
                        style={styles.removeBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Geçmişten sil"
                      >
                        <Ionicons
                          name="close"
                          size={17}
                          color={theme.colors.textMuted}
                        />
                      </Pressable>
                    </Pressable>
                  )
                )}
              </View>
            ) : null}

            <View style={styles.section}>
              <SectionHeader
                title="Katalog"
                subtitle={`${catalogSongs.length} parça`}
              />

              {isBusy ? (
                <SongListSkeleton count={4} />
              ) : activeError ? (
                <StateView
                  icon="cloud-offline-outline"
                  title="Bağlantı Sorunu"
                  subtitle={activeError}
                  actionLabel="Tekrar dene"
                  onAction={handleRefresh}
                  tone="error"
                />
              ) : catalogSongs.length > 0 ? (
                catalogSongs.map((song) => (
                  <SongRow
                    key={song.id}
                    song={song}
                    onPressOverride={() => handlePlaySearchedSong(song)}
                  />
                ))
              ) : (
                <StateView
                  icon="musical-note-outline"
                  title="Katalog henüz boş"
                  subtitle="Şu an listelenecek şarkı bulunmuyor."
                />
              )}
            </View>
          </>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {FILTER_CHIPS.map((chip) => {
                const active = filter === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    onPress={() => setFilter(chip.key)}
                    style={[
                      styles.filterChip,
                      active && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {isBusy ? (
              <SongListSkeleton count={4} />
            ) : activeError ? (
              <StateView
                icon="cloud-offline-outline"
                title="Bağlantı Sorunu"
                subtitle={activeError}
                actionLabel="Tekrar dene"
                onAction={handleRefresh}
                tone="error"
              />
            ) : filter === 'all' ? (
              totalMatchCount === 0 ? (
                <StateView
                  icon="musical-note-outline"
                  title="Sonuç bulunamadı"
                  subtitle={`"${trimmedQuery}" için eşleşen şarkı, sanatçı veya playlist bulunamadı.`}
                  actionLabel="Aramayı Temizle"
                  onAction={() => setQuery('')}
                />
              ) : (
                <>
                  {bestResult ? (
                    <View style={styles.section}>
                      {renderBestResultCard(bestResult)}
                    </View>
                  ) : null}

                  {matchedSongs.length > 0 ? (
                    <View style={styles.section}>
                      <SectionHeader
                        title="Şarkılar"
                        subtitle={`${matchedSongs.length} sonuç`}
                      />
                      {matchedSongs.map((song) => (
                        <SongRow
                          key={song.id}
                          song={song}
                          onPressOverride={() => handlePlaySearchedSong(song)}
                        />
                      ))}
                    </View>
                  ) : null}

                  {matchedArtists.length > 0 ? (
                    <View style={styles.section}>
                      <SectionHeader
                        title="Sanatçılar"
                        subtitle={`${matchedArtists.length} sonuç`}
                      />
                      {matchedArtists.map(renderArtistRow)}
                    </View>
                  ) : null}

                  {matchedPlaylists.length > 0 ? (
                    <View style={styles.section}>
                      <SectionHeader
                        title="Playlistler"
                        subtitle={`${matchedPlaylists.length} sonuç`}
                      />
                      {matchedPlaylists.map(renderPlaylistRow)}
                    </View>
                  ) : null}
                </>
              )
            ) : filter === 'songs' ? (
              matchedSongs.length > 0 ? (
                <View style={styles.section}>
                  <SectionHeader
                    title="Şarkılar"
                    subtitle={`${matchedSongs.length} sonuç`}
                  />
                  {matchedSongs.map((song) => (
                    <SongRow
                      key={song.id}
                      song={song}
                      onPressOverride={() => handlePlaySearchedSong(song)}
                    />
                  ))}
                </View>
              ) : (
                <StateView
                  icon="musical-note-outline"
                  title="Şarkı bulunamadı"
                  subtitle={`"${trimmedQuery}" ile eşleşen şarkı yok.`}
                  actionLabel="Aramayı Temizle"
                  onAction={() => setQuery('')}
                />
              )
            ) : filter === 'artists' ? (
              matchedArtists.length > 0 ? (
                <View style={styles.section}>
                  <SectionHeader
                    title="Sanatçılar"
                    subtitle={`${matchedArtists.length} sonuç`}
                  />
                  {matchedArtists.map(renderArtistRow)}
                </View>
              ) : (
                <StateView
                  icon="person-outline"
                  title="Sanatçı bulunamadı"
                  subtitle={`"${trimmedQuery}" ile eşleşen sanatçı yok.`}
                  actionLabel="Aramayı Temizle"
                  onAction={() => setQuery('')}
                />
              )
            ) : !user ? (
              <StateView
                icon="lock-closed-outline"
                title="Playlistlerini aramak için giriş yap"
                subtitle="Kendi playlistlerin arasında arama yapmak için hesabına giriş yapmalısın."
                actionLabel="Giriş Yap"
                onAction={() => router.push('/(auth)/login')}
                tone="accent"
              />
            ) : matchedPlaylists.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Playlistler"
                  subtitle={`${matchedPlaylists.length} sonuç`}
                />
                {matchedPlaylists.map(renderPlaylistRow)}
              </View>
            ) : (
              <StateView
                icon="library-outline"
                title="Playlist bulunamadı"
                subtitle={`"${trimmedQuery}" ile eşleşen playlistin yok.`}
                actionLabel="Aramayı Temizle"
                onAction={() => setQuery('')}
              />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  pageTitle: {
    fontSize: theme.typography.title,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.5,
    marginBottom: theme.spacing.md,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: theme.spacing.md,
  },
  searchIcon: {
    marginRight: 8,
  },
  trailingIcon: {
    marginLeft: 8,
  },
  input: {
    flex: 1,
    fontSize: theme.typography.body,
    color: theme.colors.textPrimary,
    paddingVertical: 0,
  },
  filterRow: {
    gap: 8,
    marginBottom: theme.spacing.md,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  filterChipActive: {
    backgroundColor: theme.colors.textPrimary,
    borderColor: theme.colors.textPrimary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  filterChipTextActive: {
    color: theme.colors.background,
    fontWeight: '700',
  },
  section: {
    marginBottom: theme.spacing.lg,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  recentTitle: {
    fontSize: theme.typography.section,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    letterSpacing: -0.3,
  },
  clearAllText: {
    fontSize: theme.typography.caption,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: theme.radius.md,
    marginBottom: 4,
    backgroundColor: theme.colors.surface,
  },
  recentIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtn: {
    padding: 6,
  },
  bestCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.28)',
    padding: 14,
  },
  bestCardPressed: {
    opacity: 0.82,
  },
  bestArtistAvatar: {
    width: 76,
    height: 76,
    borderRadius: theme.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  bestMeta: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
  },
  bestBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.accent,
    letterSpacing: 0.6,
  },
  bestTitle: {
    marginTop: 4,
    fontSize: 19,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  bestSubtitle: {
    marginTop: 3,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  bestPlayBtn: {
    width: 42,
    height: 42,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 10,
    marginBottom: 8,
  },
  entityRowPressed: {
    backgroundColor: theme.colors.surfaceElevated,
  },
  artistAvatar: {
    width: 46,
    height: 46,
    borderRadius: theme.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  entityMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  entityTitle: {
    fontSize: theme.typography.body,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  entitySubtitle: {
    marginTop: 2,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
});
}
