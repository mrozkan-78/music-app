import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXPIRY_SAFETY_BUFFER_MS,
  isLocalFileUri,
  isSignedEntryFresh,
  toBucketPath,
  toSongsBucketPath,
} from './signedMediaPure.ts';

test('isLocalFileUri recognizes local and data URIs only', () => {
  assert.equal(isLocalFileUri('file:///var/mobile/song.mp3'), true);
  assert.equal(isLocalFileUri('content://media/123'), true);
  assert.equal(isLocalFileUri('data:image/png;base64,AAA'), true);
  assert.equal(isLocalFileUri('https://cdn.example.com/a.mp3'), false);
  assert.equal(isLocalFileUri('audio/track.mp3'), false);
});

test('toBucketPath distinguishes bucket paths, legacy Supabase URLs, external URLs, and local URIs', () => {
  assert.equal(toSongsBucketPath('audio/track.mp3'), 'audio/track.mp3');
  assert.equal(toSongsBucketPath('/covers/a.jpg'), 'covers/a.jpg');
  assert.equal(
    toSongsBucketPath(
      'https://proj.supabase.co/storage/v1/object/public/songs/audio/my%20song.mp3'
    ),
    'audio/my song.mp3'
  );
  assert.equal(
    toSongsBucketPath(
      'https://proj.supabase.co/storage/v1/object/sign/songs/covers/x.jpg?token=secret'
    ),
    'covers/x.jpg'
  );
  assert.equal(
    toBucketPath(
      'https://proj.supabase.co/storage/v1/object/sign/avatars/uid1/123.jpg?token=abc',
      'avatars'
    ),
    'uid1/123.jpg'
  );
  // External URLs and local files must return null (not signed)
  assert.equal(toSongsBucketPath('https://cdn.other.com/file.mp3'), null);
  assert.equal(toSongsBucketPath('file:///local/song.mp3'), null);
});

test('isSignedEntryFresh respects expiry safety buffer', () => {
  const now = 1_000_000;
  assert.equal(
    isSignedEntryFresh(
      { signedUrl: 'https://s', expiresAtMs: now + EXPIRY_SAFETY_BUFFER_MS + 1000 },
      now
    ),
    true
  );
  assert.equal(
    isSignedEntryFresh(
      { signedUrl: 'https://s', expiresAtMs: now + EXPIRY_SAFETY_BUFFER_MS },
      now
    ),
    false
  );
  assert.equal(isSignedEntryFresh(null, now), false);
});
