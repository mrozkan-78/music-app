import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { router } from 'expo-router';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { supabase } from '../lib/supabase';
import { Song } from '../types/music';
import { DbSongRow, mapDbSongRow } from '../utils/format';
import { useAuth } from './AuthContext';

export type RepeatMode = 'off' | 'all' | 'one';

interface DbFavoriteJoinRow {
  song_id: string;
  created_at: string;
  songs: DbSongRow | DbSongRow[] | null;
}

interface PlayerContextValue {
  songs: Song[];
  songsLoading: boolean;
  songsError: string | null;
  refreshSongs: () => Promise<void>;
  currentSong: Song | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  currentTime: number;
  duration: number;
  error: string | null;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  isFullPlayerOpen: boolean;
  openFullPlayer: () => void;
  closeFullPlayer: () => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  favoriteSongs: Song[];
  favoriteIds: Set<string>;
  favoritesLoading: boolean;
  favoritesError: string | null;
  refreshFavorites: () => Promise<void>;
  playSong: (song: Song) => void;
  playQueue: (queueSongs: Song[], startIndex?: number) => void;
  togglePlayPause: () => void;
  nextSong: () => void;
  prevSong: () => void;
  seekTo: (seconds: number) => void;
  toggleFavorite: (songId: string, songOverride?: Song) => Promise<void>;
  isFavorite: (songId: string) => boolean;
}

const PlayerContext = createContext<PlayerContextValue | undefined>(undefined);

function buildShuffledList(list: Song[], anchorSongId?: string | null): Song[] {
  if (list.length <= 1) return [...list];
  const anchor = anchorSongId
    ? list.find((s) => s.id === anchorSongId) ?? null
    : null;
  const rest = anchor ? list.filter((s) => s.id !== anchor.id) : [...list];

  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = rest[i];
    rest[i] = rest[j];
    rest[j] = tmp;
  }

  return anchor ? [anchor, ...rest] : rest;
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [songs, setSongs] = useState<Song[]>([]);
  const [activeQueue, setActiveQueue] = useState<Song[] | null>(null);
  const [shuffledOrder, setShuffledOrder] = useState<Song[]>([]);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [isFullPlayerOpen, setIsFullPlayerOpen] = useState(false);

  const [songsLoading, setSongsLoading] = useState(true);
  const [songsError, setSongsError] = useState<string | null>(null);
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [favoriteSongs, setFavoriteSongs] = useState<Song[]>([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);

  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const handledFinishRef = useRef(false);
  const currentSongIdRef = useRef<string | null>(null);
  const songsRef = useRef<Song[]>([]);

  useEffect(() => {
    currentSongIdRef.current = currentSong?.id ?? null;
  }, [currentSong]);

  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);

  const baseList = useMemo(
    () => (activeQueue && activeQueue.length > 0 ? activeQueue : songs),
    [activeQueue, songs]
  );

  const effectiveList = useMemo(() => {
    if (!isShuffle) return baseList;
    if (shuffledOrder.length === baseList.length && shuffledOrder.length > 0) {
      return shuffledOrder;
    }
    return baseList;
  }, [isShuffle, shuffledOrder, baseList]);

  useEffect(() => {
    if (isShuffle) {
      setShuffledOrder(buildShuffledList(baseList, currentSongIdRef.current));
    } else {
      setShuffledOrder([]);
    }
  }, [isShuffle, baseList]);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
    }).catch(() => {
      // Ignore on platforms where background audio mode is unsupported (e.g. web)
    });
  }, []);

  const fetchSongs = useCallback(async () => {
    setSongsLoading(true);
    setSongsError(null);

    const { data, error } = await supabase
      .from('songs')
      .select('id, title, artist, audio_url, cover_url, created_at')
      .order('created_at', { ascending: true })
      .order('title', { ascending: true });

    if (error) {
      setSongsError('Şarkılar yüklenemedi. Lütfen tekrar dene.');
      setSongsLoading(false);
      return;
    }

    const mapped = ((data ?? []) as DbSongRow[]).map(mapDbSongRow);
    setSongs(mapped);

    if (!currentSongIdRef.current && mapped.length > 0) {
      setCurrentSong(mapped[0]);
      player.replace(mapped[0].audioUrl);
    }

    setSongsLoading(false);
  }, [player]);

  const fetchFavorites = useCallback(async () => {
    if (!user) {
      setFavoriteSongs([]);
      setFavoritesError(null);
      setFavoritesLoading(false);
      return;
    }

    setFavoritesLoading(true);
    setFavoritesError(null);

    const { data, error } = await supabase
      .from('favorites')
      .select(
        'song_id, created_at, songs (id, title, artist, audio_url, cover_url, created_at)'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      setFavoritesError('Favoriler yüklenemedi. Lütfen tekrar dene.');
      setFavoritesLoading(false);
      return;
    }

    const rows = (data ?? []) as unknown as DbFavoriteJoinRow[];
    const mapped: Song[] = [];

    rows.forEach((row, idx) => {
      const joined = Array.isArray(row.songs) ? row.songs[0] : row.songs;
      if (!joined) return;
      const existing = songsRef.current.find((s) => s.id === joined.id);
      mapped.push(existing ?? mapDbSongRow(joined, idx));
    });

    setFavoriteSongs(mapped);
    setFavoritesLoading(false);
  }, [user]);

  useEffect(() => {
    void fetchSongs();
  }, [fetchSongs]);

  useEffect(() => {
    void fetchFavorites();
  }, [fetchFavorites]);

  const favoriteIds = useMemo(
    () => new Set(favoriteSongs.map((s) => s.id)),
    [favoriteSongs]
  );

  const duration = status.duration > 0 ? status.duration : 0;
  const currentTime = Number.isFinite(status.currentTime)
    ? Math.max(0, status.currentTime)
    : 0;

  const switchToSong = useCallback(
    (song: Song) => {
      handledFinishRef.current = false;
      setCurrentSong(song);
      player.replace(song.audioUrl);
      player.play();
    },
    [player]
  );

  const playSong = useCallback(
    (song: Song) => {
      setActiveQueue(null);
      if (currentSong?.id === song.id) {
        if (status.playing) {
          player.pause();
        } else {
          if (duration > 0 && currentTime >= duration - 0.5) {
            void Promise.resolve(player.seekTo(0)).catch(() => {});
          }
          player.play();
        }
        return;
      }
      if (isShuffle) {
        setShuffledOrder(buildShuffledList(songsRef.current, song.id));
      }
      switchToSong(song);
    },
    [
      currentSong,
      status.playing,
      duration,
      currentTime,
      isShuffle,
      player,
      switchToSong,
    ]
  );

  const playQueue = useCallback(
    (queueSongs: Song[], startIndex = 0) => {
      if (queueSongs.length === 0) return;
      const safeIndex = Math.max(
        0,
        Math.min(startIndex, queueSongs.length - 1)
      );
      const startSong = queueSongs[safeIndex];
      setActiveQueue(queueSongs);
      if (isShuffle) {
        setShuffledOrder(buildShuffledList(queueSongs, startSong.id));
      }
      switchToSong(startSong);
    },
    [isShuffle, switchToSong]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentSong) {
      if (effectiveList.length > 0) {
        switchToSong(effectiveList[0]);
      }
      return;
    }

    if (status.playing) {
      player.pause();
    } else {
      if (duration > 0 && currentTime >= duration - 0.5) {
        void Promise.resolve(player.seekTo(0)).catch(() => {});
      }
      player.play();
    }
  }, [
    currentSong,
    effectiveList,
    status.playing,
    duration,
    currentTime,
    player,
    switchToSong,
  ]);

  const nextSong = useCallback(() => {
    if (effectiveList.length === 0) return;
    const idx = currentSong
      ? effectiveList.findIndex((s) => s.id === currentSong.id)
      : -1;
    const nextIdx = (idx + 1) % effectiveList.length;

    if (nextIdx === 0 && isShuffle && baseList.length > 1) {
      const reshuffled = buildShuffledList(baseList);
      const next =
        reshuffled[0].id === currentSong?.id && reshuffled.length > 1
          ? reshuffled[1]
          : reshuffled[0];
      setShuffledOrder(buildShuffledList(baseList, next.id));
      switchToSong(next);
      return;
    }

    switchToSong(effectiveList[nextIdx]);
  }, [effectiveList, baseList, currentSong, isShuffle, switchToSong]);

  const prevSong = useCallback(() => {
    if (effectiveList.length === 0) return;
    if (currentTime > 3) {
      void Promise.resolve(player.seekTo(0)).catch(() => {});
      if (!status.playing) {
        player.play();
      }
      return;
    }
    const idx = currentSong
      ? effectiveList.findIndex((s) => s.id === currentSong.id)
      : 0;
    const prevIdx = (idx - 1 + effectiveList.length) % effectiveList.length;
    switchToSong(effectiveList[prevIdx]);
  }, [effectiveList, currentSong, currentTime, status.playing, player, switchToSong]);

  const seekTo = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(seconds, duration || seconds));
      void Promise.resolve(player.seekTo(clamped)).catch(() => {});
    },
    [duration, player]
  );

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => {
      if (prev === 'off') return 'all';
      if (prev === 'all') return 'one';
      return 'off';
    });
  }, []);

  const openFullPlayer = useCallback(() => {
    if (currentSong) {
      setIsFullPlayerOpen(true);
    }
  }, [currentSong]);

  const closeFullPlayer = useCallback(() => {
    setIsFullPlayerOpen(false);
  }, []);

  const toggleFavorite = useCallback(
    async (songId: string, songOverride?: Song) => {
      if (!user) {
        setIsFullPlayerOpen(false);
        router.push('/(auth)/login');
        return;
      }

      setFavoritesError(null);
      const previousList = favoriteSongs;
      const wasLiked = previousList.some((s) => s.id === songId);

      if (wasLiked) {
        setFavoriteSongs((prev) => prev.filter((s) => s.id !== songId));
      } else {
        const targetSong =
          songOverride ?? songsRef.current.find((s) => s.id === songId);
        if (targetSong) {
          setFavoriteSongs((prev) => [
            targetSong,
            ...prev.filter((s) => s.id !== songId),
          ]);
        }
      }

      const { error } = wasLiked
        ? await supabase
            .from('favorites')
            .delete()
            .eq('user_id', user.id)
            .eq('song_id', songId)
        : await supabase
            .from('favorites')
            .insert({ user_id: user.id, song_id: songId });

      if (error) {
        setFavoriteSongs(previousList);
        setFavoritesError('Favori işlemi tamamlanamadı. Lütfen tekrar dene.');
        return;
      }

      if (
        !wasLiked &&
        !songOverride &&
        !songsRef.current.some((s) => s.id === songId)
      ) {
        void fetchFavorites();
      }
    },
    [user, favoriteSongs, fetchFavorites]
  );

  const isFavorite = useCallback(
    (songId: string) => favoriteIds.has(songId),
    [favoriteIds]
  );

  useEffect(() => {
    if (status.didJustFinish && !handledFinishRef.current) {
      handledFinishRef.current = true;

      if (repeatMode === 'one') {
        void Promise.resolve(player.seekTo(0))
          .then(() => {
            handledFinishRef.current = false;
            player.play();
          })
          .catch(() => {});
        return;
      }

      if (effectiveList.length === 0) return;

      const idx = currentSong
        ? effectiveList.findIndex((s) => s.id === currentSong.id)
        : -1;
      const isLast = idx === -1 || idx >= effectiveList.length - 1;

      if (!isLast) {
        switchToSong(effectiveList[idx + 1]);
        return;
      }

      if (repeatMode === 'all') {
        if (isShuffle && baseList.length > 1) {
          const reshuffled = buildShuffledList(baseList);
          const next =
            reshuffled[0].id === currentSong?.id && reshuffled.length > 1
              ? reshuffled[1]
              : reshuffled[0];
          setShuffledOrder(buildShuffledList(baseList, next.id));
          switchToSong(next);
        } else {
          switchToSong(effectiveList[0]);
        }
        return;
      }

      // repeatMode === 'off' and last track finished -> stop cleanly
      player.pause();
    } else if (!status.didJustFinish) {
      handledFinishRef.current = false;
    }
  }, [
    status.didJustFinish,
    repeatMode,
    effectiveList,
    baseList,
    currentSong,
    isShuffle,
    player,
    switchToSong,
  ]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      songs,
      songsLoading,
      songsError,
      refreshSongs: fetchSongs,
      currentSong,
      isPlaying: status.playing,
      isBuffering: status.isBuffering,
      isLoaded: status.isLoaded,
      currentTime,
      duration,
      error: status.error,
      isShuffle,
      repeatMode,
      isFullPlayerOpen,
      openFullPlayer,
      closeFullPlayer,
      toggleShuffle,
      cycleRepeatMode,
      favoriteSongs,
      favoriteIds,
      favoritesLoading,
      favoritesError,
      refreshFavorites: fetchFavorites,
      playSong,
      playQueue,
      togglePlayPause,
      nextSong,
      prevSong,
      seekTo,
      toggleFavorite,
      isFavorite,
    }),
    [
      songs,
      songsLoading,
      songsError,
      fetchSongs,
      currentSong,
      status.playing,
      status.isBuffering,
      status.isLoaded,
      status.error,
      currentTime,
      duration,
      isShuffle,
      repeatMode,
      isFullPlayerOpen,
      openFullPlayer,
      closeFullPlayer,
      toggleShuffle,
      cycleRepeatMode,
      favoriteSongs,
      favoriteIds,
      favoritesLoading,
      favoritesError,
      fetchFavorites,
      playSong,
      playQueue,
      togglePlayPause,
      nextSong,
      prevSong,
      seekTo,
      toggleFavorite,
      isFavorite,
    ]
  );

  return (
    <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return ctx;
}
