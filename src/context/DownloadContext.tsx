import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import { supabase } from '../lib/supabase';
import { Song } from '../types/music';
import { resolveSignedMediaUrl } from '../utils/signedMedia';
import { useAuth } from './AuthContext';
import { useSettings } from './SettingsContext';

export interface DownloadedSongRecord {
  songId: string;
  localAudioUri: string;
  localCoverUri: string | null;
  lyrics: string | null;
  sizeBytes: number;
  downloadedAt: string;
  song: Song;
}

interface DownloadContextValue {
  isOffline: boolean;
  downloads: Record<string, DownloadedSongRecord>;
  downloadedList: DownloadedSongRecord[];
  totalDownloadedBytes: number;
  activeDownloads: Record<string, number>;
  isDownloaded: (songId: string) => boolean;
  getDownload: (songId: string) => DownloadedSongRecord | undefined;
  getLocalAudioUri: (songId: string) => string | null;
  getLocalCoverUri: (songId: string) => string | null;
  getOfflineLyrics: (songId: string) => string | null | undefined;
  downloadSong: (song: Song) => Promise<{ error: string | null }>;
  downloadPlaylist: (songs: Song[]) => Promise<{ error: string | null }>;
  cancelDownload: (songId: string) => void;
  cancelPlaylistDownloads: (songIds: string[]) => void;
  removeDownload: (songId: string) => Promise<void>;
  clearAllDownloads: () => Promise<void>;
}

const DownloadContext = createContext<DownloadContextValue | undefined>(
  undefined
);

function getStorageKey(userKey: string): string {
  return `music_offline_downloads:${userKey}`;
}

function getUserFolderKey(userId?: string | null): string {
  return userId ? userId.replace(/[^a-zA-Z0-9_-]/g, '_') : 'guest';
}

function getSafeFileStem(songId: string): string {
  return songId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getUserDownloadsDirectory(userKey: string): Directory {
  return new Directory(Paths.document, 'offline_music', userKey);
}

function safeDeleteFile(uri: string | null | undefined) {
  if (!uri || Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore filesystem delete errors
  }
}

function safeDeleteUserDirectory(userKey: string) {
  if (Platform.OS === 'web') return;
  try {
    const dir = getUserDownloadsDirectory(userKey);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Ignore filesystem delete errors
  }
}

export function toSafeNumber(value: unknown): number {
  if (typeof value === 'bigint') {
    return Number(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (value === null || value === undefined) {
    return 0;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

export function formatStorageBytes(bytes: number): string {
  const safeBytes = toSafeNumber(bytes);
  if (safeBytes <= 0) return '0 KB';
  if (safeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(safeBytes / 1024))} KB`;
  }
  const mb = safeBytes / (1024 * 1024);
  if (mb < 1024) {
    return `${mb.toFixed(1)} MB`;
  }
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function DownloadProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const userKey = getUserFolderKey(user?.id);

  const [isOffline, setIsOffline] = useState(false);
  const isOnCellularRef = useRef(false);
  const wifiOnlyRef = useRef(settings.wifiOnlyDownloads);
  wifiOnlyRef.current = settings.wifiOnlyDownloads;
  const [downloads, setDownloads] = useState<
    Record<string, DownloadedSongRecord>
  >({});
  const [activeDownloads, setActiveDownloads] = useState<Record<string, number>>(
    {}
  );

  const downloadsRef = useRef<Record<string, DownloadedSongRecord>>({});
  downloadsRef.current = downloads;
  const activeTasksRef = useRef<Map<string, DownloadTask>>(new Map());
  const cancelledIdsRef = useRef<Set<string>>(new Set());
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;

  // Listen to device network connectivity
  useEffect(() => {
    const updateFromState = (state: {
      type?: string;
      isConnected: boolean | null;
      isInternetReachable: boolean | null;
    }) => {
      const offline =
        state.isConnected === false || state.isInternetReachable === false;
      setIsOffline(offline);
      isOnCellularRef.current = state.type === 'cellular';
    };

    void NetInfo.fetch()
      .then(updateFromState)
      .catch(() => {});

    const unsubscribe = NetInfo.addEventListener(updateFromState);
    return () => {
      unsubscribe();
    };
  }, []);

  const confirmCellularIfNeeded = useCallback(async (): Promise<boolean> => {
    if (!wifiOnlyRef.current || !isOnCellularRef.current) {
      return true;
    }
    return new Promise<boolean>((resolve) => {
      Alert.alert(
        'Yalnızca Wi-Fi Açık',
        'Şu an hücresel veri kullanıyorsun. Hücresel veriyle indirmeye devam edilsin mi?',
        [
          {
            text: 'Vazgeç',
            style: 'cancel',
            onPress: () => resolve(false),
          },
          {
            text: 'Yine de indir',
            onPress: () => resolve(true),
          },
        ],
        { cancelable: true, onDismiss: () => resolve(false) }
      );
    });
  }, []);

  const persistDownloads = useCallback(
    async (key: string, next: Record<string, DownloadedSongRecord>) => {
      try {
        await AsyncStorage.setItem(getStorageKey(key), JSON.stringify(next));
      } catch {
        // Ignore AsyncStorage persistence errors
      }
    },
    []
  );

  // Load current user's downloads; on sign-out, delete the signed-out user's downloads
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    const currentUserId = user?.id ?? null;

    if (prevUserId && !currentUserId) {
      // Signed out: cancel active tasks and delete the previous user's offline files & index
      activeTasksRef.current.forEach((task, id) => {
        cancelledIdsRef.current.add(id);
        try {
          task.cancel();
        } catch {
          // Ignore
        }
      });
      activeTasksRef.current.clear();
      setActiveDownloads({});

      const prevKey = getUserFolderKey(prevUserId);
      safeDeleteUserDirectory(prevKey);
      void AsyncStorage.removeItem(getStorageKey(prevKey)).catch(() => {});
    }

    prevUserIdRef.current = currentUserId;

    let mounted = true;
    const load = async () => {
      try {
        const raw = await AsyncStorage.getItem(getStorageKey(userKey));
        if (!mounted) return;
        if (!raw) {
          setDownloads({});
          return;
        }
        const parsed = JSON.parse(raw) as Record<string, DownloadedSongRecord>;
        const verified: Record<string, DownloadedSongRecord> = {};
        let changed = false;

        for (const [songId, rec] of Object.entries(parsed)) {
          if (!rec || !rec.localAudioUri) {
            changed = true;
            continue;
          }
          if (Platform.OS !== 'web') {
            try {
              const audioFile = new File(rec.localAudioUri);
              if (!audioFile.exists) {
                changed = true;
                continue;
              }
              let validCoverUri = rec.localCoverUri;
              if (validCoverUri) {
                const coverFile = new File(validCoverUri);
                if (!coverFile.exists) {
                  validCoverUri = null;
                  changed = true;
                }
              }
              verified[songId] = { ...rec, localCoverUri: validCoverUri };
            } catch {
              changed = true;
            }
          } else {
            verified[songId] = rec;
          }
        }

        setDownloads(verified);
        if (changed) {
          await persistDownloads(userKey, verified);
        }
      } catch {
        if (mounted) setDownloads({});
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [user?.id, userKey, persistDownloads]);

  const cancelDownload = useCallback((songId: string) => {
    cancelledIdsRef.current.add(songId);
    const task = activeTasksRef.current.get(songId);
    if (task) {
      try {
        task.cancel();
      } catch {
        // Ignore
      }
      activeTasksRef.current.delete(songId);
    }
    setActiveDownloads((prev) => {
      if (!(songId in prev)) return prev;
      const next = { ...prev };
      delete next[songId];
      return next;
    });
  }, []);

  const cancelPlaylistDownloads = useCallback(
    (songIds: string[]) => {
      for (const songId of songIds) {
        cancelDownload(songId);
      }
    },
    [cancelDownload]
  );

  const downloadSongInternal = useCallback(
    async (
      song: Song,
      skipCellularPrompt: boolean
    ): Promise<{ error: string | null }> => {
      if (Platform.OS === 'web') {
        return {
          error: 'Çevrimdışı indirme yalnızca mobil cihazda desteklenir.',
        };
      }
      if (isOffline) {
        return { error: 'İndirme için internet bağlantısı gerekiyor.' };
      }
      if (downloadsRef.current[song.id]) {
        return { error: null };
      }
      if (activeTasksRef.current.has(song.id)) {
        return { error: null };
      }
      if (!skipCellularPrompt) {
        const allowed = await confirmCellularIfNeeded();
        if (!allowed) {
          return { error: null };
        }
      }

      const targetUserKey = userKeyRef.current;
      const stem = getSafeFileStem(song.id);
      const userDir = getUserDownloadsDirectory(targetUserKey);
      if (!userDir.exists) {
        userDir.create({ intermediates: true, idempotent: true });
      }

      const signedAudioUrl = await resolveSignedMediaUrl(song.audioUrl, {
        forceRefresh: true,
      });
      if (!signedAudioUrl) {
        return {
          error: 'Şarkı indirme adresi alınamadı. Oturumunu kontrol edip tekrar dene.',
        };
      }

      const audioDest = new File(userDir, `${stem}.mp3`);
      if (audioDest.exists) {
        safeDeleteFile(audioDest.uri);
      }
      cancelledIdsRef.current.delete(song.id);

      let lastReportedPct = -1;
      setActiveDownloads((prev) => ({ ...prev, [song.id]: 0 }));

      const task = new DownloadTask(signedAudioUrl, audioDest, {
        onProgress: ({ bytesWritten, totalBytes }) => {
          if (cancelledIdsRef.current.has(song.id)) return;
          const writtenNum = toSafeNumber(bytesWritten);
          const totalNum = toSafeNumber(totalBytes);
          const pct =
            totalNum > 0
              ? Math.min(
                  99,
                  Math.max(0, Math.round((writtenNum / totalNum) * 100))
                )
              : 0;
          if (pct !== lastReportedPct) {
            lastReportedPct = pct;
            setActiveDownloads((prev) =>
              song.id in prev ? { ...prev, [song.id]: pct } : prev
            );
          }
        },
      });

      activeTasksRef.current.set(song.id, task);

      let coverDestUri: string | null = null;

      try {
        const downloadedAudio = await task.downloadAsync();
        if (!downloadedAudio || cancelledIdsRef.current.has(song.id)) {
          safeDeleteFile(audioDest.uri);
          return { error: null };
        }

        let totalBytes = toSafeNumber(downloadedAudio.size);

        // Best-effort cover image download for offline artwork
        if (song.coverUrl && !cancelledIdsRef.current.has(song.id)) {
          try {
            const signedCoverUrl = await resolveSignedMediaUrl(song.coverUrl);
            if (signedCoverUrl) {
              const coverDest = new File(userDir, `${stem}_cover.jpg`);
              const coverFile = await File.downloadFileAsync(
                signedCoverUrl,
                coverDest,
                { idempotent: true }
              );
              if (coverFile.exists) {
                coverDestUri = coverFile.uri;
                totalBytes += toSafeNumber(coverFile.size);
              }
            }
          } catch {
            // Cover download failure should not fail the song download
          }
        }

        // Preserve or fetch lyrics so synced/plain lyrics work offline too
        let offlineLyrics: string | null =
          song.lyrics !== undefined ? song.lyrics : null;
        if (song.lyrics === undefined && !cancelledIdsRef.current.has(song.id)) {
          try {
            const { data } = await supabase
              .from('songs')
              .select('lyrics')
              .eq('id', song.id)
              .maybeSingle();
            if (data) {
              offlineLyrics =
                (data as { lyrics: string | null }).lyrics ?? null;
            }
          } catch {
            // Ignore lyrics fetch failure
          }
        }

        if (cancelledIdsRef.current.has(song.id)) {
          safeDeleteFile(downloadedAudio.uri);
          safeDeleteFile(coverDestUri);
          return { error: null };
        }

        const record: DownloadedSongRecord = {
          songId: song.id,
          localAudioUri: downloadedAudio.uri,
          localCoverUri: coverDestUri,
          lyrics: offlineLyrics,
          sizeBytes: totalBytes,
          downloadedAt: new Date().toISOString(),
          song: {
            ...song,
            lyrics: offlineLyrics,
          },
        };

        const nextDownloads = {
          ...downloadsRef.current,
          [song.id]: record,
        };
        setDownloads(nextDownloads);
        await persistDownloads(targetUserKey, nextDownloads);

        return { error: null };
      } catch {
        safeDeleteFile(audioDest.uri);
        safeDeleteFile(coverDestUri);
        if (cancelledIdsRef.current.has(song.id)) {
          return { error: null };
        }
        return { error: 'Şarkı indirilemedi. Lütfen tekrar dene.' };
      } finally {
        try {
          task.release();
        } catch {
          // Ignore
        }
        activeTasksRef.current.delete(song.id);
        cancelledIdsRef.current.delete(song.id);
        setActiveDownloads((prev) => {
          if (!(song.id in prev)) return prev;
          const next = { ...prev };
          delete next[song.id];
          return next;
        });
      }
    },
    [isOffline, persistDownloads]
  );

  const downloadPlaylist = useCallback(
    async (songsToDownload: Song[]): Promise<{ error: string | null }> => {
      if (Platform.OS === 'web') {
        return {
          error: 'Çevrimdışı indirme yalnızca mobil cihazda desteklenir.',
        };
      }
      if (isOffline) {
        return { error: 'İndirme için internet bağlantısı gerekiyor.' };
      }

      const pending = songsToDownload.filter(
        (s) => !downloadsRef.current[s.id] && !activeTasksRef.current.has(s.id)
      );
      if (pending.length === 0) {
        return { error: null };
      }

      const allowed = await confirmCellularIfNeeded();
      if (!allowed) {
        return { error: null };
      }

      // Mark queued songs at 0% so UI immediately shows progress & allows cancel
      setActiveDownloads((prev) => {
        const next = { ...prev };
        for (const s of pending) {
          if (!(s.id in next)) next[s.id] = 0;
        }
        return next;
      });

      let firstError: string | null = null;
      for (const song of pending) {
        if (cancelledIdsRef.current.has(song.id)) {
          cancelledIdsRef.current.delete(song.id);
          setActiveDownloads((prev) => {
            if (!(song.id in prev)) return prev;
            const next = { ...prev };
            delete next[song.id];
            return next;
          });
          continue;
        }
        const { error } = await downloadSongInternal(song, true);
        if (error && !firstError) {
          firstError = error;
        }
      }

      return { error: firstError };
    },
    [isOffline, confirmCellularIfNeeded, downloadSongInternal]
  );

  const downloadSong = useCallback(
    (song: Song) => downloadSongInternal(song, false),
    [downloadSongInternal]
  );

  const removeDownload = useCallback(
    async (songId: string) => {
      cancelDownload(songId);
      const existing = downloadsRef.current[songId];
      if (!existing) return;

      safeDeleteFile(existing.localAudioUri);
      safeDeleteFile(existing.localCoverUri);

      const next = { ...downloadsRef.current };
      delete next[songId];
      setDownloads(next);
      await persistDownloads(userKeyRef.current, next);
    },
    [cancelDownload, persistDownloads]
  );

  const clearAllDownloads = useCallback(async () => {
    activeTasksRef.current.forEach((task, id) => {
      cancelledIdsRef.current.add(id);
      try {
        task.cancel();
      } catch {
        // Ignore
      }
    });
    activeTasksRef.current.clear();
    setActiveDownloads({});

    const key = userKeyRef.current;
    safeDeleteUserDirectory(key);
    setDownloads({});
    try {
      await AsyncStorage.removeItem(getStorageKey(key));
    } catch {
      // Ignore
    }
  }, []);

  const downloadedList = useMemo(
    () =>
      Object.values(downloads).sort((a, b) =>
        b.downloadedAt.localeCompare(a.downloadedAt)
      ),
    [downloads]
  );

  const totalDownloadedBytes = useMemo(
    () =>
      downloadedList.reduce(
        (acc, item) => acc + toSafeNumber(item.sizeBytes),
        0
      ),
    [downloadedList]
  );

  const isDownloaded = useCallback(
    (songId: string) => Boolean(downloads[songId]),
    [downloads]
  );

  const getDownload = useCallback(
    (songId: string) => downloads[songId],
    [downloads]
  );

  const getLocalAudioUri = useCallback(
    (songId: string) => downloads[songId]?.localAudioUri ?? null,
    [downloads]
  );

  const getLocalCoverUri = useCallback(
    (songId: string) => downloads[songId]?.localCoverUri ?? null,
    [downloads]
  );

  const getOfflineLyrics = useCallback(
    (songId: string) => {
      const rec = downloads[songId];
      return rec ? rec.lyrics : undefined;
    },
    [downloads]
  );

  const value = useMemo<DownloadContextValue>(
    () => ({
      isOffline,
      downloads,
      downloadedList,
      totalDownloadedBytes,
      activeDownloads,
      isDownloaded,
      getDownload,
      getLocalAudioUri,
      getLocalCoverUri,
      getOfflineLyrics,
      downloadSong,
      downloadPlaylist,
      cancelDownload,
      cancelPlaylistDownloads,
      removeDownload,
      clearAllDownloads,
    }),
    [
      isOffline,
      downloads,
      downloadedList,
      totalDownloadedBytes,
      activeDownloads,
      isDownloaded,
      getDownload,
      getLocalAudioUri,
      getLocalCoverUri,
      getOfflineLyrics,
      downloadSong,
      downloadPlaylist,
      cancelDownload,
      cancelPlaylistDownloads,
      removeDownload,
      clearAllDownloads,
    ]
  );

  return (
    <DownloadContext.Provider value={value}>
      {children}
    </DownloadContext.Provider>
  );
}

export function useDownloads() {
  const ctx = useContext(DownloadContext);
  if (!ctx) {
    throw new Error('useDownloads must be used within a DownloadProvider');
  }
  return ctx;
}
