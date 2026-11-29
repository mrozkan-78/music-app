import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { Song } from '../types/music';
import {
  addRecentQueryToList,
  addRecentSongToList,
  MAX_RECENT_ITEMS,
  RecentSearchItem,
  removeRecentFromList,
} from './searchPure';

export {
  addRecentQueryToList,
  addRecentSongToList,
  ArtistGroup,
  BestResult,
  groupArtistsFromSongs,
  MAX_RECENT_ITEMS,
  normalizeTurkish,
  pickBestResult,
  RecentSearchItem,
  removeRecentFromList,
} from './searchPure';

const STORAGE_PREFIX = 'music_recent_searches:';
const isServer = Platform.OS === 'web' && typeof window === 'undefined';

function storageKey(userId?: string | null): string {
  return `${STORAGE_PREFIX}${userId ?? 'guest'}`;
}

export async function loadRecentSearches(
  userId?: string | null
): Promise<RecentSearchItem[]> {
  if (isServer) return [];
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as RecentSearchItem[]).slice(0, MAX_RECENT_ITEMS);
  } catch {
    return [];
  }
}

async function saveRecentSearches(
  userId: string | null | undefined,
  items: RecentSearchItem[]
): Promise<RecentSearchItem[]> {
  const trimmed = items.slice(0, MAX_RECENT_ITEMS);
  if (!isServer) {
    try {
      await AsyncStorage.setItem(storageKey(userId), JSON.stringify(trimmed));
    } catch {
      // Ignore storage write errors
    }
  }
  return trimmed;
}

export async function addRecentQuery(
  userId: string | null | undefined,
  rawQuery: string
): Promise<RecentSearchItem[]> {
  const current = await loadRecentSearches(userId);
  const next = addRecentQueryToList(current, rawQuery);
  if (next === current) return current;
  return saveRecentSearches(userId, next);
}

export async function addRecentSong(
  userId: string | null | undefined,
  song: Song
): Promise<RecentSearchItem[]> {
  const current = await loadRecentSearches(userId);
  const next = addRecentSongToList(current, song);
  return saveRecentSearches(userId, next);
}

export async function removeRecentItem(
  userId: string | null | undefined,
  itemId: string
): Promise<RecentSearchItem[]> {
  const current = await loadRecentSearches(userId);
  const next = removeRecentFromList(current, itemId);
  return saveRecentSearches(userId, next);
}

export async function clearRecentSearches(
  userId?: string | null
): Promise<void> {
  if (isServer) return;
  try {
    await AsyncStorage.removeItem(storageKey(userId));
  } catch {
    // Ignore storage clear errors
  }
}
