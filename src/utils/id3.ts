/**
 * Zero-dependency pure TypeScript ID3v2 (2.2 / 2.3 / 2.4) & ID3v1/1.1 parser
 * plus audio file validation, filename fallback, and duplicate detection helpers.
 */

export interface Id3Picture {
  mimeType: string;
  pictureType: number;
  description: string;
  data: Uint8Array;
}

export interface Id3Tag {
  version: '2.2' | '2.3' | '2.4' | '1.0' | '1.1' | null;
  title: string | null;
  artist: string | null;
  album: string | null;
  trackNumber: number | null;
  year: number | null;
  cover: Id3Picture | null;
  plainLyrics: string | null;
  syncedLyrics: string | null;
  /** Preferred lyrics: synced LRC (SYLT) when present, otherwise plain (USLT). */
  lyrics: string | null;
}

export const MAX_AUDIO_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_ID3_READ_BYTES = 12 * 1024 * 1024; // 12 MB safety cap for embedded art

const ALLOWED_AUDIO_EXTENSIONS = new Set([
  'mp3',
  'm4a',
  'aac',
  'wav',
  'flac',
  'ogg',
  'opus',
  'wma',
  'aiff',
  'aif',
]);

function readSyncsafe32(bytes: Uint8Array, offset: number): number | null {
  if (offset + 4 > bytes.length) return null;
  const b0 = bytes[offset];
  const b1 = bytes[offset + 1];
  const b2 = bytes[offset + 2];
  const b3 = bytes[offset + 3];
  if ((b0 | b1 | b2 | b3) & 0x80) return null;
  return (b0 << 21) | (b1 << 14) | (b2 << 7) | b3;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0;
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  );
}

function readUint24BE(bytes: Uint8Array, offset: number): number {
  if (offset + 3 > bytes.length) return 0;
  return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

/**
 * Inspects the first 10 bytes of an audio file and returns the total ID3v2
 * tag length in bytes (header + body), or null if no valid ID3v2 header exists.
 */
export function parseId3v2HeaderSize(header10: Uint8Array): number | null {
  if (header10.length < 10) return null;
  if (header10[0] !== 0x49 || header10[1] !== 0x44 || header10[2] !== 0x33) {
    return null; // Not "ID3"
  }
  const major = header10[3];
  if (major !== 2 && major !== 3 && major !== 4) return null;
  const tagSize = readSyncsafe32(header10, 6);
  if (tagSize === null) return null;
  return 10 + tagSize;
}

/**
 * Reverses ID3 unsynchronisation (0xFF 0x00 -> 0xFF).
 */
export function removeUnsynchronisation(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let w = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    out[w++] = b;
    if (b === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i += 1;
    }
  }
  return w === bytes.length ? out : out.subarray(0, w);
}

function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeUtf8(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  const len = bytes.length;
  while (i < len) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < len) {
      const b1 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80) {
        out += '\ufffd';
        i--;
      } else {
        const cp = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
        out += String.fromCharCode(cp);
      }
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < len) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) {
        out += '\ufffd';
      } else {
        const cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
        out += String.fromCharCode(cp);
      }
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < len) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) {
        out += '\ufffd';
      } else {
        const cp =
          (((b0 & 0x07) << 18) |
            ((b1 & 0x3f) << 12) |
            ((b2 & 0x3f) << 6) |
            (b3 & 0x3f)) -
          0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    } else {
      out += '\ufffd';
    }
  }
  return out;
}

function decodeUtf16(bytes: Uint8Array, forceBigEndian = false): string {
  if (bytes.length < 2) return '';
  let offset = 0;
  let littleEndian = !forceBigEndian;

  if (!forceBigEndian) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      littleEndian = true;
      offset = 2;
    } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      littleEndian = false;
      offset = 2;
    } else {
      // BOM-less UTF-16 heuristic: if first byte is 0x00 and second is non-zero, likely BE
      if (bytes[0] === 0x00 && bytes[1] !== 0x00) {
        littleEndian = false;
      } else {
        littleEndian = true;
      }
    }
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    offset = 2;
  }

  let out = '';
  for (let i = offset; i + 1 < bytes.length; i += 2) {
    const code = littleEndian
      ? bytes[i] | (bytes[i + 1] << 8)
      : (bytes[i] << 8) | bytes[i + 1];
    out += String.fromCharCode(code);
  }
  return out;
}

function decodeText(bytes: Uint8Array, encoding: number): string {
  if (bytes.length === 0) return '';
  switch (encoding) {
    case 0:
      return decodeLatin1(bytes);
    case 1:
      return decodeUtf16(bytes, false);
    case 2:
      return decodeUtf16(bytes, true);
    case 3:
      return decodeUtf8(bytes);
    default:
      return decodeLatin1(bytes);
  }
}

/**
 * Finds the byte index of the NUL terminator for a given ID3 text encoding.
 * Returns -1 if no terminator is found.
 */
function findNullTerminator(
  bytes: Uint8Array,
  start: number,
  encoding: number
): number {
  if (encoding === 1 || encoding === 2) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0x00 && bytes[i + 1] === 0x00) {
        return i;
      }
    }
    return -1;
  }
  for (let i = start; i < bytes.length; i++) {
    if (bytes[i] === 0x00) return i;
  }
  return -1;
}

function nullTerminatorWidth(encoding: number): number {
  return encoding === 1 || encoding === 2 ? 2 : 1;
}

/**
 * Splits a text frame payload into NUL-separated decoded strings (trimmed).
 */
function decodeTextFrameValues(payload: Uint8Array): string[] {
  if (payload.length < 2) return [];
  const encoding = payload[0];
  const body = payload.subarray(1);
  const sepWidth = nullTerminatorWidth(encoding);

  const values: string[] = [];
  let cursor = 0;

  while (cursor < body.length) {
    const nulIdx = findNullTerminator(body, cursor, encoding);
    const sliceEnd = nulIdx === -1 ? body.length : nulIdx;
    const raw = decodeText(body.subarray(cursor, sliceEnd), encoding)
      .replace(/\0/g, '')
      .trim();
    if (raw) values.push(raw);
    if (nulIdx === -1) break;
    cursor = nulIdx + sepWidth;
  }

  return values;
}

function parseTrackNumber(raw: string | null): number | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d+)/);
  if (!match) return null;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseYear(raw: string | null): number | null {
  if (!raw) return null;
  const match = raw.trim().match(/(\d{4})/);
  if (!match) return null;
  const n = Number.parseInt(match[1], 10);
  return n >= 1000 && n <= 2999 ? n : null;
}

function sniffImageMime(data: Uint8Array): string {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    data.length >= 4 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    data.length >= 12 &&
    data[0] === 0x52 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x46 &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

function normalizeImageMime(rawMime: string, data: Uint8Array): string {
  const clean = rawMime.trim().toLowerCase();
  if (clean === 'jpg' || clean === 'jpeg' || clean === 'image/jpg') {
    return 'image/jpeg';
  }
  if (clean === 'png') return 'image/png';
  if (clean === 'webp') return 'image/webp';
  if (clean.startsWith('image/')) return clean;
  return sniffImageMime(data);
}

function parseApicFrame(payload: Uint8Array, isV22: boolean): Id3Picture | null {
  if (payload.length < 6) return null;
  const encoding = payload[0];
  let cursor = 1;
  let rawMime = '';

  if (isV22) {
    if (cursor + 3 > payload.length) return null;
    rawMime = decodeLatin1(payload.subarray(cursor, cursor + 3));
    cursor += 3;
  } else {
    const mimeEnd = findNullTerminator(payload, cursor, 0);
    if (mimeEnd === -1) return null;
    rawMime = decodeLatin1(payload.subarray(cursor, mimeEnd));
    cursor = mimeEnd + 1;
  }

  if (cursor >= payload.length) return null;
  const pictureType = payload[cursor++];

  const descEnd = findNullTerminator(payload, cursor, encoding);
  if (descEnd === -1) return null;
  const description = decodeText(payload.subarray(cursor, descEnd), encoding)
    .replace(/\0/g, '')
    .trim();
  cursor = descEnd + nullTerminatorWidth(encoding);

  if (cursor >= payload.length) return null;
  const data = payload.slice(cursor);
  if (data.length === 0) return null;

  return {
    mimeType: normalizeImageMime(rawMime, data),
    pictureType,
    description,
    data,
  };
}

function parseUsltFrame(payload: Uint8Array): string | null {
  if (payload.length < 5) return null;
  const encoding = payload[0];
  // bytes 1..3 = 3-letter ISO-639-2 language code
  const descStart = 4;
  const descEnd = findNullTerminator(payload, descStart, encoding);
  const textStart =
    descEnd === -1 ? descStart : descEnd + nullTerminatorWidth(encoding);
  if (textStart >= payload.length) return null;

  const text = decodeText(payload.subarray(textStart), encoding)
    .replace(/\0/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  return text || null;
}

function formatLrcTimestamp(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalCs = Math.floor(safeMs / 10);
  const minutes = Math.floor(totalCs / 6000);
  const seconds = Math.floor((totalCs % 6000) / 100);
  const centis = totalCs % 100;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const xx = String(centis).padStart(2, '0');
  return `[${mm}:${ss}.${xx}]`;
}

function parseSyltFrame(payload: Uint8Array): string | null {
  // Header: encoding(1) + lang(3) + timestampFormat(1) + contentType(1) + desc(NUL)
  if (payload.length < 7) return null;
  const encoding = payload[0];
  const timestampFormat = payload[4];
  // Only millisecond timestamps (format 2) can be converted to LRC reliably
  if (timestampFormat !== 2) return null;

  const descStart = 6;
  const descEnd = findNullTerminator(payload, descStart, encoding);
  if (descEnd === -1) return null;

  let cursor = descEnd + nullTerminatorWidth(encoding);
  const entries: Array<{ ms: number; text: string }> = [];

  while (cursor < payload.length) {
    const textEnd = findNullTerminator(payload, cursor, encoding);
    if (textEnd === -1) break;
    const rawText = decodeText(payload.subarray(cursor, textEnd), encoding)
      .replace(/\0/g, '')
      .replace(/\r\n?/g, ' ')
      .trim();
    cursor = textEnd + nullTerminatorWidth(encoding);

    if (cursor + 4 > payload.length) break;
    const ms = readUint32BE(payload, cursor);
    cursor += 4;

    if (rawText) {
      entries.push({ ms, text: rawText });
    }
  }

  if (entries.length === 0) return null;
  entries.sort((a, b) => a.ms - b.ms);
  return entries.map((e) => `${formatLrcTimestamp(e.ms)}${e.text}`).join('\n');
}

function isValidFrameId(bytes: Uint8Array, offset: number, length: number): boolean {
  if (offset + length > bytes.length) return false;
  for (let i = 0; i < length; i++) {
    const c = bytes[offset + i];
    const isUpper = c >= 0x41 && c <= 0x5a; // A-Z
    const isDigit = c >= 0x30 && c <= 0x39; // 0-9
    if (!isUpper && !isDigit) return false;
  }
  return true;
}

/**
 * Parses an ID3v1 / ID3v1.1 128-byte tag from the end of `bytes` (or a 128-byte slice).
 */
export function parseId3v1(bytes: Uint8Array): Partial<Id3Tag> {
  if (bytes.length < 128) return {};
  const start = bytes.length - 128;
  if (
    bytes[start] !== 0x54 ||
    bytes[start + 1] !== 0x41 ||
    bytes[start + 2] !== 0x47
  ) {
    return {};
  }

  const readField = (from: number, len: number): string | null => {
    const slice = bytes.subarray(start + from, start + from + len);
    const nul = slice.indexOf(0x00);
    const trimmed = decodeLatin1(nul === -1 ? slice : slice.subarray(0, nul)).trim();
    return trimmed || null;
  };

  const title = readField(3, 30);
  const artist = readField(33, 30);
  const album = readField(63, 30);
  const year = parseYear(readField(93, 4));

  // ID3v1.1: byte 125 is 0x00 and byte 126 is non-zero track number
  const isV11 = bytes[start + 125] === 0x00 && bytes[start + 126] > 0;
  const trackNumber = isV11 ? bytes[start + 126] : null;

  return {
    version: isV11 ? '1.1' : '1.0',
    title,
    artist,
    album,
    year,
    trackNumber,
  };
}

/**
 * Parses ID3v2 (2.2 / 2.3 / 2.4) from `headBytes`, falling back to ID3v1/1.1
 * from `tailBytes` (or the end of `headBytes` if `tailBytes` is omitted) for
 * any missing metadata fields. Never throws on corrupted or truncated inputs.
 */
export function parseId3(
  headBytes: Uint8Array,
  tailBytes?: Uint8Array | null
): Id3Tag {
  const result: Id3Tag = {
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

  try {
    const totalSize = parseId3v2HeaderSize(headBytes);
    if (totalSize !== null) {
      const major = headBytes[3] as 2 | 3 | 4;
      const flags = headBytes[5];
      const tagUnsync = (flags & 0x80) !== 0;
      const hasExtendedHeader = (flags & 0x40) !== 0;

      result.version = major === 2 ? '2.2' : major === 3 ? '2.3' : '2.4';

      const bodyEnd = Math.min(totalSize, headBytes.length);
      let body = headBytes.subarray(10, bodyEnd);

      // In ID3v2.2 and ID3v2.3, tag-level unsynchronisation applies to the entire body
      if (tagUnsync && major !== 4) {
        body = removeUnsynchronisation(body);
      }

      let cursor = 0;

      // Skip extended header when present (v2.3 / v2.4)
      if (hasExtendedHeader && major !== 2) {
        if (major === 3 && cursor + 4 <= body.length) {
          const extSize = readUint32BE(body, cursor);
          cursor += 4 + extSize;
        } else if (major === 4 && cursor + 4 <= body.length) {
          const extSize = readSyncsafe32(body, cursor);
          if (extSize !== null && extSize >= 6) {
            cursor += extSize;
          }
        }
      }

      const frameHeaderSize = major === 2 ? 6 : 10;
      const frameIdLen = major === 2 ? 3 : 4;

      while (cursor + frameHeaderSize <= body.length) {
        // Padding reached
        if (body[cursor] === 0x00) break;

        if (!isValidFrameId(body, cursor, frameIdLen)) break;

        const frameId = decodeLatin1(body.subarray(cursor, cursor + frameIdLen));
        let frameSize = 0;
        let frameFlags1 = 0;

        if (major === 2) {
          frameSize = readUint24BE(body, cursor + 3);
        } else if (major === 3) {
          frameSize = readUint32BE(body, cursor + 4);
          frameFlags1 = body[cursor + 9];
        } else {
          const syncSize = readSyncsafe32(body, cursor + 4);
          frameSize = syncSize !== null ? syncSize : readUint32BE(body, cursor + 4);
          frameFlags1 = body[cursor + 9];
        }

        cursor += frameHeaderSize;

        if (frameSize <= 0) break;

        const availableEnd = Math.min(cursor + frameSize, body.length);
        let payload = body.subarray(cursor, availableEnd);
        cursor += frameSize;

        // Handle ID3v2.4 frame-level flags: unsynchronisation (0x02) and data length indicator (0x01)
        if (major === 4) {
          const frameUnsync = tagUnsync || (frameFlags1 & 0x02) !== 0;
          const hasDataLengthIndicator = (frameFlags1 & 0x01) !== 0;
          if (frameUnsync) {
            payload = removeUnsynchronisation(payload);
          }
          if (hasDataLengthIndicator && payload.length >= 4) {
            payload = payload.subarray(4);
          }
        }

        switch (frameId) {
          case 'TIT2':
          case 'TT2': {
            if (!result.title) {
              const vals = decodeTextFrameValues(payload);
              if (vals[0]) result.title = vals[0];
            }
            break;
          }
          case 'TPE1':
          case 'TP1': {
            if (!result.artist) {
              const vals = decodeTextFrameValues(payload);
              if (vals.length > 0) result.artist = vals.join(', ');
            }
            break;
          }
          case 'TALB':
          case 'TAL': {
            if (!result.album) {
              const vals = decodeTextFrameValues(payload);
              if (vals[0]) result.album = vals[0];
            }
            break;
          }
          case 'TRCK':
          case 'TRK': {
            if (result.trackNumber === null) {
              const vals = decodeTextFrameValues(payload);
              result.trackNumber = parseTrackNumber(vals[0] ?? null);
            }
            break;
          }
          case 'TYER':
          case 'TDRC':
          case 'TYE': {
            if (result.year === null) {
              const vals = decodeTextFrameValues(payload);
              result.year = parseYear(vals[0] ?? null);
            }
            break;
          }
          case 'APIC':
          case 'PIC': {
            const pic = parseApicFrame(payload, major === 2);
            if (pic) {
              // Front Cover (type 3) takes priority over any other picture type
              if (!result.cover || (result.cover.pictureType !== 3 && pic.pictureType === 3)) {
                result.cover = pic;
              }
            }
            break;
          }
          case 'USLT':
          case 'ULT': {
            if (!result.plainLyrics) {
              const text = parseUsltFrame(payload);
              if (text) result.plainLyrics = text;
            }
            break;
          }
          case 'SYLT':
          case 'SLT': {
            if (!result.syncedLyrics) {
              const lrc = parseSyltFrame(payload);
              if (lrc) result.syncedLyrics = lrc;
            }
            break;
          }
          default:
            break;
        }

        if (availableEnd >= body.length) break;
      }
    }
  } catch {
    // Fault-tolerant: keep whatever fields were parsed before corruption
  }

  // Fallback to ID3v1/1.1 for any missing text fields
  try {
    const v1Source = tailBytes && tailBytes.length >= 128 ? tailBytes : headBytes;
    const v1 = parseId3v1(v1Source);
    if (v1.version) {
      if (!result.version) result.version = v1.version;
      if (!result.title && v1.title) result.title = v1.title;
      if (!result.artist && v1.artist) result.artist = v1.artist;
      if (!result.album && v1.album) result.album = v1.album;
      if (result.year === null && v1.year != null) result.year = v1.year;
      if (result.trackNumber === null && v1.trackNumber != null) {
        result.trackNumber = v1.trackNumber;
      }
    }
  } catch {
    // Ignore fallback errors
  }

  result.lyrics = result.syncedLyrics ?? result.plainLyrics;
  return result;
}

/**
 * Infers artist, title, and optional leading track number from an audio filename.
 * Example: "03 - Sezen Aksu - Gülümse.mp3" -> { trackNumber: 3, artist: "Sezen Aksu", title: "Gülümse" }
 */
export function parseFilenameFallback(filename: string): {
  artist: string | null;
  title: string | null;
  trackNumber: number | null;
} {
  const leaf = filename.trim().split(/[\\/]/).filter(Boolean).pop() ?? '';
  let base = leaf.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  if (!base) return { artist: null, title: null, trackNumber: null };

  let trackNumber: number | null = null;
  const trackPrefix = base.match(/^(\d{1,3})\s*(?:[-.)]\s+|\s+)(.+)$/);
  if (trackPrefix) {
    const n = Number.parseInt(trackPrefix[1], 10);
    if (Number.isFinite(n) && n > 0) {
      trackNumber = n;
      base = trackPrefix[2].trim();
    }
  }

  const dashMatch = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const artist = dashMatch[1].trim();
    const title = dashMatch[2].trim();
    return {
      artist: artist || null,
      title: title || null,
      trackNumber,
    };
  }

  return {
    artist: null,
    title: base || null,
    trackNumber,
  };
}

function normalizeTurkishCompare(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR');
}

/**
 * Finds an existing song matching the same title + artist (case- and Turkish-aware).
 */
export function findDuplicateSong<
  T extends { id: string; title: string; artist: string },
>(
  title: string,
  artist: string,
  existingSongs: ReadonlyArray<T>,
  excludeId?: string | null
): T | null {
  const normTitle = normalizeTurkishCompare(title);
  const normArtist = normalizeTurkishCompare(artist);
  if (!normTitle || !normArtist) return null;

  for (const song of existingSongs) {
    if (excludeId && song.id === excludeId) continue;
    if (
      normalizeTurkishCompare(song.title) === normTitle &&
      normalizeTurkishCompare(song.artist) === normArtist
    ) {
      return song;
    }
  }
  return null;
}

/**
 * Validates that a selected file is an allowed audio type and within the 50 MB size limit.
 */
export function isAllowedAudioFile(
  name: string,
  mimeType?: string | null,
  sizeBytes?: number | null
): { ok: true } | { ok: false; reason: string } {
  if (typeof sizeBytes === 'number' && Number.isFinite(sizeBytes)) {
    if (sizeBytes > MAX_AUDIO_FILE_BYTES) {
      return {
        ok: false,
        reason: 'Dosya boyutu 50 MB sınırını aşıyor.',
      };
    }
  }

  const cleanMime = (mimeType ?? '').trim().toLowerCase();
  const leaf = name.trim().split(/[\\/]/).filter(Boolean).pop() ?? '';
  const dotIdx = leaf.lastIndexOf('.');
  const ext = dotIdx > 0 ? leaf.slice(dotIdx + 1).toLowerCase() : '';

  const isAudioMime = cleanMime.startsWith('audio/');
  const isGenericMime =
    !cleanMime || cleanMime === 'application/octet-stream';
  const isAudioExt = ALLOWED_AUDIO_EXTENSIONS.has(ext);

  if (isAudioMime || (isGenericMime && isAudioExt)) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: 'Yalnızca ses dosyaları (.mp3, .m4a, .wav, .flac vb.) yüklenebilir.',
  };
}
