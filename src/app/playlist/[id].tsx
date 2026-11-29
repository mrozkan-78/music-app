import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { Avatar } from '../../components/Avatar';
import { EditPlaylistModal } from '../../components/EditPlaylistModal';
import { DynamicBackdrop } from '../../components/DynamicBackdrop';
import { MiniPlayer } from '../../components/MiniPlayer';
import { PlaylistCover } from '../../components/PlaylistCover';
import { SongListSkeleton } from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { useDownloads } from '../../context/DownloadContext';
import { usePlayer } from '../../context/PlayerContext';
import { usePlaylists } from '../../context/PlaylistContext';
import { supabase } from '../../lib/supabase';
import {
  Playlist,
  PlaylistCollaborator,
  PlaylistCoverItem,
  Song,
} from '../../types/music';
import { sharePlaylist, sharePlaylistInvite } from '../../utils/share';
import { triggerHaptic } from '../../utils/haptics';

function getCollabInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'M').slice(0, 2).toUpperCase();
}

export default function PlaylistDetailScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlistId = Array.isArray(id) ? id[0] : id;

  const { user, isLoading: authLoading } = useAuth();
  const {
    isOffline,
    activeDownloads,
    isDownloaded,
    downloadPlaylist,
    cancelPlaylistDownloads,
  } = useDownloads();
  const {
    playQueue,
    playShuffledQueue,
    playSmartShuffledQueue,
    addManyToQueue,
  } = usePlayer();
  const {
    playlists,
    fetchPlaylistSongs,
    removeSongFromPlaylist,
    deletePlaylist,
    markPlaylistPlayed,
    setPlaylistPublic,
    resetInviteCode,
    fetchPlaylistCollaborators,
    removeCollaborator,
  } = usePlaylists();

  const localPlaylist = playlists.find((p) => p.id === playlistId);
  const [remotePlaylist, setRemotePlaylist] = useState<Playlist | null>(null);
  const playlist = localPlaylist ?? remotePlaylist;

  const [songs, setSongs] = useState<Song[]>([]);
  const [collaborators, setCollaborators] = useState<PlaylistCollaborator[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [editVisible, setEditVisible] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [collabModalVisible, setCollabModalVisible] = useState(false);
  const [shuffleMenuVisible, setShuffleMenuVisible] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isOwner = Boolean(
    user && playlist && playlist.userId === user.id
  );
  const isCollaborator = Boolean(
    user &&
      !isOwner &&
      collaborators.some((c) => c.userId === user.id)
  );
  const canEditSongs = isOwner || isCollaborator;

  const loadCollaborators = useCallback(async () => {
    if (!user || !playlistId) return;
    const { collaborators: list } = await fetchPlaylistCollaborators(playlistId);
    setCollaborators(list);
  }, [user, playlistId, fetchPlaylistCollaborators]);

  const loadRemotePlaylistIfNeeded = useCallback(async () => {
    if (!user || !playlistId || localPlaylist) return;
    const { data } = await supabase
      .from('playlists')
      .select(
        'id, user_id, name, description, is_public, invite_code, created_at, pinned_at, last_played_at'
      )
      .eq('id', playlistId)
      .maybeSingle();

    if (data) {
      const row = data as {
        id: string;
        user_id: string;
        name: string;
        description: string | null;
        is_public: boolean;
        invite_code: string | null;
        created_at: string;
        pinned_at: string | null;
        last_played_at: string | null;
      };
      setRemotePlaylist({
        id: row.id,
        userId: row.user_id,
        name: row.name,
        description: row.description,
        isPublic: Boolean(row.is_public),
        inviteCode: row.invite_code,
        isOwner: row.user_id === user.id,
        isCollaborative: row.user_id !== user.id,
        collaboratorCount: 0,
        createdAt: row.created_at,
        pinnedAt: row.pinned_at,
        lastPlayedAt: row.last_played_at,
        songCount: 0,
        previewCovers: [],
        coverBg: '#1B2A24',
        coverAccent: theme.colors.accent,
      });
    }
  }, [user, playlistId, localPlaylist]);

  const loadSongs = useCallback(async () => {
    if (!user || !playlistId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    const [{ songs: fetched, error }] = await Promise.all([
      fetchPlaylistSongs(playlistId),
      loadRemotePlaylistIfNeeded(),
      loadCollaborators(),
    ]);
    if (error) {
      setErrorMessage(error);
    } else {
      setSongs(fetched);
    }
    setLoading(false);
  }, [
    user,
    playlistId,
    fetchPlaylistSongs,
    loadRemotePlaylistIfNeeded,
    loadCollaborators,
  ]);

  useEffect(() => {
    void loadSongs();
  }, [loadSongs]);

  // Realtime updates when collaborators add/remove songs in this playlist
  useEffect(() => {
    if (!user || !playlistId) return;

    const channel = supabase
      .channel(`playlist-songs-${playlistId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'playlist_songs',
          filter: `playlist_id=eq.${playlistId}`,
        },
        () => {
          void loadSongs();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, playlistId, loadSongs]);

  const collageCovers = useMemo<PlaylistCoverItem[]>(() => {
    if (songs.length > 0) {
      return songs.slice(0, 4).map((song) => ({
        coverUrl: song.coverUrl,
        coverBg: song.coverBg,
        coverAccent: song.coverAccent,
        icon: song.icon,
      }));
    }
    return playlist?.previewCovers ?? [];
  }, [songs, playlist?.previewCovers]);

  const handlePlayFromPlaylist = (startIndex = 0) => {
    if (songs.length === 0) return;
    playQueue(songs, startIndex, playlistId, playlist?.name ?? 'Playlist');
    if (playlistId) {
      void markPlaylistPlayed(playlistId);
    }
  };

  const playlistDownloadStats = useMemo(() => {
    if (songs.length === 0) {
      return { allDownloaded: false, isDownloading: false, percent: 0 };
    }
    let downloadedCount = 0;
    let activeCount = 0;
    let progressSum = 0;
    for (const s of songs) {
      if (isDownloaded(s.id)) {
        downloadedCount += 1;
        progressSum += 100;
      } else if (activeDownloads[s.id] !== undefined) {
        activeCount += 1;
        progressSum += activeDownloads[s.id];
      }
    }
    return {
      allDownloaded: downloadedCount === songs.length,
      isDownloading: activeCount > 0,
      percent: Math.round(progressSum / songs.length),
    };
  }, [songs, isDownloaded, activeDownloads]);

  const handleTogglePlaylistDownload = () => {
    if (songs.length === 0) return;
    if (playlistDownloadStats.isDownloading) {
      cancelPlaylistDownloads(songs.map((s) => s.id));
      return;
    }
    if (playlistDownloadStats.allDownloaded || isOffline) return;
    void downloadPlaylist(songs);
  };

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

  const handleTogglePublic = async () => {
    if (!playlistId || !playlist || !isOwner) return;
    const nextPublic = !playlist.isPublic;
    const { error } = await setPlaylistPublic(playlistId, nextPublic);
    if (error) {
      setErrorMessage(error);
    } else if (remotePlaylist) {
      setRemotePlaylist({ ...remotePlaylist, isPublic: nextPublic });
    }
  };

  const handleInviteCollaborator = async () => {
    if (!playlistId || !playlist || !isOwner) return;
    let code = playlist.inviteCode;
    if (!code) {
      setInviteBusy(true);
      const { inviteCode, error } = await resetInviteCode(playlistId);
      setInviteBusy(false);
      if (error || !inviteCode) {
        setErrorMessage(error || 'Davet kodu oluşturulamadı.');
        return;
      }
      code = inviteCode;
      if (remotePlaylist) {
        setRemotePlaylist({ ...remotePlaylist, inviteCode });
      }
    }
    await sharePlaylistInvite(playlist.name, code);
  };

  const handleResetInviteCode = async () => {
    if (!playlistId || !isOwner) return;
    setInviteBusy(true);
    const { inviteCode, error } = await resetInviteCode(playlistId);
    setInviteBusy(false);
    if (error) {
      setErrorMessage(error);
    } else if (inviteCode && remotePlaylist) {
      setRemotePlaylist({ ...remotePlaylist, inviteCode });
    }
  };

  const handleRemoveCollaborator = async (targetUserId: string) => {
    if (!playlistId) return;
    const { error } = await removeCollaborator(playlistId, targetUserId);
    if (error) {
      setErrorMessage(error);
      return;
    }
    if (user && targetUserId === user.id) {
      setCollabModalVisible(false);
      router.back();
      return;
    }
    await loadCollaborators();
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

  const heroDominantColor =
    songs.find((s) => Boolean(s.dominantColor))?.dominantColor ?? null;
  const heroFallbackCover =
    songs.find((s) => Boolean(s.coverUrl))?.coverUrl ?? null;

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

        {user && playlistId ? (
          <View style={styles.topBarActions}>
            {playlist ? (
              <Pressable
                onPress={() =>
                  void sharePlaylist({ id: playlist.id, name: playlist.name })
                }
                style={({ pressed }) => [
                  styles.iconBtn,
                  pressed && styles.pressed,
                ]}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Playlisti paylaş"
              >
                <Ionicons
                  name="share-outline"
                  size={19}
                  color={theme.colors.textPrimary}
                />
              </Pressable>
            ) : null}

            {isOwner || isCollaborator ? (
              <Pressable
                onPress={() => setCollabModalVisible(true)}
                style={({ pressed }) => [
                  styles.iconBtn,
                  pressed && styles.pressed,
                ]}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Ortaklar ve davet"
              >
                <Ionicons
                  name="people-outline"
                  size={19}
                  color={theme.colors.textPrimary}
                />
              </Pressable>
            ) : null}

            {isOwner ? (
              <>
                <Pressable
                  onPress={() => setEditVisible(true)}
                  style={({ pressed }) => [
                    styles.iconBtn,
                    pressed && styles.pressed,
                  ]}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Playlisti düzenle"
                >
                  <Ionicons
                    name="create-outline"
                    size={19}
                    color={theme.colors.textPrimary}
                  />
                </Pressable>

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
              </>
            ) : null}
          </View>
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
              <PlaylistCover
                covers={collageCovers}
                fallbackBg={playlist?.coverBg ?? '#1B2A24'}
                fallbackAccent={playlist?.coverAccent ?? theme.colors.accent}
                size={116}
                borderRadius={theme.radius.lg}
              />
              <Text style={styles.playlistTitle}>
                {playlist?.name ?? 'Playlist'}
              </Text>
              {playlist?.description ? (
                <Text style={styles.playlistDesc}>{playlist.description}</Text>
              ) : null}
              <Text style={styles.playlistMeta}>
                {songs.length} şarkı
                {playlist?.isPublic ? ' · Herkese açık' : ' · Özel'}
              </Text>

              {collaborators.length > 0 || isOwner ? (
                <Pressable
                  onPress={() => setCollabModalVisible(true)}
                  style={({ pressed }) => [
                    styles.collabStrip,
                    pressed && styles.pressed,
                  ]}
                >
                  {collaborators.length > 0 ? (
                    <View style={styles.avatarStack}>
                      {collaborators.slice(0, 4).map((c, idx) => (
                        <Avatar
                          key={c.userId}
                          avatarPath={c.avatarPath}
                          name={c.displayName}
                          size={24}
                          style={idx > 0 ? styles.collabAvatarOverlap : undefined}
                        />
                      ))}
                    </View>
                  ) : (
                    <Ionicons
                      name="person-add-outline"
                      size={14}
                      color={theme.colors.accent}
                    />
                  )}
                  <Text style={styles.collabStripText}>
                    {collaborators.length > 0
                      ? `${collaborators.length} ortak`
                      : 'Ortak davet et'}
                  </Text>
                </Pressable>
              ) : null}

              <View style={styles.heroActions}>
                <Pressable
                  onPress={() => handlePlayFromPlaylist(0)}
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

                <Pressable
                  onPress={() => {
                    if (songs.length === 0) return;
                    if (playlistId) void markPlaylistPlayed(playlistId);
                    playShuffledQueue(songs, playlist?.name ?? 'Playlist');
                  }}
                  onLongPress={() => {
                    if (songs.length === 0) return;
                    triggerHaptic('light');
                    setShuffleMenuVisible(true);
                  }}
                  delayLongPress={320}
                  disabled={songs.length === 0}
                  style={({ pressed }) => [
                    styles.downloadPlaylistBtn,
                    songs.length === 0 && styles.playBtnDisabled,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Karıştır (Akıllı karıştır için basılı tut)"
                >
                  <Ionicons
                    name="shuffle"
                    size={16}
                    color={theme.colors.textPrimary}
                  />
                  <Text style={styles.downloadPlaylistBtnText}>Karıştır</Text>
                </Pressable>

                <Pressable
                  onPress={handleTogglePlaylistDownload}
                  disabled={
                    songs.length === 0 ||
                    (!playlistDownloadStats.isDownloading &&
                      (playlistDownloadStats.allDownloaded || isOffline))
                  }
                  style={({ pressed }) => [
                    styles.downloadPlaylistBtn,
                    (playlistDownloadStats.allDownloaded ||
                      playlistDownloadStats.isDownloading) &&
                      styles.downloadPlaylistBtnActive,
                    (songs.length === 0 ||
                      (!playlistDownloadStats.isDownloading &&
                        !playlistDownloadStats.allDownloaded &&
                        isOffline)) &&
                      styles.playBtnDisabled,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={
                    playlistDownloadStats.isDownloading
                      ? 'Playlist indirmeyi iptal et'
                      : playlistDownloadStats.allDownloaded
                        ? 'Playlist indirildi'
                        : 'Playlisti indir'
                  }
                >
                  <Ionicons
                    name={
                      playlistDownloadStats.isDownloading
                        ? 'close-circle-outline'
                        : playlistDownloadStats.allDownloaded
                          ? 'checkmark-circle'
                          : 'arrow-down-circle-outline'
                    }
                    size={16}
                    color={
                      playlistDownloadStats.allDownloaded ||
                      playlistDownloadStats.isDownloading
                        ? theme.colors.accent
                        : theme.colors.textPrimary
                    }
                  />
                  <Text
                    style={[
                      styles.downloadPlaylistBtnText,
                      (playlistDownloadStats.allDownloaded ||
                        playlistDownloadStats.isDownloading) &&
                        styles.downloadPlaylistBtnTextActive,
                    ]}
                  >
                    {playlistDownloadStats.isDownloading
                      ? `%${playlistDownloadStats.percent} · İptal`
                      : playlistDownloadStats.allDownloaded
                        ? 'İndirildi'
                        : 'Playlisti indir'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    addManyToQueue(songs, playlist?.name ?? 'Playlist')
                  }
                  disabled={songs.length === 0}
                  style={({ pressed }) => [
                    styles.downloadPlaylistBtn,
                    songs.length === 0 && styles.playBtnDisabled,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Tümünü sıraya ekle"
                >
                  <Ionicons
                    name="list-outline"
                    size={16}
                    color={theme.colors.textPrimary}
                  />
                  <Text style={styles.downloadPlaylistBtnText}>
                    Tümünü sıraya ekle
                  </Text>
                </Pressable>
              </View>
            </View>

            {errorMessage && songs.length > 0 ? (
              <View style={styles.errorBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={16}
                  color={theme.colors.danger}
                />
                <Text style={styles.errorText}>{errorMessage}</Text>
                <Pressable onPress={() => void loadSongs()} hitSlop={8}>
                  <Text style={styles.retryLink}>Tekrar dene</Text>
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
                  onPressOverride={() => handlePlayFromPlaylist(index)}
                  onRemoveFromPlaylist={
                    canEditSongs
                      ? () => void handleRemoveSong(song.id)
                      : undefined
                  }
                />
              ))
            )}
          </>
        )}
      </ScrollView>

      <MiniPlayer />

      <Modal
        visible={shuffleMenuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setShuffleMenuVisible(false)}
      >
        <View style={styles.shuffleModalOverlay}>
          <Pressable
            style={styles.shuffleModalBackdrop}
            onPress={() => setShuffleMenuVisible(false)}
          />
          <View style={styles.shuffleModalSheet}>
            <Text style={styles.shuffleModalTitle}>Karıştırma Modu</Text>

            <Pressable
              onPress={() => {
                setShuffleMenuVisible(false);
                if (playlistId) void markPlaylistPlayed(playlistId);
                playShuffledQueue(songs, playlist?.name ?? 'Playlist');
              }}
              style={({ pressed }) => [
                styles.shuffleModalItem,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="shuffle"
                size={20}
                color={theme.colors.textPrimary}
              />
              <View style={styles.shuffleModalItemTextWrap}>
                <Text style={styles.shuffleModalItemTitle}>Normal karıştır</Text>
                <Text style={styles.shuffleModalItemSub}>
                  Yalnızca bu playlistteki şarkıları karıştırır
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => {
                setShuffleMenuVisible(false);
                if (playlistId) void markPlaylistPlayed(playlistId);
                triggerHaptic('medium');
                playSmartShuffledQueue(
                  songs,
                  playlist?.name ?? 'Playlist',
                  playlistId
                );
              }}
              style={({ pressed }) => [
                styles.shuffleModalItem,
                styles.shuffleModalItemSmart,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="sparkles"
                size={20}
                color={theme.colors.accent}
              />
              <View style={styles.shuffleModalItemTextWrap}>
                <Text
                  style={[
                    styles.shuffleModalItemTitle,
                    { color: theme.colors.accent },
                  ]}
                >
                  Akıllı karıştır
                </Text>
                <Text style={styles.shuffleModalItemSub}>
                  Her 4 şarkıda bir kişisel öneri ekler; playlistini değiştirmez
                </Text>
              </View>
            </Pressable>
          </View>
        </View>
      </Modal>

      {playlistId ? (
        <EditPlaylistModal
          visible={editVisible}
          playlistId={playlistId}
          initialName={playlist?.name ?? ''}
          initialDescription={playlist?.description ?? null}
          onClose={() => setEditVisible(false)}
        />
      ) : null}

      <Modal
        visible={collabModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCollabModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setCollabModalVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Ortaklar ve Paylaşım</Text>

            {isOwner && playlist ? (
              <View style={styles.ownerControls}>
                <Pressable
                  onPress={() => void handleTogglePublic()}
                  style={({ pressed }) => [
                    styles.publicToggleRow,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.publicToggleMeta}>
                    <Text style={styles.publicToggleTitle}>
                      Herkese Açık Playlist
                    </Text>
                    <Text style={styles.publicToggleSub}>
                      {playlist.isPublic
                        ? 'Giriş yapmış herkes görebilir ve dinleyebilir'
                        : 'Sadece sen ve ortakların görebilir'}
                    </Text>
                  </View>
                  <Ionicons
                    name={
                      playlist.isPublic
                        ? 'checkmark-circle'
                        : 'ellipse-outline'
                    }
                    size={22}
                    color={
                      playlist.isPublic
                        ? theme.colors.accent
                        : theme.colors.textMuted
                    }
                  />
                </Pressable>

                <View style={styles.inviteActionRow}>
                  <Pressable
                    onPress={() => void handleInviteCollaborator()}
                    disabled={inviteBusy}
                    style={({ pressed }) => [
                      styles.invitePrimaryBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    {inviteBusy ? (
                      <ActivityIndicator
                        size="small"
                        color={theme.colors.background}
                      />
                    ) : (
                      <>
                        <Ionicons
                          name="person-add-outline"
                          size={15}
                          color={theme.colors.background}
                        />
                        <Text style={styles.invitePrimaryText}>
                          Ortak davet et
                        </Text>
                      </>
                    )}
                  </Pressable>

                  {playlist.inviteCode ? (
                    <Pressable
                      onPress={() => void handleResetInviteCode()}
                      disabled={inviteBusy}
                      style={({ pressed }) => [
                        styles.resetCodeBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name="refresh-outline"
                        size={15}
                        color={theme.colors.textPrimary}
                      />
                      <Text style={styles.resetCodeText}>Sıfırla</Text>
                    </Pressable>
                  ) : null}
                </View>

                {playlist.inviteCode ? (
                  <Text style={styles.inviteCodeLabel}>
                    Davet kodu: {playlist.inviteCode}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <Text style={styles.collabListTitle}>
              Ortaklar ({collaborators.length})
            </Text>

            {collaborators.length === 0 ? (
              <Text style={styles.modalSubtitle}>
                Henüz ortak eklenmemiş. Davet linkiyle arkadaşlarını
                ekleyebilirsin.
              </Text>
            ) : (
              <View style={styles.collabList}>
                {collaborators.map((c) => {
                  const isSelf = user?.id === c.userId;
                  return (
                    <View key={c.userId} style={styles.collabListRow}>
                      <Avatar
                        avatarPath={c.avatarPath}
                        name={c.displayName}
                        size={30}
                      />
                      <Text numberOfLines={1} style={styles.collabName}>
                        {c.displayName}
                        {isSelf ? ' (Sen)' : ''}
                      </Text>
                      {isOwner || isSelf ? (
                        <Pressable
                          onPress={() => void handleRemoveCollaborator(c.userId)}
                          hitSlop={8}
                          style={({ pressed }) => pressed && styles.pressed}
                        >
                          <Text style={styles.removeCollabText}>
                            {isSelf ? 'Ayrıl' : 'Çıkar'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setCollabModalVisible(false)}
                style={({ pressed }) => [
                  styles.cancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.cancelText}>Kapat</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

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
    paddingBottom: theme.spacing.xs,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  playlistDesc: {
    marginTop: 6,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: theme.spacing.md,
  },
  playlistMeta: {
    marginTop: 6,
    fontSize: theme.typography.micro,
    color: theme.colors.textMuted,
  },
  collabStrip: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  collabAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collabAvatarOverlap: {
    marginLeft: -7,
  },
  collabAvatarText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.accent,
  },
  collabStripText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  ownerControls: {
    gap: 10,
    marginBottom: 14,
  },
  publicToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  publicToggleMeta: {
    flex: 1,
  },
  publicToggleTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  publicToggleSub: {
    marginTop: 2,
    fontSize: 11,
    color: theme.colors.textSecondary,
  },
  inviteActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  invitePrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
  },
  invitePrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.background,
  },
  resetCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  resetCodeText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  inviteCodeLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  collabListTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: 8,
  },
  collabList: {
    gap: 8,
    marginBottom: 12,
  },
  collabListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  collabName: {
    flex: 1,
    fontSize: 14,
    color: theme.colors.textPrimary,
  },
  removeCollabText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.danger,
  },
  heroActions: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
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
  downloadPlaylistBtn: {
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
  downloadPlaylistBtnActive: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  downloadPlaylistBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  downloadPlaylistBtnTextActive: {
    color: theme.colors.accent,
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
  shuffleModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  shuffleModalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  shuffleModalSheet: {
    backgroundColor: theme.colors.surfaceElevated,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: 32,
    gap: 10,
  },
  shuffleModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: 4,
  },
  shuffleModalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  shuffleModalItemSmart: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  shuffleModalItemTextWrap: {
    flex: 1,
  },
  shuffleModalItemTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  shuffleModalItemSub: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
});
}
