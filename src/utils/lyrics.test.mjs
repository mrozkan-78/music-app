import test from 'node:test';
import assert from 'node:assert/strict';
import { findActiveLyricIndex, parseLyrics } from './lyrics.ts';

test('parseLyrics returns empty for null, undefined, or whitespace', () => {
  assert.deepEqual(parseLyrics(null), { mode: 'empty' });
  assert.deepEqual(parseLyrics(undefined), { mode: 'empty' });
  assert.deepEqual(parseLyrics('   \n\t\r\n  '), { mode: 'empty' });
});

test('parseLyrics parses standard LRC timestamps and metadata tags', () => {
  const sample = [
    '[ti:Gece Yarisi]',
    '[ar:Deneme Sanatci]',
    '[al:Ilk Album]',
    '[by:BtLab]',
    '[00:05.00] Ilk satir',
    '[00:10.50] Ikinci satir',
    '[01:02.250] Ucuncu satir',
    '[01:15] Saniye bazli satir',
  ].join('\n');

  const parsed = parseLyrics(sample);
  assert.equal(parsed.mode, 'synced');
  assert.deepEqual(parsed.metadata, {
    title: 'Gece Yarisi',
    artist: 'Deneme Sanatci',
    album: 'Ilk Album',
    by: 'BtLab',
  });
  assert.deepEqual(parsed.lines, [
    { timeSec: 5, text: 'Ilk satir' },
    { timeSec: 10.5, text: 'Ikinci satir' },
    { timeSec: 62.25, text: 'Ucuncu satir' },
    { timeSec: 75, text: 'Saniye bazli satir' },
  ]);
});

test('parseLyrics expands multiple timestamps on one line and sorts chronologically', () => {
  const sample = [
    '[00:20.00][01:05.50] Nakarat satiri',
    '[00:10.00] Giris satiri',
    '[00:35.00]',
  ].join('\n');

  const parsed = parseLyrics(sample);
  assert.equal(parsed.mode, 'synced');
  assert.deepEqual(parsed.lines, [
    { timeSec: 10, text: 'Giris satiri' },
    { timeSec: 20, text: 'Nakarat satiri' },
    { timeSec: 35, text: '' },
    { timeSec: 65.5, text: 'Nakarat satiri' },
  ]);
});

test('parseLyrics applies [offset:] metadata tag and clamps at 0', () => {
  const sample = [
    '[offset:+500]',
    '[00:00.20] Cok erken',
    '[00:05.00] Normal satir',
  ].join('\n');

  const parsed = parseLyrics(sample);
  assert.equal(parsed.mode, 'synced');
  assert.equal(parsed.metadata.offsetMs, 500);
  assert.deepEqual(parsed.lines, [
    { timeSec: 0, text: 'Cok erken' },
    { timeSec: 4.5, text: 'Normal satir' },
  ]);
});

test('parseLyrics falls back to plain text when no timestamps exist', () => {
  const sample = [
    '',
    '[ar:Sanatci]',
    'Birinci kita birinci satir',
    'Birinci kita ikinci satir',
    '',
    'Ikinci kita birinci satir',
    '',
  ].join('\n');

  const parsed = parseLyrics(sample);
  assert.deepEqual(parsed, {
    mode: 'plain',
    lines: [
      'Birinci kita birinci satir',
      'Birinci kita ikinci satir',
      '',
      'Ikinci kita birinci satir',
    ],
  });
});

test('findActiveLyricIndex finds active line via binary search', () => {
  const lines = [
    { timeSec: 5, text: 'A' },
    { timeSec: 10, text: 'B' },
    { timeSec: 10, text: 'B2' },
    { timeSec: 20, text: 'C' },
  ];

  assert.equal(findActiveLyricIndex([], 10), -1);
  assert.equal(findActiveLyricIndex(lines, 0), -1);
  assert.equal(findActiveLyricIndex(lines, 4.9), -1);
  assert.equal(findActiveLyricIndex(lines, 5.0), 0);
  assert.equal(findActiveLyricIndex(lines, 9.5), 0);
  assert.equal(findActiveLyricIndex(lines, 10.0), 2);
  assert.equal(findActiveLyricIndex(lines, 19.96), 3);
  assert.equal(findActiveLyricIndex(lines, 120), 3);
});
