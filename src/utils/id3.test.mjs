import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_AUDIO_FILE_BYTES,
  findDuplicateSong,
  isAllowedAudioFile,
  parseFilenameFallback,
  parseId3,
  parseId3v1,
  parseId3v2HeaderSize,
  removeUnsynchronisation,
} from './id3.ts';

function concatBytes(...chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function ascii(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function utf8(str) {
  return new TextEncoder().encode(str);
}

function utf16LE(str, withBom = true) {
  const out = new Uint8Array((withBom ? 2 : 0) + str.length * 2);
  let o = 0;
  if (withBom) {
    out[o++] = 0xff;
    out[o++] = 0xfe;
  }
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    out[o++] = c & 0xff;
    out[o++] = (c >> 8) & 0xff;
  }
  return out;
}

function utf16BE(str, withBom = true) {
  const out = new Uint8Array((withBom ? 2 : 0) + str.length * 2);
  let o = 0;
  if (withBom) {
    out[o++] = 0xfe;
    out[o++] = 0xff;
  }
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    out[o++] = (c >> 8) & 0xff;
    out[o++] = c & 0xff;
  }
  return out;
}

function syncsafe32(n) {
  return new Uint8Array([
    (n >> 21) & 0x7f,
    (n >> 14) & 0x7f,
    (n >> 7) & 0x7f,
    n & 0x7f,
  ]);
}

function uint32BE(n) {
  return new Uint8Array([
    (n >>> 24) & 0xff,
    (n >>> 16) & 0xff,
    (n >>> 8) & 0xff,
    n & 0xff,
  ]);
}

function uint24BE(n) {
  return new Uint8Array([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
}

function applyUnsync(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff) {
      out.push(0x00);
    }
  }
  return new Uint8Array(out);
}

function buildV23Frame(id, payload) {
  return concatBytes(ascii(id), uint32BE(payload.length), new Uint8Array([0, 0]), payload);
}

function buildV24Frame(id, payload, flags1 = 0) {
  return concatBytes(
    ascii(id),
    syncsafe32(payload.length),
    new Uint8Array([0, flags1]),
    payload
  );
}

function buildV22Frame(id, payload) {
  return concatBytes(ascii(id), uint24BE(payload.length), payload);
}

function buildId3v2Tag(major, body, flags = 0) {
  return concatBytes(
    ascii('ID3'),
    new Uint8Array([major, 0, flags]),
    syncsafe32(body.length),
    body
  );
}

describe('parseId3v2HeaderSize & removeUnsynchronisation', () => {
  it('parses valid syncsafe tag sizes and rejects invalid headers', () => {
    const header = concatBytes(ascii('ID3'), new Uint8Array([3, 0, 0]), syncsafe32(1024));
    assert.equal(parseId3v2HeaderSize(header), 1034);

    assert.equal(parseId3v2HeaderSize(ascii('NOPE123456')), null);
    assert.equal(
      parseId3v2HeaderSize(concatBytes(ascii('ID3'), new Uint8Array([5, 0, 0, 0, 0, 0, 10]))),
      null
    );
    // Invalid syncsafe byte (>= 0x80)
    assert.equal(
      parseId3v2HeaderSize(concatBytes(ascii('ID3'), new Uint8Array([4, 0, 0, 0x80, 0, 0, 10]))),
      null
    );
  });

  it('reverses 0xFF 0x00 unsynchronisation sequences', () => {
    const raw = new Uint8Array([0xff, 0x00, 0xd8, 0x12, 0xff, 0x00, 0x00, 0x34]);
    const decoded = removeUnsynchronisation(raw);
    assert.deepEqual(Array.from(decoded), [0xff, 0xd8, 0x12, 0xff, 0x00, 0x34]);
  });
});

describe('parseId3 - ID3v2.3', () => {
  it('reads UTF-16 LE/BE/BOM-less Turkish text, TRCK 3/12, TYER, USLT, and prefers Front Cover APIC', () => {
    const fakeBackImg = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02]);
    const fakeFrontImg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x09, 0x08]);

    const tit2 = buildV23Frame(
      'TIT2',
      concatBytes(new Uint8Array([1]), utf16LE('Şehir Işıkları', true))
    );
    const tpe1 = buildV23Frame(
      'TPE1',
      concatBytes(new Uint8Array([1]), utf16BE('Çağrı Öztürk', true))
    );
    const talb = buildV23Frame(
      'TALB',
      concatBytes(new Uint8Array([1]), utf16LE('Gümüş Gece', false)) // BOM-less UTF-16
    );
    const trck = buildV23Frame(
      'TRCK',
      concatBytes(new Uint8Array([0]), ascii('3/12'))
    );
    const tyer = buildV23Frame(
      'TYER',
      concatBytes(new Uint8Array([0]), ascii('2024'))
    );
    const uslt = buildV23Frame(
      'USLT',
      concatBytes(
        new Uint8Array([1]),
        ascii('tur'),
        new Uint8Array([0x00, 0x00]), // empty descriptor
        utf16LE('Birinci satır\r\nİkinci satır', true)
      )
    );
    // Back cover (type 4) first, then Front cover (type 3)
    const apicBack = buildV23Frame(
      'APIC',
      concatBytes(
        new Uint8Array([0]),
        ascii('image/png'),
        new Uint8Array([0, 4, 0]),
        fakeBackImg
      )
    );
    const apicFront = buildV23Frame(
      'APIC',
      concatBytes(
        new Uint8Array([0]),
        ascii('image/jpg'),
        new Uint8Array([0, 3, 0]),
        fakeFrontImg
      )
    );

    const tag = buildId3v2Tag(
      3,
      concatBytes(tit2, tpe1, talb, trck, tyer, uslt, apicBack, apicFront)
    );
    const parsed = parseId3(tag);

    assert.equal(parsed.version, '2.3');
    assert.equal(parsed.title, 'Şehir Işıkları');
    assert.equal(parsed.artist, 'Çağrı Öztürk');
    assert.equal(parsed.album, 'Gümüş Gece');
    assert.equal(parsed.trackNumber, 3);
    assert.equal(parsed.year, 2024);
    assert.equal(parsed.plainLyrics, 'Birinci satır\nİkinci satır');
    assert.equal(parsed.lyrics, 'Birinci satır\nİkinci satır');
    assert.ok(parsed.cover);
    assert.equal(parsed.cover.pictureType, 3);
    assert.equal(parsed.cover.mimeType, 'image/jpeg');
    assert.deepEqual(Array.from(parsed.cover.data), Array.from(fakeFrontImg));
  });
});

describe('parseId3 - ID3v2.4 (UTF-8, SYLT->LRC, extended header, unsync)', () => {
  it('decodes syncsafe frames, multi-artist TPE1, TDRC, SYLT LRC priority, extended header and unsync', () => {
    // Extended header (v2.4): 6 bytes total (syncsafe size=6, 1 flag byte count, 0 flags)
    const extHeader = concatBytes(syncsafe32(6), new Uint8Array([1, 0]));

    const tit2 = buildV24Frame(
      'TIT2',
      concatBytes(new Uint8Array([3]), utf8('İstanbul Yağmuru'))
    );
    const tpe1 = buildV24Frame(
      'TPE1',
      concatBytes(new Uint8Array([3]), utf8('Deniz Kaya'), new Uint8Array([0]), utf8('Ece Şen'))
    );
    const tdrc = buildV24Frame(
      'TDRC',
      concatBytes(new Uint8Array([3]), utf8('2025-11-29'))
    );
    const uslt = buildV24Frame(
      'USLT',
      concatBytes(new Uint8Array([3]), ascii('tur'), new Uint8Array([0]), utf8('Düz söz'))
    );
    // SYLT with millisecond timestamps (format = 2), contentType = 1 (lyrics)
    const syltPayload = concatBytes(
      new Uint8Array([3]),
      ascii('tur'),
      new Uint8Array([2, 1, 0]),
      utf8('İlk dize'),
      new Uint8Array([0]),
      uint32BE(12500),
      utf8('İkinci dize'),
      new Uint8Array([0]),
      uint32BE(65340)
    );
    const sylt = buildV24Frame('SYLT', syltPayload);

    // APIC with unsynchronised JPEG bytes (frame-level unsync flag 0x02)
    const rawJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x42]);
    const apicRaw = concatBytes(
      new Uint8Array([3]),
      ascii('image/jpeg'),
      new Uint8Array([0, 3, 0]),
      rawJpeg
    );
    const apic = buildV24Frame('APIC', applyUnsync(apicRaw), 0x02);

    const body = concatBytes(extHeader, tit2, tpe1, tdrc, uslt, sylt, apic);
    const tag = buildId3v2Tag(4, body, 0x40); // extended header flag
    const parsed = parseId3(tag);

    assert.equal(parsed.version, '2.4');
    assert.equal(parsed.title, 'İstanbul Yağmuru');
    assert.equal(parsed.artist, 'Deniz Kaya, Ece Şen');
    assert.equal(parsed.year, 2025);
    assert.equal(parsed.plainLyrics, 'Düz söz');
    assert.equal(parsed.syncedLyrics, '[00:12.50]İlk dize\n[01:05.34]İkinci dize');
    assert.equal(parsed.lyrics, '[00:12.50]İlk dize\n[01:05.34]İkinci dize');
    assert.ok(parsed.cover);
    assert.deepEqual(Array.from(parsed.cover.data), Array.from(rawJpeg));
  });
});

describe('parseId3 - ID3v2.2 & ID3v1.1 fallback', () => {
  it('reads 3-char ID3v2.2 frames including PIC', () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const body = concatBytes(
      buildV22Frame('TT2', concatBytes(new Uint8Array([0]), ascii('Retro Parca'))),
      buildV22Frame('TP1', concatBytes(new Uint8Array([0]), ascii('Klasik Grup'))),
      buildV22Frame('TAL', concatBytes(new Uint8Array([0]), ascii('Eski Album'))),
      buildV22Frame('TRK', concatBytes(new Uint8Array([0]), ascii('7/10'))),
      buildV22Frame('TYE', concatBytes(new Uint8Array([0]), ascii('1998'))),
      buildV22Frame(
        'PIC',
        concatBytes(new Uint8Array([0]), ascii('PNG'), new Uint8Array([3, 0]), pngBytes)
      )
    );
    const tag = buildId3v2Tag(2, body);
    const parsed = parseId3(tag);

    assert.equal(parsed.version, '2.2');
    assert.equal(parsed.title, 'Retro Parca');
    assert.equal(parsed.artist, 'Klasik Grup');
    assert.equal(parsed.album, 'Eski Album');
    assert.equal(parsed.trackNumber, 7);
    assert.equal(parsed.year, 1998);
    assert.equal(parsed.cover?.mimeType, 'image/png');
  });

  it('falls back to ID3v1.1 when ID3v2 is absent', () => {
    const tail = new Uint8Array(128);
    tail.set(ascii('TAG'), 0);
    tail.set(ascii('Gece Yolu'), 3);
    tail.set(ascii('Yolcu'), 33);
    tail.set(ascii('Ilk Album'), 63);
    tail.set(ascii('2001'), 93);
    tail[125] = 0x00;
    tail[126] = 5; // track 5

    const v1 = parseId3v1(tail);
    assert.equal(v1.version, '1.1');
    assert.equal(v1.title, 'Gece Yolu');
    assert.equal(v1.artist, 'Yolcu');
    assert.equal(v1.album, 'Ilk Album');
    assert.equal(v1.year, 2001);
    assert.equal(v1.trackNumber, 5);

    const parsed = parseId3(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), tail);
    assert.equal(parsed.version, '1.1');
    assert.equal(parsed.title, 'Gece Yolu');
    assert.equal(parsed.trackNumber, 5);
  });
});

describe('parseId3 - fault tolerance', () => {
  it('returns partial metadata without throwing on truncated/corrupted frames', () => {
    const goodTitle = buildV23Frame(
      'TIT2',
      concatBytes(new Uint8Array([3]), utf8('Sağlam Başlık'))
    );
    // Truncated APIC declaring 5000 bytes but only providing 4
    const brokenApic = concatBytes(
      ascii('APIC'),
      uint32BE(5000),
      new Uint8Array([0, 0, 0, 0x69, 0x6d, 0x67])
    );
    const body = concatBytes(goodTitle, brokenApic);
    const tag = buildId3v2Tag(3, body);
    const parsed = parseId3(tag);

    assert.equal(parsed.title, 'Sağlam Başlık');
    assert.equal(parsed.cover, null);
  });
});

describe('filename fallback, duplicate check, and audio validation', () => {
  it('parses <Artist> - <Title> and optional track prefix from filename', () => {
    assert.deepEqual(parseFilenameFallback('03 - Örnek Sanatçı - Şarkı Adı.mp3'), {
      artist: 'Örnek Sanatçı',
      title: 'Şarkı Adı',
      trackNumber: 3,
    });
    assert.deepEqual(parseFilenameFallback('Tek_Baslik.mp3'), {
      artist: null,
      title: 'Tek Baslik',
      trackNumber: null,
    });
  });

  it('detects duplicates case-insensitively with Turkish characters', () => {
    const catalog = [{ id: '1', title: 'İstanbul Işıkları', artist: 'Çağrı' }];
    assert.ok(findDuplicateSong('istanbul ışıkları', 'ÇAĞRI', catalog));
    assert.equal(findDuplicateSong('istanbul ışıkları', 'ÇAĞRI', catalog, '1'), null);
    assert.equal(findDuplicateSong('Farklı', 'Çağrı', catalog), null);
  });

  it('enforces 50 MB size limit and audio-only types', () => {
    assert.equal(isAllowedAudioFile('song.mp3', 'audio/mpeg', 1024).ok, true);
    assert.equal(
      isAllowedAudioFile('song.flac', 'application/octet-stream', MAX_AUDIO_FILE_BYTES).ok,
      true
    );

    const tooBig = isAllowedAudioFile('big.mp3', 'audio/mpeg', MAX_AUDIO_FILE_BYTES + 1);
    assert.equal(tooBig.ok, false);

    const notAudio = isAllowedAudioFile('doc.pdf', 'application/pdf', 1000);
    assert.equal(notAudio.ok, false);

    const image = isAllowedAudioFile('cover.png', 'image/png', 1000);
    assert.equal(image.ok, false);
  });
});
