import { NativeAddToolbar } from '../native-add-toolbar';
import React from 'react';
import { router, Stack } from 'expo-router';
import { AccessibilityInfo, FlatList, Platform, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ArtistsScreen from '../../../app/artists';
import { FilterSheet } from '../FilterSheet';
import { SearchFilterBar } from '../SearchFilterBar';

jest.mock('expo-linear-gradient', () => ({ LinearGradient: require('react-native').View }));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 100 }));

const mockDb = {
  artistCollections: {
    list: jest.fn().mockResolvedValue([{ id: 'tag', name: '事务所' }, { id: 'empty', name: '空标签' }]),
    resolveArtists: jest.fn(async (id: string) => id === 'tag' ? [{ id: 'group', manual: 1 }, { id: 'person', manual: 0 }] : []),
  },
  artists: {
    findAll: jest.fn().mockResolvedValue([
      { id: 'person', name: '个人艺人', artist_type: 'person', is_favorite: 0 },
      { id: 'group', name: '团体艺人', artist_type: 'group', is_favorite: 1 },
    ]),
    findCurrentGroupSummaries: jest.fn().mockResolvedValue([]),
  },
  cheki: { findDistinctArtistIds: jest.fn().mockResolvedValue(['person']) },
  events: { findDistinctArtistIds: jest.fn().mockResolvedValue(['group']) },
  userConfig: { getConfig: jest.fn().mockResolvedValue({ oshi_artist_id: null }) },
};

let mockSessionDb = { ...mockDb };
jest.mock('../../context/DBContext', () => ({ useDB: () => mockSessionDb }));
jest.mock('expo-router', () => ({
  Stack: {
    SearchBar: () => null,
    Screen: ({ options }: any) => options.headerRight?.() ?? null,
    Toolbar: Object.assign(({ children }: any) => children, {
      Menu: ({ children }: any) => children,
      MenuAction: () => null,
      Button: ({ children }: any) => children ?? null,
      Badge: () => null,
      Spacer: () => null,
    }),
  },
  router: { push: jest.fn() },
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('@expo/ui/community/menu', () => ({ MenuView: () => null }));
jest.mock('../SettingsMenu', () => ({ MenuCard: ({ children }: any) => children, MenuItem: () => null, SectionLabel: () => null }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn().mockResolvedValue('true') },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: (_, key) => key === 'toolsMenu' || key === 'settingsMenu' ? {} : '#000' }), isDark: false }),
}));
jest.mock('../../utils/windowMode', () => ({ useWindowMode: () => ({ isWide: false }) }));
jest.mock('../../../app/artists/[id]/index', () => ({ ArtistDetailScreen: () => null }));
jest.mock('../native-add-toolbar', () => ({ NativeAddToolbar: ({ leading }: any) => leading ?? null }));
jest.mock('../Oshi', () => ({ OshiAvatar: () => null, OshiBadge: () => null }));
jest.mock('../AppIcon', () => ({
  ...jest.requireActual('../AppIcon'),
  AppIcon: () => null,
}));
jest.mock('../FilterSheet', () => ({ FilterSheet: () => null }));
jest.mock('../SearchFilterBar', () => ({ SearchFilterBar: () => null }));
jest.mock('../FilteredEmptyState', () => ({ FilteredEmptyState: () => null }));
jest.mock('../../utils/haptics', () => ({ hapticError: jest.fn(), hapticFavoriteToggle: jest.fn() }));

describe('artist filter draft', () => {
  let renderer: ReactTestRenderer;
  const sheet = () => renderer.root.findByType(FilterSheet).props;
  const search = () => renderer.root.findByType(SearchFilterBar).props;
  const ids = () => renderer.root.findByType(FlatList).props.data.map((artist: { id: string }) => artist.id);

  beforeEach(async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue('25.0');
    jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(false);
    mockSessionDb = { ...mockDb };
    await act(async () => { renderer = create(<ArtistsScreen />); });
  });
  afterEach(() => { act(() => renderer.unmount()); jest.restoreAllMocks(); });

  test('toolbar is opaque and the list starts below it with a soft edge', () => {
    const toolbar = renderer.root.findByProps({ testID: 'artist-filter-toolbar' });
    expect(toolbar.props.style.backgroundColor).toBe('#000');
    expect(renderer.root.findAllByProps({ testID: 'artist-filter-edge' }).length).toBeGreaterThan(0);
    expect(renderer.root.findByType(FlatList).props.style).toBeUndefined();
    expect(renderer.root.findByType(FlatList).props.contentContainerStyle.paddingTop).toBe(12);
    expect(search().inputAppearance).toBe('outlined');
  });

  test('iOS 26 uses stacked native search while retaining native actions', async () => {
    act(() => renderer.unmount());
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue('26.0');
    await act(async () => { renderer = create(<ArtistsScreen />); });
    expect(renderer.root.findAllByType(SearchFilterBar)).toHaveLength(0);
    const nativeSearch = () => renderer.root.findByType(Stack.SearchBar).props;
    expect(nativeSearch().placement).toBe('stacked');
    expect(nativeSearch().allowToolbarIntegration).toBe(false);
    const options = renderer.root.findByType(Stack.Screen).props.options;
    expect(options.title).toBe('艺人管理');
    expect(options.headerTitle).toBeUndefined();
    expect(renderer.root.findAllByType(TouchableOpacity).filter((node) => node.props.accessibilityLabel === '全部筛选')).toHaveLength(0);
    expect(options.headerTransparent).toBe(true);
    const toolbar = renderer.root.findByProps({ testID: 'artist-filter-toolbar' });
    expect(toolbar.props.style.position).toBeUndefined();
    const list = renderer.root.findByType(FlatList);
    expect(list.props.contentContainerStyle.paddingTop).toBe(8);
    expect(list.props.contentInsetAdjustmentBehavior).toBe('automatic');
    expect(list.findAllByType(SearchFilterBar)).toHaveLength(0);
    expect(list.findAllByProps({ testID: 'artist-filter-toolbar' }).length).toBeGreaterThan(0);
    const filterButton = () => renderer.root.findByType(Stack.Toolbar.Button);
    expect(filterButton().props.icon).toBe('line.3.horizontal.decrease');
    expect(filterButton().props.selected).toBe(false);
    act(() => filterButton().props.onPress());
    expect(sheet().visible).toBe(true);
    expect(sheet().sections).toHaveLength(6);
    act(() => sheet().sections.find((section: any) => section.key === 'favorite').onChange('favorite'));
    act(() => sheet().onApply());
    expect(filterButton().props.selected).toBe(true);
    expect(renderer.root.findByType(Stack.Toolbar.Badge).props.children).toBe('1');
    expect(renderer.root.findAllByType(TouchableOpacity).filter((node) => node.props.accessibilityLabel === '移除筛选：已收藏')).toHaveLength(0);
    const favoriteShortcut = () => renderer.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === '只看已收藏')!;
    expect(favoriteShortcut().props.accessibilityState.selected).toBe(true);
    act(() => favoriteShortcut().props.onPress());
    expect(ids()).toEqual(['person', 'group']);
    act(() => favoriteShortcut().props.onPress());
    act(() => filterButton().props.onPress());
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    expect(filterButton().props.selected).toBe(false);
    act(() => nativeSearch().onChangeText({ nativeEvent: { text: '个人' } }));
    expect(ids()).toEqual(['person']);
    act(() => nativeSearch().onChangeText({ nativeEvent: { text: '' } }));
    expect(ids()).toEqual(['person', 'group']);
    act(() => nativeSearch().onChangeText({ nativeEvent: { text: '团体' } }));
    act(() => nativeSearch().onCancelButtonPress());
    expect(ids()).toEqual(['person', 'group']);
  });

  test('reduced transparency removes the translucent edge', async () => {
    act(() => renderer.unmount());
    jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(true);
    await act(async () => { renderer = create(<ArtistsScreen />); });
    expect(renderer.root.findAllByProps({ testID: 'artist-filter-edge' })).toHaveLength(0);
  });

  test('quick filters open directly and reset only their own condition', () => {
    const press = (label: string) => act(() => renderer.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === label)!.props.onPress());
    expect(search().showFilterButton).toBe(false);
    press('只看已收藏');
    expect(sheet().visible).toBe(false);
    expect(ids()).toEqual(['group']);
    press('只看已收藏');
    expect(ids()).toEqual(['person', 'group']);
    press('只看已收藏');
    expect(ids()).toEqual(['group']);
    press('按标签筛选');
    expect(sheet().sections.map((section: any) => section.key)).toEqual(['tag']);
    act(() => sheet().sections[0].onValuesChange(['empty']));
    act(() => sheet().onClose());
    press('按标签筛选');
    expect(sheet().sections[0].values).toEqual([]);
    act(() => sheet().sections[0].onValuesChange(['empty']));
    act(() => sheet().onApply());
    expect(ids()).toEqual([]);
    press('按标签筛选');
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    expect(ids()).toEqual(['group']);
    expect(search().activeFilters.map((chip: any) => chip.label)).toEqual(['已收藏']);
    press('全部筛选');
    expect(sheet().sections).toHaveLength(6);
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
  });

  test('the artist toolbar creates an artist', () => {
    const button = renderer.root.findByType(NativeAddToolbar);
    expect(button.props.accessibilityLabel).toBe('新建艺人');
    act(() => button.props.onPress());
    expect(router.push).toHaveBeenLastCalledWith('/artists/new');
  });

  test('applies favorite status only on apply, restores canceled drafts, and clears its chip', () => {
    const favorite = () => sheet().sections.find((section: any) => section.key === 'favorite');
    act(() => search().onOpenFilter());
    act(() => favorite().onChange('favorite'));
    expect(ids()).toEqual(['person', 'group']);
    act(() => sheet().onApply());
    expect(ids()).toEqual(['group']);
    expect(search().activeFilters[0].label).toBe('已收藏');
    act(() => search().onOpenFilter());
    act(() => favorite().onChange('not_favorite'));
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(favorite().value).toBe('favorite');
    act(() => favorite().onChange('not_favorite'));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person']);
    act(() => search().activeFilters[0].onPress());
    expect(ids()).toEqual(['person', 'group']);
    act(() => search().onOpenFilter());
    act(() => favorite().onChange('favorite'));
    act(() => sheet().onReset());
    expect(favorite().value).toBeNull();
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
  });

  test('filters by resolved tag members, combines conditions, and preserves the draft workflow', () => {
    const tag = () => sheet().sections.find((section: any) => section.key === 'tag');
    act(() => search().onOpenFilter());
    expect(tag().options).toEqual([{ value: 'tag', label: '事务所' }, { value: 'empty', label: '空标签' }]);
    act(() => tag().onValuesChange(['empty']));
    expect(ids()).toEqual(['person', 'group']);
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(tag().values).toEqual([]);
    act(() => tag().onValuesChange(['tag']));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
    expect(search().activeFilters[0].label).toBe('事务所');
    act(() => search().onOpenFilter());
    act(() => sheet().sections.find((section: any) => section.key === 'type').onChange('person'));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person']);
    act(() => search().onOpenFilter());
    act(() => tag().onValuesChange(['empty']));
    act(() => sheet().onApply());
    expect(ids()).toEqual([]);
    act(() => search().activeFilters.find((chip: any) => chip.id === 'tag:empty').onPress());
    expect(ids()).toEqual(['person']);
    act(() => search().onOpenFilter());
    act(() => tag().onValuesChange(['tag']));
    act(() => sheet().onApply());
    act(() => search().onOpenFilter());
    act(() => sheet().onReset());
    expect(tag().values).toEqual([]);
    expect(ids()).toEqual(['person']);
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
  });

  test('matches any selected tag and removes only the chosen chip', () => {
    const tag = () => sheet().sections.find((section: any) => section.key === 'tag');
    act(() => search().onOpenFilter());
    expect(tag().multiple).toBe(true);
    act(() => tag().onValuesChange(['tag', 'empty']));
    expect(tag().values).toEqual(['tag', 'empty']);
    expect(sheet().title).toBe('全部筛选');
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
    const filterButtons = renderer.root.findAllByType(TouchableOpacity).filter((node) =>
      ['按标签筛选', '移除筛选：事务所', '移除筛选：空标签', '只看已收藏'].includes(node.props.accessibilityLabel)
    );
    expect(filterButtons.map((node) => node.props.accessibilityLabel)).toEqual([
      '按标签筛选', '移除筛选：事务所', '移除筛选：空标签', '只看已收藏',
    ]);
    act(() => filterButtons[1].props.onPress());
    expect(ids()).toEqual([]);
    act(() => search().onOpenFilter());
    expect(tag().values).toEqual(['empty']);
    act(() => tag().onValuesChange(['tag', 'empty']));
    act(() => sheet().sections.find((section: any) => section.key === 'favorite').onChange('favorite'));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['group']);
  });

  test('retains applied filters and search after leaving the route but discards unapplied drafts', async () => {
    act(() => search().onKeywordChange('艺人'));
    act(() => search().onOpenFilter());
    act(() => sheet().sections.find((section: any) => section.key === 'tag').onValuesChange(['tag', 'empty']));
    act(() => sheet().sections.find((section: any) => section.key === 'favorite').onChange('favorite'));
    act(() => sheet().onApply());
    act(() => search().onOpenFilter());
    act(() => sheet().sections.find((section: any) => section.key === 'favorite').onChange('not_favorite'));
    act(() => renderer.unmount());
    await act(async () => { renderer = create(<ArtistsScreen />); });
    expect(ids()).toEqual(['group']);
    expect(search().keyword).toBe('艺人');
    expect(sheet().visible).toBe(false);
    act(() => search().onOpenFilter());
    expect(sheet().sections.find((section: any) => section.key === 'favorite').value).toBe('favorite');
    expect(sheet().sections.find((section: any) => section.key === 'tag').values).toEqual(['tag', 'empty']);
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    act(() => renderer.unmount());
    await act(async () => { renderer = create(<ArtistsScreen />); });
    expect(ids()).toEqual(['person', 'group']);
    expect(search().activeFilters).toEqual([]);
  });

  test('changes the list only on apply and restores applied values after cancel', () => {
    act(() => search().onOpenFilter());
    act(() => sheet().sections.find((section: any) => section.key === 'type').onChange('person'));
    expect(ids()).toEqual(['person', 'group']);
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(sheet().sections.find((section: any) => section.key === 'type').value).toBeNull();
    act(() => sheet().sections.find((section: any) => section.key === 'type').onChange('person'));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person']);
    expect(sheet().visible).toBe(false);
    act(() => search().onOpenFilter());
    act(() => sheet().sections.find((section: any) => section.key === 'type').onChange('group'));
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(sheet().sections.find((section: any) => section.key === 'type').value).toBe('person');
    expect(ids()).toEqual(['person']);
  });

  test('reset edits only the draft and keeps the page search', () => {
    act(() => search().onOpenFilter());
    act(() => sheet().sections.find((section: any) => section.key === 'type').onChange('person'));
    act(() => sheet().onApply());
    act(() => search().onKeywordChange('艺人'));
    act(() => search().onOpenFilter());
    act(() => sheet().onReset());
    expect(ids()).toEqual(['person']);
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(sheet().sections.find((section: any) => section.key === 'type').value).toBe('person');
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
    expect(search().keyword).toBe('艺人');
  });
});
