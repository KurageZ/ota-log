import { MenuView } from '@expo/ui/community/menu';
import React from 'react';
import { ArtistCollectionsScreen } from '../../screens/ArtistCollectionsScreen';
import { router, Stack } from 'expo-router';
import { FlatList } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ArtistsScreen from '../../../app/artists';
import { FilterSheet } from '../FilterSheet';
import { SearchFilterBar } from '../SearchFilterBar';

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
    Screen: ({ options }: any) => options.headerRight?.() ?? null,
    Toolbar: Object.assign(({ children }: any) => children, {
      Menu: ({ children }: any) => children,
      MenuAction: () => null,
      Button: () => null,
      Spacer: () => null,
    }),
  },
  router: { push: jest.fn() },
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('@expo/ui/community/menu', () => ({ MenuView: () => null }));
jest.mock('../../screens/ArtistCollectionsScreen', () => ({ ArtistCollectionsScreen: () => null }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn().mockResolvedValue('true') },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }), isDark: false }),
}));
jest.mock('../../utils/windowMode', () => ({ useWindowMode: () => ({ isWide: false }) }));
jest.mock('../../../app/artists/[id]/index', () => ({ ArtistDetailScreen: () => null }));
jest.mock('../native-add-toolbar', () => ({ NativeAddToolbar: () => null }));
jest.mock('../Oshi', () => ({ OshiAvatar: () => null, OshiBadge: () => null }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null, getAppIconSFSymbol: () => 'ellipsis' }));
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
    mockSessionDb = { ...mockDb };
    await act(async () => { renderer = create(<ArtistsScreen />); });
  });
  afterEach(() => { act(() => renderer.unmount()); });

  test('switches to collections and changes the create action without opening another page', () => {
    const actions = () => renderer.root.findAllByType(Stack.Toolbar.MenuAction);
    const createButton = () => renderer.root.findByType(Stack.Toolbar.Button).props;
    expect(renderer.root.findByType(Stack.Toolbar).props.placement).toBe('right');
    expect(renderer.root.findAllByType(MenuView)).toHaveLength(0);
    expect(actions().map((action) => action.props.children)).toEqual(['全部艺人', '标签']);
    expect(createButton().accessibilityLabel).toBe('新建艺人');
    act(() => actions()[1].props.onPress());
    expect(renderer.root.findByType(ArtistCollectionsScreen).props.embedded).toBe(true);
    expect(renderer.root.findAllByType(SearchFilterBar)).toHaveLength(0);
    expect(actions()[1].props.isOn).toBe(true);
    expect(createButton().accessibilityLabel).toBe('新建标签');
    act(() => createButton().onPress());
    expect(router.push).toHaveBeenLastCalledWith('/artist-collections/new');
    act(() => actions()[0].props.onPress());
    expect(renderer.root.findAllByType(ArtistCollectionsScreen)).toHaveLength(0);
    expect(createButton().accessibilityLabel).toBe('新建艺人');
    act(() => createButton().onPress());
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
    act(() => tag().onChange('empty'));
    expect(ids()).toEqual(['person', 'group']);
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(tag().value).toBeNull();
    act(() => tag().onChange('tag'));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
    expect(search().activeFilters[0].label).toBe('事务所');
    act(() => search().onOpenFilter());
    act(() => sheet().sections[0].onChange('person'));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person']);
    act(() => search().onOpenFilter());
    act(() => tag().onChange('empty'));
    act(() => sheet().onApply());
    expect(ids()).toEqual([]);
    act(() => search().activeFilters.find((chip: any) => chip.id === 'tag:empty').onPress());
    expect(ids()).toEqual(['person']);
    act(() => search().onOpenFilter());
    act(() => tag().onChange('tag'));
    act(() => sheet().onApply());
    act(() => search().onOpenFilter());
    act(() => sheet().onReset());
    expect(tag().value).toBeNull();
    expect(ids()).toEqual(['person']);
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
  });

  test('retains applied filters and search after leaving the route but discards unapplied drafts', async () => {
    act(() => search().onKeywordChange('艺人'));
    act(() => search().onOpenFilter());
    act(() => sheet().sections.find((section: any) => section.key === 'tag').onChange('tag'));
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
    expect(sheet().sections.find((section: any) => section.key === 'tag').value).toBe('tag');
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    act(() => renderer.unmount());
    await act(async () => { renderer = create(<ArtistsScreen />); });
    expect(ids()).toEqual(['person', 'group']);
    expect(search().activeFilters).toEqual([]);
  });

  test('retains the tag view across route remounts', async () => {
    act(() => renderer.root.findAllByType(Stack.Toolbar.MenuAction)[1].props.onPress());
    act(() => renderer.unmount());
    await act(async () => { renderer = create(<ArtistsScreen />); });
    expect(renderer.root.findByType(ArtistCollectionsScreen).props.embedded).toBe(true);
  });

  test('changes the list only on apply and restores applied values after cancel', () => {
    act(() => search().onOpenFilter());
    act(() => sheet().sections[0].onChange('person'));
    expect(ids()).toEqual(['person', 'group']);
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(sheet().sections[0].value).toBeNull();
    act(() => sheet().sections[0].onChange('person'));
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person']);
    expect(sheet().visible).toBe(false);
    act(() => search().onOpenFilter());
    act(() => sheet().sections[0].onChange('group'));
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(sheet().sections[0].value).toBe('person');
    expect(ids()).toEqual(['person']);
  });

  test('reset edits only the draft and keeps the page search', () => {
    act(() => search().onOpenFilter());
    act(() => sheet().sections[0].onChange('person'));
    act(() => sheet().onApply());
    act(() => search().onKeywordChange('艺人'));
    act(() => search().onOpenFilter());
    act(() => sheet().onReset());
    expect(ids()).toEqual(['person']);
    act(() => sheet().onClose());
    act(() => search().onOpenFilter());
    expect(sheet().sections[0].value).toBe('person');
    act(() => sheet().onReset());
    act(() => sheet().onApply());
    expect(ids()).toEqual(['person', 'group']);
    expect(search().keyword).toBe('艺人');
  });
});
