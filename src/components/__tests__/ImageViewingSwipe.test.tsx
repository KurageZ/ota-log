import React from 'react';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { ScrollView } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { transformSync } from '@babel/core';

// Exercise the installed iOS component's actual hook dependencies, rather than
// replacing its gesture implementation with the viewer wrapper's test double.
const source = fs.readFileSync(path.resolve(__dirname, '../../../node_modules/react-native-image-viewing/dist/components/ImageItem/ImageItem.ios.js'), 'utf8');
const compiled = transformSync(source, {
  babelrc: false, configFile: false,
  plugins: ['@babel/plugin-transform-modules-commonjs', '@babel/plugin-transform-react-jsx'],
})!.code!;
const moduleExports: { default?: React.ComponentType<any> } = {};
vm.runInNewContext(compiled, {
  exports: moduleExports,
  require: (name: string) => {
    if (name.endsWith('/useDoubleTapToZoom')) return { __esModule: true, default: () => jest.fn() };
    if (name.endsWith('/useImageDimensions')) return { __esModule: true, default: () => ({ width: 540, height: 860 }) };
    if (name === '../../utils') return { getImageTransform: () => [{ x: 0, y: 0 }, 1], getImageStyles: () => ({}) };
    if (name === './ImageLoading') return { ImageLoading: () => null };
    return require(name);
  },
});
const ImageItem = moduleExports.default!;

describe('iOS image swipe after the opening transition', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  test.each([2, -2])('closes with vertical velocity %s after swiping is re-enabled', (velocity) => {
    const onRequestClose = jest.fn();
    const props = { imageSrc: { uri: 'file:///photo.jpg' }, onZoom: jest.fn(), onRequestClose, onLongPress: jest.fn(), delayLongPress: 800 };
    act(() => { tree = create(<ImageItem {...props} swipeToCloseEnabled={false} />); });
    expect(tree.root.findByType(ScrollView).props.scrollEnabled).toBe(false);
    act(() => tree.update(<ImageItem {...props} swipeToCloseEnabled />));
    const scroll = tree.root.findByType(ScrollView);
    expect(scroll.props.scrollEnabled).toBe(true);
    act(() => scroll.props.onScrollEndDrag({ nativeEvent: { velocity: { y: velocity }, zoomScale: 1 } }));
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });

  test('keeps zoomed image panning separate from swipe-to-close and uses the latest callback', () => {
    const firstClose = jest.fn(), latestClose = jest.fn();
    const props = { imageSrc: { uri: 'file:///photo.jpg' }, onZoom: jest.fn(), onLongPress: jest.fn(), delayLongPress: 800, swipeToCloseEnabled: true };
    act(() => { tree = create(<ImageItem {...props} onRequestClose={firstClose} />); });
    act(() => tree.update(<ImageItem {...props} onRequestClose={latestClose} />));
    act(() => tree.root.findByType(ScrollView).props.onScrollEndDrag({ nativeEvent: { velocity: { y: 2 }, zoomScale: 2 } }));
    expect(latestClose).not.toHaveBeenCalled();
    act(() => tree.root.findByType(ScrollView).props.onScrollEndDrag({ nativeEvent: { velocity: { y: 2 }, zoomScale: 1 } }));
    expect(latestClose).toHaveBeenCalledTimes(1);
    expect(firstClose).not.toHaveBeenCalled();
  });
});
