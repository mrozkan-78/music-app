import type { Song } from '../types/music';

export interface ListeningEvent {
  songId: string;
  playedAt: string;
  listenedSeconds?: number;
}

export type RadioSeed =
  | { type: 'song'; song: Song }
  | { type: 'artist'; artistName: string };

export interface DailyMixOptions {
  songs: readonly Song[];
  history: readonly ListeningEvent[];
  favoriteIds: ReadonlySet<string> | readonly string[];
  userId?: string | null;
  dateKey?: string;
  refreshNonce?: number;
  limit?: number;
  nowMs?: number;
}

export interface RadioTracksOptions {
  seed: RadioSeed;
  songs: readonly Song[];
  history: readonly ListeningEvent[];
  favoriteIds: ReadonlySet<string> | readonly string[];
  excludeIds?: ReadonlySet<string> | readonly string[];
  count?: number;
  seedKey?: string;
  nowMs?: number;
}

export interface SmartShuffleOptions {
  playlistSongs: readonly Song[];
  catalog: readonly Song[];
  history: readonly ListeningEvent[];
  favoriteIds: ReadonlySet<string> | readonly string[];
  interval?: number;
  seedKey?: string;
  nowMs?: number;
}

export interface SmartShuffleResult {
  orderedIds: string[];
  recommendedIds: string[];
}

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const THIRTY_DAYS_MS = 30 * MS_PER_DAY;
const TWENTY_FOUR_HOURS_MS = 24 * MS_PER_HOUR;
const SESSION_GAP_MS = 30 * MS_PER_MINUTE;

function normalizeKey(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function toIdSet(
  ids: ReadonlySet<string> | readonly string[] | undefined
): Set<string> {
  if (!ids) return new Set();
  if (ids instanceof Set) return new Set(ids);
  return new Set(ids);
}

/**
 * Local calendar date key (YYYY-MM-DD) used for daily mix stability.
 */
export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Deterministic PRNG (FNV-1a string hash -> Mulberry32).
 */
export function createSeededRandom(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let state = h || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Ensures at most `maxConsecutive` songs by the same artist appear back-to-back,
 * while preserving the input priority order as closely as possible.
 */
export function enforceMaxConsecutiveArtist(
  songs: readonly Song[],
  maxConsecutive = 2
): Song[] {
  if (songs.length <= maxConsecutive || maxConsecutive < 1) {
    return [...songs];
  }

  const remaining = [...songs];
  const result: Song[] = [];

  while (remaining.length > 0) {
    let blockedArtist: string | null = null;
    if (result.length >= maxConsecutive) {
      const tailArtist = normalizeKey(result[result.length - 1].artist);
      let allSame = tailArtist.length > 0;
      for (let k = 2; k <= maxConsecutive && allSame; k++) {
        if (normalizeKey(result[result.length - k].artist) !== tailArtist) {
          allSame = false;
        }
      }
      if (allSame) {
        blockedArtist = tailArtist;
      }
    }

    let pickIndex = 0;
    if (blockedArtist !== null) {
      const altIndex = remaining.findIndex(
        (s) => normalizeKey(s.artist) !== blockedArtist
      );
      if (altIndex !== -1) {
        pickIndex = altIndex;
      }
    }

    const [picked] = remaining.splice(pickIndex, 1);
    result.push(picked);
  }

  return result;
}

interface HistorySignals {
  playCount30d: Map<string, number>;
  playCount24h: Map<string, number>;
  artistPlays30d: Map<string, number>;
  albumPlays30d: Map<string, number>;
  /** Symmetric map: songId -> Map<coListenedSongId, weight> */
  coListening: Map<string, Map<string, number>>;
  recentAnchorSongIds: Set<string>;
}

function extractHistorySignals(
  songsById: ReadonlyMap<string, Song>,
  history: readonly ListeningEvent[],
  nowMs: number
): HistorySignals {
  const playCount30d = new Map<string, number>();
  const playCount24h = new Map<string, number>();
  const artistPlays30d = new Map<string, number>();
  const albumPlays30d = new Map<string, number>();
  const coListening = new Map<string, Map<string, number>>();
  const recentAnchorSongIds = new Set<string>();

  const thirtyDaysCutoff = nowMs - THIRTY_DAYS_MS;
  const twentyFourHoursCutoff = nowMs - TWENTY_FOUR_HOURS_MS;

  const validEvents: Array<{ songId: string; playedMs: number }> = [];

  for (const event of history) {
    const playedMs = Date.parse(event.playedAt);
    if (Number.isNaN(playedMs)) continue;
    validEvents.push({ songId: event.songId, playedMs });

    if (playedMs >= thirtyDaysCutoff) {
      playCount30d.set(event.songId, (playCount30d.get(event.songId) ?? 0) + 1);
      const song = songsById.get(event.songId);
      if (song) {
        const artistKey = normalizeKey(song.artist);
        if (artistKey) {
          artistPlays30d.set(
            artistKey,
            (artistPlays30d.get(artistKey) ?? 0) + 1
          );
        }
        const albumKey = normalizeKey(song.album);
        if (albumKey) {
          albumPlays30d.set(albumKey, (albumPlays30d.get(albumKey) ?? 0) + 1);
        }
      }
    }

    if (playedMs >= twentyFourHoursCutoff) {
      playCount24h.set(event.songId, (playCount24h.get(event.songId) ?? 0) + 1);
    }
  }

  // Sort chronologically for 30-minute session grouping
  validEvents.sort((a, b) => a.playedMs - b.playedMs);

  // Track most recent distinct songs as session co-listening anchors
  for (
    let i = validEvents.length - 1;
    i >= 0 && recentAnchorSongIds.size < 12;
    i--
  ) {
    recentAnchorSongIds.add(validEvents[i].songId);
  }

  // Group into sessions where consecutive plays are <= 30 minutes apart
  let sessionStart = 0;
  while (sessionStart < validEvents.length) {
    let sessionEnd = sessionStart;
    while (
      sessionEnd + 1 < validEvents.length &&
      validEvents[sessionEnd + 1].playedMs - validEvents[sessionEnd].playedMs <=
        SESSION_GAP_MS
    ) {
      sessionEnd += 1;
    }

    if (sessionEnd > sessionStart) {
      const uniqueIds = Array.from(
        new Set(
          validEvents.slice(sessionStart, sessionEnd + 1).map((e) => e.songId)
        )
      );
      for (let i = 0; i < uniqueIds.length; i++) {
        for (let j = i + 1; j < uniqueIds.length; j++) {
          const a = uniqueIds[i];
          const b = uniqueIds[j];
          let mapA = coListening.get(a);
          if (!mapA) {
            mapA = new Map();
            coListening.set(a, mapA);
          }
          mapA.set(b, (mapA.get(b) ?? 0) + 1);

          let mapB = coListening.get(b);
          if (!mapB) {
            mapB = new Map();
            coListening.set(b, mapB);
          }
          mapB.set(a, (mapB.get(a) ?? 0) + 1);
        }
      }
    }

    sessionStart = sessionEnd + 1;
  }

  return {
    playCount30d,
    playCount24h,
    artistPlays30d,
    albumPlays30d,
    coListening,
    recentAnchorSongIds,
  };
}

function getFreshnessBonus(song: Song, nowMs: number): number {
  if (!song.createdAt) return 0;
  const createdMs = Date.parse(song.createdAt);
  if (Number.isNaN(createdMs)) return 0;
  const ageDays = Math.max(0, (nowMs - createdMs) / MS_PER_DAY);
  if (ageDays <= 7) return 10;
  if (ageDays <= 14) return 7;
  if (ageDays <= 30) return 4;
  return 0;
}

/**
 * Computes a personal recommendation score for a song using ONLY the user's
 * own history, favorites, and catalog metadata.
 */
function scorePersonalSong(
  song: Song,
  signals: HistorySignals,
  favIds: ReadonlySet<string>,
  favArtistCounts: ReadonlyMap<string, number>,
  anchorIds: ReadonlySet<string>,
  nowMs: number,
  jitter: number
): number {
  let score = 0;
  const artistKey = normalizeKey(song.artist);
  const albumKey = normalizeKey(song.album);
  const plays30d = signals.playCount30d.get(song.id) ?? 0;
  const plays24h = signals.playCount24h.get(song.id) ?? 0;

  // 1. Artist affinity (30d): boost songs by frequently listened artists,
  //    with a stronger discovery bonus for unplayed or lightly played tracks.
  const artistPlays = artistKey ? (signals.artistPlays30d.get(artistKey) ?? 0) : 0;
  if (artistPlays > 0) {
    const artistStrength = Math.min(24, Math.log2(artistPlays + 1) * 7.5);
    const discoveryMultiplier =
      plays30d === 0 ? 1.5 : plays30d <= 2 ? 1.2 : 0.75;
    score += artistStrength * discoveryMultiplier;
  }

  // 2. Album affinity (30d): boost unplayed/lightly played tracks from favorite albums.
  const albumPlays = albumKey ? (signals.albumPlays30d.get(albumKey) ?? 0) : 0;
  if (albumPlays > 0) {
    const albumStrength = Math.min(14, Math.log2(albumPlays + 1) * 4.5);
    const discoveryMultiplier = plays30d === 0 ? 1.35 : plays30d <= 2 ? 1.1 : 0.6;
    score += albumStrength * discoveryMultiplier;
  }

  // 3. Favorites' artists affinity
  const favArtistCount = artistKey ? (favArtistCounts.get(artistKey) ?? 0) : 0;
  if (favArtistCount > 0) {
    const baseFavArtist = Math.min(18, 8 + favArtistCount * 3);
    // Slightly favor discovering other tracks by favorited artists, while keeping favorites relevant
    score += favIds.has(song.id) ? baseFavArtist * 0.85 : baseFavArtist * 1.15;
  }
  if (favIds.has(song.id)) {
    score += 4;
  }

  // 4. Newly added freshness
  score += getFreshnessBonus(song, nowMs);

  // 5. Same-session (30-min) co-listening affinity with recent/favorite anchors
  const coMap = signals.coListening.get(song.id);
  if (coMap && anchorIds.size > 0) {
    let coWeight = 0;
    for (const anchorId of anchorIds) {
      if (anchorId === song.id) continue;
      const count = coMap.get(anchorId);
      if (count) {
        coWeight += count;
      }
    }
    if (coWeight > 0) {
      score += Math.min(18, Math.log2(coWeight + 1) * 7);
    }
  }

  // 6. Last 24h fatigue penalty: push down tracks played heavily in the last 24h
  if (plays24h > 0) {
    score -= 14 + (plays24h - 1) * 10;
  }

  // Deterministic tie-breaking jitter
  score += jitter * 3.5;

  return score;
}

/**
 * Builds the "Senin için" daily mix (20–25 songs by default).
 * Deterministic for (userId, dateKey, refreshNonce).
 */
export function buildDailyMix({
  songs,
  history,
  favoriteIds,
  userId,
  dateKey,
  refreshNonce = 0,
  limit = 24,
  nowMs = Date.now(),
}: DailyMixOptions): Song[] {
  if (songs.length === 0 || limit <= 0) return [];

  const effectiveDateKey = dateKey ?? getLocalDateKey(nowMs);
  const rng = createSeededRandom(
    `daily-mix:${userId ?? 'guest'}:${effectiveDateKey}:${refreshNonce}`
  );

  const favIds = toIdSet(favoriteIds);
  const hasPersonalData = history.length > 0 || favIds.size > 0;
  const targetCount = Math.min(limit, songs.length);

  // Cold-start: mix of newly added tracks + seeded random catalog tracks
  if (!hasPersonalData) {
    const byNewest = [...songs].sort((a, b) => {
      const aMs = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bMs = b.createdAt ? Date.parse(b.createdAt) : 0;
      if (bMs !== aMs) return bMs - aMs;
      return a.id.localeCompare(b.id);
    });

    const newestPoolCount = Math.min(
      Math.ceil(targetCount * 0.45),
      byNewest.length
    );
    const newestPool = seededShuffle(byNewest.slice(0, newestPoolCount), rng);
    const newestIds = new Set(newestPool.map((s) => s.id));
    const randomRest = seededShuffle(
      songs.filter((s) => !newestIds.has(s.id)),
      rng
    );

    const combined: Song[] = [];
    let ni = 0;
    let ri = 0;
    while (combined.length < targetCount && (ni < newestPool.length || ri < randomRest.length)) {
      if (ni < newestPool.length) combined.push(newestPool[ni++]);
      if (combined.length < targetCount && ri < randomRest.length) {
        combined.push(randomRest[ri++]);
      }
    }

    return enforceMaxConsecutiveArtist(combined, 2).slice(0, targetCount);
  }

  const songsById = new Map<string, Song>();
  for (const s of songs) songsById.set(s.id, s);

  const signals = extractHistorySignals(songsById, history, nowMs);

  const favArtistCounts = new Map<string, number>();
  for (const favId of favIds) {
    const favSong = songsById.get(favId);
    if (!favSong) continue;
    const key = normalizeKey(favSong.artist);
    if (key) {
      favArtistCounts.set(key, (favArtistCounts.get(key) ?? 0) + 1);
    }
  }

  const anchorIds = new Set<string>(signals.recentAnchorSongIds);
  for (const favId of favIds) {
    if (anchorIds.size >= 24) break;
    anchorIds.add(favId);
  }

  const scored = songs.map((song) => ({
    song,
    score: scorePersonalSong(
      song,
      signals,
      favIds,
      favArtistCounts,
      anchorIds,
      nowMs,
      rng()
    ),
  }));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.song.id.localeCompare(b.song.id);
  });

  const diversified = enforceMaxConsecutiveArtist(
    scored.map((entry) => entry.song),
    2
  );

  return diversified.slice(0, targetCount);
}

/**
 * Generates non-repeating Radio tracks based on a seed song or artist.
 * Never returns any song present in `excludeIds`.
 */
export function buildRadioTracks({
  seed,
  songs,
  history,
  favoriteIds,
  excludeIds,
  count = 12,
  seedKey = 'radio',
  nowMs = Date.now(),
}: RadioTracksOptions): Song[] {
  if (songs.length === 0 || count <= 0) return [];

  const excluded = toIdSet(excludeIds);
  const candidates = songs.filter((s) => !excluded.has(s.id));
  if (candidates.length === 0) return [];

  const rng = createSeededRandom(
    `radio:${seedKey}:${seed.type === 'song' ? seed.song.id : normalizeKey(seed.artistName)}:${excluded.size}`
  );

  const songsById = new Map<string, Song>();
  for (const s of songs) songsById.set(s.id, s);

  const favIds = toIdSet(favoriteIds);
  const signals = extractHistorySignals(songsById, history, nowMs);

  const seedArtistKey =
    seed.type === 'song'
      ? normalizeKey(seed.song.artist)
      : normalizeKey(seed.artistName);
  const seedAlbumKey =
    seed.type === 'song' ? normalizeKey(seed.song.album) : '';

  // Seed anchor IDs for co-listening lookup
  const seedAnchorIds = new Set<string>();
  if (seed.type === 'song') {
    seedAnchorIds.add(seed.song.id);
  } else {
    for (const s of songs) {
      if (normalizeKey(s.artist) === seedArtistKey) {
        seedAnchorIds.add(s.id);
      }
    }
  }

  const favArtistCounts = new Map<string, number>();
  for (const favId of favIds) {
    const favSong = songsById.get(favId);
    if (!favSong) continue;
    const key = normalizeKey(favSong.artist);
    if (key) {
      favArtistCounts.set(key, (favArtistCounts.get(key) ?? 0) + 1);
    }
  }

  const scored = candidates.map((song) => {
    let score = 0;
    const artistKey = normalizeKey(song.artist);
    const albumKey = normalizeKey(song.album);

    // Strong similarity to seed artist / album
    if (seedArtistKey && artistKey === seedArtistKey) {
      score += 26;
    }
    if (seedAlbumKey && albumKey === seedAlbumKey) {
      score += 14;
    }

    // Co-listening with the seed song or seed artist's tracks (30-min sessions)
    const coMap = signals.coListening.get(song.id);
    if (coMap && seedAnchorIds.size > 0) {
      let coWeight = 0;
      for (const anchorId of seedAnchorIds) {
        const w = coMap.get(anchorId);
        if (w) coWeight += w;
      }
      if (coWeight > 0) {
        score += Math.min(24, Math.log2(coWeight + 1) * 10);
      }
    }

    // Blend in personal taste & fatigue penalty
    score +=
      scorePersonalSong(
        song,
        signals,
        favIds,
        favArtistCounts,
        seedAnchorIds,
        nowMs,
        rng()
      ) * 0.65;

    return { song, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.song.id.localeCompare(b.song.id);
  });

  const diversified = enforceMaxConsecutiveArtist(
    scored.map((e) => e.song),
    2
  );

  return diversified.slice(0, Math.min(count, diversified.length));
}

/**
 * Smart Shuffle for a playlist:
 * Shuffles the playlist tracks and interleaves 1 recommended non-playlist song
 * after every `interval` (default 4) playlist tracks, without mutating the playlist.
 */
export function buildSmartShuffleOrder({
  playlistSongs,
  catalog,
  history,
  favoriteIds,
  interval = 4,
  seedKey = 'smart-shuffle',
  nowMs = Date.now(),
}: SmartShuffleOptions): SmartShuffleResult {
  if (playlistSongs.length === 0) {
    return { orderedIds: [], recommendedIds: [] };
  }

  const safeInterval = Math.max(1, interval);
  const rng = createSeededRandom(`${seedKey}:${playlistSongs.length}`);
  const shuffledPlaylist = enforceMaxConsecutiveArtist(
    seededShuffle(playlistSongs, rng),
    2
  );

  const playlistIds = new Set(playlistSongs.map((s) => s.id));
  const outsideCandidates = catalog.filter((s) => !playlistIds.has(s.id));

  const slotsNeeded = Math.floor(shuffledPlaylist.length / safeInterval);
  if (slotsNeeded === 0 || outsideCandidates.length === 0) {
    return {
      orderedIds: shuffledPlaylist.map((s) => s.id),
      recommendedIds: [],
    };
  }

  const songsById = new Map<string, Song>();
  for (const s of catalog) songsById.set(s.id, s);
  for (const s of playlistSongs) songsById.set(s.id, s);

  const favIds = toIdSet(favoriteIds);
  const signals = extractHistorySignals(songsById, history, nowMs);

  const playlistArtistCounts = new Map<string, number>();
  const playlistAlbumCounts = new Map<string, number>();
  for (const s of playlistSongs) {
    const ak = normalizeKey(s.artist);
    if (ak) playlistArtistCounts.set(ak, (playlistArtistCounts.get(ak) ?? 0) + 1);
    const alk = normalizeKey(s.album);
    if (alk) playlistAlbumCounts.set(alk, (playlistAlbumCounts.get(alk) ?? 0) + 1);
  }

  const favArtistCounts = new Map<string, number>();
  for (const favId of favIds) {
    const favSong = songsById.get(favId);
    if (!favSong) continue;
    const key = normalizeKey(favSong.artist);
    if (key) {
      favArtistCounts.set(key, (favArtistCounts.get(key) ?? 0) + 1);
    }
  }

  const scoredCandidates = outsideCandidates.map((song) => {
    let score = 0;
    const ak = normalizeKey(song.artist);
    const alk = normalizeKey(song.album);
    if (ak && playlistArtistCounts.has(ak)) {
      score += Math.min(20, 10 + (playlistArtistCounts.get(ak) ?? 0) * 3);
    }
    if (alk && playlistAlbumCounts.has(alk)) {
      score += 10;
    }

    // Co-listening with songs in this playlist
    const coMap = signals.coListening.get(song.id);
    if (coMap) {
      let coWeight = 0;
      for (const pid of playlistIds) {
        const w = coMap.get(pid);
        if (w) coWeight += w;
      }
      if (coWeight > 0) {
        score += Math.min(18, Math.log2(coWeight + 1) * 8);
      }
    }

    score += scorePersonalSong(
      song,
      signals,
      favIds,
      favArtistCounts,
      playlistIds,
      nowMs,
      rng()
    );

    return { song, score };
  });

  scoredCandidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.song.id.localeCompare(b.song.id);
  });

  const pickedRecommendations = enforceMaxConsecutiveArtist(
    scoredCandidates.map((e) => e.song),
    2
  ).slice(0, slotsNeeded);

  const orderedIds: string[] = [];
  const recommendedIds: string[] = [];
  let recIdx = 0;

  for (let i = 0; i < shuffledPlaylist.length; i++) {
    orderedIds.push(shuffledPlaylist[i].id);
    if ((i + 1) % safeInterval === 0 && recIdx < pickedRecommendations.length) {
      const rec = pickedRecommendations[recIdx++];
      orderedIds.push(rec.id);
      recommendedIds.push(rec.id);
    }
  }

  return { orderedIds, recommendedIds };
}
