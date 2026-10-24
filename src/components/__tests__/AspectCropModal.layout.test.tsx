import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { AspectCropModal } from '../AspectCropModal';

jest.mock('react-native-gesture-handler', () => {
  const gesture = { maxPointers: () => gesture, onStart: () => gesture, onUpdate: () => gesture };
  return {
    Gesture: { Pan: () => gesture, Pinch: () => gesture, Simultaneous: () => gesture },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    GestureHandlerRootView: require('react-native').View,
  };
});

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  useAnimatedStyle: (factory: () => object) => factory(),
  useSharedValue: (value: number) => require('react').useRef({ value }).current,
}));

jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(), SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: { accent: '#f00' } }) }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: 'SafeAreaView',
}));

test('fits the crop frame inside the measured safe viewport in short and narrow windows', () => {
  let renderer: ReactTestRenderer;
  act(() => { renderer = create(<AspectCropModal visible sourceUri="file:///photo.jpg" sourceWidth={600}
    sourceHeight={900} onCancel={jest.fn()} onConfirm={jest.fn()} />); });
  for (const viewport of [{ width: 560, height: 240 }, { width: 240, height: 500 }]) {
    act(() => renderer.root.findByProps({ testID: 'crop-viewport' }).props.onLayout({ nativeEvent: { layout: viewport } }));
    const frame = StyleSheet.flatten(renderer!.root.findByProps({ testID: 'crop-frame' }).props.style);
    expect(frame.width).toBeLessThanOrEqual(viewport.width - 56);
    expect(frame.height).toBeLessThanOrEqual(viewport.height - 100);
    expect(frame.width / frame.height).toBeCloseTo(4 / 5, 1);
  }
  act(() => renderer!.unmount());
});
