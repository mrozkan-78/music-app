import type { Playlist, Song } from '../types/music';

export const MAX_RECENT_ITEMS = 10;

export type RecentSearchItem =
  | {
      id: string;
      type: 'query';
      query: string;
      timestamp: number;
    }
  | {
      id: string;
      type: 'song';
      song: Song;
      timestamp: number;
    };

export interface ArtistGroup {
  key: string;
  name: string;
  songCount: number;
  songs: Song[];
  coverBg: string;
  coverAccent: string;
  coverUrl: string | null;
}

export type BestResult =
  | { kind: 'song'; song: Song }
  | { kind: 'artist'; artist: ArtistGroup }
  | { kind: 'playlist'; playlist: Playlist };

const TURKISH_CHAR_MAP: Record<string, string> = {
  ı: 'i',
  İ: 'i',
  I: 'i',
  ş: 's',
  Ş: 's',
  ğ: 'g',
  Ğ: 'g',
  ü: 'u',
  Ü: 'u',
  ö: 'o',
  Ö: 'o',
  ç: 'c',
  Ç: 'c',
};

export function normalizeTurkish(input: string): string {
  const mapped = input.replace(
    /[ıİIşŞğĞüÜöÖçÇ]/g,
    (ch) => TURKISH_CHAR_MAP[ch] ?? ch
  );
  return mapped
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function groupArtistsFromSongs(songs: Song[]): ArtistGroup[] {
  const map = new Map<string, ArtistGroup>();

  for (const song of songs) {
    const trimmed = song.artist.trim() || 'Bilinmiyor';
    const key = normalizeTurkish(trimmed);
    const existing = map.get(key);
    if (existing) {
      existing.songs.push(song);
      existing.songCount += 1;
      if (!existing.coverUrl && song.coverUrl) {
        existing.coverUrl = song.coverUrl;
      }
    } else {
      map.set(key, {
        key,
        name: trimmed,
        songCount: 1,
        songs: [song],
        coverBg: song.coverBg,
        coverAccent: song.coverAccent,
        coverUrl: song.coverUrl,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'tr-TR', { sensitivity: 'base' })
  );
}

function scoreMatch(target: string, normalizedQuery: string): number {
  const norm = normalizeTurkish(target);
  if (!norm || !normalizedQuery) return 0;
  if (norm === normalizedQuery) return 100;
  if (norm.startsWith(normalizedQuery)) return 75;
  if (norm.includes(normalizedQuery)) return 40;
  return 0;
}

export function pickBestResult(
  rawQuery: string,
  matchedSongs: Song[],
  matchedArtists: ArtistGroup[],
  matchedPlaylists: Playlist[]
): BestResult | null {
  const normQ = normalizeTurkish(rawQuery);
  if (!normQ) return null;

  let best: { result: BestResult; score: number } | null = null;

  const consider = (result: BestResult, score: number) => {
    if (score <= 0) return;
    if (!best || score > best.score) {
      best = { result, score };
    }
  };

  for (const song of matchedSongs) {
    const titleScore = scoreMatch(song.title, normQ);
    const artistScore = Math.round(scoreMatch(song.artist, normQ) * 0.7);
    consider({ kind: 'song', song }, Math.max(titleScore, artistScore) + 2);
  }

  for (const artist of matchedArtists) {
    consider({ kind: 'artist', artist }, scoreMatch(artist.name, normQ) + 1);
  }

  for (const playlist of matchedPlaylists) {
    const nameScore = scoreMatch(playlist.name, normQ);
    const descScore = playlist.description
      ? Math.round(scoreMatch(playlist.description, normQ) * 0.5)
      : 0;
    consider({ kind: 'playlist', playlist }, Math.max(nameScore, descScore));
  }

  return best ? (best as { result: BestResult; score: number }).result : null;
}

export function addRecentQueryToList(
  current: readonly RecentSearchItem[],
  rawQuery: string,
  nowMs: number = Date.now()
): RecentSearchItem[] {
  const cleaned = rawQuery.trim();
  const norm = normalizeTurkish(cleaned);
  if (!norm) return current.slice(0, MAX_RECENT_ITEMS);

  const id = `query:${norm}`;
  const next: RecentSearchItem[] = [
    { id, type: 'query', query: cleaned, timestamp: nowMs },
    ...current.filter((item) => item.id !== id),
  ];
  return next.slice(0, MAX_RECENT_ITEMS);
}

export function addRecentSongToList(
  current: readonly RecentSearchItem[],
  song: Song,
  nowMs: number = Date.now()
): RecentSearchItem[] {
  const id = `song:${song.id}`;
  const next: RecentSearchItem[] = [
    { id, type: 'song', song, timestamp: nowMs },
    ...current.filter((item) => item.id !== id),
  ];
  return next.slice(0, MAX_RECENT_ITEMS);
}

export function removeRecentFromList(
  current: readonly RecentSearchItem[],
  itemId: string
): RecentSearchItem[] {
  return current.filter((item) => item.id !== itemId);
}
