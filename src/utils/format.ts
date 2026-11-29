import type { CoverIconName, Song } from '../types/music';

export interface DbSongRow {
  id: string;
  title: string;
  artist: string;
  album?: string | null;
  track_number?: number | null;
  audio_url: string;
  cover_url: string | null;
  dominant_color?: string | null;
  lyrics?: string | null;
  created_at: string;
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const safe = Math.floor(totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

const COVER_PALETTES: {
  coverBg: string;
  coverAccent: string;
  icon: CoverIconName;
}[] = [
  { coverBg: '#16213E', coverAccent: '#4CC9F0', icon: 'headset' },
  { coverBg: '#241432', coverAccent: '#C084FC', icon: 'planet' },
  { coverBg: '#1B2A24', coverAccent: '#34D399', icon: 'musical-notes' },
  { coverBg: '#2B1F16', coverAccent: '#F59E0B', icon: 'disc' },
  { coverBg: '#12262E', coverAccent: '#22D3EE', icon: 'radio' },
  { coverBg: '#29221C', coverAccent: '#FB923C', icon: 'sparkles' },
];

export function getCoverFallback(index: number) {
  return COVER_PALETTES[Math.abs(index) % COVER_PALETTES.length];
}

export function mapDbSongRow(row: DbSongRow, index: number): Song {
  const palette = getCoverFallback(index);
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album ?? null,
    trackNumber: row.track_number ?? null,
    audioUrl: row.audio_url,
    coverUrl: row.cover_url,
    dominantColor: row.dominant_color ?? null,
    ...(row.lyrics !== undefined ? { lyrics: row.lyrics } : {}),
    createdAt: row.created_at,
    coverBg: palette.coverBg,
    coverAccent: palette.coverAccent,
    icon: palette.icon,
  };
}
