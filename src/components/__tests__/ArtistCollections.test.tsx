import { ArtistCollectionsScreen } from '../../screens/ArtistCollectionsScreen';
import { OshiAvatar } from '../Oshi';
import { TrendBarChart } from '../TrendBarChart';
import React from 'react';
import { Platform, Text, TextInput, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Stack, router } from 'expo-router';
import ArtistCollectionEditor from '../../screens/ArtistCollectionEditor';
import ArtistCollectionDetailScreen from '../../../app/artist-collections/[id]';
import { ArtistSearchPicker } from '../ArtistSearchPicker';
import { StatsRangePicker } from '../StatsRangePicker';
import { showOperationFailedAlert } from '../../utils/failureAlert';
import { NativeTextToolbar } from '../native-text-toolbar';

const mockArtist = { id: 'person', name: '个人', artist_type: 'person', manual: 0, sourceNames: ['团体'] };
const mockDb = {
  artists: { findById: jest.fn(async () => mockArtist), findAll: jest.fn(async () => [mockArtist]) },
  artistCollections: {
    list: jest.fn(async () => [{ id: 'collection', name: '标签' }]),
    get: jest.fn(async () => ({ id: 'collection', name: '标签' })),
    resolveArtists: jest.fn(async () => [mockArtist]),
    statistics: jest.fn(async () => ({ activityCount: 1, ticketSpend: 100, missingTicketCount: 0, chekiCount: 2, chekiSpend: 100, ranking: [], trend: [] as Array<{ date: string; activityCount: number; chekiCount: number }> })),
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
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'collection' }),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }), isDark: false }) }));
jest.mock('../adaptive/AppContainers', () => ({ ReadingContainer: require('react-native').View }));
jest.mock('../ArtistSearchPicker', () => ({ ArtistSearchPicker: () => null }));
jest.mock('../StatsRangePicker', () => ({ StatsRangePicker: () => null }));
jest.mock('../TrendBarChart', () => ({ TrendBarChart: () => null }));
jest.mock('../ArtistRankingList', () => ({ ArtistRankingList: () => null }));
jest.mock('../Oshi', () => ({ OshiAvatar: () => null }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null, getAppIconSFSymbol: () => 'plus' }));
jest.mock('@expo/ui/community/segmented-control', () => () => null);
jest.mock('../../utils/failureAlert', () => ({ showOperationFailedAlert: jest.fn() }));

describe('artist collection screens', () => {
  let renderer: ReactTestRenderer;
  beforeEach(() => { jest.clearAllMocks(); });
  afterEach(() => { if (renderer) act(() => renderer.unmount()); jest.restoreAllMocks(); });

  test('whole card contains preview, count and navigation', async () => {
    await act(async () => { renderer = create(<ArtistCollectionsScreen embedded />); });
    const button = renderer.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === '查看标签标签，收录 1 位艺人')!;
    expect(button.findAllByType(OshiAvatar)).toHaveLength(1);
    expect(button.findAllByType(Text).some((node) => node.props.children === '收录 1 位艺人')).toBe(true);
    act(() => button.props.onPress());
    expect(router.push).toHaveBeenCalledWith('/artist-collections/collection');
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
    act(() => {
      renderer.root.findByType(TextInput).props.onChangeText('我的标签');
      renderer.root.findByType(ArtistSearchPicker).props.onSelectArtist(mockArtist);
    });
    const save = () => renderer.root.findByType(NativeTextToolbar).props.right.onPress();
    expect(renderer.root.findByType(Stack.Screen).props.options.headerRight).toBeUndefined();
    expect(renderer.root.findByType(NativeTextToolbar).props.right.disabled).toBe(false);
    mockDb.artistCollections.save.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => { await save(); });
    expect(showOperationFailedAlert).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(renderer.root.findByType(TextInput).props.value).toBe('我的标签');
    expect(renderer.root.findByType(ArtistSearchPicker).props.selectedIds).toEqual(['person']);
    await act(async () => { await save(); });
    expect(mockDb.artistCollections.save).toHaveBeenLastCalledWith(null, '我的标签', ['person']);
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
    expect(mockDb.artistCollections.save).toHaveBeenCalledWith(null, '我的标签', ['person']);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
    expect(renderer.root.findByType(Stack.Screen).props.options.headerRight().props.disabled).toBe(true);
    await act(async () => { await save(); });
    expect(mockDb.artistCollections.save).toHaveBeenCalledTimes(1);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('drilldown preserves date range and includes automatically resolved members', async () => {
    await act(async () => { renderer = create(<ArtistCollectionDetailScreen />); });
    await act(async () => renderer.root.findByType(StatsRangePicker).props.onSelect({ preset: 'custom', startDate: '2025-01-01', endDate: '2025-12-31' }));
    const activity = renderer.root.findAllByType(TouchableOpacity).find((node) => node.findAllByType(Text).some((text) => text.props.children === '已完成活动'))!;
    act(() => activity.props.onPress());
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/events', params: { artist_id: 'person', startDate: '2025-01-01', endDate: '2025-12-31', status: 'completed', dateBasis: 'first' } });
    const cheki = renderer.root.findAllByType(TouchableOpacity).find((node) => node.findAllByType(Text).some((text) => text.props.children === '拍立得'))!;
    act(() => cheki.props.onPress());
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/(tabs)/cheki', params: { artist_id: 'person', startDate: '2025-01-01', endDate: '2025-12-31', browse: 'record' } });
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
    expect(renderer.root.findAllByType(Text).some((node) => node.props.children === '已完成活动')).toBe(true);
  });
});
