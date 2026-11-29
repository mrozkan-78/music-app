import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  decodeBase64ToBytes,
  decodePngRgba,
  extractDominantColorFromRgba,
  getCachedDominantColor,
  setCachedDominantColor,
} from './color';

/**
 * Resizes a local or remote cover image to 8x8 PNG using expo-image-manipulator,
 * decodes the PNG in pure JS (zero extra packages), and returns a WCAG-safe hex color.
 */
export async function extractDominantColorFromImageUri(
  uri: string,
  cacheKey?: string
): Promise<string | null> {
  if (!uri) return null;

  const cached = getCachedDominantColor(cacheKey ?? uri);
  if (cached) return cached;

  let context: ReturnType<typeof ImageManipulator.manipulate> | null = null;
  let rendered: Awaited<
    ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>
  > | null = null;

  try {
    context = ImageManipulator.manipulate(uri);
    context.resize({ width: 8, height: 8 });
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.PNG,
      base64: true,
    });

    if (!saved.base64) return null;
    const pngBytes = decodeBase64ToBytes(saved.base64);
    const decoded = decodePngRgba(pngBytes);
    if (!decoded) return null;

    const hex = extractDominantColorFromRgba(decoded.rgba);
    if (hex) {
      setCachedDominantColor(cacheKey ?? uri, hex);
    }
    return hex;
  } catch {
    return null;
  } finally {
    try {
      rendered?.release();
    } catch {
      // Ignore release errors
    }
    try {
      context?.release();
    } catch {
      // Ignore release errors
    }
  }
}
