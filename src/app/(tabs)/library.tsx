import React, { useState } from 'react';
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
import { CreatePlaylistModal } from '../../components/CreatePlaylistModal';
import { SectionHeader } from '../../components/SectionHeader';
import {
  PlaylistListSkeleton,
  SongListSkeleton,
} from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { theme } from '../../constants/theme';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { usePlaylists } from '../../context/PlaylistContext';

export default function LibraryScreen() {
  const { user, isLoading: authLoading } = useAuth();
  const {
    favoriteSongs,
    favoritesLoading,
    favoritesError,
    refreshFavorites,
  } = usePlayer();
  const {
    playlists,
    playlistsLoading,
    playlistsError,
    refreshPlaylists,
  } = usePlaylists();

  const [createVisible, setCreateVisible] = useState(false);

  const isRefreshing =
    (favoritesLoading && favoriteSongs.length > 0) ||
    (playlistsLoading && playlists.length > 0);

  const handleRefresh = () => {
    void Promise.all([refreshFavorites(), refreshPlaylists()]);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          user ? (
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={theme.colors.accent}
            />
          ) : undefined
        }
      >
        <View style={styles.header}>
          <Text style={styles.pageTitle}>Kitaplık</Text>
          <Text style={styles.stats}>
            {user
              ? `${playlists.length} playlist · ${favoriteSongs.length} beğenilen`
              : 'Favorilerin ve playlistlerin hesabınla senkronize edilir'}
          </Text>
        </View>

        {authLoading ? (
          <>
            <View style={styles.section}>
              <SectionHeader title="Playlistlerim" />
              <PlaylistListSkeleton count={2} />
            </View>
            <View style={styles.section}>
              <SectionHeader title="Beğenilen Şarkılar" />
              <SongListSkeleton count={3} />
            </View>
          </>
        ) : !user ? (
          <View style={styles.stateCard}>
            <View style={styles.iconBadge}>
              <Ionicons
                name="library-outline"
                size={28}
                color={theme.colors.accent}
              />
            </View>
            <Text style={styles.stateTitle}>
              Favorilerini ve playlistlerini görmek için giriş yap
            </Text>
            <Text style={styles.stateSubtitle}>
              Beğendiğin şarkılar ve kendi oluşturduğun playlistler Supabase
              hesabında güvenle saklanır.
            </Text>
            <View style={styles.authActions}>
              <Pressable
                onPress={() => router.push('/(auth)/login')}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryBtnText}>Giriş Yap</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/(auth)/register')}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.secondaryBtnText}>Kayıt Ol</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <View>
                  <Text style={styles.sectionTitle}>Playlistlerim</Text>
                  <Text style={styles.sectionSub}>
                    {playlists.length} playlist
                  </Text>
                </View>
                <Pressable
                  onPress={() => setCreateVisible(true)}
                  style={({ pressed }) => [
                    styles.newBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="add"
                    size={16}
                    color={theme.colors.background}
                  />
                  <Text style={styles.newBtnText}>Yeni</Text>
                </Pressable>
              </View>

              {playlistsLoading && playlists.length === 0 ? (
                <PlaylistListSkeleton count={2} />
              ) : playlistsError && playlists.length === 0 ? (
                <StateView
                  icon="cloud-offline-outline"
                  title="Playlistler yüklenemedi"
                  subtitle={playlistsError}
                  actionLabel="Tekrar dene"
                  onAction={() => void refreshPlaylists()}
                  tone="error"
                  compact
                />
              ) : playlists.length === 0 ? (
                <StateView
                  icon="musical-notes-outline"
                  title="Henüz playlist oluşturmadın"
                  subtitle='Sağ üstteki "Yeni" butonuna basarak ilk playlistini oluşturabilirsin.'
                  compact
                />
              ) : (
                playlists.map((playlist) => (
                  <Pressable
                    key={playlist.id}
                    onPress={() =>
                      router.push({
                        pathname: '/playlist/[id]',
                        params: { id: playlist.id },
                      })
                    }
                    style={({ pressed }) => [
                      styles.playlistRow,
                      pressed && styles.playlistRowPressed,
                    ]}
                  >
                    <CoverArt
                      backgroundColor={playlist.coverBg}
                      accentColor={playlist.coverAccent}
                      icon="musical-notes"
                      size={48}
                      borderRadius={theme.radius.sm}
                    />
                    <View style={styles.playlistMeta}>
                      <Text numberOfLines={1} style={styles.playlistName}>
                        {playlist.name}
                      </Text>
                      <Text style={styles.playlistCount}>
                        {playlist.songCount} şarkı
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={theme.colors.textMuted}
                    />
                  </Pressable>
                ))
              )}
            </View>

            <View style={styles.section}>
              <SectionHeader
                title="Beğenilen Şarkılar"
                subtitle={`${favoriteSongs.length} parça`}
              />

              {favoritesLoading && favoriteSongs.length === 0 ? (
                <SongListSkeleton count={3} />
              ) : favoritesError && favoriteSongs.length === 0 ? (
                <StateView
                  icon="cloud-offline-outline"
                  title="Favoriler yüklenemedi"
                  subtitle={favoritesError}
                  actionLabel="Tekrar dene"
                  onAction={() => void refreshFavorites()}
                  tone="error"
                  compact
                />
              ) : (
                <>
                  {favoritesError ? (
                    <View style={styles.inlineError}>
                      <Ionicons
                        name="alert-circle-outline"
                        size={16}
                        color={theme.colors.danger}
                      />
                      <Text style={styles.inlineErrorText}>
                        {favoritesError}
                      </Text>
                    </View>
                  ) : null}

                  {favoriteSongs.length > 0 ? (
                    favoriteSongs.map((song) => (
                      <SongRow key={song.id} song={song} />
                    ))
                  ) : (
                    <StateView
                      icon="heart-outline"
                      title="Henüz favori şarkın yok"
                      subtitle="Şarkıların yanındaki kalp ikonuna dokunarak favorilerine ekleyebilirsin."
                      compact
                    />
                  )}
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <CreatePlaylistModal
        visible={createVisible}
        onClose={() => setCreateVisible(false)}
      />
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
  pageTitle: {
    fontSize: theme.typography.title,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.5,
  },
  stats: {
    marginTop: 4,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  section: {
    marginBottom: theme.spacing.xl,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: theme.typography.section,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    letterSpacing: -0.3,
  },
  sectionSub: {
    marginTop: 2,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
  },
  newBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.background,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 10,
    marginBottom: 8,
  },
  playlistRowPressed: {
    backgroundColor: theme.colors.surfaceElevated,
  },
  playlistMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  playlistName: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  playlistCount: {
    marginTop: 2,
    fontSize: theme.typography.micro,
    color: theme.colors.textSecondary,
  },
  stateCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingVertical: 32,
    paddingHorizontal: theme.spacing.lg,
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    width: 54,
    height: 54,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  stateSubtitle: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  authActions: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    height: 46,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  secondaryBtn: {
    height: 46,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  pressed: {
    opacity: 0.75,
  },
  inlineError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: theme.radius.md,
    padding: 10,
    marginBottom: 12,
  },
  inlineErrorText: {
    flex: 1,
    fontSize: theme.typography.caption,
    color: '#FCA5A5',
  },
});
