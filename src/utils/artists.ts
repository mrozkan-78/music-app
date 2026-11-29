export const MAX_ARTIST_BIO_LENGTH = 300;

export interface DbArtistRow {
  id: string;
  name: string;
  image_url: string | null;
  bio: string | null;
  dominant_color?: string | null;
  created_at?: string;
}

export interface AdminArtistItem {
  id: string | null;
  name: string;
  imageUrl: string | null;
  bio: string | null;
  dominantColor: string | null;
  songCount: number;
  hasProfileRow: boolean;
  isMissingInfo: boolean;
  normalizedKey: string;
  isPossibleDuplicate: boolean;
  duplicatePeers: string[];
}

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

/**
 * Matches searchPure.ts normalizeTurkish so duplicate artist detection and
 * autocomplete suggestions share identical Turkish/case folding behavior.
 */
export function normalizeArtistKey(input: string): string {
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

export function validateArtistBio(bio: string): {
  valid: boolean;
  error: string | null;
} {
  const trimmed = bio.trim();
  if (trimmed.length > MAX_ARTIST_BIO_LENGTH) {
    return {
      valid: false,
      error: `Biyografi en fazla ${MAX_ARTIST_BIO_LENGTH} karakter olabilir.`,
    };
  }
  return { valid: true, error: null };
}

/**
 * Merges distinct `songs.artist` names with `artists` DB rows, computes song counts,
 * missing-info flags, and flags Turkish/case-similar distinct names as possible duplicates.
 */
export function buildAdminArtistList(
  songs: ReadonlyArray<{ artist: string }>,
  dbArtists: ReadonlyArray<DbArtistRow>
): AdminArtistItem[] {
  const byExactName = new Map<string, AdminArtistItem>();

  for (const row of dbArtists) {
    const cleanName = row.name.trim();
    if (!cleanName) continue;
    const imageUrl = row.image_url?.trim() || null;
    const bio = row.bio?.trim() || null;
    byExactName.set(cleanName, {
      id: row.id,
      name: cleanName,
      imageUrl,
      bio,
      dominantColor: row.dominant_color ?? null,
      songCount: 0,
      hasProfileRow: true,
      isMissingInfo: !imageUrl || !bio,
      normalizedKey: normalizeArtistKey(cleanName),
      isPossibleDuplicate: false,
      duplicatePeers: [],
    });
  }

  for (const song of songs) {
    const cleanName = song.artist.trim();
    if (!cleanName) continue;
    const existing = byExactName.get(cleanName);
    if (existing) {
      existing.songCount += 1;
    } else {
      byExactName.set(cleanName, {
        id: null,
        name: cleanName,
        imageUrl: null,
        bio: null,
        dominantColor: null,
        songCount: 1,
        hasProfileRow: false,
        isMissingInfo: true,
        normalizedKey: normalizeArtistKey(cleanName),
        isPossibleDuplicate: false,
        duplicatePeers: [],
      });
    }
  }

  const items = Array.from(byExactName.values());

  // Group by normalized Turkish key to flag possible duplicates (e.g., "Sila" vs "Sıla")
  const normGroups = new Map<string, AdminArtistItem[]>();
  for (const item of items) {
    if (!item.normalizedKey) continue;
    const group = normGroups.get(item.normalizedKey);
    if (group) {
      group.push(item);
    } else {
      normGroups.set(item.normalizedKey, [item]);
    }
  }

  for (const group of normGroups.values()) {
    if (group.length > 1) {
      for (const item of group) {
        item.isPossibleDuplicate = true;
        item.duplicatePeers = group
          .filter((other) => other.name !== item.name)
          .map((other) => other.name);
      }
    }
  }

  return items.sort((a, b) =>
    a.name.localeCompare(b.name, 'tr-TR', { sensitivity: 'base' })
  );
}

/**
 * Returns autocomplete artist name suggestions matching the query with Turkish folding.
 * Hides exact identical matches so the dropdown closes cleanly once selected.
 */
export function filterArtistSuggestions(
  query: string,
  artistNames: ReadonlyArray<string>,
  limit = 5
): string[] {
  const normQuery = normalizeArtistKey(query);
  if (!normQuery) return [];

  const trimmedQuery = query.trim();
  const seen = new Set<string>();
  const startsWith: string[] = [];
  const includes: string[] = [];

  for (const raw of artistNames) {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);

    // If user already typed the exact existing name, don't suggest it redundantly
    if (clean === trimmedQuery) return [];

    const norm = normalizeArtistKey(clean);
    if (norm.startsWith(normQuery)) {
      startsWith.push(clean);
    } else if (norm.includes(normQuery)) {
      includes.push(clean);
    }
  }

  return [...startsWith, ...includes].slice(0, limit);
}
