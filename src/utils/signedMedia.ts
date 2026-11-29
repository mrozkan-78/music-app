import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  CachedSignedEntry,
  getSignedMediaCacheKey,
  isSignedEntryFresh,
  MediaBucket,
  SIGNED_URL_TTL_SEC,
  toBucketPath,
} from './signedMediaPure';

export {
  EXPIRY_SAFETY_BUFFER_MS,
  getSignedMediaCacheKey,
  isLocalFileUri,
  isSignedEntryFresh,
  MediaBucket,
  SIGNED_URL_TTL_SEC,
  toBucketPath,
  toSongsBucketPath,
} from './signedMediaPure';

const signedUrlCache = new Map<string, CachedSignedEntry>();
const inFlightRequests = new Map<string, Promise<string | null>>();

function getCacheKey(bucket: MediaBucket, path: string): string {
  return getSignedMediaCacheKey(bucket, path);
}

function getValidCachedUrl(bucket: MediaBucket, path: string): string | null {
  const key = getCacheKey(bucket, path);
  const entry = signedUrlCache.get(key);
  if (!entry) return null;
  if (!isSignedEntryFresh(entry)) {
    signedUrlCache.delete(key);
    return null;
  }
  return entry.signedUrl;
}

/**
 * Synchronously resolves a local URI, external URL, or valid cached signed URL.
 * Returns null if the value is a private bucket path that hasn't been signed yet.
 */
export function getCachedSignedMediaUrl(
  rawValue: string | null | undefined,
  bucket: MediaBucket = 'songs'
): string | null {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const bucketPath = toBucketPath(trimmed, bucket);
  if (!bucketPath) {
    return trimmed;
  }

  return getValidCachedUrl(bucket, bucketPath);
}

/**
 * Resolves any media reference (bucket path, legacy Supabase URL, local URI, or external HTTP URL)
 * into a playable/displayable URL. Bucket paths are signed with a 1-hour TTL and cached in memory.
 */
export async function resolveSignedMediaUrl(
  rawValue: string | null | undefined,
  options?: { bucket?: MediaBucket; forceRefresh?: boolean }
): Promise<string | null> {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const bucket: MediaBucket = options?.bucket ?? 'songs';
  const bucketPath = toBucketPath(trimmed, bucket);
  if (!bucketPath) {
    return trimmed;
  }

  const cacheKey = getCacheKey(bucket, bucketPath);

  if (!options?.forceRefresh) {
    const cached = getValidCachedUrl(bucket, bucketPath);
    if (cached) return cached;

    const existingPromise = inFlightRequests.get(cacheKey);
    if (existingPromise) return existingPromise;
  } else {
    signedUrlCache.delete(cacheKey);
  }

  const requestPromise = (async () => {
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(bucketPath, SIGNED_URL_TTL_SEC);

      if (error || !data?.signedUrl) {
        if (error) {
          console.warn(
            `[signedMedia] createSignedUrl failed (${bucket}/${bucketPath}):`,
            error.message
          );
        }
        return null;
      }

      signedUrlCache.set(cacheKey, {
        signedUrl: data.signedUrl,
        expiresAtMs: Date.now() + SIGNED_URL_TTL_SEC * 1000,
      });

      return data.signedUrl;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

/**
 * Batch-signs a list of bucket paths in a single `createSignedUrls` call and stores them in cache.
 */
export async function preloadSignedMediaUrls(
  rawValues: readonly (string | null | undefined)[],
  bucket: MediaBucket = 'songs'
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const missingPaths = new Set<string>();

  for (const val of rawValues) {
    const path = toBucketPath(val, bucket);
    if (!path) continue;
    const cached = getValidCachedUrl(bucket, path);
    if (cached) {
      result[path] = cached;
    } else {
      missingPaths.add(path);
    }
  }

  const toSign = Array.from(missingPaths);
  if (toSign.length === 0) return result;

  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrls(toSign, SIGNED_URL_TTL_SEC);

    if (error || !Array.isArray(data)) {
      if (error) {
        console.warn(
          `[signedMedia] createSignedUrls failed (${bucket}):`,
          error.message
        );
      }
      return result;
    }

    const expiresAtMs = Date.now() + SIGNED_URL_TTL_SEC * 1000;
    for (const item of data) {
      if (item.path && item.signedUrl && !item.error) {
        signedUrlCache.set(getCacheKey(bucket, item.path), {
          signedUrl: item.signedUrl,
          expiresAtMs,
        });
        result[item.path] = item.signedUrl;
      }
    }
  } catch {
    // Ignore batch preload errors; individual views can still retry on demand
  }

  return result;
}

export function invalidateSignedMediaUrl(
  rawValue: string | null | undefined,
  bucket: MediaBucket = 'songs'
): void {
  const path = toBucketPath(rawValue, bucket);
  if (path) {
    signedUrlCache.delete(getCacheKey(bucket, path));
  }
}

export function clearSignedMediaCache(): void {
  signedUrlCache.clear();
  inFlightRequests.clear();
}

/**
 * React hook for resolving a cover/avatar/media path or URL into a signed URI.
 */
export function useSignedMediaUrl(
  rawValue: string | null | undefined,
  bucket: MediaBucket = 'songs'
): string | null {
  const [resolvedUri, setResolvedUri] = useState<string | null>(() =>
    getCachedSignedMediaUrl(rawValue, bucket)
  );

  useEffect(() => {
    const immediate = getCachedSignedMediaUrl(rawValue, bucket);
    setResolvedUri(immediate);

    if (!rawValue || immediate) return;

    let cancelled = false;
    void resolveSignedMediaUrl(rawValue, { bucket }).then((signed) => {
      if (!cancelled) {
        setResolvedUri(signed);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [rawValue, bucket]);

  return resolvedUri;
}
