import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ARTIST_BIO_LENGTH,
  buildAdminArtistList,
  filterArtistSuggestions,
  normalizeArtistKey,
  validateArtistBio,
} from './artists.ts';
import { normalizeTurkish } from './searchPure.ts';

describe('artist admin helpers', () => {
  it('normalizeArtistKey matches searchPure.normalizeTurkish', () => {
    const samples = ['Sıla', 'Sila', 'ÇAĞRI Öztürk', 'İstanbul   Grubu'];
    for (const s of samples) {
      assert.equal(normalizeArtistKey(s), normalizeTurkish(s));
    }
  });

  it('validateArtistBio enforces 300-character limit', () => {
    assert.equal(validateArtistBio('').valid, true);
    assert.equal(validateArtistBio('a'.repeat(MAX_ARTIST_BIO_LENGTH)).valid, true);
    assert.equal(
      validateArtistBio('a'.repeat(MAX_ARTIST_BIO_LENGTH + 1)).valid,
      false
    );
  });

  it('buildAdminArtistList merges songs & db artists, flags missing info and possible duplicates', () => {
    const songs = [
      { artist: 'Sıla' },
      { artist: 'Sıla' },
      { artist: 'Sila' },
      { artist: 'Tarkan' },
    ];
    const dbArtists = [
      {
        id: 'a1',
        name: 'Sıla',
        image_url: 'artists/sila.jpg',
        bio: 'Pop sanatçısı',
        dominant_color: '#3B82F6',
      },
      {
        id: 'a2',
        name: 'Duman',
        image_url: null,
        bio: null,
        dominant_color: null,
      },
    ];

    const list = buildAdminArtistList(songs, dbArtists);
    assert.equal(list.length, 4);

    const silaTr = list.find((a) => a.name === 'Sıla');
    const silaAscii = list.find((a) => a.name === 'Sila');
    const tarkan = list.find((a) => a.name === 'Tarkan');
    const duman = list.find((a) => a.name === 'Duman');

    assert.ok(silaTr && silaAscii && tarkan && duman);
    assert.equal(silaTr.songCount, 2);
    assert.equal(silaTr.isMissingInfo, false);
    assert.equal(silaTr.isPossibleDuplicate, true);
    assert.deepEqual(silaTr.duplicatePeers, ['Sila']);

    assert.equal(silaAscii.songCount, 1);
    assert.equal(silaAscii.hasProfileRow, false);
    assert.equal(silaAscii.isMissingInfo, true);
    assert.equal(silaAscii.isPossibleDuplicate, true);
    assert.deepEqual(silaAscii.duplicatePeers, ['Sıla']);

    assert.equal(tarkan.isPossibleDuplicate, false);
    assert.equal(tarkan.isMissingInfo, true);

    assert.equal(duman.songCount, 0);
    assert.equal(duman.hasProfileRow, true);
    assert.equal(duman.isMissingInfo, true);
  });

  it('filterArtistSuggestions matches Turkish-insensitively and hides exact match', () => {
    const names = ['Sıla', 'Sezen Aksu', 'Çağrı', 'Mabel Matiz'];
    assert.deepEqual(filterArtistSuggestions('sila', names), ['Sıla']);
    assert.deepEqual(filterArtistSuggestions('cag', names), ['Çağrı']);
    assert.deepEqual(filterArtistSuggestions('Sıla', names), []);
    assert.deepEqual(filterArtistSuggestions('   ', names), []);
  });
});
