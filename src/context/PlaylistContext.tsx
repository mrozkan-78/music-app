import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import {
  Playlist,
  PlaylistCollaborator,
  PlaylistCoverItem,
  Song,
} from '../types/music';
import { DbSongRow, getCoverFallback, mapDbSongRow } from '../utils/format';
import { preloadSignedMediaUrls } from '../utils/signedMedia';
import { useAuth } from './AuthContext';
import { useDownloads } from './DownloadContext';

function getPlaylistsCacheKey(userId: string) {
  return `music_cache_playlists:${userId}`;
}

function getPlaylistSongsCacheKey(userId: string, playlistId: string) {
  return `music_cache_playlist_songs:${userId}:${playlistId}`;
}

export const MAX_PINNED_ITEMS = 6;

interface DbPlaylistPreviewSongRow {
  position: number;
  added_at: string;
  songs: { id: string; cover_url: string | null } | { id: string; cover_url: string | null }[] | null;
}

interface DbPlaylistRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  is_public?: boolean;
  invite_code?: string | null;
  created_at: string;
  pinned_at: string | null;
  last_played_at: string | null;
  playlist_songs?: DbPlaylistPreviewSongRow[];
  playlist_collaborators?: { user_id: string }[];
}

interface DbPlaylistSongJoinRow {
  song_id: string;
  position: number;
  added_at: string;
  songs: DbSongRow | DbSongRow[] | null;
}

interface PlaylistContextValue {
  playlists: Playlist[];
  playlistsLoading: boolean;
  playlistsError: string | null;
  refreshPlaylists: () => Promise<void>;
  createPlaylist: (
    name: string
  ) => Promise<{ playlist: Playlist | null; error: string | null }>;
  createPlaylistWithSongs: (
    name: string,
    songIds: string[]
  ) => Promise<{ playlist: Playlist | null; error: string | null }>;
  updatePlaylist: (
    playlistId: string,
    input: { name: string; description: string }
  ) => Promise<{ error: string | null }>;
  togglePlaylistPin: (
    playlistId: string,
    currentPinnedTotal: number
  ) => Promise<{ error: string | null }>;
  markPlaylistPlayed: (playlistId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<{ error: string | null }>;
  fetchPlaylistSongs: (
    playlistId: string
  ) => Promise<{ songs: Song[]; error: string | null }>;
  addSongToPlaylist: (
    playlistId: string,
    songId: string
  ) => Promise<{ error: string | null; alreadyExists?: boolean }>;
  removeSongFromPlaylist: (
    playlistId: string,
    songId: string
  ) => Promise<{ error: string | null }>;
  setPlaylistPublic: (
    playlistId: string,
    isPublic: boolean
  ) => Promise<{ error: string | null }>;
  resetInviteCode: (
    playlistId: string
  ) => Promise<{ inviteCode: string | null; error: string | null }>;
  joinPlaylistByCode: (
    code: string
  ) => Promise<{ playlistId: string | null; error: string | null }>;
  fetchPlaylistCollaborators: (
    playlistId: string
  ) => Promise<{ collaborators: PlaylistCollaborator[]; error: string | null }>;
  removeCollaborator: (
    playlistId: string,
    targetUserId: string
  ) => Promise<{ error: string | null }>;
  songToAdd: Song | null;
  openAddToPlaylist: (song: Song) => void;
  closeAddToPlaylist: () => void;
}

const PlaylistContext = createContext<PlaylistContextValue | undefined>(
  undefined
);

function mapPlaylistRow(
  row: DbPlaylistRow,
  index: number,
  currentUserId?: string
): Playlist {
  const palette = getCoverFallback(index + 1);
  const rawItems = row.playlist_songs ?? [];
  const sorted = [...rawItems].sort((a, b) => {
    if (a.position !== b.position) return a.position - b.position;
    return a.added_at.localeCompare(b.added_at);
  });

  const previewCovers: PlaylistCoverItem[] = sorted.slice(0, 4).map((item, idx) => {
    const songObj = Array.isArray(item.songs) ? item.songs[0] : item.songs;
    const cellPalette = getCoverFallback(idx);
    return {
      coverUrl: songObj?.cover_url ?? null,
      coverBg: cellPalette.coverBg,
      coverAccent: cellPalette.coverAccent,
      icon: cellPalette.icon,
    };
  });

  const collaborators = row.playlist_collaborators ?? [];
  const isOwner = currentUserId ? row.user_id === currentUserId : true;
  const collaboratorCount = collaborators.length;
  const isCollaborative = !isOwner || collaboratorCount > 0;

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description ?? null,
    isPublic: Boolean(row.is_public),
    inviteCode: row.invite_code ?? null,
    isOwner,
    isCollaborative,
    collaboratorCount,
    createdAt: row.created_at,
    pinnedAt: row.pinned_at ?? null,
    lastPlayedAt: row.last_played_at ?? null,
    songCount: rawItems.length,
    previewCovers,
    coverBg: palette.coverBg,
    coverAccent: palette.coverAccent,
  };
}

export function PlaylistProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { isOffline } = useDownloads();
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [playlistsError, setPlaylistsError] = useState<string | null>(null);
  const [songToAdd, setSongToAdd] = useState<Song | null>(null);

  const fetchPlaylists = useCallback(async () => {
    if (!user) {
      setPlaylists([]);
      setPlaylistsError(null);
      setPlaylistsLoading(false);
      return;
    }

    setPlaylistsLoading(true);
    setPlaylistsError(null);

    let cachedPlaylists: Playlist[] = [];
    try {
      const raw = await AsyncStorage.getItem(getPlaylistsCacheKey(user.id));
      if (raw) {
        const parsed = JSON.parse(raw) as Playlist[];
        if (Array.isArray(parsed)) {
          cachedPlaylists = parsed;
          if (parsed.length > 0) {
            setPlaylists(parsed);
          }
        }
      }
    } catch {
      // Ignore cache read error
    }

    const [{ data: collabRows, error: collabError }, { data: ownedAndAll, error }] =
      await Promise.all([
        supabase
          .from('playlist_collaborators')
          .select('playlist_id')
          .eq('user_id', user.id),
        supabase
          .from('playlists')
          .select(
            'id, user_id, name, description, is_public, invite_code, created_at, pinned_at, last_played_at, playlist_songs(position, added_at, songs(id, cover_url)), playlist_collaborators(user_id)'
          )
          .order('created_at', { ascending: false }),
      ]);

    if (collabError) {
      console.warn(
        '[PlaylistContext] fetchPlaylists collaborators error:',
        collabError.message
      );
    }

    if (error) {
      console.warn('[PlaylistContext] fetchPlaylists error:', error.message);
      if (cachedPlaylists.length > 0 || isOffline) {
        setPlaylistsLoading(false);
        return;
      }
      setPlaylistsError('Playlistler yüklenemedi. Lütfen tekrar dene.');
      setPlaylistsLoading(false);
      return;
    }

    const collabIdSet = new Set(
      ((collabRows ?? []) as { playlist_id: string }[]).map(
        (r) => r.playlist_id
      )
    );

    const relevantRows = (
      (ownedAndAll ?? []) as unknown as DbPlaylistRow[]
    ).filter((r) => r.user_id === user.id || collabIdSet.has(r.id));

    const mapped = relevantRows.map((row, idx) =>
      mapPlaylistRow(row, idx, user.id)
    );
    setPlaylists(mapped);
    void preloadSignedMediaUrls(
      mapped.flatMap((pl) => pl.previewCovers.map((c) => c.coverUrl))
    );
    void AsyncStorage.setItem(
      getPlaylistsCacheKey(user.id),
      JSON.stringify(mapped)
    ).catch(() => {});
    setPlaylistsLoading(false);
  }, [user, isOffline]);

  useEffect(() => {
    void fetchPlaylists();
  }, [fetchPlaylists]);

  const createPlaylist = useCallback(
    async (
      name: string
    ): Promise<{ playlist: Playlist | null; error: string | null }> => {
      if (!user) {
        return { playlist: null, error: 'Playlist oluşturmak için giriş yap.' };
      }

      const trimmed = name.trim();
      if (!trimmed) {
        return { playlist: null, error: 'Playlist adı boş olamaz.' };
      }

      const { data, error } = await supabase
        .from('playlists')
        .insert({ user_id: user.id, name: trimmed })
        .select('id, user_id, name, description, created_at, pinned_at, last_played_at')
        .single();

      if (error || !data) {
        return {
          playlist: null,
          error: 'Playlist oluşturulamadı. Lütfen tekrar dene.',
        };
      }

      const created = mapPlaylistRow(
        { ...(data as DbPlaylistRow), playlist_songs: [] },
        playlists.length
      );
      setPlaylists((prev) => [created, ...prev]);
      return { playlist: created, error: null };
    },
    [user, playlists.length]
  );

  const createPlaylistWithSongs = useCallback(
    async (
      name: string,
      songIds: string[]
    ): Promise<{ playlist: Playlist | null; error: string | null }> => {
      const { playlist, error } = await createPlaylist(name);
      if (error || !playlist) {
        return { playlist: null, error: error ?? 'Playlist oluşturulamadı.' };
      }

      const uniqueIds = Array.from(new Set(songIds.filter(Boolean)));
      if (uniqueIds.length > 0) {
        const rows = uniqueIds.map((songId, idx) => ({
          playlist_id: playlist.id,
          song_id: songId,
          position: idx + 1,
        }));
        const { error: insertError } = await supabase
          .from('playlist_songs')
          .insert(rows);

        if (insertError) {
          return {
            playlist,
            error: 'Playlist oluşturuldu ancak şarkılar eklenemedi.',
          };
        }
      }

      void fetchPlaylists();
      return { playlist, error: null };
    },
    [createPlaylist, fetchPlaylists]
  );

  const updatePlaylist = useCallback(
    async (
      playlistId: string,
      input: { name: string; description: string }
    ): Promise<{ error: string | null }> => {
      if (!user) {
        return { error: 'Oturum bulunamadı.' };
      }

      const trimmedName = input.name.trim();
      if (!trimmedName) {
        return { error: 'Playlist adı boş bırakılamaz.' };
      }

      const trimmedDesc = input.description.trim();
      if (trimmedDesc.length > 200) {
        return { error: 'Açıklama en fazla 200 karakter olabilir.' };
      }

      const nextDesc = trimmedDesc || null;
      const previous = playlists;

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId
            ? { ...p, name: trimmedName, description: nextDesc }
            : p
        )
      );

      const { error } = await supabase
        .from('playlists')
        .update({ name: trimmedName, description: nextDesc })
        .eq('id', playlistId)
        .eq('user_id', user.id);

      if (error) {
        setPlaylists(previous);
        return { error: 'Playlist güncellenemedi. Lütfen tekrar dene.' };
      }

      return { error: null };
    },
    [user, playlists]
  );

  const togglePlaylistPin = useCallback(
    async (
      playlistId: string,
      currentPinnedTotal: number
    ): Promise<{ error: string | null }> => {
      if (!user) {
        return { error: 'Oturum bulunamadı.' };
      }

      const target = playlists.find((p) => p.id === playlistId);
      if (!target) {
        return { error: 'Playlist bulunamadı.' };
      }

      const isCurrentlyPinned = Boolean(target.pinnedAt);
      if (!isCurrentlyPinned && currentPinnedTotal >= MAX_PINNED_ITEMS) {
        return {
          error: `En fazla ${MAX_PINNED_ITEMS} öğe sabitleyebilirsin.`,
        };
      }

      const nextPinnedAt = isCurrentlyPinned ? null : new Date().toISOString();
      const previous = playlists;

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, pinnedAt: nextPinnedAt } : p
        )
      );

      const { error } = await supabase
        .from('playlists')
        .update({ pinned_at: nextPinnedAt })
        .eq('id', playlistId)
        .eq('user_id', user.id);

      if (error) {
        setPlaylists(previous);
        return { error: 'Sabitleme durumu güncellenemedi.' };
      }

      return { error: null };
    },
    [user, playlists]
  );

  const markPlaylistPlayed = useCallback(
    async (playlistId: string) => {
      if (!user) return;
      const now = new Date().toISOString();
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, lastPlayedAt: now } : p
        )
      );
      await supabase
        .from('playlists')
        .update({ last_played_at: now })
        .eq('id', playlistId)
        .eq('user_id', user.id);
    },
    [user]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string): Promise<{ error: string | null }> => {
      if (!user) {
        return { error: 'Oturum bulunamadı.' };
      }

      const previous = playlists;
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));

      const { error } = await supabase
        .from('playlists')
        .delete()
        .eq('id', playlistId)
        .eq('user_id', user.id);

      if (error) {
        setPlaylists(previous);
        return { error: 'Playlist silinemedi. Lütfen tekrar dene.' };
      }

      return { error: null };
    },
    [user, playlists]
  );

  const fetchPlaylistSongs = useCallback(
    async (
      playlistId: string
    ): Promise<{ songs: Song[]; error: string | null }> => {
      const cacheKey = user
        ? getPlaylistSongsCacheKey(user.id, playlistId)
        : null;

      const { data, error } = await supabase
        .from('playlist_songs')
        .select(
          'song_id, position, added_at, songs (id, title, artist, album, track_number, audio_url, cover_url, dominant_color, lyrics, created_at)'
        )
        .eq('playlist_id', playlistId)
        .order('position', { ascending: true })
        .order('added_at', { ascending: true });

      if (error) {
        console.warn(
          '[PlaylistContext] fetchPlaylistSongs error:',
          error.message
        );
        if (cacheKey) {
          try {
            const raw = await AsyncStorage.getItem(cacheKey);
            if (raw) {
              const cached = JSON.parse(raw) as Song[];
              if (Array.isArray(cached)) {
                return { songs: cached, error: null };
              }
            }
          } catch {
            // Ignore cache read error
          }
        }
        return {
          songs: [],
          error: 'Playlist şarkıları yüklenemedi. Lütfen tekrar dene.',
        };
      }

      const rows = (data ?? []) as unknown as DbPlaylistSongJoinRow[];
      const mapped: Song[] = [];
      rows.forEach((row, idx) => {
        const joined = Array.isArray(row.songs) ? row.songs[0] : row.songs;
        if (joined) {
          mapped.push(mapDbSongRow(joined, idx));
        }
      });

      if (cacheKey) {
        void AsyncStorage.setItem(cacheKey, JSON.stringify(mapped)).catch(
          () => {}
        );
      }

      void preloadSignedMediaUrls(mapped.map((s) => s.coverUrl));

      return { songs: mapped, error: null };
    },
    [user]
  );

  const addSongToPlaylist = useCallback(
    async (
      playlistId: string,
      songId: string
    ): Promise<{ error: string | null; alreadyExists?: boolean }> => {
      if (!user) {
        return { error: 'Şarkı eklemek için giriş yap.' };
      }

      const target = playlists.find((p) => p.id === playlistId);
      const nextPosition = target ? target.songCount : 0;

      const { error } = await supabase.from('playlist_songs').insert({
        playlist_id: playlistId,
        song_id: songId,
        position: nextPosition,
      });

      if (error) {
        if (error.code === '23505') {
          return {
            error: 'Bu şarkı zaten bu playlistte bulunuyor.',
            alreadyExists: true,
          };
        }
        return { error: 'Şarkı playliste eklenemedi.' };
      }

      void fetchPlaylists();
      return { error: null };
    },
    [user, playlists, fetchPlaylists]
  );

  const removeSongFromPlaylist = useCallback(
    async (
      playlistId: string,
      songId: string
    ): Promise<{ error: string | null }> => {
      if (!user) {
        return { error: 'Oturum bulunamadı.' };
      }

      const { error } = await supabase
        .from('playlist_songs')
        .delete()
        .eq('playlist_id', playlistId)
        .eq('song_id', songId);

      if (error) {
        return { error: 'Şarkı playlistten çıkarılamadı.' };
      }

      void fetchPlaylists();
      return { error: null };
    },
    [user, fetchPlaylists]
  );

  const setPlaylistPublic = useCallback(
    async (
      playlistId: string,
      isPublic: boolean
    ): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Oturum bulunamadı.' };

      const previous = playlists;
      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, isPublic } : p))
      );

      const { error } = await supabase
        .from('playlists')
        .update({ is_public: isPublic })
        .eq('id', playlistId)
        .eq('user_id', user.id);

      if (error) {
        setPlaylists(previous);
        return { error: 'Görünürlük ayarı güncellenemedi.' };
      }

      return { error: null };
    },
    [user, playlists]
  );

  const resetInviteCode = useCallback(
    async (
      playlistId: string
    ): Promise<{ inviteCode: string | null; error: string | null }> => {
      if (!user) return { inviteCode: null, error: 'Oturum bulunamadı.' };

      const { data, error } = await supabase.rpc('reset_playlist_invite_code', {
        p_playlist_id: playlistId,
      });

      if (error || typeof data !== 'string') {
        return {
          inviteCode: null,
          error: error?.message || 'Davet kodu oluşturulamadı.',
        };
      }

      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, inviteCode: data } : p))
      );

      return { inviteCode: data, error: null };
    },
    [user]
  );

  const joinPlaylistByCode = useCallback(
    async (
      code: string
    ): Promise<{ playlistId: string | null; error: string | null }> => {
      if (!user) {
        return { playlistId: null, error: 'Katılmak için giriş yapmalısın.' };
      }

      const { data, error } = await supabase.rpc('join_playlist', {
        p_code: code.trim(),
      });

      if (error || typeof data !== 'string') {
        return {
          playlistId: null,
          error: error?.message || 'Geçersiz veya süresi dolmuş davet kodu.',
        };
      }

      await fetchPlaylists();
      return { playlistId: data, error: null };
    },
    [user, fetchPlaylists]
  );

  const fetchPlaylistCollaborators = useCallback(
    async (
      playlistId: string
    ): Promise<{
      collaborators: PlaylistCollaborator[];
      error: string | null;
    }> => {
      const { data, error } = await supabase.rpc(
        'get_playlist_collaborators_v2',
        {
          p_playlist_id: playlistId,
        }
      );

      if (error) {
        return {
          collaborators: [],
          error: 'Ortaklar yüklenemedi.',
        };
      }

      const rows = (data ?? []) as {
        user_id: string;
        display_name: string;
        avatar_path: string | null;
        joined_at: string;
      }[];

      void preloadSignedMediaUrls(
        rows.map((r) => r.avatar_path),
        'avatars'
      );

      return {
        collaborators: rows.map((r) => ({
          userId: r.user_id,
          displayName: r.display_name,
          avatarPath: r.avatar_path ?? null,
          joinedAt: r.joined_at,
        })),
        error: null,
      };
    },
    []
  );

  const removeCollaborator = useCallback(
    async (
      playlistId: string,
      targetUserId: string
    ): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Oturum bulunamadı.' };

      const { error } = await supabase
        .from('playlist_collaborators')
        .delete()
        .eq('playlist_id', playlistId)
        .eq('user_id', targetUserId);

      if (error) {
        return { error: 'Ortak çıkarılamadı.' };
      }

      await fetchPlaylists();
      return { error: null };
    },
    [user, fetchPlaylists]
  );

  const openAddToPlaylist = useCallback((song: Song) => {
    setSongToAdd(song);
  }, []);

  const closeAddToPlaylist = useCallback(() => {
    setSongToAdd(null);
  }, []);

  const value = useMemo<PlaylistContextValue>(
    () => ({
      playlists,
      playlistsLoading,
      playlistsError,
      refreshPlaylists: fetchPlaylists,
      createPlaylist,
      createPlaylistWithSongs,
      updatePlaylist,
      togglePlaylistPin,
      markPlaylistPlayed,
      deletePlaylist,
      fetchPlaylistSongs,
      addSongToPlaylist,
      removeSongFromPlaylist,
      setPlaylistPublic,
      resetInviteCode,
      joinPlaylistByCode,
      fetchPlaylistCollaborators,
      removeCollaborator,
      songToAdd,
      openAddToPlaylist,
      closeAddToPlaylist,
    }),
    [
      playlists,
      playlistsLoading,
      playlistsError,
      fetchPlaylists,
      createPlaylist,
      createPlaylistWithSongs,
      updatePlaylist,
      togglePlaylistPin,
      markPlaylistPlayed,
      deletePlaylist,
      fetchPlaylistSongs,
      addSongToPlaylist,
      removeSongFromPlaylist,
      setPlaylistPublic,
      resetInviteCode,
      joinPlaylistByCode,
      fetchPlaylistCollaborators,
      removeCollaborator,
      songToAdd,
      openAddToPlaylist,
      closeAddToPlaylist,
    ]
  );

  return (
    <PlaylistContext.Provider value={value}>
      {children}
    </PlaylistContext.Provider>
  );
}

export function usePlaylists() {
  const ctx = useContext(PlaylistContext);
  if (!ctx) {
    throw new Error('usePlaylists must be used within a PlaylistProvider');
  }
  return ctx;
}
