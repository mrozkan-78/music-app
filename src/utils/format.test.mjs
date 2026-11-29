import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDuration, mapDbSongRow } from './format.ts';

test('formatDuration formats seconds cleanly and handles invalid values', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(5), '0:05');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(3661), '61:01');
  assert.equal(formatDuration(-10), '0:00');
  assert.equal(formatDuration(Number.NaN), '0:00');
  assert.equal(formatDuration(Number.POSITIVE_INFINITY), '0:00');
});

test('mapDbSongRow maps Supabase row to Song with dominantColor and fallback palette', () => {
  const mapped = mapDbSongRow(
    {
      id: 'song-1',
      title: 'Gece',
      artist: 'Duman',
      album: 'Darmaduman',
      track_number: 3,
      audio_url: 'audio/gece.mp3',
      cover_url: 'covers/gece.jpg',
      dominant_color: '#1E3A8A',
      lyrics: '[00:01.00]Merhaba',
      created_at: '2026-11-01T00:00:00Z',
    },
    0
  );

  assert.equal(mapped.id, 'song-1');
  assert.equal(mapped.title, 'Gece');
  assert.equal(mapped.artist, 'Duman');
  assert.equal(mapped.album, 'Darmaduman');
  assert.equal(mapped.trackNumber, 3);
  assert.equal(mapped.audioUrl, 'audio/gece.mp3');
  assert.equal(mapped.coverUrl, 'covers/gece.jpg');
  assert.equal(mapped.dominantColor, '#1E3A8A');
  assert.equal(mapped.lyrics, '[00:01.00]Merhaba');
  assert.ok(mapped.coverBg.startsWith('#'));
});
