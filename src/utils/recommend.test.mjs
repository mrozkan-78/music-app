import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDailyMix,
  buildRadioTracks,
  buildSmartShuffleOrder,
  enforceMaxConsecutiveArtist,
} from './recommend.ts';

const NOW = Date.parse('2026-11-29T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MIN = 60 * 1000;

function makeSong(id, artist, opts = {}) {
  return {
    id,
    title: opts.title ?? `Song ${id}`,
    artist,
    album: opts.album ?? null,
    trackNumber: opts.trackNumber ?? null,
    audioUrl: `songs/${id}.mp3`,
    coverUrl: null,
    createdAt: opts.createdAt ?? new Date(NOW - 60 * DAY).toISOString(),
    coverBg: '#111',
    coverAccent: '#222',
    icon: 'musical-notes',
  };
}

test('buildDailyMix is deterministic for same user/day/nonce and changes on refreshNonce', () => {
  const catalog = Array.from({ length: 30 }, (_, i) =>
    makeSong(`s${i + 1}`, `Artist ${(i % 8) + 1}`, {
      createdAt: new Date(NOW - (i % 10) * DAY).toISOString(),
    })
  );

  const run1 = buildDailyMix({
    songs: catalog,
    history: [],
    favoriteIds: [],
    userId: 'user-a',
    dateKey: '2026-11-29',
    refreshNonce: 0,
    limit: 24,
    nowMs: NOW,
  });
  const run2 = buildDailyMix({
    songs: catalog,
    history: [],
    favoriteIds: [],
    userId: 'user-a',
    dateKey: '2026-11-29',
    refreshNonce: 0,
    limit: 24,
    nowMs: NOW,
  });
  const refreshed = buildDailyMix({
    songs: catalog,
    history: [],
    favoriteIds: [],
    userId: 'user-a',
    dateKey: '2026-11-29',
    refreshNonce: 1,
    limit: 24,
    nowMs: NOW,
  });

  assert.equal(run1.length, 24);
  assert.deepEqual(
    run1.map((s) => s.id),
    run2.map((s) => s.id)
  );
  assert.notDeepEqual(
    run1.map((s) => s.id),
    refreshed.map((s) => s.id)
  );
});

test('artist & album 30d affinity boosts unplayed tracks and 24h fatigue pushes overplayed down', () => {
  const catalog = [
    makeSong('a-overplayed', 'FavBand', { album: 'Gold' }),
    makeSong('a-unplayed', 'FavBand', { album: 'Gold' }),
    makeSong('other-1', 'Other1'),
    makeSong('other-2', 'Other2'),
    makeSong('other-3', 'Other3'),
  ];

  // Played 'a-overplayed' 5 times in last 24h (so FavBand + Gold have strong 30d affinity,
  // while 'a-overplayed' itself suffers heavy 24h fatigue)
  const history = [
    { songId: 'a-overplayed', playedAt: new Date(NOW - 2 * HOUR).toISOString() },
    { songId: 'a-overplayed', playedAt: new Date(NOW - 4 * HOUR).toISOString() },
    { songId: 'a-overplayed', playedAt: new Date(NOW - 6 * HOUR).toISOString() },
    { songId: 'a-overplayed', playedAt: new Date(NOW - 8 * HOUR).toISOString() },
    { songId: 'a-overplayed', playedAt: new Date(NOW - 10 * HOUR).toISOString() },
  ];

  const mix = buildDailyMix({
    songs: catalog,
    history,
    favoriteIds: [],
    userId: 'u1',
    dateKey: '2026-11-29',
    limit: 5,
    nowMs: NOW,
  });

  const ids = mix.map((s) => s.id);
  assert.equal(ids[0], 'a-unplayed');
  assert.ok(
    ids.indexOf('a-unplayed') < ids.indexOf('a-overplayed'),
    'unplayed track from same artist/album should outrank 24h overplayed track'
  );
  assert.equal(
    ids[ids.length - 1],
    'a-overplayed',
    'heavily played 24h track should be pushed to the bottom'
  );
});

test('favorites artist affinity and 30-minute session co-listening boost matching songs', () => {
  const catalog = [
    makeSong('fav-song', 'StarArtist'),
    makeSong('fav-artist-discovery', 'StarArtist'),
    makeSong('session-anchor', 'AnchorArtist'),
    makeSong('co-listened', 'CoArtist'),
    makeSong('unrelated-1', 'Rand1'),
    makeSong('unrelated-2', 'Rand2'),
  ];

  // session-anchor and co-listened played 10 minutes apart (same session) 5 days ago
  const history = [
    {
      songId: 'session-anchor',
      playedAt: new Date(NOW - 5 * DAY).toISOString(),
    },
    {
      songId: 'co-listened',
      playedAt: new Date(NOW - 5 * DAY + 10 * MIN).toISOString(),
    },
    {
      songId: 'session-anchor',
      playedAt: new Date(NOW - 3 * DAY).toISOString(),
    },
    {
      songId: 'co-listened',
      playedAt: new Date(NOW - 3 * DAY + 12 * MIN).toISOString(),
    },
  ];

  const mix = buildDailyMix({
    songs: catalog,
    history,
    favoriteIds: ['fav-song'],
    userId: 'u2',
    dateKey: '2026-11-29',
    limit: 6,
    nowMs: NOW,
  });

  const topThree = new Set(mix.slice(0, 3).map((s) => s.id));
  assert.ok(topThree.has('fav-artist-discovery'));
  assert.ok(topThree.has('co-listened'));
});

test('enforceMaxConsecutiveArtist limits same artist to at most 2 consecutive tracks', () => {
  const list = [
    makeSong('1', 'Alpha'),
    makeSong('2', 'Alpha'),
    makeSong('3', 'Alpha'),
    makeSong('4', 'Alpha'),
    makeSong('5', 'Beta'),
    makeSong('6', 'Gamma'),
  ];

  const diversified = enforceMaxConsecutiveArtist(list, 2);
  let streak = 1;
  for (let i = 1; i < diversified.length; i++) {
    if (diversified[i].artist === diversified[i - 1].artist) {
      streak += 1;
      assert.ok(streak <= 2, `Artist streak exceeded 2 at index ${i}`);
    } else {
      streak = 1;
    }
  }
});

test('buildRadioTracks prefers seed artist/album and never repeats excludeIds', () => {
  const seedSong = makeSong('seed', 'Nova', { album: 'Orbit' });
  const catalog = [
    seedSong,
    makeSong('nova-album', 'Nova', { album: 'Orbit' }),
    makeSong('nova-other', 'Nova', { album: 'Other' }),
    makeSong('other-1', 'Echo'),
    makeSong('other-2', 'Pulse'),
    makeSong('other-3', 'Drift'),
  ];

  const batch1 = buildRadioTracks({
    seed: { type: 'song', song: seedSong },
    songs: catalog,
    history: [],
    favoriteIds: [],
    excludeIds: ['seed'],
    count: 3,
    seedKey: 'test-radio',
    nowMs: NOW,
  });

  assert.equal(batch1.length, 3);
  assert.ok(!batch1.some((s) => s.id === 'seed'));
  assert.equal(batch1[0].id, 'nova-album');

  const seen = new Set(['seed', ...batch1.map((s) => s.id)]);
  const batch2 = buildRadioTracks({
    seed: { type: 'song', song: seedSong },
    songs: catalog,
    history: [],
    favoriteIds: [],
    excludeIds: seen,
    count: 5,
    seedKey: 'test-radio',
    nowMs: NOW,
  });

  assert.equal(batch2.length, 2);
  for (const s of batch2) {
    assert.ok(!seen.has(s.id), 'Radio batch2 must not repeat any previously seen ID');
  }
});

test('buildSmartShuffleOrder inserts 1 recommended non-playlist track after every 4 playlist songs', () => {
  const playlistSongs = Array.from({ length: 9 }, (_, i) =>
    makeSong(`p${i + 1}`, `PlaylistArtist ${(i % 3) + 1}`)
  );
  const extraCatalog = [
    makeSong('rec1', 'PlaylistArtist 1'),
    makeSong('rec2', 'PlaylistArtist 2'),
    makeSong('rec3', 'OtherArtist'),
  ];
  const catalog = [...playlistSongs, ...extraCatalog];

  const { orderedIds, recommendedIds } = buildSmartShuffleOrder({
    playlistSongs,
    catalog,
    history: [],
    favoriteIds: [],
    interval: 4,
    seedKey: 'pl-smart',
    nowMs: NOW,
  });

  // 9 playlist songs -> floor(9 / 4) = 2 recommendations inserted at indices 4 and 9
  assert.equal(recommendedIds.length, 2);
  assert.equal(orderedIds.length, 11);
  assert.equal(orderedIds[4], recommendedIds[0]);
  assert.equal(orderedIds[9], recommendedIds[1]);

  const playlistIdSet = new Set(playlistSongs.map((s) => s.id));
  for (const recId of recommendedIds) {
    assert.ok(!playlistIdSet.has(recId), 'Recommended track must not be in playlist');
  }
});
