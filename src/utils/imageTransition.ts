import type { FullscreenImageTransitionOrigin } from '../components/FullscreenImageViewer';

export const IMAGE_TRANSITION_MEASURE_TIMEOUT_MS = 150;

interface ImageTransitionMeasurable {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}

export function measureImageTransitionOrigin(
  node: ImageTransitionMeasurable,
  borderRadius: number,
  onComplete: (origin: FullscreenImageTransitionOrigin | null) => void,
  timeoutMs = IMAGE_TRANSITION_MEASURE_TIMEOUT_MS,
): () => void {
  let settled = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;

  const finish = (origin: FullscreenImageTransitionOrigin | null) => {
    if (settled) return;
    settled = true;
    if (timeout) clearTimeout(timeout);
    onComplete(origin);
  };

  timeout = setTimeout(() => finish(null), timeoutMs);

  try {
    node.measureInWindow((x, y, width, height) => {
      finish(width > 0 && height > 0
        ? { x, y, width, height, borderRadius }
        : null);
    });
  } catch {
    finish(null);
  }

  return () => {
    if (settled) return;
    settled = true;
    if (timeout) clearTimeout(timeout);
  };
}

export interface ImageSize { width: number; height: number }
const imageSizes = new Map<string, ImageSize>();

export function cacheImageSize(uri: string, size: ImageSize): void {
  if (!imageSizes.has(uri) && imageSizes.size >= 512) {
    imageSizes.delete(imageSizes.keys().next().value!);
  }
  imageSizes.set(uri, size);
}

export function getCachedImageSize(uri: string): ImageSize | undefined {
  return imageSizes.get(uri);
}

/** The visible image inside a contain frame, including a rotated thumbnail. */
export function fitImageTransitionOrigin(
  frame: FullscreenImageTransitionOrigin,
  size: ImageSize,
  rotation = 0,
): FullscreenImageTransitionOrigin {
  const rotated = Math.abs(rotation) === 90;
  const scale = Math.min(frame.width / (rotated ? size.height : size.width), frame.height / (rotated ? size.width : size.height));
  const width = (rotated ? size.height : size.width) * scale;
  const height = (rotated ? size.width : size.height) * scale;
  return { ...frame, x: frame.x + (frame.width - width) / 2, y: frame.y + (frame.height - height) / 2,
    width, height, imageSize: size, rotation };
}
