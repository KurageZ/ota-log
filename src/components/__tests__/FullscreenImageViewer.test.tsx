import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Image, Modal, StyleSheet, Text, View } from 'react-native';
import { FullscreenImageViewer } from '../FullscreenImageViewer';
import * as imageTransition from '../../utils/imageTransition';

jest.mock('@expo/ui', () => ({ Host: 'NativeHost', RNHostView: 'RNHostView', BottomSheet: 'NativeBottomSheet' }));
jest.mock('@expo/ui/community/bottom-sheet', () => ({ BottomSheet: 'ExpandableBottomSheet' }));
jest.mock('@expo/ui/community/menu', () => ({ MenuView: 'NativeMenu' }));
let mockReducedMotion = false;
jest.mock('../../utils/useReducedMotionEnabled', () => ({ useReducedMotionEnabled: () => mockReducedMotion }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  useReducedMotion: () => mockReducedMotion,
  useSharedValue: (initial: number) => require('react').useRef({
    value: initial,
    get() { return this.value; },
    set(value: number) { this.value = value; },
  }).current,
  useAnimatedStyle: (factory: () => object) => factory(),
  interpolate: (value: number, input: number[], output: number[]) => output[0] + (value - input[0]) / (input[1] - input[0]) * (output[1] - output[0]),
  withTiming: jest.fn((value, _config, done) => { done?.(true); return value; }),
  cancelAnimation: jest.fn(),
  Easing: { bezier: jest.fn() },
  ReduceMotion: { Never: 'never' },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (callback: () => void) => callback() }));

const mockImageViewingLifecycle: string[] = [];
let mockSafeAreaInsets = { top: 59, right: 0, bottom: 34, left: 0 };

let mockWindowWidth = 393;
let mockWindowHeight = 852;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth, height: mockWindowHeight, scale: 3, fontScale: 1 }),
}));

jest.mock('react-native-image-viewing', () => {
  const React = require('react');
  const { View } = require('react-native');

  function ImageViewingInstance({ HeaderComponent, FooterComponent, imageIndex, imageHidden, images, onImageIndexChange, onImageLoad, animationType, swipeToCloseEnabled, onRequestClose, onSwipeClose, onTap }: {
    HeaderComponent?: React.ComponentType<{ imageIndex: number }>;
    FooterComponent?: React.ComponentType<{ imageIndex: number }>;
    imageIndex: number;
    imageHidden?: boolean;
    images: Array<{ uri: string }>;
    onImageIndexChange?: (index: number) => void;
    onImageLoad?: (index: number) => void;
    animationType?: string;
    swipeToCloseEnabled?: boolean;
    onRequestClose?: () => void;
    onSwipeClose?: () => void;
    onTap?: () => void;
  }) {
    React.useEffect(() => {
      mockImageViewingLifecycle.push(`mount:${imageIndex}`);
      return () => mockImageViewingLifecycle.push(`unmount:${imageIndex}`);
    }, []);

    return React.createElement(
      View,
      { testID: 'image-viewing', imageHidden, imageIndex, images, onImageIndexChange, onImageLoad, animationType, swipeToCloseEnabled, onRequestClose, onSwipeClose, onTap },
      HeaderComponent ? React.createElement(HeaderComponent, { imageIndex }) : null,
      FooterComponent ? React.createElement(FooterComponent, { imageIndex }) : null,
    );
  }

  return {
    __esModule: true,
    // Match react-native-image-viewing: changing imageIndex remounts its Modal host.
    default: (props: { imageIndex: number }) => React.createElement(
      ImageViewingInstance,
      { ...props, key: props.imageIndex },
    ),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  initialWindowMetrics: {
    frame: { x: 0, y: 0, width: 393, height: 852 },
    insets: { top: 59, right: 0, bottom: 34, left: 0 },
  },
  useSafeAreaInsets: () => mockSafeAreaInsets,
}));

jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({
    colors: {
      white: '#fff',
      danger: '#f00',
      dangerSoft: '#fee',
      dangerBorder: '#fcc',
      heroDecorWeak: '#333',
      heroDecor: '#555',
      heroEyebrow: '#ccc',
      shadow: '#000',
      card: '#fff',
    },
  }),
}));

jest.mock('../AppIcon', () => ({
  AppIcon: () => null,
}));

describe('FullscreenImageViewer opening transition', () => {
  let renderer: ReactTestRenderer;

  beforeEach(() => {
    mockReducedMotion = false;
    jest.spyOn(imageTransition, 'getCachedImageSize').mockReturnValue(undefined);
    mockImageViewingLifecycle.length = 0;
    mockWindowWidth = 393;
    mockWindowHeight = 852;
    mockSafeAreaInsets = { top: 59, right: 0, bottom: 34, left: 0 };
    jest.spyOn(Image, 'getSizeWithHeaders').mockImplementation((_, __, success) => {
      success(540, 860);
      return undefined as never;
    });
  });

  afterEach(() => {
    act(() => renderer.unmount());
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('supports a repeat action without requiring image metadata or deletion', () => {
    const draw = jest.fn();
    act(() => {
      renderer = create(<FullscreenImageViewer visible items={[{ id: 'pose', photoUri: 'file:///pose.jpg' }]}
        selectedId="pose" onClose={jest.fn()} footerAction={{ label: '再抽一张', onPress: draw }} />);
    });
    act(() => renderer.root.findAllByProps({ accessibilityLabel: '再抽一张' })[0].props.onPress());
    expect(draw).toHaveBeenCalledTimes(1);
  });

  test('renders the opening animation inside the viewer instead of presenting a second Modal', () => {
    act(() => {
      renderer = create(
        <FullscreenImageViewer
          visible
          items={[{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' }]}
          selectedId="cheki-1"
          initialTransitionOrigin={{ x: 16, y: 120, width: 108, height: 172, borderRadius: 10 }}
          onClose={jest.fn()}
        />,
      );
    });

    expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
    expect(renderer.root.findByProps({ testID: 'image-opening-transition' })).toBeTruthy();
    const headerControls = renderer.root.findByProps({ testID: 'image-viewer-header-controls' });
    expect(StyleSheet.flatten(headerControls.props.style).opacity).toBe(0);
  });

  test('mounts the native viewer once at the selected image index', () => {
    act(() => {
      renderer = create(
        <FullscreenImageViewer
          visible
          items={[
            { id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' },
            { id: 'cheki-2', photoUri: 'file:///cheki-2.jpg' },
          ]}
          selectedId="cheki-2"
          onClose={jest.fn()}
        />,
      );
    });

    expect(mockImageViewingLifecycle).toEqual(['mount:1']);
  });

  test('reuses decoded thumbnail dimensions and reveals content when both images are ready', () => {
    jest.mocked(imageTransition.getCachedImageSize).mockReturnValue({ width: 540, height: 860 });
    act(() => {
      renderer = create(<FullscreenImageViewer visible items={[{ id: 'first', photoUri: 'file:///first.jpg' }]}
        selectedId="first" initialTransitionOrigin={{ x: 16, y: 120, width: 108, height: 172 }} onClose={jest.fn()} />);
    });
    expect(Image.getSizeWithHeaders).not.toHaveBeenCalled();
    act(() => {
      renderer.root.findByType(Image).props.onLoad();
      renderer.root.findByProps({ testID: 'image-viewing' }).props.onImageLoad(0);
    });
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.imageHidden).toBe(false);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(true);
    expect(renderer.root.findAllByProps({ testID: 'image-opening-transition' })).toHaveLength(0);
  });

  test('closes to the currently paged photo and invokes close once after the animation', () => {
    jest.useFakeTimers();
    const onClose = jest.fn();
    const getOrigin = jest.fn((_item, done) => done({ x: 140, y: 120, width: 108, height: 172 }));
    act(() => {
      renderer = create(<FullscreenImageViewer visible items={[{ id: 'first', photoUri: 'file:///first.jpg' }, { id: 'second', photoUri: 'file:///second.jpg' }]}
        selectedId="first" onClose={onClose} getTransitionOrigin={getOrigin} />);
    });
    act(() => renderer.root.findByProps({ testID: 'image-viewing' }).props.onImageIndexChange(1));
    act(() => renderer.root.findByProps({ accessibilityLabel: '关闭图片查看' }).props.onPress());
    expect(getOrigin).toHaveBeenCalledWith({ id: 'second', photoUri: 'file:///second.jpg' }, expect.any(Function));
    expect(renderer.root.findByProps({ testID: 'image-closing-transition' })).toBeTruthy();
    expect(renderer.root.findByType(Image).props.source.uri).toBe('file:///second.jpg');
    expect(onClose).not.toHaveBeenCalled();
    act(() => renderer.root.findByType(Image).props.onLoad());
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => jest.advanceTimersByTime(400));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('finishes closing even when the transition image never loads', () => {
    jest.useFakeTimers();
    const onClose = jest.fn();
    act(() => {
      renderer = create(<FullscreenImageViewer visible items={[{ id: 'first', photoUri: 'file:///first.jpg' }]}
        selectedId="first" onClose={onClose} />);
    });
    act(() => renderer.root.findByProps({ accessibilityLabel: '关闭图片查看' }).props.onPress());
    act(() => jest.advanceTimersByTime(400));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('animates native back but does not replay the transition after a completed swipe', () => {
    const onClose = jest.fn();
    act(() => {
      renderer = create(<FullscreenImageViewer visible items={[{ id: 'first', photoUri: 'file:///first.jpg' }]}
        selectedId="first" onClose={onClose} />);
    });
    act(() => renderer.root.findByProps({ testID: 'image-viewing' }).props.onSwipeClose());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByProps({ testID: 'image-closing-transition' })).toHaveLength(0);
    onClose.mockClear();
    act(() => renderer.root.findByProps({ testID: 'image-viewing' }).props.onRequestClose());
    expect(onClose).not.toHaveBeenCalled();
    act(() => renderer.root.findByType(Image).props.onLoad());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('centralizes reduced motion and updates it without resetting the current page', () => {
    const getOrigin = jest.fn();
    const props = {
      visible: true, items: [{ id: 'first', photoUri: 'file:///first.jpg' }, { id: 'second', photoUri: 'file:///second.jpg' }],
      selectedId: 'first', initialTransitionOrigin: { x: 16, y: 120, width: 108, height: 172 }, onClose: jest.fn(), getTransitionOrigin: getOrigin,
    };
    mockReducedMotion = true;
    act(() => { renderer = create(<FullscreenImageViewer {...props} />); });
    expect(renderer.root.findAllByProps({ testID: 'image-opening-transition' })).toHaveLength(0);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.animationType).toBe('fade');
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(true);
    expect(Image.getSizeWithHeaders).not.toHaveBeenCalled();
    act(() => renderer.root.findByProps({ testID: 'image-viewing' }).props.onImageIndexChange(1));
    mockReducedMotion = false;
    act(() => renderer.update(<FullscreenImageViewer {...props} />));
    mockReducedMotion = true;
    act(() => renderer.update(<FullscreenImageViewer {...props} />));
    act(() => renderer.root.findByProps({ accessibilityLabel: '关闭图片查看' }).props.onPress());
    expect(getOrigin).not.toHaveBeenCalled();
    expect(renderer.root.findByType(Image).props.source.uri).toBe('file:///second.jpg');
  });

  test('reveals the viewer when opening transition image callbacks never arrive', () => {
    jest.useFakeTimers();

    act(() => {
      renderer = create(
        <FullscreenImageViewer
          visible
          items={[{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' }]}
          selectedId="cheki-1"
          initialTransitionOrigin={{ x: 16, y: 120, width: 108, height: 172, borderRadius: 10 }}
          onClose={jest.fn()}
        />,
      );
    });

    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.imageHidden).toBe(true);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(false);

    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.imageHidden).toBe(false);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(true);
    expect(renderer.root.findByProps({ testID: 'image-viewer-header-controls' }).props.pointerEvents)
      .toBe('auto');
  });

  test('does not replay the opening transition when items or callbacks change while open', () => {
    jest.useFakeTimers();
    const transitionOrigin = { x: 16, y: 120, width: 108, height: 172, borderRadius: 10 };
    const render = (items: Array<{ id: string; photoUri: string; favorite: boolean }>) => (
      <FullscreenImageViewer
        visible
        items={items}
        selectedId="cheki-1"
        initialTransitionOrigin={transitionOrigin}
        onClose={jest.fn()}
        isFavorite={(item) => item.favorite}
        onToggleFavorite={jest.fn()}
      />
    );

    act(() => {
      renderer = create(render([{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg', favorite: false }]));
    });
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.imageHidden).toBe(true);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(false);

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.imageHidden).toBe(false);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(true);

    // 收藏切换会重建 items 数组，父组件也会传入新的 onClose 引用。
    act(() => {
      renderer.update(render([{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg', favorite: true }]));
    });

    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.imageHidden).toBe(false);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(true);
    expect(renderer.root.findAllByProps({ testID: 'image-opening-transition' })).toHaveLength(0);
    expect(renderer.root.findByProps({ testID: 'image-viewer-header-controls' }).props.pointerEvents)
      .toBe('auto');
  });

  test.each([0, 1000])('does not replay the opening image when resized after %i ms', (elapsed) => {
    jest.useFakeTimers();
    const props = {
      visible: true,
      items: [{ id: 'first', photoUri: 'file:///first.jpg' }, { id: 'second', photoUri: 'file:///second.jpg' }],
      selectedId: 'first',
      initialTransitionOrigin: { x: 16, y: 120, width: 108, height: 172 },
      onClose: jest.fn(),
    };
    act(() => { renderer = create(<FullscreenImageViewer {...props} />); });
    act(() => { jest.advanceTimersByTime(elapsed); });
    act(() => renderer.root.findByProps({ testID: 'image-viewing' }).props.onImageIndexChange(1));
    mockWindowWidth = 560;
    mockWindowHeight = 420;
    act(() => { renderer.update(<FullscreenImageViewer {...props} />); });
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.imageHidden).toBe(false);
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(true);
    expect(renderer.root.findAllByProps({ testID: 'image-opening-transition' })).toHaveLength(0);
    expect(Image.getSizeWithHeaders).toHaveBeenCalledTimes(1);
    expect(mockImageViewingLifecycle).toEqual(['mount:0']);
  });

  test('moves edit and destructive deletion into the native menu', () => {
    const onEdit = jest.fn();
    const onDelete = jest.fn();

    act(() => {
      renderer = create(
        <FullscreenImageViewer
          visible
          items={[{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' }]}
          selectedId="cheki-1"
          onClose={jest.fn()}
          onEdit={onEdit}
          onDelete={onDelete}
        />,
      );
    });

    const menu = renderer.root.findByProps({ testID: 'image-viewer-more-menu' });
    act(() => menu.props.onPressAction({ nativeEvent: { event: 'edit' } }));
    expect(onEdit).toHaveBeenCalledWith({ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' });
    expect(menu.props.actions[1].attributes.destructive).toBe(true);
    expect(renderer.root.findAllByProps({ testID: 'image-viewer-delete-action' })).toHaveLength(0);
    act(() => menu.props.onPressAction({ nativeEvent: { event: 'delete' } }));
    expect(onDelete).toHaveBeenCalledWith({ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' });
  });

  test('toggles immersive controls and presents details without dismissing the photo', () => {
    const onClose = jest.fn();
    act(() => { renderer = create(<FullscreenImageViewer visible items={[{ id: 'one', photoUri: 'file:///one.jpg' }]}
      selectedId="one" onClose={onClose} getDetailSummary={() => '2026年11月11日'} renderDetails={() => <Text>详情</Text>} />); });
    const tap = () => renderer.root.findByProps({ testID: 'image-viewing' }).props.onTap();
    act(tap);
    expect(renderer.root.findByProps({ testID: 'image-viewer-header-controls' }).props.pointerEvents).toBe('none');
    act(tap);
    expect(renderer.root.findByProps({ testID: 'image-viewer-header-controls' }).props.pointerEvents).toBe('auto');
    act(() => renderer.root.findByProps({ accessibilityLabel: '展开图片信息' }).props.onPress());
    const sheet = renderer.root.findByType('NativeBottomSheet' as any);
    expect(sheet.props.isPresented).toBe(true);
    expect(sheet.props.containerColor).toBe('rgba(255, 255, 255, 0.2)');
    expect(sheet.props.snapPoints).toBeUndefined();
    expect(renderer.root.findByType('RNHostView' as any).props.matchContents).toEqual({ vertical: true });
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.swipeToCloseEnabled).toBe(false);
    act(() => sheet.props.onDismiss());
    expect(renderer.root.findByType('NativeBottomSheet' as any).props.isPresented).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  test('opens expandable details at the measured summary height with a second detent', () => {
    const onClose = jest.fn();
    act(() => {
      renderer = create(<FullscreenImageViewer
        visible items={[{ id: 'one', photoUri: 'file:///one.jpg' }]} selectedId="one" onClose={onClose}
        getDetailSummary={() => '日期'} hasAdditionalDetails={() => true}
        renderDetails={(_item, measure) => (
          <View testID="summary" onLayout={({ nativeEvent }) => measure(nativeEvent.layout.height)} />
        )}
      />);
    });
    act(() => renderer.root.findByProps({ accessibilityLabel: '展开图片信息' }).props.onPress());
    const sheet = renderer.root.findByType('ExpandableBottomSheet' as any);
    expect(sheet.props.index).toBe(0);
    expect(sheet.props.backgroundStyle.backgroundColor).toBe('rgba(255, 255, 255, 0.2)');
    act(() => renderer.root.findByProps({ testID: 'summary' }).props.onLayout({ nativeEvent: { layout: { height: 254 } } }));
    expect(sheet.props.snapPoints).toEqual([294, '100%']);
    act(() => sheet.props.onClose());
    expect(sheet.props.index).toBe(-1);
    expect(onClose).not.toHaveBeenCalled();
  });

  test('centers the image index against the full viewer width', () => {
    act(() => {
      renderer = create(
        <FullscreenImageViewer
          visible
          items={[{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' }]}
          selectedId="cheki-1"
          onClose={jest.fn()}
          onEdit={jest.fn()}
          onToggleFavorite={jest.fn()}
        />,
      );
    });

    const [indexText] = renderer.root.findAllByType(Text);
    expect(indexText).toBeTruthy();
    expect(StyleSheet.flatten(indexText!.parent!.props.style)).toEqual(expect.objectContaining({
      position: 'absolute',
      left: 0,
      right: 0,
      alignItems: 'center',
    }));
  });

  test('switches to an alternate image from the shared header action', () => {
    act(() => {
      renderer = create(
        <FullscreenImageViewer
          visible
          items={[
            { id: 'cheki-1:front', photoUri: 'file:///front.jpg' },
            { id: 'cheki-2:front', photoUri: 'file:///second-front.jpg' },
          ]}
          selectedId="cheki-1:front"
          onClose={jest.fn()}
          getAlternateItem={(item) => item.photoUri === 'file:///front.jpg'
            ? { ...item, photoUri: 'file:///back.jpg' }
            : item.photoUri === 'file:///back.jpg'
              ? { ...item, photoUri: 'file:///front.jpg' }
              : null}
          getAlternateActionLabel={(item) => item.photoUri === 'file:///front.jpg' ? '查看背面' : '查看正面'}
        />,
      );
    });

    const backButton = renderer.root.findByProps({ accessibilityLabel: '查看背面' });
    act(() => backButton.props.onPress());

    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.images).toEqual([
      { uri: 'file:///back.jpg' },
      { uri: 'file:///second-front.jpg' },
    ]);
    expect(renderer.root.findByProps({ accessibilityLabel: '查看正面' })).toBeTruthy();

    const imageViewing = renderer.root.findByProps({ testID: 'image-viewing' });
    act(() => imageViewing.props.onImageIndexChange(1));
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.images).toEqual([
      { uri: 'file:///front.jpg' },
      { uri: 'file:///second-front.jpg' },
    ]);
  });

  test('keeps alternate-side metadata in sync when the source item updates', () => {
    type ViewerItem = { id: string; photoUri: string; backUri: string; favorite: boolean };
    const getAlternateItem = (item: ViewerItem) => item.photoUri === item.backUri
      ? { ...item, photoUri: 'file:///front.jpg' }
      : { ...item, photoUri: item.backUri };
    const onClose = jest.fn();
    const onToggleFavorite = jest.fn();
    const render = (favorite: boolean) => (
      <FullscreenImageViewer
        visible
        items={[{
          id: 'cheki-1',
          photoUri: 'file:///front.jpg',
          backUri: 'file:///back.jpg',
          favorite,
        }]}
        selectedId="cheki-1"
        onClose={onClose}
        getAlternateItem={getAlternateItem}
        getAlternateActionLabel={(item) => item.photoUri === item.backUri ? '查看正面' : '查看背面'}
        isFavorite={(item) => item.favorite}
        onToggleFavorite={onToggleFavorite}
      />
    );

    act(() => {
      renderer = create(render(false));
    });
    act(() => renderer.root.findByProps({ accessibilityLabel: '查看背面' }).props.onPress());
    expect(renderer.root.findByProps({ accessibilityLabel: '收藏这张拍立得' })).toBeTruthy();

    act(() => renderer.update(render(true)));
    expect(renderer.root.findByProps({ testID: 'image-viewing' }).props.images)
      .toEqual([{ uri: 'file:///back.jpg' }]);
    expect(renderer.root.findByProps({ accessibilityLabel: '取消收藏这张拍立得' })).toBeTruthy();
  });

  test('keeps the collapsed details pill closer to the iOS bottom safe area', () => {
    act(() => {
      renderer = create(
        <FullscreenImageViewer
          visible
          items={[{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' }]}
          selectedId="cheki-1"
          onClose={jest.fn()}
          getDetailSummary={() => '2026年7月15日'}
          renderDetails={() => null}
        />,
      );
    });

    const footerControls = renderer.root.findByProps({ testID: 'image-viewer-footer-controls' });
    expect(StyleSheet.flatten(footerControls.props.style).paddingBottom).toBe(26);
  });

  test('keeps fullscreen header controls clear of the window cutout regardless of the presenting navigation bar', () => {
    const renderViewer = () => (
      <FullscreenImageViewer
        visible
        items={[{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' }]}
        selectedId="cheki-1"
        onClose={jest.fn()}
      />
    );

    act(() => { renderer = create(renderViewer()); });
    const getHeaderStyle = () => StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'image-viewer-header-controls' }).props.style,
    );
    expect(getHeaderStyle()).toEqual(expect.objectContaining({ paddingTop: 59, minHeight: 99 }));

    mockSafeAreaInsets = { top: 155, right: 0, bottom: 83, left: 0 };
    act(() => renderer.update(renderViewer()));

    expect(getHeaderStyle()).toEqual(expect.objectContaining({ paddingTop: 59, minHeight: 99 }));
  });

  test('keeps the collapsed details pill at the same height inside native tabs', () => {
    const renderViewer = () => (
      <FullscreenImageViewer
        visible
        items={[{ id: 'cheki-1', photoUri: 'file:///cheki-1.jpg' }]}
        selectedId="cheki-1"
        onClose={jest.fn()}
        getDetailSummary={() => '2026年7月15日'}
        renderDetails={() => null}
      />
    );

    act(() => {
      renderer = create(renderViewer());
    });
    const rootStackPadding = StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'image-viewer-footer-controls' }).props.style,
    ).paddingBottom;

    mockSafeAreaInsets = { top: 59, right: 0, bottom: 83, left: 0 };
    act(() => renderer.update(renderViewer()));
    const nativeTabsPadding = StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'image-viewer-footer-controls' }).props.style,
    ).paddingBottom;

    expect(nativeTabsPadding).toBe(rootStackPadding);
  });


});
