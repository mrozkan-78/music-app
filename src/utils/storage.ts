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
  // Strip any directory/path traversal segments (/, \, ..) before extracting extension
  const leaf = rawName.trim().split(/[\\/]/).filter(Boolean).pop() ?? '';
  const trimmed = leaf.replace(/^\.+/, '');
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
  folder: 'audio' | 'covers' | 'artists',
  rawName: string,
  fallbackExt: string
): string {
  const safeName = sanitizeStorageFilename(rawName, fallbackExt);
  return `${folder}/${Date.now()}_${randomHex(8)}_${safeName}`;
}

const SONGS_BUCKET_URL_REGEX =
  /^https?:\/\/[^/]+\/storage\/v1\/object\/(?:public|sign)\/songs\/([^?#]+)/i;

/**
 * Extracts the object path inside the `songs` bucket from either a stored bucket path
 * or a legacy Supabase public/signed URL. Returns null for external URLs or local URIs.
 */
export function extractSongsBucketPath(
  value: string | null | undefined
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || /^(?:file|content|ph|assets-library|blob|data):/i.test(trimmed)) {
    return null;
  }
  const match = trimmed.match(SONGS_BUCKET_URL_REGEX);
  if (match) {
    try {
      return decodeURIComponent(match[1]).replace(/^\/+/, '');
    } catch {
      return match[1].replace(/^\/+/, '');
    }
  }
  if (/^https?:\/\//i.test(trimmed)) return null;
  return trimmed.replace(/^\/+/, '');
}
