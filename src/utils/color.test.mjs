import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import {
  buildGradientColors,
  buildMiniPlayerTint,
  decodeBase64ToBytes,
  decodePngRgba,
  DEFAULT_TEXT_LIGHT,
  extractDominantColorFromRgba,
  getAccessibleTextColor,
  getContrastRatio,
  isValidHexColor,
  normalizeDynamicColor,
  parseHex,
  rgbToHsl,
} from './color.ts';

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); // decoder skips CRC
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function buildTestPngRgba(width, height, fillRgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const off = y * (stride + 1) + 1 + x * 4;
      raw[off] = fillRgba[0];
      raw[off + 1] = fillRgba[1];
      raw[off + 2] = fillRgba[2];
      raw[off + 3] = fillRgba[3];
    }
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

test('getContrastRatio computes accurate WCAG 2.1 contrast', () => {
  assert.ok(Math.abs(getContrastRatio('#FFFFFF', '#000000') - 21) < 0.01);
  assert.equal(getContrastRatio('#123456', '#123456'), 1);
  assert.equal(getAccessibleTextColor('#0B0B0F'), DEFAULT_TEXT_LIGHT);
  assert.equal(getAccessibleTextColor('#FFFFFF'), '#0B0B0F');
});

test('normalizeDynamicColor pulls very dark and very bright colors into readable WCAG >= 4.5 range', () => {
  const samples = [
    '#000000',
    '#050505',
    '#FFFFFF',
    '#FFFF99',
    '#00FF00',
    '#FF3366',
    '#2563EB',
    '#EAB308',
  ];

  for (const hex of samples) {
    const normalized = normalizeDynamicColor(hex);
    assert.ok(isValidHexColor(normalized), `Expected valid hex for ${hex}`);
    const ratio = getContrastRatio(normalized, DEFAULT_TEXT_LIGHT);
    assert.ok(
      ratio >= 4.5,
      `Expected contrast >= 4.5 for ${hex} -> ${normalized}, got ${ratio.toFixed(2)}`
    );
  }

  // Very dark color should be lifted so it is visibly distinct from pure black
  const liftedDark = parseHex(normalizeDynamicColor('#020202'));
  assert.ok(liftedDark && rgbToHsl(liftedDark).l >= 0.14);
});

test('buildGradientColors and buildMiniPlayerTint return valid dark-theme colors', () => {
  const grad = buildGradientColors('#FF44AA');
  assert.equal(grad.length, 3);
  assert.ok(isValidHexColor(grad[0]));
  assert.ok(isValidHexColor(grad[1]));
  assert.equal(grad[2], '#0B0B0F');
  assert.ok(getContrastRatio(grad[0], DEFAULT_TEXT_LIGHT) >= 4.5);

  const tint = buildMiniPlayerTint('#2563EB');
  assert.ok(isValidHexColor(tint));
  assert.ok(getContrastRatio(tint, DEFAULT_TEXT_LIGHT) >= 4.5);

  // Light-mode gradient and mini-player tint maintain >= 4.5 contrast against dark text
  const lightGrad = buildGradientColors('#FF3366', '#F6F7F9', false);
  assert.equal(lightGrad.length, 3);
  assert.equal(lightGrad[2], '#F6F7F9');
  assert.ok(getContrastRatio(lightGrad[0], '#111217') >= 4.5);

  const lightTint = buildMiniPlayerTint('#2563EB', '#EDEFF3', false);
  assert.ok(isValidHexColor(lightTint));
  assert.ok(getContrastRatio(lightTint, '#111217') >= 4.5);
});

test('decodePngRgba + extractDominantColorFromRgba decodes real compressed PNG without extra packages', () => {
  const pngBuffer = buildTestPngRgba(4, 4, [220, 40, 80, 255]);
  const b64 = pngBuffer.toString('base64');
  const bytes = decodeBase64ToBytes(b64);
  const decoded = decodePngRgba(bytes);

  assert.ok(decoded, 'PNG should decode cleanly');
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 4);
  assert.equal(decoded.rgba[0], 220);
  assert.equal(decoded.rgba[1], 40);
  assert.equal(decoded.rgba[2], 80);

  const dominant = extractDominantColorFromRgba(decoded.rgba);
  assert.ok(dominant && isValidHexColor(dominant));
  assert.ok(getContrastRatio(dominant, DEFAULT_TEXT_LIGHT) >= 4.5);

  // Hue should remain in the reddish/crimson family (near 0° or 360°)
  const hsl = rgbToHsl(parseHex(dominant));
  assert.ok(hsl.h <= 25 || hsl.h >= 325, `Expected red/crimson hue, got ${hsl.h}`);
});
