import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import {
  type AudioLockScreenOptions,
  type AudioMetadata,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { supabase } from '../lib/supabase';
import { Song } from '../types/music';
import { DbSongRow, mapDbSongRow } from '../utils/format';
import { addRecentSong } from '../utils/search';
import { useAuth } from './AuthContext';
import { useDownloads } from './DownloadContext';

const SONGS_CACHE_KEY = 'music_cache_songs';
function getFavoritesCacheKey(userId: string) {
  return `music_cache_favorites:${userId}`;
}

export type RepeatMode = 'off' | 'all' | 'one';
export type SleepTimerMode = 'off' | 'timed' | 'end_of_track';

export interface TopPlayedSong {
  song: Song;
  playCount: number;
}

const FADE_DURATION_MS = 10_000;
const FADE_DURATION_SEC = 10;

interface DbHistoryJoinRow {
  id: string;
  song_id: string;
  played_at: string;
  listened_seconds: number;
  songs: DbSongRow | DbSongRow[] | null;
}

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
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number | null;
  setSleepTimerMinutes: (minutes: number) => void;
  setSleepTimerEndOfTrack: () => void;
  cancelSleepTimer: () => void;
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
  recentlyPlayedSongs: Song[];
  topPlayedSongs: TopPlayedSong[];
  historyLoading: boolean;
  refreshHistory: () => Promise<void>;
  clearListeningHistory: () => Promise<{ error: string | null }>;
  playSong: (song: Song) => void;
  playQueue: (queueSongs: Song[], startIndex?: number, playlistId?: string) => void;
  playShuffledQueue: (queueSongs: Song[]) => void;
  togglePlayPause: () => void;
  nextSong: () => void;
  prevSong: () => void;
  seekTo: (seconds: number) => void;
  toggleFavorite: (songId: string, songOverride?: Song) => Promise<void>;
  isFavorite: (songId: string) => boolean;
}

const PlayerContext = createContext<PlayerContextValue | undefined>(undefined);

const LOCK_SCREEN_OPTIONS: AudioLockScreenOptions = {
  showSeekForward: true,
  showSeekBackward: true,
  seekForwardIntervalSeconds: 10,
  seekBackwardIntervalSeconds: 10,
};

function buildLockScreenMetadata(song: Song): AudioMetadata {
  return {
    title: song.title,
    artist: song.artist,
    ...(song.coverUrl ? { artworkUrl: song.coverUrl } : {}),
  };
}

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
  const {
    isOffline,
    isDownloaded,
    getLocalAudioUri,
    getLocalCoverUri,
    getOfflineLyrics,
  } = useDownloads();
  const [songs, setSongs] = useState<Song[]>([]);
  const [activeQueue, setActiveQueue] = useState<Song[] | null>(null);
  const [shuffledOrder, setShuffledOrder] = useState<Song[]>([]);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>('off');
  const [sleepTimerEndAt, setSleepTimerEndAt] = useState<number | null>(null);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<
    number | null
  >(null);
  const [isFullPlayerOpen, setIsFullPlayerOpen] = useState(false);

  const [songsLoading, setSongsLoading] = useState(true);
  const [songsError, setSongsError] = useState<string | null>(null);
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [favoriteSongs, setFavoriteSongs] = useState<Song[]>([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const [recentlyPlayedSongs, setRecentlyPlayedSongs] = useState<Song[]>([]);
  const [topPlayedSongs, setTopPlayedSongs] = useState<TopPlayedSong[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const handledFinishRef = useRef(false);
  const currentSongIdRef = useRef<string | null>(null);
  const songsRef = useRef<Song[]>([]);
  const lockScreenActiveRef = useRef(false);
  const androidNotifAskedRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const baseVolumeRef = useRef(1);
  const isFadingRef = useRef(false);
  const sleepTimerEndAtRef = useRef<number | null>(null);
  const volumeRestoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const playSessionIdRef = useRef(0);
  const loggedSessionIdRef = useRef<number | null>(null);
  const activePlaylistIdRef = useRef<string | null>(null);

  useEffect(() => {
    sleepTimerEndAtRef.current = sleepTimerEndAt;
  }, [sleepTimerEndAt]);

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
      interruptionMode: 'doNotMix',
    }).catch(() => {
      // Ignore on platforms where background audio mode is unsupported (e.g. web)
    });
  }, []);

  const activateOrUpdateLockScreen = useCallback(
    (song: Song) => {
      if (Platform.OS === 'android' && !androidNotifAskedRef.current) {
        androidNotifAskedRef.current = true;
        void requestNotificationPermissionsAsync().catch(() => {});
      }

      const metadata = buildLockScreenMetadata(song);
      try {
        if (!lockScreenActiveRef.current) {
          player.setActiveForLockScreen(true, metadata, LOCK_SCREEN_OPTIONS);
          lockScreenActiveRef.current = true;
        } else {
          player.updateLockScreenMetadata(metadata);
        }
      } catch {
        // Ignore on platforms where lock screen controls are unavailable
      }
    },
    [player]
  );

  const clearLockScreen = useCallback(() => {
    if (!lockScreenActiveRef.current) return;
    lockScreenActiveRef.current = false;
    try {
      player.clearLockScreenControls();
    } catch {
      // Ignore on platforms where lock screen controls are unavailable
    }
  }, [player]);

  const restoreVolumeNow = useCallback(() => {
    if (volumeRestoreTimerRef.current) {
      clearTimeout(volumeRestoreTimerRef.current);
      volumeRestoreTimerRef.current = null;
    }
    if (isFadingRef.current) {
      isFadingRef.current = false;
      try {
        player.volume = baseVolumeRef.current;
      } catch {
        // Ignore if player is already released
      }
    }
  }, [player]);

  const finishSleepTimerAndPause = useCallback(() => {
    if (volumeRestoreTimerRef.current) {
      clearTimeout(volumeRestoreTimerRef.current);
      volumeRestoreTimerRef.current = null;
    }

    const restoreTo = baseVolumeRef.current > 0 ? baseVolumeRef.current : 1;
    isFadingRef.current = false;
    sleepTimerEndAtRef.current = null;
    setSleepTimerMode('off');
    setSleepTimerEndAt(null);
    setSleepTimerRemainingSec(null);

    try {
      player.pause();
    } catch {
      // Ignore
    }

    volumeRestoreTimerRef.current = setTimeout(() => {
      volumeRestoreTimerRef.current = null;
      try {
        player.volume = restoreTo;
      } catch {
        // Ignore
      }
    }, 120);
  }, [player]);

  const cancelSleepTimer = useCallback(() => {
    sleepTimerEndAtRef.current = null;
    setSleepTimerMode('off');
    setSleepTimerEndAt(null);
    setSleepTimerRemainingSec(null);
    restoreVolumeNow();
  }, [restoreVolumeNow]);

  const setSleepTimerMinutes = useCallback(
    (minutes: number) => {
      restoreVolumeNow();
      const endAt = Date.now() + minutes * 60_000;
      sleepTimerEndAtRef.current = endAt;
      setSleepTimerMode('timed');
      setSleepTimerEndAt(endAt);
      setSleepTimerRemainingSec(minutes * 60);
    },
    [restoreVolumeNow]
  );

  const setSleepTimerEndOfTrack = useCallback(() => {
    restoreVolumeNow();
    sleepTimerEndAtRef.current = null;
    setSleepTimerMode('end_of_track');
    setSleepTimerEndAt(null);
    setSleepTimerRemainingSec(null);
  }, [restoreVolumeNow]);

  const evaluateTimedSleepTimer = useCallback(() => {
    const endAt = sleepTimerEndAtRef.current;
    if (!endAt) return;

    const remainingMs = endAt - Date.now();
    if (remainingMs <= 0) {
      finishSleepTimerAndPause();
      return;
    }

    const nextSec = Math.ceil(remainingMs / 1000);
    setSleepTimerRemainingSec((prev) => (prev === nextSec ? prev : nextSec));

    if (remainingMs <= FADE_DURATION_MS) {
      if (!isFadingRef.current) {
        const currentVol =
          typeof player.volume === 'number' && player.volume > 0
            ? player.volume
            : 1;
        baseVolumeRef.current = currentVol;
        isFadingRef.current = true;
      }
      const ratio = Math.max(0, Math.min(1, remainingMs / FADE_DURATION_MS));
      try {
        player.volume = baseVolumeRef.current * ratio;
      } catch {
        // Ignore
      }
    }
  }, [finishSleepTimerAndPause, player]);

  useEffect(() => {
    if (sleepTimerMode !== 'timed' || !sleepTimerEndAt) return;

    evaluateTimedSleepTimer();
    const interval = setInterval(evaluateTimedSleepTimer, 250);
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        evaluateTimedSleepTimer();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [sleepTimerMode, sleepTimerEndAt, evaluateTimedSleepTimer]);

  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    const nextUserId = user?.id ?? null;
    prevUserIdRef.current = nextUserId;

    if (prevUserId && !nextUserId) {
      cancelSleepTimer();
      player.pause();
      clearLockScreen();
      setIsFullPlayerOpen(false);
      setRecentlyPlayedSongs([]);
      setTopPlayedSongs([]);
      activePlaylistIdRef.current = null;
    }
  }, [user, player, clearLockScreen, cancelSleepTimer]);

  useEffect(() => {
    return () => {
      if (volumeRestoreTimerRef.current) {
        clearTimeout(volumeRestoreTimerRef.current);
      }
      clearLockScreen();
    };
  }, [clearLockScreen]);

  const fetchSongs = useCallback(async () => {
    setSongsLoading(true);
    setSongsError(null);

    let cachedSongs: Song[] = songsRef.current;
    if (cachedSongs.length === 0) {
      try {
        const raw = await AsyncStorage.getItem(SONGS_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Song[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            cachedSongs = parsed;
            setSongs(parsed);
          }
        }
      } catch {
        // Ignore cache read error
      }
    }

    const { data, error } = await supabase
      .from('songs')
      .select('id, title, artist, album, track_number, audio_url, cover_url, lyrics, created_at')
      .order('created_at', { ascending: true })
      .order('title', { ascending: true });

    if (error) {
      if (cachedSongs.length > 0) {
        setSongsLoading(false);
        return;
      }
      setSongsError('Şarkılar yüklenemedi. Lütfen tekrar dene.');
      setSongsLoading(false);
      return;
    }

    const mapped = ((data ?? []) as DbSongRow[]).map(mapDbSongRow);
    setSongs(mapped);
    void AsyncStorage.setItem(SONGS_CACHE_KEY, JSON.stringify(mapped)).catch(
      () => {}
    );

    if (!currentSongIdRef.current && mapped.length > 0) {
      const initial = mapped[0];
      const localUri = getLocalAudioUri(initial.id);
      if (localUri || !isOffline) {
        setCurrentSong(initial);
        player.replace(localUri ?? initial.audioUrl);
      }
    }

    setSongsLoading(false);
  }, [player, getLocalAudioUri, isOffline]);

  const fetchFavorites = useCallback(async () => {
    if (!user) {
      setFavoriteSongs([]);
      setFavoritesError(null);
      setFavoritesLoading(false);
      return;
    }

    setFavoritesLoading(true);
    setFavoritesError(null);

    let cachedFavs: Song[] = [];
    try {
      const raw = await AsyncStorage.getItem(getFavoritesCacheKey(user.id));
      if (raw) {
        const parsed = JSON.parse(raw) as Song[];
        if (Array.isArray(parsed)) {
          cachedFavs = parsed;
          if (parsed.length > 0) {
            setFavoriteSongs(parsed);
          }
        }
      }
    } catch {
      // Ignore cache read error
    }

    const { data, error } = await supabase
      .from('favorites')
      .select(
        'song_id, created_at, songs (id, title, artist, audio_url, cover_url, created_at)'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      if (cachedFavs.length > 0 || isOffline) {
        setFavoritesLoading(false);
        return;
      }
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
    void AsyncStorage.setItem(
      getFavoritesCacheKey(user.id),
      JSON.stringify(mapped)
    ).catch(() => {});
    setFavoritesLoading(false);
  }, [user, isOffline]);

  const fetchHistory = useCallback(async () => {
    if (!user) {
      setRecentlyPlayedSongs([]);
      setTopPlayedSongs([]);
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    const { data, error } = await supabase
      .from('listening_history')
      .select(
        'id, song_id, played_at, listened_seconds, songs (id, title, artist, audio_url, cover_url, created_at)'
      )
      .eq('user_id', user.id)
      .order('played_at', { ascending: false })
      .limit(250);

    if (error) {
      setHistoryLoading(false);
      return;
    }

    const rows = (data ?? []) as unknown as DbHistoryJoinRow[];
    const recentSeen = new Set<string>();
    const recentList: Song[] = [];
    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const topMap = new Map<string, TopPlayedSong>();

    rows.forEach((row, idx) => {
      const joined = Array.isArray(row.songs) ? row.songs[0] : row.songs;
      if (!joined) return;
      const existing = songsRef.current.find((s) => s.id === joined.id);
      const song = existing ?? mapDbSongRow(joined, idx);

      if (!recentSeen.has(song.id) && recentList.length < 10) {
        recentSeen.add(song.id);
        recentList.push(song);
      }

      const playedMs = Date.parse(row.played_at);
      if (!Number.isNaN(playedMs) && playedMs >= thirtyDaysAgoMs) {
        const entry = topMap.get(song.id);
        if (entry) {
          entry.playCount += 1;
        } else {
          topMap.set(song.id, { song, playCount: 1 });
        }
      }
    });

    const topList = Array.from(topMap.values())
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 10);

    setRecentlyPlayedSongs(recentList);
    setTopPlayedSongs(topList);
    setHistoryLoading(false);
  }, [user]);

  const clearListeningHistory = useCallback(async (): Promise<{
    error: string | null;
  }> => {
    if (!user) {
      return { error: 'Oturum bulunamadı.' };
    }

    const { error } = await supabase
      .from('listening_history')
      .delete()
      .eq('user_id', user.id);

    if (error) {
      return { error: 'Dinleme geçmişi temizlenemedi. Lütfen tekrar dene.' };
    }

    setRecentlyPlayedSongs([]);
    setTopPlayedSongs([]);
    return { error: null };
  }, [user]);

  useEffect(() => {
    void fetchSongs();
  }, [fetchSongs]);

  useEffect(() => {
    void fetchFavorites();
  }, [fetchFavorites]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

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
      const localAudioUri = getLocalAudioUri(song.id);
      if (isOffline && !localAudioUri) {
        return;
      }

      const localCoverUri = getLocalCoverUri(song.id);
      const offlineLyrics = getOfflineLyrics(song.id);
      const resolvedSong: Song = {
        ...song,
        ...(localCoverUri ? { coverUrl: localCoverUri } : {}),
        ...(offlineLyrics !== undefined ? { lyrics: offlineLyrics } : {}),
      };

      handledFinishRef.current = false;
      playSessionIdRef.current += 1;
      setCurrentSong(resolvedSong);
      player.replace(localAudioUri ?? song.audioUrl);
      activateOrUpdateLockScreen(resolvedSong);
      player.play();
      void addRecentSong(user?.id, resolvedSong);
    },
    [
      player,
      activateOrUpdateLockScreen,
      user?.id,
      isOffline,
      getLocalAudioUri,
      getLocalCoverUri,
      getOfflineLyrics,
    ]
  );

  const playSong = useCallback(
    (song: Song) => {
      if (isOffline && !isDownloaded(song.id)) {
        return;
      }
      setActiveQueue(null);
      activePlaylistIdRef.current = null;
      if (currentSong?.id === song.id) {
        if (status.playing) {
          player.pause();
        } else {
          if (duration > 0 && currentTime >= duration - 0.5) {
            playSessionIdRef.current += 1;
            void Promise.resolve(player.seekTo(0)).catch(() => {});
          }
          activateOrUpdateLockScreen(song);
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
      isOffline,
      isDownloaded,
      currentSong,
      status.playing,
      duration,
      currentTime,
      isShuffle,
      player,
      activateOrUpdateLockScreen,
      switchToSong,
    ]
  );

  const playQueue = useCallback(
    (queueSongs: Song[], startIndex = 0, playlistId?: string) => {
      if (queueSongs.length === 0) return;
      const playableQueue = isOffline
        ? queueSongs.filter((s) => isDownloaded(s.id))
        : queueSongs;
      if (playableQueue.length === 0) return;

      const requestedSong = queueSongs[startIndex];
      const mappedStartIdx = requestedSong
        ? playableQueue.findIndex((s) => s.id === requestedSong.id)
        : 0;
      const safeIndex =
        mappedStartIdx >= 0
          ? mappedStartIdx
          : Math.max(0, Math.min(startIndex, playableQueue.length - 1));
      const startSong = playableQueue[safeIndex];
      setActiveQueue(playableQueue);
      activePlaylistIdRef.current = playlistId ?? null;
      if (isShuffle) {
        setShuffledOrder(buildShuffledList(playableQueue, startSong.id));
      }
      switchToSong(startSong);
    },
    [isOffline, isDownloaded, isShuffle, switchToSong]
  );

  const playShuffledQueue = useCallback(
    (queueSongs: Song[]) => {
      const playableQueue = isOffline
        ? queueSongs.filter((s) => isDownloaded(s.id))
        : queueSongs;
      if (playableQueue.length === 0) return;
      const shuffled = buildShuffledList(playableQueue);
      setActiveQueue(playableQueue);
      activePlaylistIdRef.current = null;
      setIsShuffle(true);
      setShuffledOrder(shuffled);
      switchToSong(shuffled[0]);
    },
    [isOffline, isDownloaded, switchToSong]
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
      activateOrUpdateLockScreen(currentSong);
      player.play();
    }
  }, [
    currentSong,
    effectiveList,
    status.playing,
    duration,
    currentTime,
    player,
    activateOrUpdateLockScreen,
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
        if (currentSong) {
          activateOrUpdateLockScreen(currentSong);
        }
        player.play();
      }
      return;
    }
    const idx = currentSong
      ? effectiveList.findIndex((s) => s.id === currentSong.id)
      : 0;
    const prevIdx = (idx - 1 + effectiveList.length) % effectiveList.length;
    switchToSong(effectiveList[prevIdx]);
  }, [
    effectiveList,
    currentSong,
    currentTime,
    status.playing,
    player,
    activateOrUpdateLockScreen,
    switchToSong,
  ]);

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
    if (sleepTimerMode !== 'end_of_track' || !status.playing || duration <= 0) {
      return;
    }

    const remainingTrackSec = Math.max(0, duration - currentTime);
    if (remainingTrackSec <= FADE_DURATION_SEC && remainingTrackSec > 0) {
      if (!isFadingRef.current) {
        const currentVol =
          typeof player.volume === 'number' && player.volume > 0
            ? player.volume
            : 1;
        baseVolumeRef.current = currentVol;
        isFadingRef.current = true;
      }
      const ratio = Math.max(
        0,
        Math.min(1, remainingTrackSec / FADE_DURATION_SEC)
      );
      try {
        player.volume = baseVolumeRef.current * ratio;
      } catch {
        // Ignore
      }
    } else if (remainingTrackSec > FADE_DURATION_SEC && isFadingRef.current) {
      restoreVolumeNow();
    }
  }, [sleepTimerMode, status.playing, duration, currentTime, player, restoreVolumeNow]);

  useEffect(() => {
    if (!user || !currentSong || !status.playing) return;
    if (loggedSessionIdRef.current === playSessionIdRef.current) return;

    const thresholdSec = duration > 0 ? Math.min(30, duration * 0.5) : 30;
    if (currentTime < thresholdSec) return;

    loggedSessionIdRef.current = playSessionIdRef.current;
    const listenedSeconds = Math.max(1, Math.round(currentTime));
    const songId = currentSong.id;
    const userId = user.id;
    const playlistId = activePlaylistIdRef.current;

    void supabase
      .from('listening_history')
      .insert({
        user_id: userId,
        song_id: songId,
        listened_seconds: listenedSeconds,
      })
      .then(({ error }) => {
        if (!error) {
          void fetchHistory();
        }
      });

    if (playlistId) {
      void supabase
        .from('playlists')
        .update({ last_played_at: new Date().toISOString() })
        .eq('id', playlistId)
        .eq('user_id', userId);
    }
  }, [user, currentSong, status.playing, currentTime, duration, fetchHistory]);

  useEffect(() => {
    if (status.didJustFinish && !handledFinishRef.current) {
      handledFinishRef.current = true;

      if (sleepTimerMode === 'end_of_track') {
        finishSleepTimerAndPause();
        return;
      }

      if (repeatMode === 'one') {
        playSessionIdRef.current += 1;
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
    sleepTimerMode,
    finishSleepTimerAndPause,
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
      sleepTimerMode,
      sleepTimerRemainingSec,
      setSleepTimerMinutes,
      setSleepTimerEndOfTrack,
      cancelSleepTimer,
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
      recentlyPlayedSongs,
      topPlayedSongs,
      historyLoading,
      refreshHistory: fetchHistory,
      clearListeningHistory,
      playSong,
      playQueue,
      playShuffledQueue,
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
      sleepTimerMode,
      sleepTimerRemainingSec,
      setSleepTimerMinutes,
      setSleepTimerEndOfTrack,
      cancelSleepTimer,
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
      recentlyPlayedSongs,
      topPlayedSongs,
      historyLoading,
      fetchHistory,
      clearListeningHistory,
      playSong,
      playQueue,
      playShuffledQueue,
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
