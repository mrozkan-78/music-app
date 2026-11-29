import React, { useMemo } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CoverArt } from '../../components/CoverArt';
import { PlaylistCover } from '../../components/PlaylistCover';
import { SectionHeader } from '../../components/SectionHeader';
import { FeaturedSkeleton, SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { useSongActions } from '../../context/SongActionsContext';
import { PlaylistCoverItem } from '../../types/music';
import { triggerHaptic } from '../../utils/haptics';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'İyi günler';
  if (hour >= 18 && hour < 23) return 'İyi akşamlar';
  return 'İyi geceler';
}

export default function HomeScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuth();
  const { openSongActions } = useSongActions();
  const {
    songs,
    songsLoading,
    songsError,
    refreshSongs,
    recentlyPlayedSongs,
    topPlayedSongs,
    historyLoading,
    refreshHistory,
    dailyMixSongs,
    refreshDailyMix,
    playSong,
    playQueue,
    currentSong,
  } = usePlayer();

  const dailyMixCovers = useMemo<PlaylistCoverItem[]>(
    () =>
      dailyMixSongs.slice(0, 4).map((s) => ({
        coverUrl: s.coverUrl,
        coverBg: s.coverBg,
        coverAccent: s.coverAccent,
        icon: s.icon,
      })),
    [dailyMixSongs]
  );

  const newlyAddedSongs = useMemo(() => {
    return [...songs].sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      return bTime - aTime;
    });
  }, [songs]);

  const handleRefresh = () => {
    void Promise.all([refreshSongs(), refreshHistory()]);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={(songsLoading && songs.length > 0) || historyLoading}
            onRefresh={handleRefresh}
            tintColor={theme.colors.accent}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.greeting}>{getGreeting()}</Text>
          <Text style={styles.subGreeting}>Minimal dinleme alanın</Text>
        </View>

        {songsLoading && songs.length === 0 ? (
          <>
            <View style={styles.section}>
              <SectionHeader title="Yeni eklenenler" subtitle="Yükleniyor..." />
              <FeaturedSkeleton count={3} />
            </View>
            <View style={styles.section}>
              <SectionHeader title="Tüm Parçalar" />
              <SongListSkeleton count={4} />
            </View>
          </>
        ) : songsError ? (
          <StateView
            icon="cloud-offline-outline"
            title="Bağlantı Sorunu"
            subtitle={songsError}
            actionLabel="Tekrar dene"
            onAction={handleRefresh}
            tone="error"
          />
        ) : songs.length === 0 ? (
          <StateView
            icon="musical-notes-outline"
            title="Katalog henüz boş"
            subtitle="Şu an listelenecek şarkı bulunmuyor. Aşağı çekerek yenileyebilirsin."
            actionLabel="Yenile"
            onAction={handleRefresh}
          />
        ) : (
          <>
            {dailyMixSongs.length > 0 ? (
              <View style={styles.section}>
                <Pressable
                  onPress={() => router.push('/for-you')}
                  onLongPress={() => {
                    if (dailyMixSongs[0]) openSongActions(dailyMixSongs[0]);
                  }}
                  delayLongPress={300}
                  style={({ pressed }) => [
                    styles.forYouCard,
                    pressed && styles.cardPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Senin için günlük karışık listeyi aç"
                >
                  <PlaylistCover
                    covers={dailyMixCovers}
                    fallbackBg="#1A2421"
                    fallbackAccent={theme.colors.accent}
                    size={76}
                    borderRadius={theme.radius.md}
                  />

                  <View style={styles.forYouMeta}>
                    <View style={styles.forYouBadgeRow}>
                      <Ionicons
                        name="sparkles"
                        size={12}
                        color={theme.colors.accent}
                      />
                      <Text style={styles.forYouBadge}>Günlük Karışık</Text>
                    </View>
                    <Text style={styles.forYouTitle}>Senin için</Text>
                    <Text numberOfLines={1} style={styles.forYouSubtitle}>
                      {dailyMixSongs.length} parça ·{' '}
                      {dailyMixSongs
                        .slice(0, 2)
                        .map((s) => s.artist)
                        .join(', ')}
                    </Text>
                  </View>

                  <View style={styles.forYouActions}>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        triggerHaptic('light');
                        refreshDailyMix();
                      }}
                      hitSlop={8}
                      style={({ pressed }) => [
                        styles.forYouRefreshBtn,
                        pressed && styles.cardPressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Senin için listesini yenile"
                    >
                      <Ionicons
                        name="refresh-outline"
                        size={17}
                        color={theme.colors.textPrimary}
                      />
                    </Pressable>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        triggerHaptic('medium');
                        playQueue(dailyMixSongs, 0, undefined, 'Senin için');
                      }}
                      hitSlop={6}
                      style={({ pressed }) => [
                        styles.forYouPlayBtn,
                        pressed && styles.cardPressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Senin için listesini çal"
                    >
                      <Ionicons
                        name="play"
                        size={18}
                        color={theme.colors.background}
                        style={{ marginLeft: 2 }}
                      />
                    </Pressable>
                  </View>
                </Pressable>
              </View>
            ) : null}

            {user && recentlyPlayedSongs.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Son çalınanlar"
                  subtitle={`${recentlyPlayedSongs.length} parça`}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalList}
                >
                  {recentlyPlayedSongs.map((song) => {
                    const isCurrent = currentSong?.id === song.id;
                    return (
                      <Pressable
                        key={`recent-${song.id}`}
                        onPress={() => playSong(song)}
                        onLongPress={() => openSongActions(song)}
                        delayLongPress={300}
                        style={({ pressed }) => [
                          styles.card,
                          pressed && styles.cardPressed,
                        ]}
                      >
                        <CoverArt
                          backgroundColor={song.coverBg}
                          accentColor={song.coverAccent}
                          coverUrl={song.coverUrl}
                          icon={song.icon}
                          size={128}
                          borderRadius={theme.radius.md}
                          isActive={isCurrent}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.cardTitle,
                            isCurrent && styles.accentText,
                          ]}
                        >
                          {song.title}
                        </Text>
                        <Text numberOfLines={1} style={styles.cardArtist}>
                          {song.artist}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {user && topPlayedSongs.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader
                  title="En çok dinlediklerin"
                  subtitle="Son 30 gün"
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalList}
                >
                  {topPlayedSongs.map(({ song, playCount }) => {
                    const isCurrent = currentSong?.id === song.id;
                    return (
                      <Pressable
                        key={`top-${song.id}`}
                        onPress={() => playSong(song)}
                        onLongPress={() => openSongActions(song)}
                        delayLongPress={300}
                        style={({ pressed }) => [
                          styles.card,
                          pressed && styles.cardPressed,
                        ]}
                      >
                        <CoverArt
                          backgroundColor={song.coverBg}
                          accentColor={song.coverAccent}
                          coverUrl={song.coverUrl}
                          icon={song.icon}
                          size={128}
                          borderRadius={theme.radius.md}
                          isActive={isCurrent}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.cardTitle,
                            isCurrent && styles.accentText,
                          ]}
                        >
                          {song.title}
                        </Text>
                        <Text numberOfLines={1} style={styles.cardArtist}>
                          {song.artist} · {playCount} dinlenme
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.section}>
              <SectionHeader
                title="Yeni eklenenler"
                subtitle={`${newlyAddedSongs.length} parça`}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalList}
              >
                {newlyAddedSongs.map((song) => {
                  const isCurrent = currentSong?.id === song.id;
                  return (
                    <Pressable
                      key={`new-${song.id}`}
                      onPress={() => playSong(song)}
                      onLongPress={() => openSongActions(song)}
                      delayLongPress={300}
                      style={({ pressed }) => [
                        styles.card,
                        pressed && styles.cardPressed,
                      ]}
                    >
                      <CoverArt
                        backgroundColor={song.coverBg}
                        accentColor={song.coverAccent}
                        coverUrl={song.coverUrl}
                        icon={song.icon}
                        size={128}
                        borderRadius={theme.radius.md}
                        isActive={isCurrent}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.cardTitle,
                          isCurrent && styles.accentText,
                        ]}
                      >
                        {song.title}
                      </Text>
                      <Text numberOfLines={1} style={styles.cardArtist}>
                        {song.artist}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.section}>
              <View style={styles.trackListHeader}>
                <View>
                  <Text style={styles.trackListTitle}>Tüm Parçalar</Text>
                  <Text style={styles.trackListSubtitle}>
                    {songs.length} şarkı
                  </Text>
                </View>
                <Pressable
                  onPress={() => playSong(songs[0])}
                  style={({ pressed }) => [
                    styles.playAllBtn,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Ionicons
                    name="play"
                    size={13}
                    color={theme.colors.background}
                    style={{ marginLeft: 1 }}
                  />
                  <Text style={styles.playAllText}>Çal</Text>
                </Pressable>
              </View>
              {songs.map((song) => (
                <SongRow key={song.id} song={song} />
              ))}
            </View>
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
  header: {
    marginBottom: theme.spacing.lg,
  },
  greeting: {
    fontSize: theme.typography.title,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.5,
  },
  subGreeting: {
    marginTop: 4,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  cardPressed: {
    opacity: 0.78,
  },
  section: {
    marginBottom: theme.spacing.xl,
  },
  horizontalList: {
    gap: 14,
  },
  card: {
    width: 128,
  },
  cardTitle: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  cardArtist: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  accentText: {
    color: theme.colors.accent,
  },
  trackListHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  trackListTitle: {
    fontSize: theme.typography.section,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    letterSpacing: -0.3,
  },
  trackListSubtitle: {
    marginTop: 2,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
  },
  playAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.background,
  },
  forYouCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
    padding: 12,
    gap: 12,
  },
  forYouMeta: {
    flex: 1,
  },
  forYouBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  forYouBadge: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  forYouTitle: {
    marginTop: 2,
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  forYouSubtitle: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  forYouActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  forYouRefreshBtn: {
    width: 34,
    height: 34,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forYouPlayBtn: {
    width: 38,
    height: 38,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
}
