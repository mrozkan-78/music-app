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
import {
  appendToSourceQueue,
  clearManualQueue as clearManualQueueState,
  createInitialQueueState,
  cycleQueueRepeat,
  enqueueLast,
  enqueueManyLast,
  enqueueNext,
  getNextQueueState,
  getPrevQueueState,
  getUpcomingSourceIds,
  hydrateQueueFromStorage,
  jumpToManualItem,
  jumpToUpcomingSourceItem,
  moveManualQueueItem as moveManualQueueItemState,
  moveUpcomingSourceItem as moveUpcomingSourceItemState,
  PersistedQueueSnapshot,
  QueueState,
  removeFromManualQueue as removeFromManualQueueState,
  removeFromUpcomingSource as removeFromUpcomingSourceState,
  RepeatMode,
  serializeQueueForStorage,
  setPlaybackSource,
  toggleQueueShuffle,
} from '../utils/queue';
import {
  buildDailyMix,
  buildRadioTracks,
  buildSmartShuffleOrder,
  getLocalDateKey,
  ListeningEvent,
  RadioSeed,
} from '../utils/recommend';
import { addRecentSong } from '../utils/search';
import {
  clearSignedMediaCache,
  preloadSignedMediaUrls,
  resolveSignedMediaUrl,
} from '../utils/signedMedia';
import { primeDominantColorCache } from '../utils/color';
import { useAuth } from './AuthContext';
import { useDownloads } from './DownloadContext';
import { useSettings } from './SettingsContext';

export type { RepeatMode };

const SONGS_CACHE_KEY = 'music_cache_songs';
function getFavoritesCacheKey(userId: string) {
  return `music_cache_favorites:${userId}`;
}
function getQueueCacheKey(userId?: string | null) {
  return `music_queue_state:${userId ?? 'guest'}`;
}
function getDailyMixNonceKey(userId: string | null | undefined, dateKey: string) {
  return `music_daily_mix_nonce:${userId ?? 'guest'}:${dateKey}`;
}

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
  playSong: (song: Song, sourceLabel?: string) => void;
  playQueue: (
    queueSongs: Song[],
    startIndex?: number,
    playlistId?: string,
    sourceLabel?: string
  ) => void;
  playShuffledQueue: (queueSongs: Song[], sourceLabel?: string) => void;
  playSmartShuffledQueue: (
    playlistSongs: Song[],
    sourceLabel?: string,
    playlistId?: string
  ) => void;
  startSongRadio: (song: Song) => void;
  startArtistRadio: (artistName: string) => void;
  dailyMixSongs: Song[];
  dailyMixDateKey: string;
  refreshDailyMix: () => void;
  smartRecommendedIds: Set<string>;
  manualQueueSongs: Song[];
  upcomingSourceSongs: Song[];
  queueSourceLabel: string;
  toastMessage: string | null;
  showToast: (message: string) => void;
  playNext: (song: Song) => void;
  addToQueue: (song: Song) => void;
  addManyToQueue: (queueSongs: Song[], label?: string) => void;
  moveManualQueueItem: (fromIndex: number, toIndex: number) => void;
  moveUpcomingSourceItem: (fromIndex: number, toIndex: number) => void;
  removeFromManualQueue: (index: number) => void;
  removeFromUpcomingSource: (index: number) => void;
  clearManualQueue: () => void;
  jumpToManualQueue: (index: number) => void;
  jumpToUpcomingSource: (index: number) => void;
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

function buildLockScreenMetadata(
  song: Song,
  artworkOverride?: string | null
): AudioMetadata {
  const artwork = artworkOverride ?? song.coverUrl;
  return {
    title: song.title,
    artist: song.artist,
    ...(artwork && /^https?:\/\//i.test(artwork)
      ? { artworkUrl: artwork }
      : {}),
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
  const { settings } = useSettings();
  const {
    isOffline,
    isDownloaded,
    downloadedList,
    getLocalAudioUri,
    getLocalCoverUri,
    getOfflineLyrics,
  } = useDownloads();
  const [songs, setSongs] = useState<Song[]>([]);
  const [queueState, setQueueState] = useState<QueueState>(() =>
    createInitialQueueState('Ana Sayfa')
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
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
  const [listeningHistory, setListeningHistory] = useState<ListeningEvent[]>(
    []
  );
  const [historyLoading, setHistoryLoading] = useState(false);
  const dailyMixDateKey = getLocalDateKey();
  const [dailyMixNonce, setDailyMixNonce] = useState(0);

  const radioSeedRef = useRef<RadioSeed | null>(null);
  const radioSeenIdsRef = useRef<Set<string>>(new Set());
  const radioSessionKeyRef = useRef<string>('radio');

  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const handledFinishRef = useRef(false);
  const currentSongIdRef = useRef<string | null>(null);
  const songsRef = useRef<Song[]>([]);
  const songMapRef = useRef<Map<string, Song>>(new Map());
  const queueStateRef = useRef<QueueState>(queueState);
  const queueHydratedUserRef = useRef<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockScreenActiveRef = useRef(false);
  const androidNotifAskedRef = useRef(false);
  const retriedSessionIdRef = useRef<number>(-1);
  const lastPlaybackReqIdRef = useRef<number>(0);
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

  const isShuffle = queueState.isShuffle;
  const repeatMode = queueState.repeatMode;

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToastMessage(null);
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const registerSongs = useCallback((list: readonly Song[]) => {
    const map = songMapRef.current;
    for (const s of list) {
      map.set(s.id, s);
    }
  }, []);

  const commitQueueState = useCallback(
    (updater: QueueState | ((prev: QueueState) => QueueState)) => {
      setQueueState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        queueStateRef.current = next;
        const snapshot = serializeQueueForStorage(next);
        void AsyncStorage.setItem(
          getQueueCacheKey(user?.id),
          JSON.stringify(snapshot)
        ).catch(() => {});
        return next;
      });
    },
    [user?.id]
  );

  useEffect(() => {
    queueStateRef.current = queueState;
  }, [queueState]);

  useEffect(() => {
    sleepTimerEndAtRef.current = sleepTimerEndAt;
  }, [sleepTimerEndAt]);

  useEffect(() => {
    currentSongIdRef.current = currentSong?.id ?? null;
  }, [currentSong]);

  useEffect(() => {
    songsRef.current = songs;
    registerSongs(songs);
  }, [songs, registerSongs]);

  useEffect(() => {
    registerSongs(favoriteSongs);
  }, [favoriteSongs, registerSongs]);

  useEffect(() => {
    registerSongs(recentlyPlayedSongs);
  }, [recentlyPlayedSongs, registerSongs]);

  useEffect(() => {
    registerSongs(downloadedList.map((d) => d.song));
  }, [downloadedList, registerSongs]);

  // Restore per-user queue from AsyncStorage once songs are available
  useEffect(() => {
    const userKey = user?.id ?? 'guest';
    if (songs.length === 0 && downloadedList.length === 0) return;
    if (queueHydratedUserRef.current === userKey) return;
    queueHydratedUserRef.current = userKey;

    const availableIds = new Set<string>(songMapRef.current.keys());

    void AsyncStorage.getItem(getQueueCacheKey(user?.id))
      .then((raw) => {
        if (!raw) {
          if (songs.length > 0 && queueStateRef.current.sourceList.length === 0) {
            const ids = songs.map((s) => s.id);
            const init = setPlaybackSource(
              createInitialQueueState('Ana Sayfa'),
              ids,
              0,
              'Ana Sayfa'
            );
            queueStateRef.current = init;
            setQueueState(init);
          }
          return;
        }
        const parsed = JSON.parse(raw) as Partial<PersistedQueueSnapshot>;
        const restored = hydrateQueueFromStorage(parsed, availableIds);
        queueStateRef.current = restored;
        setQueueState(restored);

        if (restored.currentId && !status.playing) {
          const restoredSong = songMapRef.current.get(restored.currentId);
          if (restoredSong) {
            setCurrentSong(restoredSong);
            const localUri = getLocalAudioUri(restoredSong.id);
            if (localUri) {
              player.replace(localUri);
            } else if (!isOffline && user) {
              void resolveSignedMediaUrl(restoredSong.audioUrl).then(
                (signed) => {
                  if (signed && currentSongIdRef.current === restoredSong.id) {
                    player.replace(signed);
                  }
                }
              );
            }
          }
        }
      })
      .catch(() => {});
  }, [
    user,
    songs,
    downloadedList.length,
    status.playing,
    getLocalAudioUri,
    isOffline,
    player,
  ]);

  const manualQueueSongs = useMemo<Song[]>(() => {
    const out: Song[] = [];
    for (const id of queueState.manualQueue) {
      const s = songMapRef.current.get(id);
      if (s) out.push(s);
    }
    return out;
  }, [queueState.manualQueue, songs, favoriteSongs, downloadedList]);

  const upcomingSourceSongs = useMemo<Song[]>(() => {
    const ids = getUpcomingSourceIds(queueState);
    const out: Song[] = [];
    for (const id of ids) {
      const s = songMapRef.current.get(id);
      if (s) out.push(s);
    }
    return out;
  }, [queueState, songs, favoriteSongs, downloadedList]);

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
    (song: Song, artworkOverride?: string | null) => {
      if (Platform.OS === 'android' && !androidNotifAskedRef.current) {
        androidNotifAskedRef.current = true;
        void requestNotificationPermissionsAsync().catch(() => {});
      }

      const metadata = buildLockScreenMetadata(song, artworkOverride);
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
      setListeningHistory([]);
      radioSeedRef.current = null;
      radioSeenIdsRef.current.clear();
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
      .select('id, title, artist, album, track_number, audio_url, cover_url, dominant_color, lyrics, created_at')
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
    primeDominantColorCache(mapped);
    setSongs(mapped);
    if (user) {
      void preloadSignedMediaUrls(mapped.map((s) => s.coverUrl));
    }
    void AsyncStorage.setItem(SONGS_CACHE_KEY, JSON.stringify(mapped)).catch(
      () => {}
    );

    if (!currentSongIdRef.current && mapped.length > 0) {
      const initial = mapped[0];
      const localUri = getLocalAudioUri(initial.id);
      if (localUri) {
        setCurrentSong(initial);
        player.replace(localUri);
      } else if (!isOffline && user) {
        setCurrentSong(initial);
        void resolveSignedMediaUrl(initial.audioUrl).then((signedUrl) => {
          if (signedUrl && currentSongIdRef.current === initial.id) {
            player.replace(signedUrl);
          }
        });
      }
    }

    setSongsLoading(false);
  }, [player, getLocalAudioUri, isOffline, user]);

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
    setListeningHistory(
      rows.map((r) => ({
        songId: r.song_id,
        playedAt: r.played_at,
        listenedSeconds: r.listened_seconds,
      }))
    );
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
    setListeningHistory([]);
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

  // Hydrate daily mix refresh nonce for today so the list stays fixed during the day
  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(getDailyMixNonceKey(user?.id, dailyMixDateKey))
      .then((raw) => {
        if (cancelled) return;
        const parsed = raw ? Number.parseInt(raw, 10) : 0;
        setDailyMixNonce(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
      })
      .catch(() => {
        if (!cancelled) setDailyMixNonce(0);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, dailyMixDateKey]);

  const effectiveHistory = useMemo(
    () => (settings.recordListeningHistory ? listeningHistory : []),
    [settings.recordListeningHistory, listeningHistory]
  );

  const dailyMixSongs = useMemo(
    () =>
      buildDailyMix({
        songs,
        history: effectiveHistory,
        favoriteIds,
        userId: user?.id,
        dateKey: dailyMixDateKey,
        refreshNonce: dailyMixNonce,
        limit: 24,
      }),
    [songs, effectiveHistory, favoriteIds, user?.id, dailyMixDateKey, dailyMixNonce]
  );

  const refreshDailyMix = useCallback(() => {
    setDailyMixNonce((prev) => {
      const next = prev + 1;
      void AsyncStorage.setItem(
        getDailyMixNonceKey(user?.id, dailyMixDateKey),
        String(next)
      ).catch(() => {});
      return next;
    });
    showToast('Senin için listesi yenilendi');
  }, [user?.id, dailyMixDateKey, showToast]);

  const smartRecommendedIds = useMemo(
    () => new Set(queueState.smartRecommendedIds),
    [queueState.smartRecommendedIds]
  );

  const duration = status.duration > 0 ? status.duration : 0;
  const currentTime = Number.isFinite(status.currentTime)
    ? Math.max(0, status.currentTime)
    : 0;

  // Clear signed media cache on sign-out
  useEffect(() => {
    if (!user) {
      clearSignedMediaCache();
    }
  }, [user]);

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
      const reqId = ++lastPlaybackReqIdRef.current;
      setCurrentSong(resolvedSong);
      void addRecentSong(user?.id, resolvedSong);

      if (localAudioUri) {
        player.replace(localAudioUri);
        activateOrUpdateLockScreen(resolvedSong, localCoverUri);
        player.play();
        return;
      }

      void Promise.all([
        resolveSignedMediaUrl(song.audioUrl),
        localCoverUri
          ? Promise.resolve(localCoverUri)
          : resolveSignedMediaUrl(song.coverUrl),
      ]).then(([signedAudioUrl, signedCoverUrl]) => {
        if (reqId !== lastPlaybackReqIdRef.current) return;
        if (!signedAudioUrl) return;
        player.replace(signedAudioUrl);
        activateOrUpdateLockScreen(resolvedSong, signedCoverUrl);
        player.play();
      });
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
    (song: Song, sourceLabel = 'Ana Sayfa') => {
      if (isOffline && !isDownloaded(song.id)) {
        return;
      }
      registerSongs([song]);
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
      const catalog = songsRef.current;
      const playableCatalog = isOffline
        ? catalog.filter((s) => isDownloaded(s.id))
        : catalog;
      const sourceListSongs = playableCatalog.some((s) => s.id === song.id)
        ? playableCatalog
        : [song, ...playableCatalog];
      const startIdx = sourceListSongs.findIndex((s) => s.id === song.id);
      radioSeedRef.current = null;
      radioSeenIdsRef.current.clear();
      commitQueueState((prev) =>
        setPlaybackSource(
          prev,
          sourceListSongs.map((s) => s.id),
          Math.max(0, startIdx),
          sourceLabel
        )
      );
      switchToSong(song);
    },
    [
      isOffline,
      isDownloaded,
      registerSongs,
      currentSong,
      status.playing,
      duration,
      currentTime,
      player,
      activateOrUpdateLockScreen,
      commitQueueState,
      switchToSong,
    ]
  );

  const playQueue = useCallback(
    (
      queueSongs: Song[],
      startIndex = 0,
      playlistId?: string,
      sourceLabel = 'Playlist'
    ) => {
      if (queueSongs.length === 0) return;
      registerSongs(queueSongs);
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
      radioSeedRef.current = null;
      radioSeenIdsRef.current.clear();
      activePlaylistIdRef.current = playlistId ?? null;
      commitQueueState((prev) =>
        setPlaybackSource(
          prev,
          playableQueue.map((s) => s.id),
          safeIndex,
          sourceLabel
        )
      );
      switchToSong(startSong);
    },
    [isOffline, isDownloaded, registerSongs, commitQueueState, switchToSong]
  );

  const playShuffledQueue = useCallback(
    (queueSongs: Song[], sourceLabel = 'Karışık') => {
      registerSongs(queueSongs);
      const playableQueue = isOffline
        ? queueSongs.filter((s) => isDownloaded(s.id))
        : queueSongs;
      if (playableQueue.length === 0) return;
      radioSeedRef.current = null;
      radioSeenIdsRef.current.clear();
      activePlaylistIdRef.current = null;
      const nextQueue = setPlaybackSource(
        queueStateRef.current,
        playableQueue.map((s) => s.id),
        0,
        sourceLabel,
        { forceShuffle: true }
      );
      commitQueueState(nextQueue);
      const firstSong =
        (nextQueue.currentId && songMapRef.current.get(nextQueue.currentId)) ||
        playableQueue[0];
      switchToSong(firstSong);
    },
    [isOffline, isDownloaded, registerSongs, commitQueueState, switchToSong]
  );

  const playSmartShuffledQueue = useCallback(
    (
      playlistSongs: Song[],
      sourceLabel = 'Akıllı Karışık',
      playlistId?: string
    ) => {
      registerSongs(playlistSongs);
      const playablePlaylist = isOffline
        ? playlistSongs.filter((s) => isDownloaded(s.id))
        : playlistSongs;
      if (playablePlaylist.length === 0) return;

      const playableCatalog = isOffline
        ? songsRef.current.filter((s) => isDownloaded(s.id))
        : songsRef.current;

      const { orderedIds, recommendedIds } = buildSmartShuffleOrder({
        playlistSongs: playablePlaylist,
        catalog: playableCatalog,
        history: effectiveHistory,
        favoriteIds,
        interval: 4,
        seedKey: `smart:${Date.now()}`,
      });

      if (orderedIds.length === 0) return;

      radioSeedRef.current = null;
      radioSeenIdsRef.current.clear();
      activePlaylistIdRef.current = playlistId ?? null;

      const nextQueue = setPlaybackSource(
        queueStateRef.current,
        orderedIds,
        0,
        `${sourceLabel} · Akıllı Karışık`,
        {
          forceShuffle: false,
          smartRecommendedIds: recommendedIds,
        }
      );
      commitQueueState(nextQueue);
      const firstSong =
        (nextQueue.currentId && songMapRef.current.get(nextQueue.currentId)) ||
        playablePlaylist[0];
      switchToSong(firstSong);
      showToast(
        recommendedIds.length > 0
          ? `Akıllı karıştır başlatıldı (+${recommendedIds.length} öneri)`
          : 'Akıllı karıştır başlatıldı'
      );
    },
    [
      isOffline,
      isDownloaded,
      registerSongs,
      listeningHistory,
      favoriteIds,
      commitQueueState,
      switchToSong,
      showToast,
    ]
  );

  const startRadioWithSeed = useCallback(
    (seed: RadioSeed, label: string, initialSeedSong?: Song) => {
      const playableCatalog = isOffline
        ? songsRef.current.filter((s) => isDownloaded(s.id))
        : songsRef.current;

      const excludeIds = new Set<string>();
      if (initialSeedSong) {
        excludeIds.add(initialSeedSong.id);
      }

      const sessionKey = `radio:${Date.now()}`;
      const similar = buildRadioTracks({
        seed,
        songs: playableCatalog,
        history: effectiveHistory,
        favoriteIds,
        excludeIds,
        count: 12,
        seedKey: sessionKey,
      });

      const initialTracks = initialSeedSong
        ? [initialSeedSong, ...similar]
        : similar;
      if (initialTracks.length === 0) {
        showToast('Radyo için çalınabilir şarkı bulunamadı');
        return;
      }

      registerSongs(initialTracks);
      radioSeedRef.current = seed;
      radioSessionKeyRef.current = sessionKey;
      radioSeenIdsRef.current = new Set(initialTracks.map((s) => s.id));
      activePlaylistIdRef.current = null;

      const nextQueue = setPlaybackSource(
        queueStateRef.current,
        initialTracks.map((s) => s.id),
        0,
        label,
        { forceShuffle: false }
      );
      commitQueueState(nextQueue);
      switchToSong(initialTracks[0]);
      showToast(`${label} başlatıldı`);
    },
    [
      isOffline,
      isDownloaded,
      listeningHistory,
      favoriteIds,
      registerSongs,
      commitQueueState,
      switchToSong,
      showToast,
    ]
  );

  const startSongRadio = useCallback(
    (song: Song) => {
      if (isOffline && !isDownloaded(song.id)) {
        showToast('Çevrimdışı modda yalnızca indirilen şarkılar çalınabilir');
        return;
      }
      startRadioWithSeed({ type: 'song', song }, `Radyo · ${song.title}`, song);
    },
    [isOffline, isDownloaded, startRadioWithSeed, showToast]
  );

  const startArtistRadio = useCallback(
    (artistName: string) => {
      const trimmed = artistName.trim();
      if (!trimmed) return;
      startRadioWithSeed(
        { type: 'artist', artistName: trimmed },
        `Radyo · ${trimmed}`
      );
    },
    [startRadioWithSeed]
  );

  // Auto-refill active Radio when <= 3 upcoming source tracks remain
  useEffect(() => {
    const activeSeed = radioSeedRef.current;
    if (!activeSeed) return;

    const remainingUpcoming =
      queueState.sourceOrder.length - 1 - Math.max(-1, queueState.sourceIndex);
    if (remainingUpcoming > 3) return;

    const playableCatalog = isOffline
      ? songsRef.current.filter((s) => isDownloaded(s.id))
      : songsRef.current;

    const excludeIds = new Set<string>([
      ...radioSeenIdsRef.current,
      ...queueState.sourceOrder,
      ...(queueState.currentId ? [queueState.currentId] : []),
    ]);

    const moreTracks = buildRadioTracks({
      seed: activeSeed,
      songs: playableCatalog,
      history: effectiveHistory,
      favoriteIds,
      excludeIds,
      count: 8,
      seedKey: radioSessionKeyRef.current,
    });

    if (moreTracks.length === 0) return;

    registerSongs(moreTracks);
    for (const track of moreTracks) {
      radioSeenIdsRef.current.add(track.id);
    }
    commitQueueState((prev) =>
      appendToSourceQueue(
        prev,
        moreTracks.map((s) => s.id)
      )
    );
  }, [
    queueState.sourceIndex,
    queueState.sourceOrder,
    queueState.currentId,
    isOffline,
    isDownloaded,
    listeningHistory,
    favoriteIds,
    registerSongs,
    commitQueueState,
  ]);

  const playNext = useCallback(
    (song: Song) => {
      registerSongs([song]);
      commitQueueState((prev) => enqueueNext(prev, song.id));
      showToast(`"${song.title}" sonra çalınacak`);
    },
    [registerSongs, commitQueueState, showToast]
  );

  const addToQueue = useCallback(
    (song: Song) => {
      registerSongs([song]);
      commitQueueState((prev) => enqueueLast(prev, song.id));
      showToast(`"${song.title}" sıraya eklendi`);
    },
    [registerSongs, commitQueueState, showToast]
  );

  const addManyToQueue = useCallback(
    (queueSongs: Song[], label?: string) => {
      if (queueSongs.length === 0) return;
      registerSongs(queueSongs);
      commitQueueState((prev) =>
        enqueueManyLast(
          prev,
          queueSongs.map((s) => s.id)
        )
      );
      showToast(
        label
          ? `${label} sıraya eklendi (${queueSongs.length} şarkı)`
          : `${queueSongs.length} şarkı sıraya eklendi`
      );
    },
    [registerSongs, commitQueueState, showToast]
  );

  const moveManualQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      commitQueueState((prev) =>
        moveManualQueueItemState(prev, fromIndex, toIndex)
      );
    },
    [commitQueueState]
  );

  const moveUpcomingSourceItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      commitQueueState((prev) =>
        moveUpcomingSourceItemState(prev, fromIndex, toIndex)
      );
    },
    [commitQueueState]
  );

  const removeFromManualQueue = useCallback(
    (index: number) => {
      commitQueueState((prev) => removeFromManualQueueState(prev, index));
    },
    [commitQueueState]
  );

  const removeFromUpcomingSource = useCallback(
    (index: number) => {
      commitQueueState((prev) => removeFromUpcomingSourceState(prev, index));
    },
    [commitQueueState]
  );

  const clearManualQueue = useCallback(() => {
    commitQueueState((prev) => clearManualQueueState(prev));
    showToast('Sıradakiler temizlendi');
  }, [commitQueueState, showToast]);

  const jumpToManualQueue = useCallback(
    (index: number) => {
      const { state: nextState, targetId } = jumpToManualItem(
        queueStateRef.current,
        index
      );
      if (!targetId) return;
      const target = songMapRef.current.get(targetId);
      if (!target) return;
      if (isOffline && !isDownloaded(target.id)) return;
      commitQueueState(nextState);
      switchToSong(target);
    },
    [isOffline, isDownloaded, commitQueueState, switchToSong]
  );

  const jumpToUpcomingSource = useCallback(
    (index: number) => {
      const { state: nextState, targetId } = jumpToUpcomingSourceItem(
        queueStateRef.current,
        index
      );
      if (!targetId) return;
      const target = songMapRef.current.get(targetId);
      if (!target) return;
      if (isOffline && !isDownloaded(target.id)) return;
      commitQueueState(nextState);
      switchToSong(target);
    },
    [isOffline, isDownloaded, commitQueueState, switchToSong]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentSong) {
      if (songsRef.current.length > 0) {
        playSong(songsRef.current[0], 'Ana Sayfa');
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
    playSong,
    status.playing,
    duration,
    currentTime,
    player,
    activateOrUpdateLockScreen,
  ]);

  const nextSong = useCallback(() => {
    const { state: nextState, nextId } = getNextQueueState(
      queueStateRef.current,
      { autoAdvance: false }
    );
    if (!nextId) return;
    const target = songMapRef.current.get(nextId);
    if (!target) return;
    if (isOffline && !isDownloaded(target.id)) return;
    commitQueueState(nextState);
    switchToSong(target);
  }, [isOffline, isDownloaded, commitQueueState, switchToSong]);

  const prevSong = useCallback(() => {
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
    const { state: prevState, prevId } = getPrevQueueState(
      queueStateRef.current
    );
    if (!prevId) return;
    const target = songMapRef.current.get(prevId);
    if (!target) return;
    if (isOffline && !isDownloaded(target.id)) return;
    commitQueueState(prevState);
    switchToSong(target);
  }, [
    currentSong,
    currentTime,
    status.playing,
    player,
    activateOrUpdateLockScreen,
    isOffline,
    isDownloaded,
    commitQueueState,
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
    commitQueueState((prev) => toggleQueueShuffle(prev));
  }, [commitQueueState]);

  const cycleRepeatMode = useCallback(() => {
    commitQueueState((prev) => cycleQueueRepeat(prev));
  }, [commitQueueState]);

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
    if (!settings.recordListeningHistory) return;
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
  }, [
    user,
    currentSong,
    status.playing,
    settings.recordListeningHistory,
    currentTime,
    duration,
    fetchHistory,
  ]);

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

      const {
        state: nextState,
        nextId,
        shouldStop,
      } = getNextQueueState(queueStateRef.current, { autoAdvance: true });

      if (shouldStop || !nextId) {
        if (settings.continueWithRadio && currentSong) {
          startRadioWithSeed(
            { type: 'song', song: currentSong },
            `Radyo · ${currentSong.title}`
          );
          return;
        }
        player.pause();
        return;
      }

      const nextTrack = songMapRef.current.get(nextId);
      if (!nextTrack || (isOffline && !isDownloaded(nextTrack.id))) {
        player.pause();
        return;
      }

      commitQueueState(nextState);
      switchToSong(nextTrack);
    } else if (!status.didJustFinish) {
      handledFinishRef.current = false;
    }
  }, [
    status.didJustFinish,
    sleepTimerMode,
    finishSleepTimerAndPause,
    repeatMode,
    settings.continueWithRadio,
    currentSong,
    startRadioWithSeed,
    isOffline,
    isDownloaded,
    commitQueueState,
    player,
    switchToSong,
  ]);

  // Retry once with a fresh signed URL if playback fails (e.g. expired signed URL)
  useEffect(() => {
    if (!status.error || !currentSong || isOffline) return;
    if (getLocalAudioUri(currentSong.id)) return;
    const sessionId = playSessionIdRef.current;
    if (retriedSessionIdRef.current === sessionId) return;
    retriedSessionIdRef.current = sessionId;

    const targetSong = currentSong;
    void resolveSignedMediaUrl(targetSong.audioUrl, {
      forceRefresh: true,
    }).then((freshUrl) => {
      if (!freshUrl || currentSongIdRef.current !== targetSong.id) return;
      player.replace(freshUrl);
      player.play();
    });
  }, [status.error, currentSong, isOffline, getLocalAudioUri, player]);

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
      playSmartShuffledQueue,
      startSongRadio,
      startArtistRadio,
      dailyMixSongs,
      dailyMixDateKey,
      refreshDailyMix,
      smartRecommendedIds,
      manualQueueSongs,
      upcomingSourceSongs,
      queueSourceLabel: queueState.sourceLabel,
      toastMessage,
      showToast,
      playNext,
      addToQueue,
      addManyToQueue,
      moveManualQueueItem,
      moveUpcomingSourceItem,
      removeFromManualQueue,
      removeFromUpcomingSource,
      clearManualQueue,
      jumpToManualQueue,
      jumpToUpcomingSource,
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
      playSmartShuffledQueue,
      startSongRadio,
      startArtistRadio,
      dailyMixSongs,
      dailyMixDateKey,
      refreshDailyMix,
      smartRecommendedIds,
      manualQueueSongs,
      upcomingSourceSongs,
      queueState.sourceLabel,
      toastMessage,
      showToast,
      playNext,
      addToQueue,
      addManyToQueue,
      moveManualQueueItem,
      moveUpcomingSourceItem,
      removeFromManualQueue,
      removeFromUpcomingSource,
      clearManualQueue,
      jumpToManualQueue,
      jumpToUpcomingSource,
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
