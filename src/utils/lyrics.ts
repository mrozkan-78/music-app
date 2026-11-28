export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricMetadata {
  title?: string;
  artist?: string;
  album?: string;
  by?: string;
  offsetMs?: number;
}

export type ParsedLyrics =
  | { mode: 'empty' }
  | { mode: 'synced'; lines: LyricLine[]; metadata: LyricMetadata }
  | { mode: 'plain'; lines: string[] };

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const METADATA_TAG_REGEX =
  /^\[(ti|ar|al|by|offset|au|re|ve|length)\s*:\s*(.*)\]$/i;

function parseTimestampSec(
  minStr: string,
  secStr: string,
  fracStr?: string
): number | null {
  const mins = Number.parseInt(minStr, 10);
  const secs = Number.parseInt(secStr, 10);
  if (!Number.isFinite(mins) || !Number.isFinite(secs) || secs >= 60) {
    return null;
  }

  let frac = 0;
  if (fracStr) {
    if (fracStr.length === 1) {
      frac = Number.parseInt(fracStr, 10) / 10;
    } else if (fracStr.length === 2) {
      frac = Number.parseInt(fracStr, 10) / 100;
    } else {
      frac = Number.parseInt(fracStr.slice(0, 3), 10) / 1000;
    }
  }

  return mins * 60 + secs + frac;
}

/**
 * Parses standard LRC formatted lyrics or plain text lyrics without external dependencies.
 * Handles multiple timestamps per line, empty lines, and metadata tags ([ar:], [ti:], [offset:], etc.).
 */
export function parseLyrics(raw: string | null | undefined): ParsedLyrics {
  if (!raw || !raw.trim()) {
    return { mode: 'empty' };
  }

  const rawLines = raw.split(/\r?\n/);
  const metadata: LyricMetadata = {};
  const timedEntries: { timeSec: number; text: string; order: number }[] = [];
  const plainCandidates: string[] = [];
  let order = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    // Check metadata tags like [ar:Artist], [ti:Title], [offset:+500]
    const metaMatch = trimmed.match(METADATA_TAG_REGEX);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const value = metaMatch[2].trim();
      if (key === 'ti' && value) metadata.title = value;
      else if (key === 'ar' && value) metadata.artist = value;
      else if (key === 'al' && value) metadata.album = value;
      else if (key === 'by' && value) metadata.by = value;
      else if (key === 'offset' && value) {
        const parsedOffset = Number.parseInt(value, 10);
        if (Number.isFinite(parsedOffset)) {
          metadata.offsetMs = parsedOffset;
        }
      }
      continue;
    }

    // Extract all timestamps on the line
    const timestamps: number[] = [];
    TIMESTAMP_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP_REGEX.exec(rawLine)) !== null) {
      const timeSec = parseTimestampSec(match[1], match[2], match[3]);
      if (timeSec !== null) {
        timestamps.push(timeSec);
      }
    }

    if (timestamps.length > 0) {
      const text = rawLine.replace(TIMESTAMP_REGEX, '').trim();
      for (const timeSec of timestamps) {
        timedEntries.push({ timeSec, text, order: order++ });
      }
    } else {
      plainCandidates.push(rawLine.trimEnd());
    }
  }

  if (timedEntries.length > 0) {
    const offsetSec = metadata.offsetMs ? metadata.offsetMs / 1000 : 0;
    const lines: LyricLine[] = timedEntries
      .map((entry) => ({
        timeSec: Math.max(0, Number((entry.timeSec - offsetSec).toFixed(3))),
        text: entry.text,
        order: entry.order,
      }))
      .sort((a, b) => (a.timeSec !== b.timeSec ? a.timeSec - b.timeSec : a.order - b.order))
      .map(({ timeSec, text }) => ({ timeSec, text }));

    return { mode: 'synced', lines, metadata };
  }

  // Trim leading and trailing blank lines for plain text while preserving internal stanza breaks
  let start = 0;
  let end = plainCandidates.length - 1;
  while (start <= end && plainCandidates[start].trim() === '') start++;
  while (end >= start && plainCandidates[end].trim() === '') end--;

  if (start > end) {
    return { mode: 'empty' };
  }

  return {
    mode: 'plain',
    lines: plainCandidates.slice(start, end + 1),
  };
}

/**
 * Binary search returning the index of the active lyric line for the given playback time.
 * Returns -1 when playback is before the first timestamp or when lines are empty.
 */
export function findActiveLyricIndex(
  lines: readonly LyricLine[],
  currentTimeSec: number,
  lookaheadSec = 0.05
): number {
  if (lines.length === 0 || !Number.isFinite(currentTimeSec)) {
    return -1;
  }

  const target = currentTimeSec + lookaheadSec;
  if (target < lines[0].timeSec) {
    return -1;
  }

  let low = 0;
  let high = lines.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].timeSec <= target) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}
