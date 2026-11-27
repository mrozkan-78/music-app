import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import { MiniPlayer } from '../../components/MiniPlayer';
import { SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { theme } from '../../constants/theme';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { usePlaylists } from '../../context/PlaylistContext';
import { Song } from '../../types/music';

export default function PlaylistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlistId = Array.isArray(id) ? id[0] : id;

  const { user, isLoading: authLoading } = useAuth();
  const { playQueue } = usePlayer();
  const {
    playlists,
    fetchPlaylistSongs,
    removeSongFromPlaylist,
    deletePlaylist,
  } = usePlaylists();

  const playlist = playlists.find((p) => p.id === playlistId);

  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadSongs = useCallback(async () => {
    if (!user || !playlistId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    const { songs: fetched, error } = await fetchPlaylistSongs(playlistId);
    if (error) {
      setErrorMessage(error);
    } else {
      setSongs(fetched);
    }
    setLoading(false);
  }, [user, playlistId, fetchPlaylistSongs]);

  useEffect(() => {
    void loadSongs();
  }, [loadSongs]);

  const handleRemoveSong = async (songId: string) => {
    if (!playlistId) return;
    const previous = songs;
    setSongs((prev) => prev.filter((s) => s.id !== songId));

    const { error } = await removeSongFromPlaylist(playlistId, songId);
    if (error) {
      setSongs(previous);
      setErrorMessage(error);
    }
  };

  const handleDeletePlaylist = async () => {
    if (!playlistId) return;
    setDeleting(true);
    const { error } = await deletePlaylist(playlistId);
    setDeleting(false);
    setDeleteConfirmVisible(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    router.back();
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

        {user && playlistId ? (
          <Pressable
            onPress={() => setDeleteConfirmVisible(true)}
            style={({ pressed }) => [
              styles.deleteIconBtn,
              pressed && styles.pressed,
            ]}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Playlisti sil"
          >
            <Ionicons
              name="trash-outline"
              size={19}
              color={theme.colors.danger}
            />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          user ? (
            <RefreshControl
              refreshing={loading && songs.length > 0}
              onRefresh={() => void loadSongs()}
              tintColor={theme.colors.accent}
            />
          ) : undefined
        }
      >
        {authLoading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator size="large" color={theme.colors.accent} />
          </View>
        ) : !user ? (
          <View style={styles.stateCard}>
            <Ionicons
              name="lock-closed-outline"
              size={28}
              color={theme.colors.accent}
            />
            <Text style={styles.stateTitle}>
              Playlisti görmek için giriş yap
            </Text>
            <Pressable
              onPress={() => router.push('/(auth)/login')}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryBtnText}>Giriş Yap</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.hero}>
              <CoverArt
                backgroundColor={playlist?.coverBg ?? '#1B2A24'}
                accentColor={playlist?.coverAccent ?? theme.colors.accent}
                icon="musical-notes"
                size={96}
                borderRadius={theme.radius.lg}
              />
              <Text style={styles.playlistTitle}>
                {playlist?.name ?? 'Playlist'}
              </Text>
              <Text style={styles.playlistMeta}>{songs.length} şarkı</Text>

              <Pressable
                onPress={() => playQueue(songs, 0)}
                disabled={songs.length === 0}
                style={({ pressed }) => [
                  styles.playBtn,
                  songs.length === 0 && styles.playBtnDisabled,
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
            </View>

            {errorMessage ? (
              <View style={styles.errorBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={16}
                  color={theme.colors.danger}
                />
                <Text style={styles.errorText}>{errorMessage}</Text>
                <Pressable onPress={() => void loadSongs()} hitSlop={8}>
                  <Text style={styles.retryLink}>Tekrar Dene</Text>
                </Pressable>
              </View>
            ) : null}

            {loading && songs.length === 0 ? (
              <SongListSkeleton count={4} />
            ) : errorMessage && songs.length === 0 ? (
              <StateView
                icon="cloud-offline-outline"
                title="Bağlantı Sorunu"
                subtitle={errorMessage}
                actionLabel="Tekrar dene"
                onAction={() => void loadSongs()}
                tone="error"
              />
            ) : songs.length === 0 ? (
              <StateView
                icon="musical-note-outline"
                title="Bu playlist henüz boş"
                subtitle="Ana Sayfa veya Ara sekmesindeki şarkıların yanındaki + ikonundan bu playliste şarkı ekleyebilirsin."
              />
            ) : (
              songs.map((song, index) => (
                <SongRow
                  key={song.id}
                  song={song}
                  onPressOverride={() => playQueue(songs, index)}
                  onRemoveFromPlaylist={() => void handleRemoveSong(song.id)}
                />
              ))
            )}
          </>
        )}
      </ScrollView>

      <MiniPlayer />

      <Modal
        visible={deleteConfirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteConfirmVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setDeleteConfirmVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Playlisti Sil</Text>
            <Text style={styles.modalSubtitle}>
              &quot;{playlist?.name ?? 'Bu playlist'}&quot; kalıcı olarak
              silinecek. Devam etmek istiyor musun?
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setDeleteConfirmVisible(false)}
                style={({ pressed }) => [
                  styles.cancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.cancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleDeletePlaylist()}
                disabled={deleting}
                style={({ pressed }) => [
                  styles.confirmDeleteBtn,
                  (pressed || deleting) && styles.pressed,
                ]}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color={theme.colors.white} />
                ) : (
                  <Text style={styles.confirmDeleteText}>Sil</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
    paddingBottom: theme.spacing.xs,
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
  deleteIconBtn: {
    width: 38,
    height: 38,
    borderRadius: theme.radius.full,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  hero: {
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  playlistTitle: {
    marginTop: 14,
    fontSize: 22,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  playlistMeta: {
    marginTop: 4,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  playBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 28,
    paddingVertical: 11,
    borderRadius: theme.radius.full,
  },
  playBtnDisabled: {
    opacity: 0.4,
  },
  playBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: theme.spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: theme.typography.caption,
    color: '#FCA5A5',
  },
  retryLink: {
    fontSize: theme.typography.caption,
    fontWeight: '600',
    color: theme.colors.textPrimary,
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
  stateTitle: {
    fontSize: 16,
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
  primaryBtn: {
    marginTop: 6,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: theme.radius.md,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  modalCard: {
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  confirmDeleteBtn: {
    height: 40,
    paddingHorizontal: 20,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 72,
  },
  confirmDeleteText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.white,
  },
  pressed: {
    opacity: 0.72,
  },
});
