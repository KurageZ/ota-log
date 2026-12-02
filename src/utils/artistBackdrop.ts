import AsyncStorage from '@react-native-async-storage/async-storage';
import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { hslToRgb, parseColor, rgbToHsl, toHex, type RGB } from './color';

const BACKDROP_FALLBACK = '#0f0a1e';

export interface ArtistBackdropPalette {
  sourceColor: string | null;
  surfaceColor: string;
  headerColor: string;
  paletteIsDark: boolean;
  transitionColors: readonly [string, string, string];
  heroOverlayTopColors: readonly [string, string, string];
  heroOverlayBottomColors: readonly [string, string, string];
}

export async function extractArtistBackgroundColor(uri: string): Promise<string | null> {
  if (!uri.trim()) return null;

  // URI changes when a new image is saved; the version invalidates older algorithms.
  const cacheKey = `artist-background-color:v2:${uri}`;
  const cached = await AsyncStorage.getItem(cacheKey);
  if (cached) return cached;

  const sample = await manipulateAsync(uri, [{ resize: { width: 64 } }], { format: SaveFormat.PNG });
  try {
    const data = await Skia.Data.fromURI(sample.uri);
    try {
      const image = Skia.Image.MakeImageFromEncoded(data);
      if (!image) throw new Error('无法解码背景图');
      try {
        const pixels = image.readPixels(0, 0, {
          width: image.width(), height: image.height(),
          colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul,
        });
        if (!pixels) throw new Error('无法读取背景图像素');
        const color = dominantBackgroundColor(pixels);
        if (color) await AsyncStorage.setItem(cacheKey, color);
        return color;
      } finally {
        image.dispose();
      }
    } finally {
      data.dispose();
    }
  } finally {
    new File(sample.uri).delete();
  }
}

/** Group shades by hue rather than counting exact RGB matches. */
export function dominantBackgroundColor(pixels: ArrayLike<number>): string | null {
  const groups = Array.from({ length: 13 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = { r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] };
    const hsl = rgbToHsl(rgb);
    const neutral = hsl.s < 0.15 || hsl.l < 0.08 || hsl.l > 0.92;
    const weight = (pixels[i + 3] / 255) * (neutral ? 0.2 : 1);
    const group = groups[neutral ? 12 : Math.round(hsl.h * 12) % 12];
    group.weight += weight;
    group.r += rgb.r * weight;
    group.g += rgb.g * weight;
    group.b += rgb.b * weight;
  }
  const winner = groups.reduce((best, group) => group.weight > best.weight ? group : best);
  if (winner.weight === 0) return null;
  return toHex({ r: winner.r / winner.weight, g: winner.g / winner.weight, b: winner.b / winner.weight });
}

export function deriveArtistBackdropPalette(
  backgroundColor: string | null,
): ArtistBackdropPalette {
  const sourceColor = normalizeColor(backgroundColor);
  const sourceRgb = parseColor(sourceColor ?? BACKDROP_FALLBACK)!;
  const hsl = rgbToHsl(sourceRgb);
  const tonedSource = hslToRgb({
    h: hsl.h,
    s: Math.min(0.35, hsl.s * 0.55),
    l: 0.16,
  });
  const surface = sourceColor ? tonedSource : sourceRgb;
  const header = mixRgb(surface, { r: 0, g: 0, b: 0 }, 0.08);
  const scrim = { r: 0, g: 0, b: 0 };
  return {
    sourceColor,
    paletteIsDark: true,
    surfaceColor: toHex(surface),
    headerColor: toHex(header),
    transitionColors: [toRgba(surface, 0), toRgba(surface, 0.65), toHex(surface)],
    heroOverlayTopColors: [toRgba(scrim, 0.18), toRgba(scrim, 0.06), toRgba(scrim, 0)],
    heroOverlayBottomColors: [toRgba(surface, 0), toRgba(surface, 0.88), toHex(surface)],
  };
}

function normalizeColor(value: string | null | undefined): string | null {
  const parsed = parseColor(value ?? null);
  return parsed ? toHex(parsed) : null;
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toRgba(color: RGB, alpha: number): string {
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function mixRgb(base: RGB, target: RGB, weight: number): RGB {
  const ratio = Math.max(0, Math.min(1, weight));
  return {
    r: clampChannel(base.r + (target.r - base.r) * ratio),
    g: clampChannel(base.g + (target.g - base.g) * ratio),
    b: clampChannel(base.b + (target.b - base.b) * ratio),
  };
}
