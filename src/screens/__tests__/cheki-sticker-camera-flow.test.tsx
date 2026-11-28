import React from 'react';
import { Image, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import ChekiStickerCameraScreen from '../cheki-sticker-camera-screen';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  cubicBezier: jest.fn(),
}));

jest.mock('expo-router', () => {
  const ReactModule = require('react');
  return {
    Stack: {
      Screen: (props: object) => ReactModule.createElement('StackScreen', props),
    },
    router: { back: jest.fn() },
  };
});

jest.mock('expo-camera', () => {
  const ReactModule = require('react');
  return {
    CameraView: ReactModule.forwardRef((props: object, _ref: unknown) => (
      ReactModule.createElement('CameraView', props)
    )),
    useCameraPermissions: jest.fn(() => [{ granted: true, canAskAgain: true }, jest.fn()]),
  };
});

jest.mock('@gorhom/bottom-sheet', () => {
  const ReactModule = require('react');
  return {
    BottomSheetModalProvider: ({ children }: { children: React.ReactNode }) => (
      ReactModule.createElement('BottomSheetModalProvider', null, children)
    ),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) => (
      ReactModule.createElement(View, props, children)
    ),
    useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
  };
});

jest.mock('../../features/sticker-camera/sticker-overlay', () => ({
  StickerOverlay: () => null,
}));

jest.mock('../../features/sticker-camera/compose-sticker-photo', () => ({
  composeStickerPhoto: jest.fn(),
}));

jest.mock('../../components/AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../../components/ImageResultPreview', () => ({ ImageResultPreview: () => null }));
jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }),
}));
jest.mock('../../utils/failureAlert', () => ({ showFailureAlert: jest.fn() }));
jest.mock('../../utils/imageShare', () => ({
  saveImageToAlbum: jest.fn(),
  shareImageFile: jest.fn(),
}));

const mockDb = {
  chekiRecords: { findBrowseItems: jest.fn().mockResolvedValue([{
    id: 'cheki-1', spec: 'three_inch_portrait', notes: null, is_favorite: 0,
    images: [{ side: 'front', photo_uri: 'file:///cheki-1.jpg' }],
    record: { artist_id: null, event_id: null, date: '2026-11-28', notes: null },
  }]) },
  artists: { findAll: jest.fn().mockResolvedValue([]) },
  events: { findAll: jest.fn().mockResolvedValue([]) },
  userConfig: { getConfig: jest.fn().mockResolvedValue({ oshi_artist_id: null }) },
};
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('../../components/ChekiAlbumThumbnail', () => ({
  ChekiGridThumbnail: () => null,
  CHEKI_SQUARE_CARD_RADIUS: 8,
  CHEKI_SQUARE_GRID_GAP: 4,
  useChekiAlbumGridLayout: () => ({ columns: 3, itemWidth: 100, itemHeight: 140 }),
}));
jest.mock('../../components/FilterSheet', () => ({ FilterSheet: () => null }));
jest.mock('../../components/ChekiDatePicker', () => ({ ChekiDatePicker: () => null }));
jest.mock('../../components/SearchFilterBar', () => ({ SearchFilterBar: () => null }));
jest.mock('../../components/native-text-toolbar', () => {
  const ReactModule = require('react');
  return { NativeTextToolbar: (props: object) => ReactModule.createElement('NativeTextToolbar', props) };
});

test('selection, camera and reselection keep the modal native header hidden', async () => {
  const getSize = jest.spyOn(Image, 'getSize').mockImplementation((_uri, success) => {
    success!(900, 1200);
  });
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => { renderer = create(<ChekiStickerCameraScreen />); });
    const button = (label: string) => renderer.root.findAllByType(TouchableOpacity)
      .find((node) => node.props.accessibilityLabel === label)!;
    const expectHiddenHeader = () => {
      expect(renderer.root.findAllByType('StackScreen' as never).map((node) => node.props.options.headerShown))
        .toEqual([false]);
      expect(renderer.root.findAllByType('NativeTextToolbar' as never)).toHaveLength(0);
    };
    expectHiddenHeader();
    expect(button('完成').props.disabled).toBe(true);
    act(() => button('选择拍立得').props.onPress());
    expect(button('完成').props.disabled).toBe(false);
    await act(async () => { button('完成').props.onPress(); });
    expectHiddenHeader();
    expect(renderer.root.findAllByType('CameraView' as never)).toHaveLength(1);

    await act(async () => { button('更换贴纸').props.onPress(); });
    expectHiddenHeader();
    expect(button('已选第 1 张拍立得')).toBeDefined();
    await act(async () => { button('取消').props.onPress(); });
    expectHiddenHeader();
    expect(renderer.root.findAllByType('CameraView' as never)).toHaveLength(1);

    await act(async () => { button('更换贴纸').props.onPress(); });
    await act(async () => { button('完成').props.onPress(); });
    expectHiddenHeader();
    expect(renderer.root.findAllByType('CameraView' as never)).toHaveLength(1);
  } finally {
    await act(async () => { renderer?.unmount(); });
    getSize.mockRestore();
  }
});
