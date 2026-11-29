import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  Id3Picture,
  Id3Tag,
  MAX_ID3_READ_BYTES,
  parseId3,
  parseId3v2HeaderSize,
} from './id3';

const EMPTY_ID3: Id3Tag = {
  version: null,
  title: null,
  artist: null,
  album: null,
  trackNumber: null,
  year: null,
  cover: null,
  plainLyrics: null,
  syncedLyrics: null,
  lyrics: null,
};

/**
 * Reads only the ID3v2 header/tag bytes at the beginning of the file (and the
 * last 128 bytes for ID3v1 fallback) without loading the entire MP3 into memory.
 */
export async function readId3FromFileUri(uri: string): Promise<Id3Tag> {
  if (!uri) return { ...EMPTY_ID3 };

  if (Platform.OS === 'web') {
    try {
      const response = await fetch(uri);
      if (!response.ok) return { ...EMPTY_ID3 };
      const blob = await response.blob();
      const totalSize = blob.size;
      if (totalSize < 10) return { ...EMPTY_ID3 };

      const headerBuf = await blob.slice(0, 10).arrayBuffer();
      const header = new Uint8Array(headerBuf);
      const v2Size = parseId3v2HeaderSize(header);

      let headBytes: Uint8Array = header;
      if (v2Size !== null && v2Size > 10) {
        const readLen = Math.min(v2Size, MAX_ID3_READ_BYTES, totalSize);
        headBytes = new Uint8Array(await blob.slice(0, readLen).arrayBuffer());
      }

      let tailBytes: Uint8Array | null = null;
      if (totalSize >= 128) {
        tailBytes = new Uint8Array(
          await blob.slice(totalSize - 128, totalSize).arrayBuffer()
        );
      }

      return parseId3(headBytes, tailBytes);
    } catch {
      return { ...EMPTY_ID3 };
    }
  }

  let handle: ReturnType<File['open']> | null = null;
  try {
    const file = new File(uri);
    handle = file.open();
    const fileSize = handle.size ?? file.size ?? 0;
    if (fileSize < 10) return { ...EMPTY_ID3 };

    handle.offset = 0;
    const header = await handle.readBytes(10);
    const v2Size = parseId3v2HeaderSize(header);

    let headBytes: Uint8Array = header;
    if (v2Size !== null && v2Size > 10) {
      const readLen = Math.min(v2Size, MAX_ID3_READ_BYTES, fileSize);
      handle.offset = 0;
      headBytes = await handle.readBytes(readLen);
    }

    let tailBytes: Uint8Array | null = null;
    if (fileSize >= 128) {
      handle.offset = fileSize - 128;
      tailBytes = await handle.readBytes(128);
    }

    return parseId3(headBytes, tailBytes);
  } catch {
    return { ...EMPTY_ID3 };
  } finally {
    try {
      handle?.close();
    } catch {
      // Ignore close errors
    }
  }
}

export interface MaterializedCover {
  uri: string;
  name: string;
  mimeType: string;
}

/**
 * Writes embedded ID3 cover bytes to cache and resizes to 512x512 JPEG
 * for preview, upload, and dominant_color extraction.
 */
export async function materializeEmbeddedCover(
  cover: Id3Picture
): Promise<MaterializedCover | null> {
  if (!cover || cover.data.length === 0) return null;

  const rawExt = cover.mimeType.includes('png')
    ? 'png'
    : cover.mimeType.includes('webp')
      ? 'webp'
      : 'jpg';

  let sourceUri: string | null = null;
  let tempFile: File | null = null;
  let objectUrlToRevoke: string | null = null;

  try {
    if (Platform.OS === 'web') {
      const copy = new Uint8Array(cover.data.length);
      copy.set(cover.data);
      const blob = new Blob([copy], { type: cover.mimeType || 'image/jpeg' });
      sourceUri = URL.createObjectURL(blob);
      objectUrlToRevoke = sourceUri;
    } else {
      const uniqueName = `id3_cover_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 8)}.${rawExt}`;
      tempFile = new File(Paths.cache, uniqueName);
      tempFile.create({ overwrite: true });
      tempFile.write(cover.data);
      sourceUri = tempFile.uri;
    }

    if (!sourceUri) return null;

    let context: ReturnType<typeof ImageManipulator.manipulate> | null = null;
    let rendered: Awaited<
      ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>
    > | null = null;

    try {
      context = ImageManipulator.manipulate(sourceUri);
      context.resize({ width: 512, height: 512 });
      rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.85,
      });

      return {
        uri: saved.uri,
        name: 'kapak.jpg',
        mimeType: 'image/jpeg',
      };
    } catch {
      // If manipulation fails on web, fall back to the raw object URL
      if (Platform.OS === 'web' && objectUrlToRevoke) {
        const fallbackUri = objectUrlToRevoke;
        objectUrlToRevoke = null;
        return {
          uri: fallbackUri,
          name: `kapak.${rawExt}`,
          mimeType: cover.mimeType || 'image/jpeg',
        };
      }
      return null;
    } finally {
      try {
        rendered?.release();
      } catch {
        // Ignore
      }
      try {
        context?.release();
      } catch {
        // Ignore
      }
    }
  } catch {
    return null;
  } finally {
    if (tempFile) {
      try {
        if (tempFile.exists) tempFile.delete();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (objectUrlToRevoke && typeof URL !== 'undefined') {
      try {
        URL.revokeObjectURL(objectUrlToRevoke);
      } catch {
        // Ignore
      }
    }
  }
}
