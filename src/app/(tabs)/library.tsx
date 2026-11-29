import React, { useMemo, useState } from 'react';
import {
  Modal,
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
import { Avatar } from '../../components/Avatar';
import { CoverArt } from '../../components/CoverArt';
import { CreatePlaylistModal } from '../../components/CreatePlaylistModal';
import { PlaylistCover } from '../../components/PlaylistCover';
import { SectionHeader } from '../../components/SectionHeader';
import {
  PlaylistListSkeleton,
  SongListSkeleton,
} from '../../components/Skeleton';
import { SongRow } from '../../components/SongRow';
import { StateView } from '../../components/StateView';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import {
  formatStorageBytes,
  useDownloads,
} from '../../context/DownloadContext';
import { usePlayer } from '../../context/PlayerContext';
import {
  MAX_PINNED_ITEMS,
  usePlaylists,
} from '../../context/PlaylistContext';
import { Playlist } from '../../types/music';

type FilterTab = 'all' | 'playlists' | 'favorites' | 'downloads';
type SortMode = 'recent' | 'alpha' | 'last_played';

type LibraryCollectionItem =
  | {
      kind: 'favorites';
      id: '__favorites__';
      name: string;
      pinnedAt: string | null;
      createdAt: string;
      lastPlayedAt: string | null;
    }
  | {
      kind: 'playlist';
      id: string;
      name: string;
      pinnedAt: string | null;
      createdAt: string;
      lastPlayedAt: string | null;
      playlist: Playlist;
    };

const FILTER_CHIPS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'Tümü' },
  { key: 'playlists', label: 'Playlistler' },
  { key: 'favorites', label: 'Beğenilenler' },
  { key: 'downloads', label: 'İndirilenler' },
];

const SORT_OPTIONS: { key: SortMode; label: string }[] = [
  { key: 'recent', label: 'Son eklenen' },
  { key: 'alpha', label: 'Alfabetik' },
  { key: 'last_played', label: 'Son çalınan' },
];

function toTimestamp(iso?: string | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

function sortItems<
  T extends {
    name: string;
    pinnedAt: string | null;
    createdAt: string;
    lastPlayedAt: string | null;
  },
>(items: T[], sortMode: SortMode): T[] {
  return [...items].sort((a, b) => {
    const aPinned = toTimestamp(a.pinnedAt);
    const bPinned = toTimestamp(b.pinnedAt);
    if (aPinned !== bPinned) {
      if (aPinned > 0 && bPinned === 0) return -1;
      if (bPinned > 0 && aPinned === 0) return 1;
      return bPinned - aPinned;
    }

    if (sortMode === 'alpha') {
      return a.name.localeCompare(b.name, 'tr-TR', { sensitivity: 'base' });
    }

    if (sortMode === 'last_played') {
      const aTime = toTimestamp(a.lastPlayedAt) || toTimestamp(a.createdAt);
      const bTime = toTimestamp(b.lastPlayedAt) || toTimestamp(b.createdAt);
      return bTime - aTime;
    }

    return toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
  });
}

export default function LibraryScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    user,
    profile,
    isLoading: authLoading,
    setFavoritesPinned,
    touchFavoritesPlayed,
    refreshProfile,
  } = useAuth();
  const {
    favoriteSongs,
    favoritesLoading,
    favoritesError,
    refreshFavorites,
    playQueue,
  } = usePlayer();
  const {
    playlists,
    playlistsLoading,
    playlistsError,
    refreshPlaylists,
    togglePlaylistPin,
  } = usePlaylists();
  const {
    downloadedList,
    totalDownloadedBytes,
    removeDownload,
    clearAllDownloads,
  } = useDownloads();

  const [filter, setFilter] = useState<FilterTab>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [createVisible, setCreateVisible] = useState(false);
  const [clearDownloadsConfirmVisible, setClearDownloadsConfirmVisible] =
    useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);

  const favoritesPinnedAt = profile?.favorites_pinned_at ?? null;
  const favoritesLastPlayedAt = profile?.favorites_last_played_at ?? null;

  const pinnedTotal = useMemo(() => {
    const pinnedPlaylists = playlists.filter((p) => Boolean(p.pinnedAt)).length;
    return pinnedPlaylists + (favoritesPinnedAt ? 1 : 0);
  }, [playlists, favoritesPinnedAt]);

  const sortedPlaylists = useMemo(
    () => sortItems(playlists, sortMode),
    [playlists, sortMode]
  );

  const allCollectionItems = useMemo<LibraryCollectionItem[]>(() => {
    const favoritesItem: LibraryCollectionItem = {
      kind: 'favorites',
      id: '__favorites__',
      name: 'Beğenilen Şarkılar',
      pinnedAt: favoritesPinnedAt,
      createdAt: profile?.created_at ?? new Date(0).toISOString(),
      lastPlayedAt: favoritesLastPlayedAt,
    };

    const playlistItems: LibraryCollectionItem[] = playlists.map((p) => ({
      kind: 'playlist',
      id: p.id,
      name: p.name,
      pinnedAt: p.pinnedAt,
      createdAt: p.createdAt,
      lastPlayedAt: p.lastPlayedAt,
      playlist: p,
    }));

    return sortItems([favoritesItem, ...playlistItems], sortMode);
  }, [
    playlists,
    favoritesPinnedAt,
    favoritesLastPlayedAt,
    profile?.created_at,
    sortMode,
  ]);

  const isRefreshing =
    (favoritesLoading && favoriteSongs.length > 0) ||
    (playlistsLoading && playlists.length > 0);

  const handleRefresh = () => {
    setPinNotice(null);
    void Promise.all([refreshFavorites(), refreshPlaylists(), refreshProfile()]);
  };

  const handleToggleFavoritesPin = async () => {
    setPinNotice(null);
    if (!favoritesPinnedAt && pinnedTotal >= MAX_PINNED_ITEMS) {
      setPinNotice(`En fazla ${MAX_PINNED_ITEMS} öğe sabitleyebilirsin.`);
      return;
    }
    const nextPinnedAt = favoritesPinnedAt ? null : new Date().toISOString();
    const { error } = await setFavoritesPinned(nextPinnedAt);
    if (error) {
      setPinNotice(error);
    }
  };

  const handleTogglePlaylistPin = async (playlistId: string) => {
    setPinNotice(null);
    const { error } = await togglePlaylistPin(playlistId, pinnedTotal);
    if (error) {
      setPinNotice(error);
    }
  };

  const handlePlayFavorites = (startIndex = 0) => {
    if (favoriteSongs.length === 0) return;
    playQueue(favoriteSongs, startIndex);
    void touchFavoritesPlayed();
  };

  const renderFavoritesCard = () => {
    const isPinned = Boolean(favoritesPinnedAt);
    return (
      <Pressable
        key="__favorites__"
        onPress={() => setFilter('favorites')}
        style={({ pressed }) => [
          styles.collectionRow,
          pressed && styles.collectionRowPressed,
        ]}
      >
        <View style={styles.favoritesCover}>
          <Ionicons name="heart" size={22} color={theme.colors.accent} />
        </View>
        <View style={styles.collectionMeta}>
          <View style={styles.titleRow}>
            {isPinned ? (
              <Ionicons
                name="pin"
                size={13}
                color={theme.colors.accent}
                style={styles.pinBadgeIcon}
              />
            ) : null}
            <Text numberOfLines={1} style={styles.collectionName}>
              Beğenilen Şarkılar
            </Text>
          </View>
          <Text numberOfLines={1} style={styles.collectionSub}>
            {favoriteSongs.length} şarkı
          </Text>
        </View>
        <Pressable
          onPress={() => void handleToggleFavoritesPin()}
          hitSlop={10}
          style={styles.pinBtn}
          accessibilityRole="button"
          accessibilityLabel={
            isPinned ? 'Sabitlemeyi kaldır' : 'Beğenilen Şarkıları sabitle'
          }
        >
          <Ionicons
            name={isPinned ? 'pin' : 'pin-outline'}
            size={18}
            color={isPinned ? theme.colors.accent : theme.colors.textMuted}
          />
        </Pressable>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.colors.textMuted}
        />
      </Pressable>
    );
  };

  const renderPlaylistRow = (playlist: Playlist) => {
    const isPinned = Boolean(playlist.pinnedAt);
    return (
      <Pressable
        key={playlist.id}
        onPress={() =>
          router.push({
            pathname: '/playlist/[id]',
            params: { id: playlist.id },
          })
        }
        style={({ pressed }) => [
          styles.collectionRow,
          pressed && styles.collectionRowPressed,
        ]}
      >
        <PlaylistCover
          covers={playlist.previewCovers}
          fallbackBg={playlist.coverBg}
          fallbackAccent={playlist.coverAccent}
          size={48}
          borderRadius={theme.radius.sm}
        />
        <View style={styles.collectionMeta}>
          <View style={styles.titleRow}>
            {isPinned ? (
              <Ionicons
                name="pin"
                size={13}
                color={theme.colors.accent}
                style={styles.pinBadgeIcon}
              />
            ) : null}
            <Text numberOfLines={1} style={styles.collectionName}>
              {playlist.name}
            </Text>
            {playlist.isCollaborative ? (
              <View style={styles.collabBadge}>
                <Ionicons
                  name="people-outline"
                  size={11}
                  color={theme.colors.accent}
                />
                <Text style={styles.collabBadgeText}>Ortak</Text>
              </View>
            ) : null}
          </View>
          <Text numberOfLines={1} style={styles.collectionSub}>
            {playlist.description
              ? `${playlist.songCount} şarkı · ${playlist.description}`
              : `${playlist.songCount} şarkı`}
          </Text>
        </View>
        <Pressable
          onPress={() => void handleTogglePlaylistPin(playlist.id)}
          hitSlop={10}
          style={styles.pinBtn}
          accessibilityRole="button"
          accessibilityLabel={
            isPinned ? 'Sabitlemeyi kaldır' : 'Playlisti sabitle'
          }
        >
          <Ionicons
            name={isPinned ? 'pin' : 'pin-outline'}
            size={18}
            color={isPinned ? theme.colors.accent : theme.colors.textMuted}
          />
        </Pressable>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.colors.textMuted}
        />
      </Pressable>
    );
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
        <View style={styles.headerRow}>
          {user ? (
            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              hitSlop={6}
              style={({ pressed }) => [
                { marginRight: 10 },
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Profili aç"
            >
              <Avatar
                avatarPath={profile?.avatar_path}
                name={profile?.full_name}
                email={user.email}
                size={36}
              />
            </Pressable>
          ) : null}
          <View style={styles.headerText}>
            <Text style={styles.pageTitle}>Kitaplık</Text>
            <Text style={styles.stats}>
              {user
                ? `${playlists.length} playlist · ${favoriteSongs.length} beğenilen · ${pinnedTotal}/${MAX_PINNED_ITEMS} sabitli`
                : 'Favorilerin ve playlistlerin hesabınla senkronize edilir'}
            </Text>
          </View>
          {user ? (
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
          ) : null}
        </View>

        {authLoading ? (
          <>
            <View style={styles.section}>
              <SectionHeader title="Playlistlerim" />
              <PlaylistListSkeleton count={3} />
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
            <View style={styles.filterRow}>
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
            </View>

            {filter !== 'favorites' && filter !== 'downloads' ? (
              <View style={styles.sortRow}>
                <Ionicons
                  name="swap-vertical"
                  size={15}
                  color={theme.colors.textMuted}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.sortChips}
                >
                  {SORT_OPTIONS.map((opt) => {
                    const active = sortMode === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setSortMode(opt.key)}
                        style={[
                          styles.sortChip,
                          active && styles.sortChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.sortChipText,
                            active && styles.sortChipTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {pinNotice ? (
              <View style={styles.inlineNotice}>
                <Ionicons
                  name="information-circle-outline"
                  size={16}
                  color={theme.colors.accent}
                />
                <Text style={styles.inlineNoticeText}>{pinNotice}</Text>
                <Pressable onPress={() => setPinNotice(null)} hitSlop={8}>
                  <Ionicons
                    name="close"
                    size={16}
                    color={theme.colors.textSecondary}
                  />
                </Pressable>
              </View>
            ) : null}

            {filter === 'all' ? (
              <View style={styles.section}>
                {playlistsLoading && playlists.length === 0 ? (
                  <PlaylistListSkeleton count={3} />
                ) : playlistsError && playlists.length === 0 ? (
                  <StateView
                    icon="cloud-offline-outline"
                    title="Kitaplık yüklenemedi"
                    subtitle={playlistsError}
                    actionLabel="Tekrar dene"
                    onAction={handleRefresh}
                    tone="error"
                    compact
                  />
                ) : (
                  allCollectionItems.map((item) =>
                    item.kind === 'favorites'
                      ? renderFavoritesCard()
                      : renderPlaylistRow(item.playlist)
                  )
                )}
              </View>
            ) : null}

            {filter === 'playlists' ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Playlistlerim"
                  subtitle={`${playlists.length} playlist`}
                />

                {playlistsLoading && playlists.length === 0 ? (
                  <PlaylistListSkeleton count={3} />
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
                ) : sortedPlaylists.length === 0 ? (
                  <StateView
                    icon="musical-notes-outline"
                    title="Henüz playlist oluşturmadın"
                    subtitle='Sağ üstteki "Yeni" butonuna basarak ilk playlistini oluşturabilirsin.'
                    compact
                  />
                ) : (
                  sortedPlaylists.map((playlist) => renderPlaylistRow(playlist))
                )}
              </View>
            ) : null}

            {filter === 'favorites' ? (
              <View style={styles.section}>
                <View style={styles.favHeaderRow}>
                  <View>
                    <Text style={styles.sectionTitle}>Beğenilen Şarkılar</Text>
                    <Text style={styles.sectionSub}>
                      {favoriteSongs.length} parça
                    </Text>
                  </View>
                  <View style={styles.favActions}>
                    <Pressable
                      onPress={() => void handleToggleFavoritesPin()}
                      hitSlop={8}
                      style={[
                        styles.favPinBtn,
                        Boolean(favoritesPinnedAt) && styles.favPinBtnActive,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={
                        favoritesPinnedAt
                          ? 'Sabitlemeyi kaldır'
                          : 'Beğenilen Şarkıları sabitle'
                      }
                    >
                      <Ionicons
                        name={favoritesPinnedAt ? 'pin' : 'pin-outline'}
                        size={16}
                        color={
                          favoritesPinnedAt
                            ? theme.colors.accent
                            : theme.colors.textSecondary
                        }
                      />
                    </Pressable>
                    {favoriteSongs.length > 0 ? (
                      <Pressable
                        onPress={() => handlePlayFavorites(0)}
                        style={({ pressed }) => [
                          styles.playFavBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Ionicons
                          name="play"
                          size={13}
                          color={theme.colors.background}
                          style={{ marginLeft: 1 }}
                        />
                        <Text style={styles.playFavText}>Çal</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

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
                      favoriteSongs.map((song, index) => (
                        <SongRow
                          key={song.id}
                          song={song}
                          onPressOverride={() => handlePlayFavorites(index)}
                        />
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
            ) : null}

            {filter === 'downloads' ? (
              <View style={styles.section}>
                <View style={styles.downloadsHeaderCard}>
                  <View style={styles.downloadsHeaderMeta}>
                    <Text style={styles.sectionTitle}>İndirilenler</Text>
                    <Text style={styles.sectionSub}>
                      {downloadedList.length} şarkı · Kullanılan alan:{' '}
                      {formatStorageBytes(totalDownloadedBytes)}
                    </Text>
                  </View>

                  <View style={styles.favActions}>
                    {downloadedList.length > 0 ? (
                      <>
                        <Pressable
                          onPress={() =>
                            playQueue(
                              downloadedList.map((d) => d.song),
                              0
                            )
                          }
                          style={({ pressed }) => [
                            styles.playFavBtn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name="play"
                            size={13}
                            color={theme.colors.background}
                            style={{ marginLeft: 1 }}
                          />
                          <Text style={styles.playFavText}>Çal</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => setClearDownloadsConfirmVisible(true)}
                          style={({ pressed }) => [
                            styles.clearAllBtn,
                            pressed && styles.pressed,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Tüm indirilenleri sil"
                        >
                          <Ionicons
                            name="trash-outline"
                            size={15}
                            color={theme.colors.danger}
                          />
                        </Pressable>
                      </>
                    ) : null}
                  </View>
                </View>

                {downloadedList.length === 0 ? (
                  <StateView
                    icon="arrow-down-circle-outline"
                    title="Henüz indirilmiş şarkı yok"
                    subtitle="Şarkıların veya playlistlerin yanındaki indirme düğmesine dokunarak çevrimdışı dinlemek için indirebilirsin."
                    compact
                  />
                ) : (
                  downloadedList.map((rec, index) => (
                    <Pressable
                      key={rec.songId}
                      onPress={() =>
                        playQueue(
                          downloadedList.map((d) => d.song),
                          index
                        )
                      }
                      style={({ pressed }) => [
                        styles.downloadRow,
                        pressed && styles.pressed,
                      ]}
                    >
                      <CoverArt
                        backgroundColor={rec.song.coverBg}
                        accentColor={rec.song.coverAccent}
                        coverUrl={rec.localCoverUri ?? rec.song.coverUrl}
                        icon={rec.song.icon}
                        size={46}
                      />
                      <View style={styles.downloadRowMeta}>
                        <Text numberOfLines={1} style={styles.downloadTitle}>
                          {rec.song.title}
                        </Text>
                        <Text numberOfLines={1} style={styles.downloadSub}>
                          {rec.song.artist} · {formatStorageBytes(rec.sizeBytes)}
                        </Text>
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          void removeDownload(rec.songId);
                        }}
                        hitSlop={8}
                        style={styles.deleteDownloadBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`${rec.song.title} indirmesini sil`}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={18}
                          color={theme.colors.danger}
                        />
                      </Pressable>
                    </Pressable>
                  ))
                )}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <CreatePlaylistModal
        visible={createVisible}
        onClose={() => setCreateVisible(false)}
      />

      <Modal
        visible={clearDownloadsConfirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setClearDownloadsConfirmVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Tüm İndirilenleri Sil</Text>
            <Text style={styles.modalSubtitle}>
              İndirilmiş {downloadedList.length} şarkı (
              {formatStorageBytes(totalDownloadedBytes)}) cihazdan silinecek.
              Devam etmek istiyor musun?
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setClearDownloadsConfirmVisible(false)}
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setClearDownloadsConfirmVisible(false);
                  void clearAllDownloads();
                }}
                style={({ pressed }) => [
                  styles.modalDeleteBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalDeleteText}>Tümünü Sil</Text>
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
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
    gap: 12,
  },
  headerText: {
    flex: 1,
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
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: theme.spacing.sm,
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
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: theme.spacing.md,
  },
  sortChips: {
    gap: 6,
  },
  sortChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.full,
    backgroundColor: 'transparent',
  },
  sortChipActive: {
    backgroundColor: theme.colors.accentSoft,
  },
  sortChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.textMuted,
  },
  sortChipTextActive: {
    color: theme.colors.accent,
    fontWeight: '600',
  },
  inlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: theme.spacing.md,
  },
  inlineNoticeText: {
    flex: 1,
    fontSize: theme.typography.caption,
    color: theme.colors.textPrimary,
  },
  section: {
    marginBottom: theme.spacing.xl,
  },
  collectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 10,
    marginBottom: 8,
  },
  collectionRowPressed: {
    backgroundColor: theme.colors.surfaceElevated,
  },
  favoritesCover: {
    width: 48,
    height: 48,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pinBadgeIcon: {
    marginRight: 5,
  },
  collectionName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  collabBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.30)',
  },
  collabBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  collectionSub: {
    marginTop: 2,
    fontSize: theme.typography.micro,
    color: theme.colors.textSecondary,
  },
  pinBtn: {
    padding: 6,
    marginRight: 2,
  },
  favHeaderRow: {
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
  favActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  favPinBtn: {
    width: 34,
    height: 34,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favPinBtnActive: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  playFavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
  },
  playFavText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.background,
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
  downloadsHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  downloadsHeaderMeta: {
    flex: 1,
  },
  clearAllBtn: {
    width: 34,
    height: 34,
    borderRadius: theme.radius.full,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.30)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    marginBottom: 8,
  },
  downloadRowMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  downloadTitle: {
    fontSize: theme.typography.body,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  downloadSub: {
    marginTop: 2,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  deleteDownloadBtn: {
    padding: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    gap: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textSecondary,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceElevated,
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  modalDeleteBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.danger,
  },
  modalDeleteText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
}
