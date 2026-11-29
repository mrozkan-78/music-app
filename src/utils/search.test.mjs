import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addRecentQueryToList,
  addRecentSongToList,
  groupArtistsFromSongs,
  MAX_RECENT_ITEMS,
  normalizeTurkish,
  pickBestResult,
  removeRecentFromList,
} from './searchPure.ts';

function makeSong(id, title, artist, coverUrl = null) {
  return {
    id,
    title,
    artist,
    album: null,
    trackNumber: null,
    audioUrl: `audio/${id}.mp3`,
    coverUrl,
    coverBg: '#111',
    coverAccent: '#222',
    icon: 'musical-notes',
  };
}

test('normalizeTurkish folds Turkish characters, diacritics, case, and whitespace', () => {
  assert.equal(normalizeTurkish('  Şarkı  IŞIK  İSTANBUL  '), 'sarki isik istanbul');
  assert.equal(normalizeTurkish('Güneşli Öğle Çağı'), 'gunesli ogle cagi');
  assert.equal(normalizeTurkish(''), '');
});

test('groupArtistsFromSongs groups case/Turkish-insensitively and preserves cover', () => {
  const songs = [
    makeSong('1', 'A', 'Şebnem Ferah', null),
    makeSong('2', 'B', 'sebnem ferah', 'covers/sf.jpg'),
    makeSong('3', 'C', 'Barış Manço', 'covers/bm.jpg'),
  ];
  const groups = groupArtistsFromSongs(songs);
  assert.equal(groups.length, 2);
  const sf = groups.find((g) => g.key === 'sebnem ferah');
  assert.ok(sf);
  assert.equal(sf.songCount, 2);
  assert.equal(sf.coverUrl, 'covers/sf.jpg');
});

test('pickBestResult prioritizes exact song match, then artist, then playlist', () => {
  const s1 = makeSong('s1', 'Güneş', 'Mor ve Ötesi');
  const artists = groupArtistsFromSongs([s1]);
  const playlists = [
    {
      id: 'p1',
      userId: 'u1',
      name: 'Güneşli Sabahlar',
      description: 'Enerjik liste',
      isPublic: false,
      inviteCode: null,
      isOwner: true,
      isCollaborative: false,
      collaboratorCount: 0,
      createdAt: '2026-01-01T00:00:00Z',
      pinnedAt: null,
      lastPlayedAt: null,
      songCount: 1,
      previewCovers: [],
      coverBg: '#111',
      coverAccent: '#222',
    },
  ];

  const exactSong = pickBestResult('gunes', [s1], artists, playlists);
  assert.equal(exactSong?.kind, 'song');

  const exactArtist = pickBestResult('mor ve otesi', [], artists, playlists);
  assert.equal(exactArtist?.kind, 'artist');

  const playlistMatch = pickBestResult('enerjik', [], [], playlists);
  assert.equal(playlistMatch?.kind, 'playlist');

  assert.equal(pickBestResult('   ', [s1], artists, playlists), null);
});

test('recent search list deduplicates and enforces MAX_RECENT_ITEMS limit', () => {
  let list = [];
  for (let i = 1; i <= 14; i++) {
    list = addRecentQueryToList(list, `Sorgu ${i}`, i * 1000);
  }
  assert.equal(list.length, MAX_RECENT_ITEMS);
  assert.equal(list[0].type, 'query');
  assert.equal(list[0].query, 'Sorgu 14');

  // Re-adding an existing query moves it to the top without duplicating
  list = addRecentQueryToList(list, '  sorgu 10 ', 99999);
  assert.equal(list.length, MAX_RECENT_ITEMS);
  assert.equal(list[0].id, 'query:sorgu 10');

  const song = makeSong('s9', 'Yıldız', 'Sanatçı');
  list = addRecentSongToList(list, song, 100000);
  assert.equal(list.length, MAX_RECENT_ITEMS);
  assert.equal(list[0].id, 'song:s9');

  list = removeRecentFromList(list, 'song:s9');
  assert.equal(list.some((item) => item.id === 'song:s9'), false);
});
