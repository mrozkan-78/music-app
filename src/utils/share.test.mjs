import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPlaylistInviteSharePayload,
  buildPlaylistSharePayload,
  buildSongSharePayload,
} from './sharePure.ts';

test('share payloads generate music:// deep links and never contain signed URLs or tokens', () => {
  const songPayload = buildSongSharePayload({
    id: 'abc-123',
    title: 'Kış Güneşi',
    artist: 'Tarkan',
  });
  assert.equal(songPayload.url, 'music://song/abc-123');
  assert.ok(songPayload.message.includes('music://song/abc-123'));
  assert.equal(songPayload.message.includes('token='), false);
  assert.equal(songPayload.message.includes('/storage/v1/object/sign'), false);

  const plPayload = buildPlaylistSharePayload({ id: 'pl-9', name: 'Yol' });
  assert.equal(plPayload.url, 'music://playlist/pl-9');
  assert.ok(plPayload.message.includes('music://playlist/pl-9'));

  const invitePayload = buildPlaylistInviteSharePayload('Ortak Liste', 'INVITE42');
  assert.equal(invitePayload.url, 'music://join/INVITE42');
  assert.ok(invitePayload.message.includes('music://join/INVITE42'));
});
