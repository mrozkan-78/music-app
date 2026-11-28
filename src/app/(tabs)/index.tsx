import React, { useMemo } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CoverArt } from '../../components/CoverArt';
import { SectionHeader } from '../../components/SectionHeader';
import { FeaturedSkeleton, SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { theme } from '../../constants/theme';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'İyi günler';
  if (hour >= 18 && hour < 23) return 'İyi akşamlar';
  return 'İyi geceler';
}

export default function HomeScreen() {
  const { user } = useAuth();
  const {
    songs,
    songsLoading,
    songsError,
    refreshSongs,
    recentlyPlayedSongs,
    topPlayedSongs,
    historyLoading,
    refreshHistory,
    playSong,
    currentSong,
  } = usePlayer();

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
});
