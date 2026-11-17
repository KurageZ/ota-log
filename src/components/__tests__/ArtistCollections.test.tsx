import { AppSwitch } from '../AppSwitch';
import { ArtistCollectionsScreen } from '../../screens/ArtistCollectionsScreen';
import { OshiAvatar } from '../Oshi';
import { TrendBarChart } from '../TrendBarChart';
import React from 'react';
import { Alert, FlatList, SectionList, Platform, Text, TextInput, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import SegmentedControl from '@expo/ui/community/segmented-control';
import { Stack, router } from 'expo-router';
import ArtistCollectionEditor from '../../screens/ArtistCollectionEditor';
import ArtistCollectionDetailScreen from '../../../app/artist-collections/[id]';
import { ArtistSearchPicker } from '../ArtistSearchPicker';
import { StatsRangePicker } from '../StatsRangePicker';
import { showOperationFailedAlert } from '../../utils/failureAlert';
import { NativeTextToolbar } from '../native-text-toolbar';

const mockArtist = { avatar_uri: null, aliases: [], id: 'person', name: '个人', artist_type: 'person', manual: 0, sourceNames: ['团体'] };
const mockDb = {
  artists: { findById: jest.fn(async () => mockArtist), findAll: jest.fn(async () => [mockArtist]) },
  artistCollections: {
    list: jest.fn(async () => [{ id: 'collection', name: '标签', auto_include_members: 1 }]),
    get: jest.fn(async () => ({ id: 'collection', name: '标签', auto_include_members: 1 })),
    resolveArtists: jest.fn(async () => [mockArtist]),
    statistics: jest.fn(async () => ({ activityCount: 1, ticketSpend: 100, missingTicketCount: 0, chekiCount: 2, chekiSpend: 100, ranking: [], trend: [] as Array<{ date: string; activityCount: number; chekiCount: number }> })),
    delete: jest.fn(async () => {}),
    save: jest.fn(async () => 'collection'),
  },
  userConfig: { getConfig: jest.fn(async () => ({ oshi_artist_id: 'person' })) },
};
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('expo-router', () => ({
  Stack: {
    Screen: () => null,
    Toolbar: Object.assign(({ children }: { children: React.ReactNode }) => children, { Button: require('react-native').TouchableOpacity }),
  },
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: () => ({ id: 'collection' }),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }), isDark: false }) }));
jest.mock('../adaptive/AppContainers', () => ({
  ...jest.requireActual('../adaptive/AppContainers'), ReadingContainer: require('react-native').View,
}));
let mockWidth = 390;
jest.mock('../../utils/contentWidth', () => ({ useContentWidth: () => mockWidth }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 34 }) }));
jest.mock('@gorhom/bottom-sheet', () => ({ BottomSheetTextInput: require('react-native').TextInput }));
jest.mock('../BottomSheetDialog', () => ({
  BottomSheetDialog: ({ visible, children, footer }: any) => visible ? <>{children}{footer}</> : null,
  BottomSheetAction: ({ label, onPress, disabled }: any) => {
    const { TouchableOpacity, Text } = require('react-native');
    return <TouchableOpacity accessibilityLabel={label} onPress={onPress} disabled={disabled}><Text>{label}</Text></TouchableOpacity>;
  },
}));
jest.mock('../ArtistSearchPicker', () => ({ ArtistSearchPicker: () => null }));
jest.mock('../StatsRangePicker', () => ({ StatsRangePicker: () => null }));
jest.mock('../TrendBarChart', () => ({ TrendBarChart: () => null }));
jest.mock('../ArtistRankingList', () => ({ ArtistRankingList: () => null }));
jest.mock('../Oshi', () => ({ OshiAvatar: () => null, OshiBadge: () => null }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null, getAppIconSFSymbol: () => 'plus' }));
jest.mock('@expo/ui/community/segmented-control', () => () => null);
jest.mock('../../utils/failureAlert', () => ({ showOperationFailedAlert: jest.fn() }));

describe('artist collection screens', () => {
  let renderer: ReactTestRenderer;
  const button = (label: string) => renderer.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === label)!;
  const showStats = () => act(() => renderer.root.findAllByType(SegmentedControl)[0].props.onChange({ nativeEvent: { selectedSegmentIndex: 1 } }));
  beforeEach(() => { jest.clearAllMocks(); mockWidth = 390; });
  afterEach(() => { if (renderer) act(() => renderer.unmount()); jest.restoreAllMocks(); });

  test('whole card contains preview, count and navigation', async () => {
    await act(async () => { renderer = create(<ArtistCollectionsScreen />); });
    const button = renderer.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === '查看标签标签，收录 1 位艺人')!;
    expect(button.findAllByType(OshiAvatar)).toHaveLength(1);
    expect(button.findAllByType(Text).some((node) => node.props.children === '收录 1 位艺人')).toBe(true);
    act(() => button.props.onPress());
    expect(router.push).toHaveBeenCalledWith('/artist-collections/collection');
  });

  test('search keeps partial matches and creates a tag from the query, preserving failed drafts', async () => {
    await act(async () => { renderer = create(<ArtistCollectionsScreen artistId="person" />); });
    expect(renderer.root.findByType(FlatList).props.numColumns).toBe(2);
    const search = renderer.root.findByType(TextInput);
    act(() => search.props.onChangeText('标'));
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
    mockDb.artistCollections.save.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => button('新建标签标').props.onPress());
    expect(renderer.root.findByType(TextInput)).toBe(search);
    expect(search.props.value).toBeUndefined();
    expect(search.props.defaultValue).toBe('');
    await act(async () => button('新建标签标').props.onPress());
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith(null, '标', ['person'], true);
    expect(renderer.root.findByType(TextInput)).not.toBe(search);
    expect(renderer.root.findByType(TextInput).props.defaultValue).toBe('');
    mockWidth = 800;
    act(() => renderer.update(<ArtistCollectionsScreen artistId="person" />));
    expect(renderer.root.findByType(FlatList).props.numColumns).toBe(4);
  });

  test('header creation opens a name sheet and closes after saving', async () => {
    await act(async () => { renderer = create(<ArtistCollectionsScreen />); });
    act(() => button('新建标签').props.onPress());
    const input = () => renderer.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === '标签名称')!;
    expect(button('创建标签').props.disabled).toBe(true);
    act(() => input().props.onChangeText('新标签'));
    await act(async () => button('创建标签').props.onPress());
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith(null, '新标签', [], true);
    expect(button('创建标签')).toBeUndefined();
  });

  test('detail uses single-column artist rows and opens artist details', async () => {
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    const list = renderer.root.findByType(SectionList);
    expect(list.props.numColumns).toBeUndefined();
    expect(list.props.columnWrapperStyle).toBeUndefined();
    const row = button('个人，随 团体 包含');
    expect(row.findByType(OshiAvatar).props.size).toBe(40);
    expect(row.findByType(OshiAvatar).props.isOshi).toBe(true);
    act(() => row.props.onPress());
    expect(router.push).toHaveBeenCalledWith('/artists/person');
  });

  test('detail searches members and retains selected additions across searches', async () => {
    const extra = { ...mockArtist, id: 'second', name: '另一个人' };
    mockDb.artists.findAll.mockResolvedValueOnce([mockArtist, extra]);
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    expect(renderer.root.findAllByType(Text).some((node) => node.props.children === '已完成活动')).toBe(false);
    act(() => button('标签操作').props.onPress());
    expect(button('多选移出').props.disabled).toBe(true);
    act(() => button('添加艺人').props.onPress());
    act(() => renderer.root.findByType(TextInput).props.onChangeText('另一个人'));
    act(() => button('另一个人').props.onPress());
    act(() => renderer.root.findByType(TextInput).props.onChangeText('个人'));
    expect(button('添加所选 1 位')).toBeDefined();
    mockDb.artistCollections.save.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => button('添加所选 1 位').props.onPress());
    expect(button('添加所选 1 位')).toBeDefined();
    await act(async () => button('添加所选 1 位').props.onPress());
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith('collection', '标签', ['second']);
  });

  test('removal only offers manual members and keeps the other manual entries', async () => {
    const first = { ...mockArtist, id: 'first', name: '第一个人', manual: 1, sourceNames: [] };
    const second = { ...first, id: 'second', name: '第二个人' };
    mockDb.artistCollections.resolveArtists.mockResolvedValueOnce([first, second, mockArtist]);
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    act(() => button('标签操作').props.onPress());
    act(() => button('多选移出').props.onPress());
    expect(renderer.root.findByType(SectionList).props.sections.flatMap((section: any) => section.data.map((artist: any) => artist.id))).toEqual(['first', 'second']);
    act(() => button('第一个人').props.onPress());
    await act(async () => button('移出所选 1 位').props.onPress());
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith('collection', '标签', ['second']);
  });

  test('actions save the automatic inclusion switch and renders separate inclusion headings', async () => {
    mockDb.artistCollections.resolveArtists.mockResolvedValueOnce([{ ...mockArtist, id: 'group', name: '团体', manual: 1, sourceNames: [] }, mockArtist]);
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    expect(renderer.root.findByType(SectionList).props.sections.map((section: any) => section.title)).toEqual(['手动收录', '自动收录']);
    expect(button('团体')).toBeDefined();
    act(() => button('标签操作').props.onPress());
    expect(renderer.root.findByType(AppSwitch).props.value).toBe(true);
    await act(async () => renderer.root.findByType(AppSwitch).props.onValueChange(false));
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith('collection', '标签', ['group'], false);
  });

  test('failed automatic inclusion save stays in actions and permits retry', async () => {
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    act(() => button('标签操作').props.onPress());
    mockDb.artistCollections.save.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => renderer.root.findByType(AppSwitch).props.onValueChange(false));
    expect(renderer.root.findByType(AppSwitch).props.value).toBe(true);
    expect(renderer.root.findAllByType(Text).some((node) => String(node.props.children).includes('disk full'))).toBe(true);
    await act(async () => renderer.root.findByType(AppSwitch).props.onValueChange(false));
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith('collection', '标签', [], false);
    act(() => button('编辑标签').props.onPress());
    expect(renderer.root.findAllByType(AppSwitch)).toHaveLength(0);
  });

  test('rename preserves manual membership and delete returns to tag management', async () => {
    mockDb.artistCollections.resolveArtists.mockResolvedValueOnce([{ ...mockArtist, manual: 1 }]);
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    act(() => button('标签操作').props.onPress());
    act(() => button('编辑标签').props.onPress());
    const input = () => renderer.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === '标签名称');
    const name = input()!;
    for (const text of ['g', 'gai', '改名']) {
      act(() => name.props.onChangeText(text));
      expect(input()).toBe(name);
      expect(name.props.value).toBeUndefined();
      expect(name.props.defaultValue).toBe('标签');
      expect(name.props.maxLength).toBeUndefined();
    }
    await act(async () => button('保存标签').props.onPress());
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith('collection', '改名', ['person']);
    expect(input()).toBeUndefined();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    act(() => button('标签操作').props.onPress());
    act(() => button('删除标签').props.onPress());
    expect(mockDb.artistCollections.delete).not.toHaveBeenCalled();
    await act(async () => { await alert.mock.calls[0][2]![1].onPress!(); });
    expect(mockDb.artistCollections.delete).toHaveBeenCalledWith('collection');
    expect(router.dismissTo).toHaveBeenCalledWith('/tag-management');
  });

  test('empty detail provides an immediate add action', async () => {
    mockDb.artistCollections.resolveArtists.mockResolvedValueOnce([]);
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    act(() => button('添加艺人').props.onPress());
    expect(button('添加所选 0 位')).toBeDefined();
    expect(renderer.root.findByType(SectionList).props.sections[0].data).toHaveLength(1);
  });

  test('membership action does not navigate into details', async () => {
    await act(async () => { renderer = create(<ArtistCollectionsScreen artistId="person" />); });
    const button = renderer.root.findAllByType(TouchableOpacity).find((node) => node.findAllByType(Text).some((text) => text.props.children === '单独保留'))!;
    await act(async () => { await button.props.onPress(); });
    expect(mockDb.artistCollections.save).toHaveBeenCalledWith('collection', '标签', ['person']);
    expect(router.push).not.toHaveBeenCalled();
  });

  test('save failure preserves name and selection, then retries successfully', async () => {
    await act(async () => { renderer = create(<ArtistCollectionEditor />); });
    const name = renderer.root.findByType(TextInput);
    act(() => {
      name.props.onChangeText('我的标签');
      renderer.root.findByType(ArtistSearchPicker).props.onSelectArtist(mockArtist);
    });
    const save = () => renderer.root.findByType(NativeTextToolbar).props.right.onPress();
    expect(renderer.root.findByType(Stack.Screen).props.options.headerRight).toBeUndefined();
    expect(renderer.root.findByType(NativeTextToolbar).props.right.disabled).toBe(false);
    mockDb.artistCollections.save.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => { await save(); });
    expect(showOperationFailedAlert).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(renderer.root.findByType(TextInput)).toBe(name);
    expect(name.props.value).toBeUndefined();
    expect(name.props.defaultValue).toBe('');
    expect(renderer.root.findByType(ArtistSearchPicker).props.selectedIds).toEqual(['person']);
    await act(async () => { await save(); });
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith(null, '我的标签', ['person'], true);
    expect(router.replace).toHaveBeenCalledWith('/artist-collections/collection');
  });

  test('explains the name limit before saving and accepts a corrected name', async () => {
    await act(async () => { renderer = create(<ArtistCollectionEditor />); });
    const name = renderer.root.findByType(TextInput);
    const save = () => renderer.root.findByType(NativeTextToolbar).props.right.onPress();
    const maxLengthName = '艺'.repeat(40);
    act(() => name.props.onChangeText(`${maxLengthName}人`));
    await act(async () => { await save(); });
    expect(showOperationFailedAlert).toHaveBeenCalledWith('标签名称过长', '请将名称缩短至 40 个字符以内。');
    expect(mockDb.artistCollections.save).not.toHaveBeenCalled();
    expect(renderer.root.findByType(TextInput)).toBe(name);

    const correctedName = ` ${maxLengthName} `;
    act(() => name.props.onChangeText(correctedName));
    await act(async () => { await save(); });
    expect(mockDb.artistCollections.save).toHaveBeenCalledWith(null, correctedName, [], true);
    expect(router.replace).toHaveBeenCalledWith('/artist-collections/collection');
  });

  test('Android creation returns to the previous screen and stays locked while leaving', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await act(async () => { renderer = create(<ArtistCollectionEditor />); });
    act(() => {
      renderer.root.findByType(TextInput).props.onChangeText('我的标签');
      renderer.root.findByType(ArtistSearchPicker).props.onSelectArtist(mockArtist);
    });
    const save = renderer.root.findByType(Stack.Screen).props.options.headerRight().props.onPress;
    await act(async () => { await save(); });
    expect(mockDb.artistCollections.save).toHaveBeenCalledWith(null, '我的标签', ['person'], true);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
    expect(renderer.root.findByType(Stack.Screen).props.options.headerRight().props.disabled).toBe(true);
    await act(async () => { await save(); });
    expect(mockDb.artistCollections.save).toHaveBeenCalledTimes(1);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('drilldown preserves date range and includes automatically resolved members', async () => {
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    showStats();
    await act(async () => renderer.root.findByType(StatsRangePicker).props.onSelect({ preset: 'custom', startDate: '2025-01-01', endDate: '2025-12-31' }));
    const activity = renderer.root.findAllByType(TouchableOpacity).find((node) => node.findAllByType(Text).some((text) => text.props.children === '已完成活动'))!;
    act(() => activity.props.onPress());
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/events', params: { artist_id: 'person', startDate: '2025-01-01', endDate: '2025-12-31', status: 'completed', dateBasis: 'first' } });
    const cheki = renderer.root.findAllByType(TouchableOpacity).find((node) => node.findAllByType(Text).some((text) => text.props.children === '拍立得'))!;
    act(() => cheki.props.onPress());
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/(tabs)/cheki', params: { artist_id: 'person', startDate: '2025-01-01', endDate: '2025-12-31', browse: 'record' } });
    act(() => renderer.root.findAllByType(SegmentedControl)[0].props.onChange({ nativeEvent: { selectedSegmentIndex: 0 } }));
    await act(async () => renderer.root.findByProps({ accessibilityLabel: '单独保留个人' }).props.onPress());
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith('collection', '标签', ['person']);
  });

  test('renders activity and cheki trends as charts with matching date buckets', async () => {
    mockDb.artistCollections.statistics.mockResolvedValueOnce({
      activityCount: 3, ticketSpend: 100, missingTicketCount: 0, chekiCount: 5, chekiSpend: 100, ranking: [],
      trend: [
        { date: '2026-10-01', activityCount: 1, chekiCount: 3 },
        { date: '2026-10-03', activityCount: 2, chekiCount: 2 },
      ],
    });
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    showStats();
    const charts = renderer.root.findAllByType(TrendBarChart);
    expect(charts).toHaveLength(2);
    expect(charts[0].props.counts).toEqual([1, 0, 2]);
    expect(charts[1].props.counts).toEqual([3, 0, 2]);
    expect(charts[0].props.labels).toEqual(['10/1', '10/2', '10/3']);
    expect(charts[1].props.labels).toEqual(charts[0].props.labels);
  });

  test('load failure offers retry without showing empty statistics', async () => {
    mockDb.artistCollections.get.mockRejectedValueOnce(new Error('read failed'));
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    expect(renderer.root.findAllByType(Text).some((node) => node.props.children === '已完成活动')).toBe(false);
    const retry = renderer.root.findAllByType(TouchableOpacity).find((node) => node.findAllByType(Text).some((text) => text.props.children === '重试'))!;
    await act(async () => retry.props.onPress());
    showStats();
    expect(renderer.root.findAllByType(Text).some((node) => node.props.children === '已完成活动')).toBe(true);
  });
});
