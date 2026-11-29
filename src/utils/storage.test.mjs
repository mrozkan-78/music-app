import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUniqueStoragePath,
  extractSongsBucketPath,
  sanitizeStorageFilename,
} from './storage.ts';

test('sanitizeStorageFilename transliterates Turkish chars, cleans spaces, and blocks path traversal', () => {
  assert.equal(
    sanitizeStorageFilename('Şarkı Adı (Çok Güzel).MP3', 'mp3'),
    'sarki-adi-cok-guzel.mp3'
  );
  assert.equal(
    sanitizeStorageFilename('  İSTANBUL  Geceleri  .PNG ', 'jpg'),
    'istanbul-geceleri.png'
  );

  // Path traversal attempts must never retain ../ or directory separators
  const traversal1 = sanitizeStorageFilename('../../etc/passwd', 'mp3');
  assert.equal(traversal1.includes('..'), false);
  assert.equal(traversal1.includes('/'), false);
  assert.equal(traversal1.includes('\\'), false);
  assert.equal(traversal1, 'passwd.mp3');

  const traversal2 = sanitizeStorageFilename('..\\..\\secret\\song.wav', 'mp3');
  assert.equal(traversal2.includes('..'), false);
  assert.equal(traversal2.includes('\\'), false);
  assert.equal(traversal2, 'song.wav');

  const dotsOnly = sanitizeStorageFilename('....', 'jpg');
  assert.equal(dotsOnly, 'dosya.jpg');
});

test('buildUniqueStoragePath and extractSongsBucketPath produce valid safe paths', () => {
  const path = buildUniqueStoragePath('audio', '../Şarkı 1.mp3', 'mp3');
  assert.match(path, /^audio\/\d+_[0-9a-f]{8}_sarki-1\.mp3$/);
  assert.equal(extractSongsBucketPath(path), path);
  assert.equal(extractSongsBucketPath('https://cdn.example.com/a.mp3'), null);
});
