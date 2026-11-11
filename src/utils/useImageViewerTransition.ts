import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions, type ImageInstance } from 'react-native';
import type { FullscreenImageItem, FullscreenImageTransitionOrigin } from '../components/FullscreenImageViewer';
import { fitImageTransitionOrigin, getCachedImageSize, measureImageTransitionOrigin } from './imageTransition';

export type ImageTransitionRef = (node: ImageInstance | null, rotation: number) => void;

/** Each gallery owns its mounted sources; paging never returns to another screen's thumbnail. */
export function useImageViewerTransition() {
  const sources = useRef(new Map<string, { node: ImageInstance; uri: string; rotation: number }>());
  const pendingMeasurement = useRef<(() => void) | null>(null);
  const [initialOrigin, setInitialOrigin] = useState<FullscreenImageTransitionOrigin | null>(null);
  const { width, height } = useWindowDimensions();
  useEffect(() => () => pendingMeasurement.current?.(), []);

  const sourceRef = useCallback((id: string, uri: string): ImageTransitionRef => (node, rotation) => {
    if (node) sources.current.set(id, { node, uri, rotation });
    else sources.current.delete(id);
  }, []);

  const getOrigin = useCallback((item: FullscreenImageItem, done: (origin: FullscreenImageTransitionOrigin | null) => void) => {
    pendingMeasurement.current?.();
    const source = sources.current.get(item.id);
    // A temporary back side need not match the thumbnail's image or aspect ratio.
    if (!source || source.uri !== item.photoUri) { done(null); return; }
    pendingMeasurement.current = measureImageTransitionOrigin(source.node, 10, (frame) => {
      const size = getCachedImageSize(source.uri);
      const origin = frame && size ? fitImageTransitionOrigin(frame, size, source.rotation) : null;
      done(origin && origin.x >= 0 && origin.y >= 0 && origin.x + origin.width <= width && origin.y + origin.height <= height ? origin : null);
    });
  }, [height, width]);

  const open = useCallback((item: FullscreenImageItem, onOpen: () => void) => {
    getOrigin(item, (origin) => { setInitialOrigin(origin); onOpen(); });
  }, [getOrigin]);

  return { sourceRef, open, initialOrigin, getOrigin };
}
