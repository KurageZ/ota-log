import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { FlatList, Image, Text, View } from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';
import { extractArtistBackgroundColor } from '../../utils/artistBackdrop';
import { router, Stack } from 'expo-router';
import ArtistDetailScreen from '../../../app/artists/[id]/index';

jest.mock('react-native-reanimated', () => {
  const ReactNative = require('react-native');
  return {
    __esModule: true,
    default: {
      createAnimatedComponent: (component: unknown) => component,
      FlatList: ReactNative.FlatList,
      ScrollView: ReactNative.ScrollView,
      View: ReactNative.View,
    },
    Extrapolation: { CLAMP: 'clamp' },
    interpolate: () => 0,
    isSharedValue: (value: unknown) => typeof value === 'object' && value !== null && 'value' in value,
    runOnJS: (callback: (...args: unknown[]) => unknown) => callback,
    useComposedEventHandler: () => undefined,
    useAnimatedReaction: () => undefined,
    useAnimatedScrollHandler: (callback: unknown) => callback,
    useAnimatedStyle: (factory: () => object) => factory(),
    useSharedValue: (value: unknown) => require('react').useRef({ value }).current,
  };
});

const mockDb = {
  artistCollections: { findByArtistId: jest.fn().mockResolvedValue([]) },
  userConfig: {
    getConfig: jest.fn(),
  },
  artists: {
    findById: jest.fn(),
    findMembers: jest.fn(),
    findMembershipsForPerson: jest.fn(),
    findMembershipsForGroup: jest.fn(),
    findCurrentGroups: jest.fn(),
    findCurrentMembers: jest.fn(),
    findCurrentGroupmates: jest.fn(),
    update: jest.fn(),
    updateBackgroundColor: jest.fn().mockResolvedValue(true),
    toggleFavorite: jest.fn(),
  },
  events: {
    findByArtistId: jest.fn(),
    findAll: jest.fn(),
  },
  cheki: {
    findByArtistId: jest.fn(),
  },
  chekiManualEntries: {
    findByArtistId: jest.fn(),
  },
};

jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 88 }));

let mockFocusCallback: () => void | (() => void);

jest.mock('expo-router', () => {
  const ReactModule = require('react');
  return {
    Stack: {
      Screen: () => null,
      Toolbar: Object.assign(() => null, { Button: () => null }),
    },
    router: { back: jest.fn(), canGoBack: () => true, push: jest.fn(), replace: jest.fn() },
    useLocalSearchParams: () => ({ id: 'artist-1' }),
    useFocusEffect: (callback: () => void | (() => void)) => {
      mockFocusCallback = callback;
      ReactModule.useEffect(callback, [callback]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) => (
      ReactModule.createElement(View, props, children)
    ),
    useSafeAreaInsets: () => ({ top: 44, right: 0, bottom: 34, left: 0 }),
  };
});

jest.mock('expo-glass-effect', () => ({
  GlassView: ({ children, ...props }: { children: React.ReactNode }) => (
    require('react').createElement(require('react-native').View, props, children)
  ),
  isGlassEffectAPIAvailable: () => false,
  isLiquidGlassAvailable: () => false,
}));

jest.mock('../../context/DBContext', () => ({
  useDB: () => mockDb,
}));

let mockPaletteIsDark = true;
let mockAppIsDark = false;

jest.mock('../../utils/artistBackdrop', () => ({
  deriveArtistBackdropPalette: () => ({
    headerColor: '#1b1433',
    heroOverlayBottomColors: ['transparent', 'rgba(0,0,0,0.3)', '#1b1433'],
    heroOverlayTopColors: ['rgba(0,0,0,0.35)', 'transparent', 'transparent'],
    paletteIsDark: mockPaletteIsDark,
    surfaceColor: '#1b1433',
  }),
  extractArtistBackgroundColor: jest.fn(),
}));

jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({
    isDark: mockAppIsDark,
    colors: {
      accent: '#6750a4',
      accentBorder: '#8c75bd',
      accentSoft: '#eee8ff',
      accentSofter: '#f5f1ff',
      accentText: '#6750a4',
      card: '#fff',
      cardAlt: '#f5f5f5',
      chevron: '#888',
      danger: '#c00',
      divider: '#ddd',
      heading: '#111',
      inputBorder: '#ddd',
      onAccent: '#fff',
      screen: '#fafafa',
      scrim: '#222',
      text: '#222',
      textMuted: '#999',
      textSecondary: '#666',
      white: '#fff',
    },
  }),
}));

jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../ChekiManualEntryList', () => ({ ChekiManualEntryList: () => null }));
jest.mock('../ChekiViewerModal', () => ({ ChekiViewerModal: () => null }));
jest.mock('../EventCard', () => ({ EventCard: () => null }));
jest.mock('../EventSectionHeader', () => ({ EventSectionHeader: () => null }));
jest.mock('../Oshi', () => ({ OshiAvatar: () => null, OshiBadge: () => null }));
jest.mock('../BottomSheetDialog', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    BottomSheetDialog: ({
      visible,
      title,
      children,
    }: {
      visible: boolean;
      title: string;
      children: React.ReactNode;
    }) => (
      visible
        ? ReactModule.createElement(View, { testID: 'artist-attributes-sheet', accessibilityLabel: title }, children)
        : null
    ),
  };
});

function hasAncestorWithTestID(node: ReactTestInstance, testID: string) {
  let parent = node.parent;
  while (parent) {
    if (parent.props.testID === testID) return true;
    parent = parent.parent;
  }
  return false;
}

function textContents(node: ReactTestInstance): string[] {
  return node.findAllByType(Text).map((textNode) => {
    const children = Array.isArray(textNode.props.children) ? textNode.props.children : [textNode.props.children];
    return children.map((child) => (
      typeof child === 'string' || typeof child === 'number' ? String(child) : ''
    )).join('');
  });
}

describe('ArtistDetailScreen background layout', () => {
  let renderer: ReactTestRenderer;

  beforeEach(() => {
    mockPaletteIsDark = true;
    mockAppIsDark = false;
    mockDb.artists.updateBackgroundColor.mockResolvedValue(true);
    jest.mocked(extractArtistBackgroundColor).mockResolvedValue(null);
    mockDb.artistCollections.findByArtistId.mockResolvedValue([]);
    mockDb.userConfig.getConfig.mockResolvedValue({ oshi_artist_id: null });
    mockDb.artists.findById.mockResolvedValue({
      id: 'artist-1',
      name: '测试艺人',
      short_name: null,
      artist_type: 'person',
      parent_id: null,
      avatar_uri: null,
      background_uri: 'file:///artist-background.jpg',
      background_color: '#6750a4',
      url: 'https://example.com/artist',
      is_favorite: 0,
      created_at: '2026-08-05T00:00:00.000Z',
    });
    mockDb.artists.findMembers.mockResolvedValue([]);
    mockDb.artists.findMembershipsForPerson.mockResolvedValue([]);
    mockDb.artists.findMembershipsForGroup.mockResolvedValue([]);
    mockDb.artists.findCurrentGroups.mockResolvedValue([]);
    mockDb.artists.findCurrentMembers.mockResolvedValue([]);
    mockDb.artists.findCurrentGroupmates.mockResolvedValue([]);
    mockDb.events.findByArtistId.mockResolvedValue([]);
    mockDb.events.findAll.mockResolvedValue([]);
    mockDb.cheki.findByArtistId.mockResolvedValue([]);
    mockDb.chekiManualEntries.findByArtistId.mockResolvedValue([]);
  });

  afterEach(() => {
    act(() => renderer.unmount());
    jest.clearAllMocks();
  });

  test.each([true, false])('keeps the dark backdrop layout in both app themes (dark=%s)', async (dark) => {
    mockAppIsDark = dark;
    await act(async () => { renderer = create(<ArtistDetailScreen />); });
    expect(renderer.root.findByProps({ testID: 'artist-hero-container' }).props.style.marginBottom).toBe(-96);
    expect(renderer.root.findAllByProps({ testID: 'artist-hero-title-scrim' }).length > 0).toBe(false);
    const title = renderer.root.findAllByType(Text).find(node => node.props.children === '测试艺人' && node.props.style?.fontSize === 34)!;
    expect(title.props.style.color).toBe('#fff');
  });

  test.each([true, false])('updates the status bar across theme switches with background=%s', async (background) => {
    if (!background) {
      const artist = await mockDb.artists.findById();
      mockDb.artists.findById.mockResolvedValue({ ...artist, background_uri: null });
    }
    await act(async () => { renderer = create(<ArtistDetailScreen />); });
    expect(renderer.root.findByType(Stack.Screen).props.options.statusBarStyle).toBe(background ? 'light' : 'dark');
    mockAppIsDark = true;
    await act(async () => { renderer.update(<ArtistDetailScreen />); });
    expect(renderer.root.findByType(Stack.Screen).props.options.statusBarStyle).toBe('light');
    mockAppIsDark = false;
    await act(async () => { renderer.update(<ArtistDetailScreen />); });
    expect(renderer.root.findByType(Stack.Screen).props.options.statusBarStyle).toBe(background ? 'light' : 'dark');
  });

  test('refreshes an old stored color and leaves an already current color unchanged', async () => {
    jest.mocked(extractArtistBackgroundColor).mockResolvedValue('#b4283c');
    await act(async () => { renderer = create(<ArtistDetailScreen />); });
    expect(extractArtistBackgroundColor).toHaveBeenCalledWith('file:///artist-background.jpg');
    expect(mockDb.artists.updateBackgroundColor).toHaveBeenCalledWith('artist-1', 'file:///artist-background.jpg', '#b4283c');
    act(() => renderer.unmount());
    mockDb.artists.updateBackgroundColor.mockClear();
    jest.mocked(extractArtistBackgroundColor).mockResolvedValue('#6750a4');
    await act(async () => { renderer = create(<ArtistDetailScreen />); });
    expect(mockDb.artists.updateBackgroundColor).not.toHaveBeenCalled();
  });

  test('keeps image extraction failure from blocking the existing artist view', async () => {
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.mocked(extractArtistBackgroundColor).mockRejectedValue(new Error('missing file'));
    await act(async () => { renderer = create(<ArtistDetailScreen />); });
    expect(renderer.root.findByProps({ testID: 'artist-hero-background' })).toBeTruthy();
    expect(mockDb.artists.updateBackgroundColor).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith('艺人背景取色更新失败', expect.any(Error));
    warning.mockRestore();
  });

  test.each([
    [true, true, 'rgba(15,10,30,0.45)', '#fff'],
    [true, false, 'rgba(255,255,255,0.72)', 'rgba(0,0,0,0.82)'],
    [false, false, '#fff', '#6750a4'],
  ])('shows clickable tag pills with background=%s, dark palette=%s', async (background, dark, surface, foreground) => {
    mockPaletteIsDark = dark as boolean;
    const artist = await mockDb.artists.findById();
    mockDb.artists.findById.mockResolvedValue({ ...artist, background_uri: background ? artist.background_uri : null });
    mockDb.artistCollections.findByArtistId.mockResolvedValue([{ id: 'tag-1', name: '喜欢的艺人' }]);
    await act(async () => { renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>); });
    const pill = renderer.root.findAllByProps({ accessibilityLabel: '查看标签喜欢的艺人' })[0];
    const material = pill.findAllByType(View).find((node) => node.props.style?.backgroundColor === surface);
    expect(material).toBeDefined();
    expect(material!.props.style.borderRadius).toBe(999);
    expect(material!.findByType(Text).props.style.color).toBe(foreground);
    act(() => pill.props.onPress());
    expect(router.push).toHaveBeenLastCalledWith('/artist-collections/tag-1');
  });

  test('keeps the list mounted while refreshing on return and applies updated events', async () => {
    await act(async () => {
      renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>);
    });
    const list = renderer.root.findByType(FlatList);
    let resolveEvents!: (events: object[]) => void;
    mockDb.events.findByArtistId.mockReturnValueOnce(new Promise((resolve) => {
      resolveEvents = resolve;
    }));

    await act(async () => {
      mockFocusCallback();
    });
    expect(renderer.root.findByType(FlatList)).toBe(list);

    const updatedEvent = { id: 'event-1', title: '更新后的活动', event_date: '2026-10-19', status: 'attended' };
    await act(async () => {
      resolveEvents([updatedEvent]);
    });
    expect(renderer.root.findByType(FlatList)).toBe(list);
    expect(list.props.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'event', event: updatedEvent }),
    ]));
  });

  test('keeps embedded header controls below the status area while the hero remains edge-to-edge', async () => {
    await act(async () => {
      renderer = create(
        <ArtistDetailScreen
          artistId="artist-1"
          embedded
          availableWidth={600}
        />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const overlayHeaders = renderer.root.findAllByType(View).filter(
      (node) => node.props.style?.position === 'absolute' && node.props.style?.zIndex === 20,
    );
    expect(overlayHeaders).toHaveLength(1);
    expect(overlayHeaders[0].props.style.height).toBe(96);

    const headerRows = overlayHeaders[0].findAllByType(View).filter(
      (node) => node.props.style?.justifyContent === 'space-between',
    );
    expect(headerRows).toHaveLength(1);
    expect(headerRows[0].props.style.paddingTop).toBe(52);
    const hero = renderer.root.findByProps({ testID: 'artist-hero-background' });
    expect(hero.props.accessibilityIgnoresInvertColors).toBe(true);
    const gradients = hero.findAllByType(LinearGradient);
    expect(gradients).toHaveLength(2);
    expect(gradients[0].props.style.height).toBeLessThan(hero.props.style.height * 0.3);
    expect(gradients[1].props.style.height).toBeLessThan(hero.props.style.height * 0.4);
    const backgroundImage = hero.findByType(Image);
    expect(backgroundImage.props.resizeMode).toBe('cover');
    expect(backgroundImage.props.style).toMatchObject({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 });
  });

  test('keeps the backdrop fixed and presents more attributes in a bottom sheet', async () => {
    await act(async () => {
      renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>);
      await Promise.resolve();
      await Promise.resolve();
    });

    const collapsedBackdropHeights = renderer.root
      .findAllByProps({ testID: 'artist-hero-background' })
      .map((node) => node.props.style.height);

    const moreButtons = renderer.root.findAllByProps({ accessibilityLabel: '更多' });
    expect(moreButtons.length).toBeGreaterThan(0);
    expect(renderer.root.findAllByProps({ testID: 'artist-attributes-sheet' })).toHaveLength(0);

    await act(async () => {
      moreButtons[0].props.onPress();
    });

    const expandedBackdropHeights = renderer.root
      .findAllByProps({ testID: 'artist-hero-background' })
      .map((node) => node.props.style.height);
    expect(expandedBackdropHeights).toEqual(collapsedBackdropHeights);

    const sheets = renderer.root.findAllByType(View).filter(
      (node) => node.props.testID === 'artist-attributes-sheet',
    );
    expect(sheets).toHaveLength(1);
    expect(sheets.every((node) => !hasAncestorWithTestID(node, 'artist-hero-background'))).toBe(true);

    const attributeCards = sheets[0].findAllByType(View).filter(
      (node) => node.props.testID === 'artist-attributes-card',
    );
    expect(attributeCards).toHaveLength(1);
    expect(attributeCards.every((node) => !hasAncestorWithTestID(node, 'artist-hero-background'))).toBe(true);

    const historyCards = sheets[0].findAllByType(View).filter(
      (node) => node.props.testID === 'artist-history-card',
    );
    const linkCards = sheets[0].findAllByType(View).filter(
      (node) => node.props.testID === 'artist-link-card',
    );
    expect(historyCards).toHaveLength(1);
    expect(linkCards).toHaveLength(1);
    expect(sheets[0].findAllByType(View).filter(
      (node) => node.props.testID === 'artist-related-card',
    )).toHaveLength(0);
    expect(textContents(historyCards[0])).toEqual(expect.arrayContaining([
      '所属团体',
      '暂无记录',
      '还没有所属团体',
    ]));

    const heroContents = renderer.root.findAllByType(View).filter(
      (node) => node.props.testID === 'artist-hero-content',
    );
    const detailsRegions = renderer.root.findAllByType(View).filter(
      (node) => node.props.testID === 'artist-details-region',
    );
    expect(heroContents).toHaveLength(1);
    expect(detailsRegions).toHaveLength(0);
    expect(heroContents.every((node) => node.props.style.paddingBottom === 8)).toBe(true);
    expect(heroContents.every((node) => node.props.style.transform?.[0]?.translateY === -96)).toBe(true);
    expect(renderer.root.findAllByProps({ testID: 'artist-hero-background' }).every(
      (node) => node.props.style.transform == null,
    )).toBe(true);

    const tabSwitchers = renderer.root.findAllByType(View).filter(
      (node) => node.props.testID === 'artist-section-tabs',
    );
    expect(tabSwitchers).toHaveLength(1);
    expect(tabSwitchers.every((node) => node.props.style?.position !== 'absolute')).toBe(true);

    const nativeSegmentedControls = renderer.root.findAll(
      (node) => node.props.testID === 'artist-section-segmented-control'
        && Array.isArray(node.props.values)
        && typeof node.props.selectedIndex === 'number',
    );
    expect(nativeSegmentedControls).toHaveLength(1);
    // 切换前后共用同一个头部、滚动容器和原生控件。
    expect(nativeSegmentedControls.map((node) => node.props.selectedIndex)).toEqual([0]);
    const listBeforeSwitch = renderer.root.findByType(FlatList);
    expect(listBeforeSwitch.props.stickyHeaderIndices).toEqual([1]);
    expect(listBeforeSwitch.props.data[0]).toEqual({ type: 'tabs', key: 'tabs' });
    expect(listBeforeSwitch.props.removeClippedSubviews).toBe(false);
    const heroBeforeSwitch = renderer.root.findByProps({ testID: 'artist-hero-background' });
    expect(nativeSegmentedControls.every(
      (node) => node.props.values.join('|') === '活动 · 0|拍立得 · 0',
    )).toBe(true);

    const eventsSegmentedControl = nativeSegmentedControls.find(
      (node) => node.props.selectedIndex === 0,
    );
    expect(eventsSegmentedControl).toBeDefined();

    await act(async () => {
      eventsSegmentedControl!.props.onChange({
        nativeEvent: { selectedSegmentIndex: 1, value: '拍立得 · 0' },
      });
    });

    const switchedSegmentedControls = renderer.root.findAll(
      (node) => node.props.testID === 'artist-section-segmented-control'
        && Array.isArray(node.props.values)
        && typeof node.props.selectedIndex === 'number',
    );
    expect(switchedSegmentedControls).toHaveLength(1);
    expect(switchedSegmentedControls[0]).toBe(eventsSegmentedControl);
    expect(switchedSegmentedControls[0].props.selectedIndex).toBe(1);
    expect(renderer.root.findByType(FlatList)).toBe(listBeforeSwitch);
    expect(renderer.root.findByProps({ testID: 'artist-hero-background' })).toBe(heroBeforeSwitch);

    await act(async () => {
      switchedSegmentedControls[0].props.onChange({
        nativeEvent: { selectedSegmentIndex: 0, value: '活动 · 0' },
      });
    });
    expect(eventsSegmentedControl!.props.selectedIndex).toBe(0);
    expect(renderer.root.findByProps({ testID: 'artist-hero-background' })).toBe(heroBeforeSwitch);
  });

  test.each([false, true])('pins below the navigation bar without replacing the control (embedded: %s)', async (embedded) => {
    await act(async () => {
      renderer = create(<GestureHandlerRootView><ArtistDetailScreen embedded={embedded} /></GestureHandlerRootView>);
    });
    const list = renderer.root.findByType(FlatList);
    const tabs = () => renderer.root.findAllByType(View).find((node) => node.props.testID === 'artist-section-tabs')!;
    const control = renderer.root.findAll((node) =>
      node.props.testID === 'artist-section-segmented-control'
      && typeof node.props.selectedIndex === 'number')[0];
    const top = embedded ? 96 : 88;
    for (const [offset, expected] of [[200, 0], [400 - top / 2, top / 2], [500, top], [200, 0]]) {
      await act(async () => {
        list.props.ListHeaderComponent.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
        list.props.onScroll({ contentOffset: { y: offset } });
        control.props.onChange({ nativeEvent: { selectedSegmentIndex: control.props.selectedIndex === 0 ? 1 : 0 } });
      });
      expect(tabs().props.style[1].transform).toEqual([{ translateY: expected }]);
      expect(tabs().props.style[0].backgroundColor).toBeTruthy();
      const topBackground = renderer.root.findAllByType(View).find((node) => node.props.testID === 'artist-sticky-top-background')!;
      expect(topBackground.props.pointerEvents).toBe('none');
      expect(topBackground.props.style[0]).toMatchObject({
        top: -top, height: top, backgroundColor: tabs().props.style[0].backgroundColor,
      });
      expect(topBackground.props.style[1].opacity).toBe(offset >= 400 - top ? 1 : 0);
      expect(renderer.root.findByType(FlatList)).toBe(list);
    }
  });

  test.each([true, false])('preserves the shared scroll position when switching empty lists (background: %s)', async (withBackground) => {
    if (!withBackground) {
      const artist = await mockDb.artists.findById();
      mockDb.artists.findById.mockResolvedValue({ ...artist, background_uri: null });
    }
    await act(async () => {
      renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>);
    });
    const list = renderer.root.findByType(FlatList);
    const control = renderer.root.findAll((node) =>
      node.props.testID === 'artist-section-segmented-control'
      && typeof node.props.selectedIndex === 'number')[0];
    await act(async () => {
      list.props.ListHeaderComponent.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      list.props.onLayout({ nativeEvent: { layout: { height: 700 } } });
      list.props.onScroll({ contentOffset: { y: 160 } });
      control.props.onChange({ nativeEvent: { selectedSegmentIndex: 1 } });
    });
    expect(renderer.root.findByType(FlatList)).toBe(list);
    expect(list.props.contentContainerStyle.minHeight).toBe(860);
    expect(control.props.selectedIndex).toBe(1);
    await act(async () => {
      list.props.onScroll({ contentOffset: { y: 0 } });
      control.props.onChange({ nativeEvent: { selectedSegmentIndex: 0 } });
    });
    expect(list.props.contentContainerStyle.minHeight).toBe(700);
    expect(control.props.selectedIndex).toBe(0);
  });

  test.each([-88, 0, 160])('does not scroll programmatically while the header is visible (offset: %s)', async (offset) => {
    const artist = await mockDb.artists.findById();
    mockDb.artists.findById.mockResolvedValue({ ...artist, background_uri: null });
    const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
    try {
      await act(async () => { renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>); });
      const list = renderer.root.findByType(FlatList);
      expect(list.props.contentInsetAdjustmentBehavior).toBe('automatic');
      const control = renderer.root.findAll((node) =>
        node.props.testID === 'artist-section-segmented-control'
        && typeof node.props.selectedIndex === 'number')[0];
      await act(async () => {
        list.props.ListHeaderComponent.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
        list.props.onLayout({ nativeEvent: { layout: { height: 700 } } });
        list.props.onScroll({ contentOffset: { y: offset } });
        control.props.onChange({ nativeEvent: { selectedSegmentIndex: 1 } });
      });
      expect(scrollToOffset).not.toHaveBeenCalled();
      expect(list.props.contentContainerStyle.minHeight).toBe(700 + Math.max(0, offset));
      await act(async () => {
        control.props.onChange({ nativeEvent: { selectedSegmentIndex: 0 } });
      });
      expect(scrollToOffset).not.toHaveBeenCalled();
      expect(renderer.root.findByType(FlatList)).toBe(list);
    } finally {
      scrollToOffset.mockRestore();
    }
  });

  test('restores each tab content offset while keeping the shared controls pinned', async () => {
    const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
    try {
      await act(async () => { renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>); });
      const list = renderer.root.findByType(FlatList);
      const control = renderer.root.findAll((node) =>
        node.props.testID === 'artist-section-segmented-control'
        && typeof node.props.selectedIndex === 'number')[0];
      await act(async () => {
        list.props.ListHeaderComponent.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
        list.props.onScroll({ contentOffset: { y: 900 } });
        control.props.onChange({ nativeEvent: { selectedSegmentIndex: 1 } });
      });
      // First visit starts directly below the pinned controls (400 - 88).
      expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 312, animated: false });
      await act(async () => {
        list.props.onScroll({ contentOffset: { y: 550 } });
        control.props.onChange({ nativeEvent: { selectedSegmentIndex: 0 } });
      });
      expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 900, animated: false });
      await act(async () => {
        control.props.onChange({ nativeEvent: { selectedSegmentIndex: 1 } });
      });
      expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 550, animated: false });
      expect(renderer.root.findByType(FlatList)).toBe(list);
    } finally {
      scrollToOffset.mockRestore();
    }
  });

  test('splits group memberships into current and past member cards', async () => {
    mockDb.artists.findById.mockResolvedValue({
      id: 'artist-group',
      name: '测试团体',
      short_name: null,
      artist_type: 'group',
      parent_id: null,
      avatar_uri: null,
      background_uri: null,
      background_color: null,
      url: null,
      is_favorite: 0,
      created_at: '2026-08-05T00:00:00.000Z',
    });
    mockDb.artists.findMembers.mockResolvedValue([]);
    mockDb.artists.findCurrentMembers.mockResolvedValue([]);
    mockDb.artists.findMembershipsForGroup.mockResolvedValue([
      {
        id: 'membership-current',
        person_artist_id: 'artist-member-current',
        group_artist_id: 'artist-group',
        start_date: null,
        end_date: null,
        created_at: '2026-08-01T00:00:00.000Z',
        updated_at: '2026-08-01T00:00:00.000Z',
        artist: {
          id: 'artist-member-current',
          name: '现役成员',
          short_name: null,
          artist_type: 'person',
          parent_id: 'artist-group',
          avatar_uri: null,
          background_uri: null,
          background_color: null,
          url: null,
          is_favorite: 0,
          created_at: '2026-08-01T00:00:00.000Z',
        },
      },
      {
        id: 'membership-past',
        person_artist_id: 'artist-member-past',
        group_artist_id: 'artist-group',
        start_date: '2020-01-01',
        end_date: '2025-01-01',
        created_at: '2026-08-01T00:00:00.000Z',
        updated_at: '2026-08-01T00:00:00.000Z',
        artist: {
          id: 'artist-member-past',
          name: '毕业成员',
          short_name: null,
          artist_type: 'person',
          parent_id: null,
          avatar_uri: null,
          background_uri: null,
          background_color: null,
          url: null,
          is_favorite: 0,
          created_at: '2026-08-01T00:00:00.000Z',
        },
      },
    ]);

    await act(async () => {
      renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>);
      await Promise.resolve();
      await Promise.resolve();
    });

    const moreButtons = renderer.root.findAllByProps({ accessibilityLabel: '更多' });
    await act(async () => {
      moreButtons[0].props.onPress();
    });

    const sheets = renderer.root.findAllByType(View).filter(
      (node) => node.props.testID === 'artist-attributes-sheet',
    );
    expect(sheets).toHaveLength(1);

    const sheetCards = sheets[0].findAllByType(View);
    const currentCard = sheetCards.find((node) => node.props.testID === 'artist-current-members-card');
    const pastCard = sheetCards.find((node) => node.props.testID === 'artist-past-members-card');
    expect(currentCard).toBeDefined();
    expect(pastCard).toBeDefined();
    expect(sheetCards.filter((node) => node.props.testID === 'artist-history-card')).toHaveLength(0);

    expect(textContents(currentCard!)).toEqual(expect.arrayContaining([
      '当前成员',
      '1 位',
      '现役成员',
      '更早 — 至今',
    ]));
    expect(textContents(pastCard!)).toEqual(expect.arrayContaining([
      '历史成员',
      '1 位',
      '毕业成员',
      '2020-01-01 — 2025-01-01',
    ]));
  });

  test('shows related groupmates as a horizontal avatar rail for person artists', async () => {
    mockDb.userConfig.getConfig.mockResolvedValue({ oshi_artist_id: 'artist-mate-2' });
    mockDb.artists.findCurrentGroupmates.mockResolvedValue([
      {
        id: 'artist-mate-1',
        name: '队友一',
        short_name: null,
        artist_type: 'person',
        parent_id: 'artist-group',
        avatar_uri: null,
        background_uri: null,
        background_color: null,
        url: null,
        is_favorite: 0,
        created_at: '2026-08-01T00:00:00.000Z',
      },
      {
        id: 'artist-mate-2',
        name: '队友二',
        short_name: '二号',
        artist_type: 'person',
        parent_id: 'artist-group',
        avatar_uri: null,
        background_uri: null,
        background_color: null,
        url: null,
        is_favorite: 0,
        created_at: '2026-08-01T00:00:00.000Z',
      },
    ]);

    await act(async () => {
      renderer = create(<GestureHandlerRootView><ArtistDetailScreen /></GestureHandlerRootView>);
      await Promise.resolve();
      await Promise.resolve();
    });

    const moreButtons = renderer.root.findAllByProps({ accessibilityLabel: '更多' });
    await act(async () => {
      moreButtons[0].props.onPress();
    });

    const sheets = renderer.root.findAllByType(View).filter(
      (node) => node.props.testID === 'artist-attributes-sheet',
    );
    expect(sheets).toHaveLength(1);

    const relatedCard = sheets[0].findAllByType(View).find(
      (node) => node.props.testID === 'artist-related-card',
    );
    expect(relatedCard).toBeDefined();
    const relatedTexts = textContents(relatedCard!);
    expect(relatedTexts).toEqual(expect.arrayContaining([
      '相关艺人',
      '2 位',
      '队友二',
      '队友一',
    ]));
    // 单推成员优先排列
    expect(relatedTexts.indexOf('队友二')).toBeLessThan(relatedTexts.indexOf('队友一'));
    expect(renderer.root.findAllByProps({ horizontal: true }).length).toBeGreaterThan(0);
  });
});
