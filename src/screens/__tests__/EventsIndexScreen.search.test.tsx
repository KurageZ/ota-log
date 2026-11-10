import React from 'react';
import { Platform, SectionList } from 'react-native';
import { Stack } from 'expo-router';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import EventsIndexScreen from '../../../app/events';
import { FilterSheet } from '../../components/FilterSheet';
import { SearchFilterBar } from '../../components/SearchFilterBar';

const mockRouter = { push: jest.fn(), setParams: jest.fn() };
const mockDb = {
  artists: { findAll: jest.fn(async () => []) },
  events: {
    findDistinctArtistIds: jest.fn(async () => []),
    findFiltered: jest.fn(async () => []),
  },
  userConfig: { getConfig: jest.fn(async () => ({ oshi_artist_id: null })) },
};
let mockWide = false;
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('expo-router', () => ({
  Stack: {
    Screen: () => null,
    SearchBar: () => null,
    Toolbar: Object.assign(({ children }: any) => children, {
      Button: ({ children }: any) => children ?? null,
      Badge: () => null,
      Spacer: () => null,
    }),
  },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({}),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }), isDark: false }),
}));
jest.mock('../../utils/windowMode', () => ({ useWindowMode: () => ({ isWide: mockWide, mode: mockWide ? 'wide' : 'compact' }) }));
jest.mock('../../../app/events/[id]', () => ({ EventDetailScreen: () => null }));
jest.mock('../../components/EventCard', () => ({ EventCard: () => null }));
jest.mock('../../components/FilterSheet', () => ({ FilterSheet: () => null }));
jest.mock('../../components/ChekiDatePicker', () => ({ ChekiDatePicker: () => null }));
jest.mock('../../components/DateFilterHeader', () => ({ DateFilterHeader: () => null }));
jest.mock('../../components/SearchFilterBar', () => ({ SearchFilterBar: () => null }));
jest.mock('../../components/FilteredEmptyState', () => ({ FilteredEmptyState: () => null }));
jest.mock('../../components/AppIcon', () => ({ AppIcon: () => null, getAppIconSFSymbol: () => 'line.3.horizontal.decrease' }));

describe('events native search', () => {
  let tree: ReactTestRenderer;
  beforeEach(async () => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'ios');
    mockWide = false;
    await act(async () => { tree = create(<EventsIndexScreen />); });
  });
  afterEach(() => {
    act(() => tree.unmount());
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  const search = () => tree.root.findByType(Stack.SearchBar).props;
  const sheet = () => tree.root.findByType(FilterSheet).props;

  test('search and cancel update the query while filter reset keeps the search', async () => {
    expect(tree.root.findAllByType(SearchFilterBar)).toHaveLength(0);
    expect(search().hideWhenScrolling).toBe(true);
    expect(search().placement).toBe('stacked');
    expect(tree.root.findByType(Stack.Screen).props.options.headerTransparent).toBe(true);
    expect(tree.root.findByType(SectionList).props.contentInsetAdjustmentBehavior).toBe('automatic');

    act(() => search().onChangeText({ nativeEvent: { text: '新宿' } }));
    await act(async () => { jest.advanceTimersByTime(250); });
    expect(mockDb.events.findFiltered).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '新宿' }));

    act(() => tree.root.findAllByType(Stack.Toolbar.Button).find((button) => button.props.accessibilityLabel === '筛选')!.props.onPress());
    expect(sheet().visible).toBe(true);
    const status = () => sheet().sections.find((section: any) => section.key === 'other').chipGroups.find((group: any) => group.key === 'status');
    const selectedStatus = status().options[0].value;
    act(() => status().onValuesChange([selectedStatus]));
    act(() => sheet().onApply());
    expect(mockDb.events.findFiltered).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '新宿', statuses: [selectedStatus] }));
    expect(tree.root.findByType(Stack.Toolbar.Badge).props.children).toBe('1');
    act(() => tree.root.findAllByType(Stack.Toolbar.Button).find((button) => button.props.accessibilityLabel.startsWith('筛选'))!.props.onPress());
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    expect(mockDb.events.findFiltered).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '新宿', statuses: [] }));

    act(() => search().onCancelButtonPress());
    await act(async () => { jest.advanceTimersByTime(250); });
    expect(mockDb.events.findFiltered).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: undefined }));
  });

  test.each(['android', 'wide'])('%s keeps search inside the content pane', async (mode) => {
    act(() => tree.unmount());
    jest.replaceProperty(Platform, 'OS', mode === 'android' ? 'android' : 'ios');
    mockWide = mode === 'wide';
    await act(async () => { tree = create(<EventsIndexScreen />); });
    expect(tree.root.findAllByType(Stack.SearchBar)).toHaveLength(0);
    expect(tree.root.findByType(SearchFilterBar).props.onKeywordChange).toEqual(expect.any(Function));
  });
});
