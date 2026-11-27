import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SectionHeader } from '../../components/SectionHeader';
import { SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { theme } from '../../constants/theme';
import { usePlayer } from '../../context/PlayerContext';
import { supabase } from '../../lib/supabase';
import { Song } from '../../types/music';
import { DbSongRow, mapDbSongRow } from '../../utils/format';

export default function SearchScreen() {
  const { songs, songsLoading, songsError, refreshSongs } = usePlayer();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const trimmedQuery = query.trim();

  const runSearch = useCallback(async (rawQuery: string) => {
    const cleaned = rawQuery.replace(/[(),]/g, ' ').trim();
    if (!cleaned) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    const requestId = ++requestIdRef.current;
    setSearching(true);
    setSearchError(null);

    const pattern = `%${cleaned}%`;
    const { data, error } = await supabase
      .from('songs')
      .select('id, title, artist, audio_url, cover_url, created_at')
      .or(`title.ilike.${pattern},artist.ilike.${pattern}`)
      .order('title', { ascending: true });

    if (requestId !== requestIdRef.current) return;

    if (error) {
      setSearchError(
        'Arama yapılamadı. İnternet bağlantını kontrol edip tekrar dene.'
      );
      setResults([]);
      setSearching(false);
      return;
    }

    setResults(((data ?? []) as DbSongRow[]).map(mapDbSongRow));
    setSearching(false);
  }, []);

  useEffect(() => {
    if (!trimmedQuery) {
      requestIdRef.current += 1;
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(() => {
      void runSearch(trimmedQuery);
    }, 250);

    return () => clearTimeout(timer);
  }, [trimmedQuery, runSearch]);

  const handleRefresh = () => {
    if (trimmedQuery) {
      void runSearch(trimmedQuery);
    } else {
      void refreshSongs();
    }
  };

  const displayedSongs = trimmedQuery ? results : songs;
  const isBusy = trimmedQuery ? searching : songsLoading && songs.length === 0;
  const activeError = trimmedQuery ? searchError : songsError;
  const isRefreshing = trimmedQuery
    ? searching && results.length > 0
    : songsLoading && songs.length > 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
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
            placeholder="Şarkı adı veya sanatçı ara..."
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

        <View style={styles.section}>
          <SectionHeader
            title={trimmedQuery ? 'Sonuçlar' : 'Katalog'}
            subtitle={
              isBusy ? 'Aranıyor...' : `${displayedSongs.length} parça`
            }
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
          ) : displayedSongs.length > 0 ? (
            displayedSongs.map((song) => <SongRow key={song.id} song={song} />)
          ) : (
            <StateView
              icon="musical-note-outline"
              title="Sonuç bulunamadı"
              subtitle={
                trimmedQuery
                  ? `"${trimmedQuery}" için eşleşen şarkı veya sanatçı bulunamadı.`
                  : 'Katalogda henüz şarkı bulunmuyor.'
              }
              actionLabel={trimmedQuery ? 'Aramayı Temizle' : undefined}
              onAction={trimmedQuery ? () => setQuery('') : undefined}
            />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  section: {
    marginTop: theme.spacing.xs,
  },
});
