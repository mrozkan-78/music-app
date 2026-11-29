export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export const DEFAULT_TEXT_LIGHT = '#F5F5F7';
export const DEFAULT_DARK_BG = '#0B0B0F';
export const DEFAULT_SURFACE_BG = '#1C1C22';

const HEX_RE = /^#([0-9A-Fa-f]{6})$/;

// In-memory cache for song/cover dominant colors
const dominantColorCache = new Map<string, string>();

export function getCachedDominantColor(key: string | null | undefined): string | null {
  if (!key) return null;
  return dominantColorCache.get(key) ?? null;
}

export function setCachedDominantColor(
  key: string | null | undefined,
  hex: string | null | undefined
): void {
  if (!key || !hex || !isValidHexColor(hex)) return;
  dominantColorCache.set(key, hex.toUpperCase());
}

export function clearDominantColorCache(): void {
  dominantColorCache.clear();
}

export function primeDominantColorCache(
  items: ReadonlyArray<{ id: string; coverUrl?: string | null; dominantColor?: string | null }>
): void {
  for (const item of items) {
    if (item.dominantColor && isValidHexColor(item.dominantColor)) {
      const upper = item.dominantColor.toUpperCase();
      dominantColorCache.set(item.id, upper);
      if (item.coverUrl) {
        dominantColorCache.set(item.coverUrl, upper);
      }
    }
  }
}

export function isValidHexColor(hex: string | null | undefined): hex is string {
  return typeof hex === 'string' && HEX_RE.test(hex.trim());
}

export function parseHex(hex: string): RgbColor | null {
  const match = HEX_RE.exec(hex.trim());
  if (!match) return null;
  const intVal = Number.parseInt(match[1], 16);
  return {
    r: (intVal >> 16) & 0xff,
    g: (intVal >> 8) & 0xff,
    b: intVal & 0xff,
  };
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    default:
      h = (rn - gn) / d + 4;
      break;
  }
  return { h: h * 60, s, l };
}

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: clampByte((r1 + m) * 255),
    g: clampByte((g1 + m) * 255),
    b: clampByte((b1 + m) * 255),
  };
}

/**
 * WCAG 2.1 relative luminance (0..1).
 */
export function getRelativeLuminance({ r, g, b }: RgbColor): number {
  const linearize = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.03928
      ? srgb / 12.92
      : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * WCAG 2.1 contrast ratio (1..21).
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  if (!a || !b) return 1;
  const l1 = getRelativeLuminance(a);
  const l2 = getRelativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getAccessibleTextColor(
  bgHex: string
): typeof DEFAULT_TEXT_LIGHT | typeof DEFAULT_DARK_BG {
  const lightRatio = getContrastRatio(bgHex, DEFAULT_TEXT_LIGHT);
  const darkRatio = getContrastRatio(bgHex, DEFAULT_DARK_BG);
  return lightRatio >= darkRatio ? DEFAULT_TEXT_LIGHT : DEFAULT_DARK_BG;
}

/**
 * Blends two hex colors by factor t in [0..1] (0 = hexA, 1 = hexB).
 */
export function mixHexColors(hexA: string, hexB: string, t: number): string {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  if (!a || !b) return hexA;
  const clamped = Math.max(0, Math.min(1, t));
  return rgbToHex({
    r: a.r + (b.r - a.r) * clamped,
    g: a.g + (b.g - a.g) * clamped,
    b: a.b + (b.b - a.b) * clamped,
  });
}

/**
 * Pulls overly dark or overly bright cover colors into a rich, readable range
 * and guarantees at least `minContrast` (default WCAG AA 4.5:1) against `textHex`.
 */
export function normalizeDynamicColor(
  hex: string,
  textHex: string = DEFAULT_TEXT_LIGHT,
  minContrast = 4.5
): string {
  const parsed = parseHex(hex);
  if (!parsed) return '#1E293B';

  const hsl = rgbToHsl(parsed);
  // Keep saturation pleasant (avoid muddy grays or blinding neons)
  const s = hsl.s < 0.08 ? hsl.s : Math.max(0.22, Math.min(0.68, hsl.s));
  // Clamp lightness into a dark-theme friendly band first
  let l = Math.max(0.16, Math.min(0.42, hsl.l));

  let candidate = rgbToHex(hslToRgb({ h: hsl.h, s, l }));

  // Iteratively darken if contrast against light text is below minContrast
  for (let step = 0; step < 30; step++) {
    if (getContrastRatio(candidate, textHex) >= minContrast) {
      return candidate;
    }
    l = Math.max(0.08, l - 0.02);
    candidate = rgbToHex(hslToRgb({ h: hsl.h, s, l }));
  }

  return candidate;
}

/**
 * Pulls cover colors into a soft, pastel-tinted light-theme range
 * that guarantees at least `minContrast` (default WCAG AA 4.5:1) against dark text.
 */
export function normalizeDynamicColorLight(
  hex: string,
  textHex: string = '#111217',
  minContrast = 4.5
): string {
  const parsed = parseHex(hex);
  if (!parsed) return '#E2E8F0';

  const hsl = rgbToHsl(parsed);
  const s = hsl.s < 0.08 ? hsl.s : Math.max(0.24, Math.min(0.58, hsl.s));
  let l = Math.max(0.76, Math.min(0.88, hsl.l < 0.5 ? 0.8 : hsl.l));

  let candidate = rgbToHex(hslToRgb({ h: hsl.h, s, l }));

  for (let step = 0; step < 25; step++) {
    if (getContrastRatio(candidate, textHex) >= minContrast) {
      return candidate;
    }
    l = Math.min(0.95, l + 0.02);
    candidate = rgbToHex(hslToRgb({ h: hsl.h, s, l }));
  }

  return candidate;
}

/**
 * Builds a 3-stop vertical gradient from the normalized dominant color into theme bg.
 */
export function buildGradientColors(
  dominantColor: string | null | undefined,
  baseBg: string = DEFAULT_DARK_BG,
  isDark = true
): readonly [string, string, string] {
  if (!dominantColor || !isValidHexColor(dominantColor)) {
    return isDark
      ? (['#171A22', '#101218', baseBg] as const)
      : (['#E5E9F0', '#EFF2F6', baseBg] as const);
  }
  const top = isDark
    ? normalizeDynamicColor(dominantColor)
    : normalizeDynamicColorLight(dominantColor);
  const mid = mixHexColors(top, baseBg, 0.58);
  return [top, mid, baseBg] as const;
}

/**
 * Tints the MiniPlayer surface subtly with the normalized dominant color.
 */
export function buildMiniPlayerTint(
  dominantColor: string | null | undefined,
  baseSurface: string = DEFAULT_SURFACE_BG,
  isDark = true
): string {
  if (!dominantColor || !isValidHexColor(dominantColor)) {
    return baseSurface;
  }
  const safe = isDark
    ? normalizeDynamicColor(dominantColor)
    : normalizeDynamicColorLight(dominantColor);
  return mixHexColors(baseSurface, safe, isDark ? 0.28 : 0.35);
}

// ---------------------------------------------------------------------------
// Zero-dependency Base64 + RFC 1951 Inflate + PNG RGBA Decoder
// Works identically in Hermes (Expo Go), Web, and Node without extra packages.
// ---------------------------------------------------------------------------

const B64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const outLen = Math.floor((clean.length * 3) / 4) - pad;
  const out = new Uint8Array(Math.max(0, outLen));

  let oi = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_LOOKUP[clean.charCodeAt(i)] ?? 0;
    const b = B64_LOOKUP[clean.charCodeAt(i + 1)] ?? 0;
    const c = clean[i + 2] === '=' ? 0 : (B64_LOOKUP[clean.charCodeAt(i + 2)] ?? 0);
    const d = clean[i + 3] === '=' ? 0 : (B64_LOOKUP[clean.charCodeAt(i + 3)] ?? 0);
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (oi < out.length) out[oi++] = (triple >> 16) & 0xff;
    if (oi < out.length) out[oi++] = (triple >> 8) & 0xff;
    if (oi < out.length) out[oi++] = triple & 0xff;
  }
  return out;
}

interface HuffmanTable {
  counts: Uint16Array;
  symbols: Uint16Array;
}

function buildHuffmanTable(lengths: Uint8Array, count: number): HuffmanTable {
  const counts = new Uint16Array(16);
  for (let i = 0; i < count; i++) {
    counts[lengths[i]]++;
  }
  counts[0] = 0;

  const offsets = new Uint16Array(16);
  let total = 0;
  for (let bits = 1; bits < 16; bits++) {
    offsets[bits] = total;
    total += counts[bits];
  }

  const symbols = new Uint16Array(total);
  for (let i = 0; i < count; i++) {
    const len = lengths[i];
    if (len > 0) {
      symbols[offsets[len]++] = i;
    }
  }
  return { counts, symbols };
}

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
  83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5,
  5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513,
  769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11,
  11, 12, 12, 13, 13,
];
const CL_ORDER = [
  16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
];

function inflateZlib(zlibData: Uint8Array): Uint8Array {
  if (zlibData.length < 6) {
    throw new Error('Invalid zlib stream');
  }
  const cmf = zlibData[0];
  const flg = zlibData[1];
  if ((cmf & 0x0f) !== 8 || ((cmf << 8) | flg) % 31 !== 0) {
    throw new Error('Unsupported zlib header');
  }

  let bytePos = 2 + ((flg & 0x20) ? 4 : 0);
  let bitBuf = 0;
  let bitCount = 0;

  const readBits = (n: number): number => {
    while (bitCount < n) {
      if (bytePos >= zlibData.length) {
        throw new Error('Unexpected end of deflate stream');
      }
      bitBuf |= zlibData[bytePos++] << bitCount;
      bitCount += 8;
    }
    const val = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCount -= n;
    return val;
  };

  const decodeSymbol = (table: HuffmanTable): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= 15; len++) {
      code |= readBits(1);
      const count = table.counts[len];
      if (code - count < first) {
        return table.symbols[index + (code - first)];
      }
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error('Invalid Huffman code');
  };

  const fixedLitLengths = new Uint8Array(288);
  fixedLitLengths.fill(8, 0, 144);
  fixedLitLengths.fill(9, 144, 256);
  fixedLitLengths.fill(7, 256, 280);
  fixedLitLengths.fill(8, 280, 288);
  const fixedLitTable = buildHuffmanTable(fixedLitLengths, 288);

  const fixedDistLengths = new Uint8Array(32).fill(5);
  const fixedDistTable = buildHuffmanTable(fixedDistLengths, 32);

  const out: number[] = [];
  let isFinal = 0;

  while (!isFinal) {
    isFinal = readBits(1);
    const btype = readBits(2);

    if (btype === 0) {
      // Stored (uncompressed) block
      bitBuf = 0;
      bitCount = 0;
      const len = zlibData[bytePos] | (zlibData[bytePos + 1] << 8);
      bytePos += 4; // skip len + nlen
      for (let i = 0; i < len; i++) {
        out.push(zlibData[bytePos++]);
      }
    } else if (btype === 1 || btype === 2) {
      let litTable = fixedLitTable;
      let distTable = fixedDistTable;

      if (btype === 2) {
        const hlit = readBits(5) + 257;
        const hdist = readBits(5) + 1;
        const hclen = readBits(4) + 4;

        const clLengths = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) {
          clLengths[CL_ORDER[i]] = readBits(3);
        }
        const clTable = buildHuffmanTable(clLengths, 19);

        const lengths = new Uint8Array(hlit + hdist);
        let idx = 0;
        while (idx < hlit + hdist) {
          const sym = decodeSymbol(clTable);
          if (sym < 16) {
            lengths[idx++] = sym;
          } else if (sym === 16) {
            const repeat = readBits(2) + 3;
            const prev = lengths[idx - 1];
            for (let r = 0; r < repeat; r++) lengths[idx++] = prev;
          } else if (sym === 17) {
            const repeat = readBits(3) + 3;
            for (let r = 0; r < repeat; r++) lengths[idx++] = 0;
          } else {
            const repeat = readBits(7) + 11;
            for (let r = 0; r < repeat; r++) lengths[idx++] = 0;
          }
        }
        litTable = buildHuffmanTable(lengths.subarray(0, hlit), hlit);
        distTable = buildHuffmanTable(lengths.subarray(hlit), hdist);
      }

      while (true) {
        const sym = decodeSymbol(litTable);
        if (sym < 256) {
          out.push(sym);
        } else if (sym === 256) {
          break;
        } else {
          const lenIdx = sym - 257;
          const length = LEN_BASE[lenIdx] + readBits(LEN_EXTRA[lenIdx]);
          const distSym = decodeSymbol(distTable);
          const dist = DIST_BASE[distSym] + readBits(DIST_EXTRA[distSym]);
          for (let i = 0; i < length; i++) {
            out.push(out[out.length - dist]);
          }
        }
      }
    } else {
      throw new Error('Invalid deflate block type');
    }
  }

  return new Uint8Array(out);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

/**
 * Decodes an 8-bit non-interlaced PNG (color types 0, 2, 3, 4, 6) into RGBA bytes.
 */
export function decodePngRgba(
  pngBytes: Uint8Array
): { width: number; height: number; rgba: Uint8Array } | null {
  // Check 8-byte PNG signature
  if (
    pngBytes.length < 33 ||
    pngBytes[0] !== 137 ||
    pngBytes[1] !== 80 ||
    pngBytes[2] !== 78 ||
    pngBytes[3] !== 71
  ) {
    return null;
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];

  let offset = 8;
  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > pngBytes.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = readUint32BE(pngBytes, dataStart);
      height = readUint32BE(pngBytes, dataStart + 4);
      bitDepth = pngBytes[dataStart + 8];
      colorType = pngBytes[dataStart + 9];
    } else if (type === 'PLTE') {
      palette = pngBytes.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(pngBytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8 || idatChunks.length === 0) {
    return null;
  }

  const totalIdat = idatChunks.reduce((sum, c) => sum + c.length, 0);
  const mergedIdat = new Uint8Array(totalIdat);
  let pos = 0;
  for (const chunk of idatChunks) {
    mergedIdat.set(chunk, pos);
    pos += chunk.length;
  }

  const raw = inflateZlib(mergedIdat);

  const bpp =
    colorType === 6
      ? 4
      : colorType === 2
        ? 3
        : colorType === 4
          ? 2
          : colorType === 0 || colorType === 3
            ? 1
            : 0;
  if (bpp === 0) return null;

  const stride = width * bpp;
  const unfiltered = new Uint8Array(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;

    for (let x = 0; x < stride; x++) {
      const byte = raw[srcRow + x];
      const left = x >= bpp ? unfiltered[dstRow + x - bpp] : 0;
      const up = y > 0 ? unfiltered[dstRow - stride + x] : 0;
      const upLeft =
        x >= bpp && y > 0 ? unfiltered[dstRow - stride + x - bpp] : 0;

      let val = byte;
      if (filter === 1) val = (byte + left) & 0xff;
      else if (filter === 2) val = (byte + up) & 0xff;
      else if (filter === 3) val = (byte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paethPredictor(left, up, upLeft)) & 0xff;

      unfiltered[dstRow + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const outIdx = i * 4;
    if (colorType === 6) {
      rgba[outIdx] = unfiltered[i * 4];
      rgba[outIdx + 1] = unfiltered[i * 4 + 1];
      rgba[outIdx + 2] = unfiltered[i * 4 + 2];
      rgba[outIdx + 3] = unfiltered[i * 4 + 3];
    } else if (colorType === 2) {
      rgba[outIdx] = unfiltered[i * 3];
      rgba[outIdx + 1] = unfiltered[i * 3 + 1];
      rgba[outIdx + 2] = unfiltered[i * 3 + 2];
      rgba[outIdx + 3] = 255;
    } else if (colorType === 0) {
      const g = unfiltered[i];
      rgba[outIdx] = g;
      rgba[outIdx + 1] = g;
      rgba[outIdx + 2] = g;
      rgba[outIdx + 3] = 255;
    } else if (colorType === 4) {
      const g = unfiltered[i * 2];
      rgba[outIdx] = g;
      rgba[outIdx + 1] = g;
      rgba[outIdx + 2] = g;
      rgba[outIdx + 3] = unfiltered[i * 2 + 1];
    } else if (colorType === 3 && palette) {
      const pIdx = unfiltered[i] * 3;
      rgba[outIdx] = palette[pIdx] ?? 0;
      rgba[outIdx + 1] = palette[pIdx + 1] ?? 0;
      rgba[outIdx + 2] = palette[pIdx + 2] ?? 0;
      rgba[outIdx + 3] = 255;
    }
  }

  return { width, height, rgba };
}

/**
 * Extracts a vibrant, representative dominant color from RGBA pixels
 * and normalizes it for WCAG AA readability on dark theme surfaces.
 */
export function extractDominantColorFromRgba(rgba: Uint8Array): string | null {
  if (rgba.length < 4) return null;

  let weightedR = 0;
  let weightedG = 0;
  let weightedB = 0;
  let totalWeight = 0;

  let fallbackR = 0;
  let fallbackG = 0;
  let fallbackB = 0;
  let fallbackCount = 0;

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const a = rgba[i + 3];
    if (a < 128) continue;

    fallbackR += r;
    fallbackG += g;
    fallbackB += b;
    fallbackCount += 1;

    const { s, l } = rgbToHsl({ r, g, b });
    // Down-weight near-black, near-white, and desaturated pixels so accent hues win
    const lightnessWeight =
      l < 0.08 || l > 0.92 ? 0.15 : 1 - Math.abs(l - 0.5) * 0.9;
    const saturationWeight = 0.25 + s * 2.2;
    const weight = lightnessWeight * saturationWeight;

    weightedR += r * weight;
    weightedG += g * weight;
    weightedB += b * weight;
    totalWeight += weight;
  }

  if (fallbackCount === 0) return null;

  const rawRgb: RgbColor =
    totalWeight > 0
      ? {
          r: weightedR / totalWeight,
          g: weightedG / totalWeight,
          b: weightedB / totalWeight,
        }
      : {
          r: fallbackR / fallbackCount,
          g: fallbackG / fallbackCount,
          b: fallbackB / fallbackCount,
        };

  return normalizeDynamicColor(rgbToHex(rawRgb));
}
