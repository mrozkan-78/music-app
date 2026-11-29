export type MediaBucket = 'songs' | 'avatars';

export const SIGNED_URL_TTL_SEC = 3600; // 1 hour
export const EXPIRY_SAFETY_BUFFER_MS = 120_000; // refresh 2 minutes before expiry

export interface CachedSignedEntry {
  signedUrl: string;
  expiresAtMs: number;
}

function getBucketObjectUrlRegex(bucket: MediaBucket): RegExp {
  return new RegExp(
    `^https?:\\/\\/[^/]+\\/storage\\/v1\\/object\\/(?:public|sign)\\/${bucket}\\/([^?#]+)`,
    'i'
  );
}

export function getSignedMediaCacheKey(
  bucket: MediaBucket,
  path: string
): string {
  return `${bucket}:${path}`;
}

export function isLocalFileUri(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^(?:file|content|ph|assets-library|blob|data):/i.test(value.trim());
}

/**
 * Extracts the relative object path inside the given Supabase Storage bucket.
 * Returns null for local URIs (`file://`, etc.) and external third-party HTTP URLs.
 */
export function toBucketPath(
  value: string | null | undefined,
  bucket: MediaBucket = 'songs'
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || isLocalFileUri(trimmed)) return null;

  const supabaseMatch = trimmed.match(getBucketObjectUrlRegex(bucket));
  if (supabaseMatch) {
    try {
      return decodeURIComponent(supabaseMatch[1]).replace(/^\/+/, '');
    } catch {
      return supabaseMatch[1].replace(/^\/+/, '');
    }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  return trimmed.replace(/^\/+/, '');
}

/**
 * Backward-compatible alias for `toBucketPath(value, 'songs')`.
 */
export function toSongsBucketPath(
  value: string | null | undefined
): string | null {
  return toBucketPath(value, 'songs');
}

export function isSignedEntryFresh(
  entry: CachedSignedEntry | null | undefined,
  nowMs: number = Date.now(),
  bufferMs: number = EXPIRY_SAFETY_BUFFER_MS
): boolean {
  if (!entry) return false;
  return nowMs + bufferMs < entry.expiresAtMs;
}
