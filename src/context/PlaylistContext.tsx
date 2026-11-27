import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { supabase } from '../lib/supabase';
import { Playlist, Song } from '../types/music';
import { DbSongRow, getCoverFallback, mapDbSongRow } from '../utils/format';
import { useAuth } from './AuthContext';

interface DbPlaylistRow {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  playlist_songs?: { count: number }[];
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
  songToAdd: Song | null;
  openAddToPlaylist: (song: Song) => void;
  closeAddToPlaylist: () => void;
}

const PlaylistContext = createContext<PlaylistContextValue | undefined>(
  undefined
);

function mapPlaylistRow(row: DbPlaylistRow, index: number): Playlist {
  const palette = getCoverFallback(index + 1);
  const count = row.playlist_songs?.[0]?.count ?? 0;
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    createdAt: row.created_at,
    songCount: count,
    coverBg: palette.coverBg,
    coverAccent: palette.coverAccent,
  };
}

export function PlaylistProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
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

    const { data, error } = await supabase
      .from('playlists')
      .select('id, user_id, name, created_at, playlist_songs(count)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      setPlaylistsError('Playlistler yüklenemedi. Lütfen tekrar dene.');
      setPlaylistsLoading(false);
      return;
    }

    const mapped = ((data ?? []) as unknown as DbPlaylistRow[]).map(
      mapPlaylistRow
    );
    setPlaylists(mapped);
    setPlaylistsLoading(false);
  }, [user]);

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
        .select('id, user_id, name, created_at')
        .single();

      if (error || !data) {
        return {
          playlist: null,
          error: 'Playlist oluşturulamadı. Lütfen tekrar dene.',
        };
      }

      const created = mapPlaylistRow(
        { ...(data as DbPlaylistRow), playlist_songs: [{ count: 0 }] },
        playlists.length
      );
      setPlaylists((prev) => [created, ...prev]);
      return { playlist: created, error: null };
    },
    [user, playlists.length]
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
      const { data, error } = await supabase
        .from('playlist_songs')
        .select(
          'song_id, position, added_at, songs (id, title, artist, audio_url, cover_url, created_at)'
        )
        .eq('playlist_id', playlistId)
        .order('position', { ascending: true })
        .order('added_at', { ascending: true });

      if (error) {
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

      return { songs: mapped, error: null };
    },
    []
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

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, songCount: p.songCount + 1 } : p
        )
      );
      return { error: null };
    },
    [user, playlists]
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

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId
            ? { ...p, songCount: Math.max(0, p.songCount - 1) }
            : p
        )
      );
      return { error: null };
    },
    [user]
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
      deletePlaylist,
      fetchPlaylistSongs,
      addSongToPlaylist,
      removeSongFromPlaylist,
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
      deletePlaylist,
      fetchPlaylistSongs,
      addSongToPlaylist,
      removeSongFromPlaylist,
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
