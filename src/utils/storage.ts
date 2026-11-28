const TURKISH_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  I: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

function transliterateTurkish(input: string): string {
  return input
    .replace(/[çÇğĞıIİöÖşŞüÜ]/g, (ch) => TURKISH_CHAR_MAP[ch] ?? ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function randomHex(length = 8): string {
  let out = '';
  const chars = '0123456789abcdef';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/**
 * Cleans Turkish characters, spaces, and unsafe symbols from a filename,
 * preserving a safe lowercase extension.
 */
export function sanitizeStorageFilename(
  rawName: string,
  fallbackExt: string
): string {
  const cleanFallback = fallbackExt.replace(/^\.+/, '').toLowerCase() || 'bin';
  const trimmed = rawName.trim();
  const lastDot = trimmed.lastIndexOf('.');

  let base = trimmed;
  let ext = cleanFallback;

  if (lastDot > 0 && lastDot < trimmed.length - 1) {
    base = trimmed.slice(0, lastDot);
    const rawExt = transliterateTurkish(trimmed.slice(lastDot + 1))
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (rawExt.length >= 2 && rawExt.length <= 6) {
      ext = rawExt;
    }
  }

  const safeBase = transliterateTurkish(base)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);

  return `${safeBase || 'dosya'}.${ext}`;
}

/**
 * Builds a collision-resistant storage path inside the `songs` bucket.
 */
export function buildUniqueStoragePath(
  folder: 'audio' | 'covers',
  rawName: string,
  fallbackExt: string
): string {
  const safeName = sanitizeStorageFilename(rawName, fallbackExt);
  return `${folder}/${Date.now()}_${randomHex(8)}_${safeName}`;
}

const SONGS_PUBLIC_MARKER = '/storage/v1/object/public/songs/';

/**
 * Extracts the object path inside the `songs` bucket from a Supabase public URL.
 * Returns null if the URL does not belong to the `songs` bucket.
 */
export function extractSongsBucketPath(
  publicUrl: string | null | undefined
): string | null {
  if (!publicUrl) return null;
  const idx = publicUrl.indexOf(SONGS_PUBLIC_MARKER);
  if (idx === -1) return null;

  const afterMarker = publicUrl.slice(idx + SONGS_PUBLIC_MARKER.length);
  const withoutQuery = afterMarker.split(/[?#]/)[0];
  if (!withoutQuery) return null;

  try {
    return decodeURIComponent(withoutQuery);
  } catch {
    return withoutQuery;
  }
}
