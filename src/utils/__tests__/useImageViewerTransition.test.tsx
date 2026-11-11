import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ImageInstance } from 'react-native';
import { useImageViewerTransition } from '../useImageViewerTransition';
import { cacheImageSize } from '../imageTransition';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true, default: () => ({ width: 393, height: 852, scale: 3, fontScale: 1 }),
}));

describe('gallery image transition sources', () => {
  let gallery: ReturnType<typeof useImageViewerTransition>;
  let tree: ReactTestRenderer;
  const photo = { id: 'photo', photoUri: 'file:///gallery.jpg' };
  function Harness() { gallery = useImageViewerTransition(); return null; }
  beforeEach(() => {
    cacheImageSize(photo.photoUri, { width: 100, height: 160 });
    act(() => { tree = create(<Harness />); });
  });
  afterEach(() => { act(() => tree.unmount()); jest.useRealTimers(); });

  test('measures the current source again on close instead of reusing the opening position', () => {
    let y = 100;
    const node = { measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => done(12, y, 100, 160) } as ImageInstance;
    gallery.sourceRef(photo.id, photo.photoUri)(node, 0);
    const onOpen = jest.fn();
    act(() => gallery.open(photo, onOpen));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(gallery.initialOrigin).toMatchObject({ x: 12, y: 100, width: 100, height: 160 });
    y = 200;
    const done = jest.fn();
    gallery.getOrigin(photo, done);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ y: 200 }));
  });

  test('only returns a mounted and visible thumbnail of the currently displayed image', () => {
    const node = { measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => done(12, 900, 100, 160) } as ImageInstance;
    const ref = gallery.sourceRef(photo.id, photo.photoUri);
    ref(node, 0);
    const done = jest.fn();
    gallery.getOrigin(photo, done);
    expect(done).toHaveBeenLastCalledWith(null);
    gallery.getOrigin({ ...photo, photoUri: 'file:///back.jpg' }, done);
    expect(done).toHaveBeenLastCalledWith(null);
    ref(null, 0);
    gallery.getOrigin(photo, done);
    expect(done).toHaveBeenLastCalledWith(null);
  });

  test('falls back promptly and ignores delayed measurements after unmount', () => {
    jest.useFakeTimers();
    const node = { measureInWindow: jest.fn() } as unknown as ImageInstance;
    gallery.sourceRef(photo.id, photo.photoUri)(node, 0);
    const done = jest.fn();
    gallery.getOrigin(photo, done);
    act(() => jest.advanceTimersByTime(150));
    expect(done).toHaveBeenCalledWith(null);
    done.mockClear();
    gallery.getOrigin(photo, done);
    act(() => tree.unmount());
    act(() => jest.advanceTimersByTime(150));
    expect(done).not.toHaveBeenCalled();
  });
});
