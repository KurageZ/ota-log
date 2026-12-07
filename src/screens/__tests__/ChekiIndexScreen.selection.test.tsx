import React from 'react';
import { BackHandler, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ChekiIndexScreen, { buildRecordLayouts } from '../ChekiIndexScreen';

test.each([107, 140])('positions distant records across uneven months with card height %i', (height) => {
  const month = { type: 'recordSectionHeader' } as const;
  const card = { type: 'record' } as const;
  const layouts = buildRecordLayouts([month, ...Array(500).fill(card), month, card], 80, 51, height);
  expect(layouts[502]).toEqual({ index: 502, length: height, offset: 80 + 2 * 51 + 500 * height });
  expect(layouts[501]).toEqual({ index: 501, length: 51, offset: 80 + 51 + 500 * height });
});
import { BottomSheetDialog } from '../../components/BottomSheetDialog';
import { ChekiBatchEditSheet } from '../../components/ChekiBatchEditSheet';
import { Stack } from 'expo-router';
import { MenuItem } from '../../components/SettingsMenu';

const mockRecord = { id: 'record', artist_id: null, event_id: null, date: '2026-10-19', quantity: 2, notes: null, created_at: '2026-10-19', updated_at: '2026-10-19' };
const mockItems = ['one', 'two'].map((id, sort_order) => ({
  id, record_id: 'record', sort_order, unit_price: 0, spec: 'square', is_favorite: 0, notes: null,
  created_at: '2026-10-19', updated_at: '2026-10-19', record: mockRecord,
  images: [{ id: `image-${id}`, item_id: id, side: 'front', photo_uri: `file:///${id}.jpg` }],
}));
const mockDb = {
  chekiTags: { list: async () => [], entries: async () => [] },
  chekiRecords: { findBrowseItems: async () => mockItems, findRecords: async () => [{ ...mockRecord, items: mockItems }] },
  artists: { findAll: async () => [] }, events: { findAll: async () => [] },
  userConfig: { getConfig: async () => ({ oshi_artist_id: null }) },
};
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('expo-router', () => {
  const React = require('react');
  const Toolbar = Object.assign(({ children }: any) => <>{children}</>, { Button: 'ToolbarButton', Spacer: () => null, Badge: 'ToolbarBadge' });
  return { Stack: { Screen: () => null, SearchBar: 'NativeSearchBar', Toolbar }, router: { setParams: jest.fn() },
    useLocalSearchParams: () => ({}), useFocusEffect: (callback: () => void) => React.useEffect(callback, [callback]) };
});
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: require('react-native').View }, cubicBezier: () => 'ease-out' }));
jest.mock('react-native/Libraries/Lists/FlatList', () => {
  const React = require('react');
  return ({
  __esModule: true,
  default: ({ data, renderItem, ListHeaderComponent }: any) => <>{ListHeaderComponent}{data.map((item: any, index: number) => <React.Fragment key={item.key}>{renderItem({ item, index })}</React.Fragment>)}</>,
}); });
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View, ScrollView } = require('react-native');
  return {
    BottomSheetModal: React.forwardRef(({ children, onDismiss }: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => onDismiss() }), [onDismiss]);
      return <View>{children}</View>;
    }),
    BottomSheetBackdrop: View, BottomSheetFooter: View, BottomSheetView: View, BottomSheetScrollView: ScrollView,
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), isDark: false, chekiDisplayMode: 'original', chekiFillGaps: true }) }));
jest.mock('../../navigation/floatingTabBar', () => ({ useFloatingTabBarSpacing: () => ({ contentBottomPadding: 0 }) }));
jest.mock('../../navigation/FloatingTabBarVisibility', () => ({ useFloatingTabBarScroll: () => ({}) }));
jest.mock('../../components/AndroidCollapsibleTabHeader', () => ({
  useAndroidCollapsibleTabHeader: () => ({ scrollProps: {} }), AndroidCompactTabHeader: () => null, AndroidLargeTabTitle: () => null,
}));
jest.mock('../../utils/useReducedMotionEnabled', () => ({ useReducedMotionEnabled: () => false }));
jest.mock('../../utils/haptics', () => ({ hapticToggle: jest.fn() }));
jest.mock('../../utils/chekiViewPreferences', () => {
  const actual = jest.requireActual('../../utils/chekiViewPreferences');
  return { ...actual, loadChekiViewPreferences: async () => ({ ...actual.DEFAULT_CHEKI_VIEW_PREFERENCES, albumGrouping: 'none' }) };
});
jest.mock('../../components/ChekiAlbumThumbnail', () => ({
  CHEKI_BARE_THUMBNAIL_RADIUS: 4, CHEKI_GRID_GAP: 4, CHEKI_SQUARE_GRID_GAP: 4,
  ChekiGridThumbnail: () => null, useChekiAlbumGridLayout: () => ({ columns: 3, itemWidth: 100, itemHeight: 100 }),
}));
jest.mock('../../components/AppIcon', () => ({ AppIcon: () => null, getAppIconSFSymbol: () => 'ellipsis' }));
jest.mock('../../components/Oshi', () => ({ OshiAvatar: () => null, OshiBadge: () => null }));
jest.mock('../../components/ChekiBatchEditSheet', () => ({ ChekiBatchEditSheet: () => null }));
jest.mock('../../components/ChekiViewerModal', () => ({ ChekiViewerModal: () => null }));
jest.mock('../../components/ChekiRecordListItem', () => ({ ChekiRecordListItem: () => null }));
jest.mock('../../components/SearchFilterBar', () => ({ SearchFilterBar: () => null }));
jest.mock('../../components/FilterSheet', () => ({ FilterSheet: () => null }));
jest.mock('../../components/ChekiDatePicker', () => ({ ChekiDatePicker: () => null }));
jest.mock('../../components/DateFilterHeader', () => ({ DateFilterHeader: () => null }));
jest.mock('../../components/FilteredEmptyState', () => ({ FilteredEmptyState: () => null }));
jest.mock('../../components/mode-choice-buttons', () => ({ ModeChoiceButtons: () => null }));

test('Back closes the action sheet after select-all, retains selection, then exits selection without reopening the sheet', async () => {
  const listeners: Array<() => boolean | null | undefined> = [];
  const subscription = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, callback) => {
    const listener = () => callback({} as Parameters<typeof callback>[0]);
    listeners.push(listener);
    return { remove: () => { const index = listeners.indexOf(listener); if (index >= 0) listeners.splice(index, 1); } };
  });
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<ChekiIndexScreen />); });
    const photos = () => tree.root.findAllByType(TouchableOpacity).filter((node) => node.props.accessibilityLabel === '拍立得图片');
    const actions = () => tree.root.findAllByType(BottomSheetDialog).find((node) => node.props.title.startsWith('已选择'))!;
    const back = () => act(() => { for (const listener of [...listeners].reverse()) { if (listener()) break; } });
    expect(photos()).toHaveLength(2);
    act(() => photos()[0].props.onLongPress());
    act(() => tree.root.findAll((node) => node.props.accessibilityLabel === '多选操作' && typeof node.props.onPress === 'function')[0].props.onPress());
    expect(actions().props.visible).toBe(true);
    act(() => tree.root.findAllByType(MenuItem).find((node) => node.props.label === '全选当前结果')!.props.onPress());
    expect(photos().every((node) => node.props.accessibilityState.checked)).toBe(true);
    back();
    expect(actions().props.visible).toBe(false);
    expect(photos().every((node) => node.props.accessibilityRole === 'checkbox' && node.props.accessibilityState.checked)).toBe(true);
    back();
    expect(photos().every((node) => node.props.accessibilityRole === 'button')).toBe(true);
    act(() => photos()[0].props.onLongPress());
    expect(actions().props.visible).toBe(false);
  } finally {
    if (tree) act(() => tree.unmount());
    subscription.mockRestore();
  }
});

test('tag entry points are removed and selection opens the shared batch editor', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ChekiIndexScreen />); });
  const menus = () => tree.root.findAllByType(MenuItem);
  expect(menus().some((node) => ['拍立得标签', '批量标签'].includes(node.props.label))).toBe(false);
  act(() => tree.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === '拍立得图片')!.props.onLongPress());
  act(() => menus().find((node) => node.props.label === '批量编辑')!.props.onPress());
  expect(tree.root.findByType(ChekiBatchEditSheet).props.selectedIds).toEqual(['one']);
  expect(tree.root.findByType(ChekiBatchEditSheet).props.tags).toEqual([]);
  act(() => tree.unmount());
});


test('native search filters photos and cancel clears the keyword', async () => {
  jest.useFakeTimers();
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<ChekiIndexScreen />); });
    const photos = () => tree.root.findAllByType(TouchableOpacity).filter((node) => node.props.accessibilityLabel === '拍立得图片');
    expect(photos()).toHaveLength(2);
    act(() => tree.root.findByType(Stack.SearchBar).props.onChangeText({ nativeEvent: { text: 'no-match-keyword' } }));
    await act(async () => { jest.advanceTimersByTime(200); });
    expect(photos()).toHaveLength(0);
    act(() => tree.root.findByType(Stack.SearchBar).props.onCancelButtonPress());
    await act(async () => { jest.advanceTimersByTime(200); });
    expect(photos()).toHaveLength(2);
    act(() => tree.root.findAll((node) => node.props.accessibilityLabel === '筛选' && typeof node.props.onPress === 'function')[0].props.onPress());
  } finally {
    if (tree) act(() => tree.unmount());
    jest.useRealTimers();
  }
});
