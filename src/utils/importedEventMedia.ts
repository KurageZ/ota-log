import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';
import { File } from 'expo-file-system';
import { downloadRemoteFile } from './downloadRemoteFile';

export type RemoteFileDownloader = (
  url: string,
  filenamePrefix: string,
) => Promise<string | null>;

export interface ImportedEventMediaResult {
  photoUris: string[];
  downloadFailed: boolean;
}

const MAX_COMPARISON_PIXELS = 1_000_000;
const MAX_CACHED_IMAGES = 4;

interface ImagePixels {
  width: number;
  height: number;
  pixels: ArrayLike<number>;
}

async function readImagePixels(uri: string): Promise<ImagePixels | null> {
  const data = await Skia.Data.fromURI(uri);
  try {
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) throw new Error('无法解码活动图片');
    try {
      const width = image.width();
      const height = image.height();
      const compare = width * height <= MAX_COMPARISON_PIXELS;
      const pixels = image.readPixels(0, 0, {
        width: compare ? width : 1, height: compare ? height : 1, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul,
      });
      if (!pixels) throw new Error('无法读取活动图片像素');
      return compare ? { width, height, pixels } : null;
    } finally {
      image.dispose();
    }
  } finally {
    data.dispose();
  }
}

// Compare at full resolution: a thumbnail hash can miss changed timetable text.
export function isSameImportedImage(a: ImagePixels, b: ImagePixels): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  let totalDifference = 0;
  for (let y = 0; y < a.height; y += 4) {
    for (let x = 0; x < a.width; x += 4) {
      let difference = 0;
      let channels = 0;
      for (let row = y; row < Math.min(y + 4, a.height); row++) {
        for (let col = x; col < Math.min(x + 4, a.width); col++) {
          const offset = (row * a.width + col) * 4;
          if (a.pixels[offset + 3] !== b.pixels[offset + 3]) return false;
          for (let channel = 0; channel < 3; channel++) {
            difference += Math.abs(a.pixels[offset + channel] - b.pixels[offset + channel]);
            channels++;
          }
        }
      }
      // Allow JPEG compression noise, but reject concentrated content changes.
      if (difference / channels > 20) return false;
      totalDifference += difference;
    }
  }
  return totalDifference / (a.width * a.height * 3) <= 3;
}

export async function appendImportedEventMedia(
  photoUris: string[],
  mediaUrls: string[],
  downloader: RemoteFileDownloader = downloadRemoteFile,
): Promise<ImportedEventMediaResult> {
  const uniqueUrls = [...new Set(mediaUrls)];
  if (uniqueUrls.length === 0) {
    return { photoUris, downloadFailed: false };
  }

  const downloads = await Promise.all(
    uniqueUrls.map((url, index) => downloader(url, index === 0 ? 'event' : 'event_info')),
  );
  const downloadedUris = downloads.filter((uri): uri is string => uri != null);
  let downloadFailed = downloadedUris.length !== uniqueUrls.length;
  const seenHashes = new Set<string>();
  const uniqueDownloadedUris: string[] = [];
  const keptImages: ImagePixels[] = [];
  for (const uri of downloadedUris) {
    const file = new File(uri);
    let keep = false;
    try {
      const hash = file.md5;
      if (hash != null && seenHashes.has(hash)) continue;
      const pixels = await readImagePixels(uri);
      if (hash != null) seenHashes.add(hash);
      if (pixels) {
        let duplicate = false;
        for (const kept of keptImages) {
          if (kept.width !== pixels.width || kept.height !== pixels.height) continue;
          // Give the UI a turn between potentially expensive full-resolution comparisons.
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (isSameImportedImage(kept, pixels)) {
            duplicate = true;
            break;
          }
        }
        if (duplicate) continue;
        if (keptImages.length < MAX_CACHED_IMAGES) keptImages.push(pixels);
      }
      uniqueDownloadedUris.push(uri);
      keep = true;
    } catch {
      // Remote image processing is optional: silently discard this image only.
      downloadFailed = true;
    } finally {
      if (!keep) {
        try {
          file.delete();
        } catch {
          // Discard from the draft even when cleanup fails.
        }
      }
    }
  }
  return {
    photoUris: [...photoUris, ...uniqueDownloadedUris],
    downloadFailed,
  };
}
