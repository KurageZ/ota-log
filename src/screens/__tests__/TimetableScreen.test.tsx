import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import TimetableScreen from '../../../app/events/[id]/timetable';

const mockSchedule = {
  findSessions: jest.fn(async () => [
    { id: 'a', session_date: '2026-04-01' }, { id: 'b', session_date: '2026-04-02' },
  ]),
  findTimetable: jest.fn(async (id: string) => [{
    title: id, id, artist_id: 'artist', stage: 'A', kind: 'live', priority: 0, watched: 0,
    start_time: '12:30', end_time: '13:00', delay_minutes: 0,
  }]),
  updateTimetableEntry: jest.fn(),
  updatePlanEntries: jest.fn(),
};
const mockDb = { events: { getArtists: async () => [{ id: 'artist', name: '团体' }], findById: async () => ({ title: 'Festival' }) }, eventSchedules: mockSchedule };
let mockMode = 'light';
const mockShare = jest.fn();
jest.mock('../../features/event-share/share-timetable', () => ({ shareTimetable: (...args: unknown[]) => mockShare(...args) }));
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('../../components/AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../../theme/themePreferences', () => ({}));
jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({ colors: jest.requireActual('../../theme/appTheme').getAppTheme('classicViolet', mockMode) }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null, setItem: async () => undefined,
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'test' }),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));

let tree: ReactTestRenderer;
afterEach(() => act(() => tree.unmount()));

test.each(['light', 'dark'])('plans, watches, shifts and shares a single day in %s mode', async mode => {
  mockMode = mode;

  mockSchedule.findTimetable.mockResolvedValueOnce([
    { title: 'a', id: 'a', artist_id: 'artist', stage: 'A', kind: 'live', priority: 2, watched: 0,
      start_time: '12:30', end_time: '13:00', delay_minutes: 0 },
    { title: 'a', id: 'special', artist_id: 'artist', stage: '签名区', kind: 'benefit', priority: 0, watched: 0,
      start_time: '12:55', end_time: '13:30', delay_minutes: 0 },
  ]);
  await act(async () => { tree = create(<TimetableScreen />); });
  const press = async (label: string) => {
    const target = tree.root.findAll(node => node.props.accessibilityLabel === label && node.props.onPress)[0];
    if (!target) throw new Error('Missing action ' + label);
    await act(async () => { await target.props.onPress(); });
  };
  await press('2026-04-01');
  await press('a查看特典时间');
  expect(JSON.stringify(tree.toJSON())).toContain('13:00–13:30');
  await press('标记为已参加');
  expect(mockSchedule.updateTimetableEntry).toHaveBeenLastCalledWith('special', { watched: 1 });
  await press('特典会');
  await press('签名区调整延迟');
  await press('+5');
  await press('应用延迟');
  expect(mockSchedule.updatePlanEntries).toHaveBeenLastCalledWith(['special'], { delay_minutes: 5 });
  await press('全部');
  expect(JSON.stringify(tree.toJSON())).toContain('特典 13:00–13:35');
  await press('2026-04-02');
  await press('b，未标记，切换优先级');
  await press('b，想看，切换优先级');
  expect(mockSchedule.updateTimetableEntry).toHaveBeenLastCalledWith('b', { priority: 2 });
  await press('必看');
  await press('b详情与观看记录');
  await press('标记为已看');
  expect(mockSchedule.updateTimetableEntry).toHaveBeenLastCalledWith('b', { watched: 1 });
  await press('A调整延迟');
  await press('+5');
  await press('应用延迟');
  expect(mockSchedule.updatePlanEntries).toHaveBeenLastCalledWith(['b'], { delay_minutes: 5 });
  await press('分享');
  expect(mockShare).toHaveBeenLastCalledWith('Festival', '2026-04-02', [
    expect.objectContaining({ time: '12:35–13:05', entry: expect.objectContaining({ watched: 1, priority: 2 }) }),
  ]);
  await press('出演列表');
  await press('全部想看');
  expect(mockSchedule.updatePlanEntries).toHaveBeenLastCalledWith(['a', 'special', 'b'], { priority: 1 });
  await press('时间表');
  await press('想看及以上');
  await press('b，想看，切换优先级');
});
