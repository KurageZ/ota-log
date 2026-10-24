import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Animated, ScrollView, StyleSheet, VirtualizedList } from 'react-native';
import ImageViewing from 'react-native-image-viewing';
import ImageItem from 'react-native-image-viewing/dist/components/ImageItem/ImageItem.ios';
import AndroidImageItem from 'react-native-image-viewing/dist/components/ImageItem/ImageItem.android';

let mockWidth = 1000;
let mockHeight = 800;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: mockHeight, scale: 3, fontScale: 1 }),
}));
jest.mock('react-native-image-viewing/dist/hooks/useImageDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 600, height: 900 }),
}));

describe('image viewer window resizing', () => {
  let renderer: ReactTestRenderer;
  beforeEach(() => { mockWidth = 1000; mockHeight = 800; });
  afterEach(() => { act(() => renderer.unmount()); });

  test('recalculates page offsets after folding and preserves the browsed image', () => {
    const images = [{ uri: 'file:///1.jpg' }, { uri: 'file:///2.jpg' }, { uri: 'file:///3.jpg' }];
    const props = { images, imageIndex: 0, visible: true, onRequestClose: jest.fn() };
    act(() => { renderer = create(<ImageViewing {...props} />); });
    let list = renderer.root.findByType(VirtualizedList as unknown as React.ComponentType<any>);
    expect(list.props.getItemLayout(null, 2)).toEqual({ length: 1000, offset: 2000, index: 2 });
    act(() => list.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 1000 } } }));

    mockWidth = 560;
    mockHeight = 420;
    act(() => { renderer.update(<ImageViewing {...props} />); });
    list = renderer.root.findByType(VirtualizedList as unknown as React.ComponentType<any>);
    expect(list.props.getItemLayout(null, 2)).toEqual({ length: 560, offset: 1120, index: 2 });
    expect(list.props.initialScrollIndex).toBe(1);
  });

  test.each([['iOS', ImageItem], ['Android', AndroidImageItem]] as const)('fits and centers a %s photo in the folded viewport', (_, Item) => {
    mockWidth = 560;
    mockHeight = 420;
    act(() => { renderer = create(<Item imageSrc={{ uri: 'file:///1.jpg' }} onZoom={jest.fn()}
      onRequestClose={jest.fn()} onLongPress={jest.fn()} delayLongPress={800} />); });
    const scroll = renderer.root.findByType(ScrollView);
    expect(StyleSheet.flatten(scroll.props.style)).toEqual({ width: 560, height: 420 });
    const image = renderer.root.findByType(Animated.Image);
    const { width, height, transform } = StyleSheet.flatten(image.props.style);
    const x = transform[0].translateX.__getValue();
    const y = transform[1].translateY.__getValue();
    const scale = transform[2].scale.__getValue();
    expect(width / 2 + x).toBe(280);
    expect(height / 2 + y).toBe(210);
    expect(width * scale).toBeLessThanOrEqual(560);
    expect(height * scale).toBeLessThanOrEqual(420);
  });
});
