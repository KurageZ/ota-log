import React from 'react';
import { Alert, AppState, SectionList, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import TimetableScreen from '../../../app/events/[id]/timetable';
import { AppIcon } from '../../components/AppIcon';

const mockSchedule = {
  findSessions: jest.fn(async (): Promise<{ id: string; session_date: string; venue?: string }[]> => [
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
    { title: 'a', id: 'special', artist_id: 'artist', stage: '签名区', kind: 'benefit', priority: 1, watched: 0,
      start_time: '12:55', end_time: '13:30', delay_minutes: 5 },
    { title: 'a', id: 'second-special', artist_id: 'artist', stage: '签名区', kind: 'benefit', priority: 0, watched: 0,
      start_time: '14:00', end_time: '14:25', delay_minutes: 0 },
    { title: '入场', id: 'doors', artist_id: 'doors', stage: 'A', kind: 'other', priority: 0, watched: 0,
      start_time: '12:00', end_time: '12:30', delay_minutes: 0 },
  ]);
  await act(async () => { tree = create(<TimetableScreen />); });
  const press = async (label: string) => {
    const target = tree.root.findAll(node => node.props.accessibilityLabel === label && node.props.onPress)[0];
    if (!target) throw new Error('Missing action ' + label);
    await act(async () => { await target.props.onPress(); });
  };
  const hasCard = (title: string, priority: string) => tree.root.findAll(node =>
    node.props.accessibilityLabel?.startsWith(`${title}，${priority}，`) && node.props.accessibilityLabel.endsWith('切换优先级') && node.props.onPress).length > 0;

  await press('2026-04-01');
  const filterButton = tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === '必看');
  expect(StyleSheet.flatten(filterButton?.props.style)).toMatchObject({ minWidth: 44, minHeight: 44, borderRadius: 999 });
  expect(hasCard('入场', '未标记')).toBe(true);
  await press('必看');
  expect(hasCard('a', '必看')).toBe(true);
  expect(hasCard('a', '未标记')).toBe(false);
  expect(hasCard('入场', '未标记')).toBe(false);
  expect(hasCard('a', '想看')).toBe(false);
  const markedCard = tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel?.startsWith('a，必看，'));
  const colors = jest.requireActual('../../theme/appTheme').getAppTheme('classicViolet', mode);
  expect(StyleSheet.flatten(markedCard?.parent?.props.style).backgroundColor).toBe(colors.card);
  expect(StyleSheet.flatten(markedCard?.props.style).backgroundColor).toBe(colors.accentSoft);
  const timetable = JSON.stringify(tree.toJSON());
  expect(timetable).toContain('特典 13:00–13:35');
  expect(timetable).toContain('特典 14:00–14:25');
  expect(timetable).not.toMatch(/只看演出|只看特典|签名区|查看特典时间/);
  await press('分享');
  expect(mockShare).toHaveBeenLastCalledWith('Festival', '2026-04-01', [
    expect.objectContaining({ entry: expect.objectContaining({ id: 'a' }) }),
  ], expect.any(Map));
  expect(mockShare.mock.lastCall?.[3].get('a')).toEqual(['13:00–13:35', '14:00–14:25']);
  await press('全部');
  await press('2026-04-02');
  await press('b，未标记，切换优先级');
  await press('b，想看，切换优先级');
  expect(mockSchedule.updateTimetableEntry).toHaveBeenLastCalledWith('b', { priority: 2 });
  await press('必看');
  await press('出演列表');
  const list = tree.root.findByType(SectionList);
  const search = tree.root.findByType(TextInput);
  await act(async () => { search.props.onChangeText('团体'); });
  expect(list.props.sections.map((section: { name: string }) => section.name)).toEqual(['团体']);
  await act(async () => { search.props.onChangeText('没有这个艺人'); });
  expect(list.props.sections).toHaveLength(0);
  await act(async () => { search.props.onChangeText(''); });
  await press('b，2026-04-02，查看详情');
  await press('标记为已看');
  expect(mockSchedule.updateTimetableEntry).toHaveBeenLastCalledWith('b', { watched: 1 });
  await press('时间表');
  await press('A调整延迟');
  await press('+5');
  await press('应用延迟');
  expect(mockSchedule.updatePlanEntries).toHaveBeenLastCalledWith(['b'], { delay_minutes: 5 });
  await press('分享');
  expect(mockShare).toHaveBeenLastCalledWith('Festival', '2026-04-02', [
    expect.objectContaining({ time: '12:35–13:05', entry: expect.objectContaining({ watched: 1, priority: 2 }) }),
  ], expect.any(Map));
  await press('出演列表');
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '特典 14:00–14:25')).toBe(true);
  await press('全部想看');
  expect(mockSchedule.updatePlanEntries).toHaveBeenLastCalledWith(['a', 'b'], { priority: 1 });
  await press('时间表');
  await press('想看及以上');
  await press('b，想看，切换优先级');
});

test('shows two levels of hearts and counts taps made before a save finishes', async () => {
  await act(async () => { tree = create(<TimetableScreen />); });
  const button = (label: string) => tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === label)!;
  const heartVariants = (label: string) => button(label).findAllByType(AppIcon).map(node => node.props.variant);
  await act(async () => { button('2026-04-01').props.onPress(); });
  const firstCard = button('a，未标记，切换优先级');
  expect(heartVariants('a，未标记，切换优先级')).toEqual(['unselected', 'unselected']);
  expect(heartVariants('想看及以上')).toEqual(['selected']);
  expect(heartVariants('必看')).toEqual(['selected', 'selected']);

  let releaseWrite!: () => void;
  mockSchedule.updateTimetableEntry.mockReturnValueOnce(new Promise<void>(resolve => { releaseWrite = resolve; }));
  await act(async () => {
    const firstTap = firstCard.props.onPress();
    const secondTap = firstCard.props.onPress();
    expect(mockSchedule.updateTimetableEntry).toHaveBeenLastCalledWith('a', { priority: 1 });
    releaseWrite();
    await Promise.all([firstTap, secondTap]);
  });
  expect(mockSchedule.updateTimetableEntry).toHaveBeenLastCalledWith('a', { priority: 2 });
  expect(heartVariants('a，必看，切换优先级')).toEqual(['selected', 'selected']);
  await act(async () => { await button('a，必看，切换优先级').props.onPress(); });
  expect(heartVariants('a，未标记，切换优先级')).toEqual(['unselected', 'unselected']);
  await act(async () => { await button('a，未标记，切换优先级').props.onPress(); });
  expect(heartVariants('a，想看，切换优先级')).toEqual(['selected', 'unselected']);
});

test('keeps the current-time line during a benefit time after the last performance', async () => {
  jest.useFakeTimers({ now: new Date(2026, 3, 1, 13, 15) });
  try {
    mockSchedule.findTimetable.mockResolvedValueOnce([
      { title: 'a', id: 'a', artist_id: 'artist', stage: 'A', kind: 'live', priority: 0, watched: 0,
        start_time: '12:30', end_time: '13:00', delay_minutes: 0 },
      { title: '签名', id: 'special', artist_id: 'artist', stage: '签名区', kind: 'benefit', priority: 0, watched: 0,
        start_time: '13:05', end_time: '14:00', delay_minutes: 0 },
    ]);
    await act(async () => { tree = create(<TimetableScreen />); });
    const line = tree.root.findAllByProps({ testID: 'timetable-current-line' })[0];
    expect(StyleSheet.flatten(line.props.style).top).toBe(225);
    const timetable = JSON.stringify(tree.toJSON());
    expect(timetable).toContain('特典 13:05–14:00');
    expect(timetable).not.toContain('签名区');
  } finally {
    jest.useRealTimers();
  }
});

test('explains how to retry if the share image cannot be generated', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockShare.mockRejectedValueOnce(new Error('JPEG write failed'));
  try {
    await act(async () => { tree = create(<TimetableScreen />); });
    const share = tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === '分享');
    await act(async () => { share!.props.onPress(); });
    expect(alert).toHaveBeenCalledWith('生成分享图失败',
      expect.stringContaining('未能生成观演计划图片。\n\n请稍后再次点按「分享」。'),
      [{ text: '知道了' }]);
  } finally {
    alert.mockRestore();
  }
});

test('returns to the moving current-time line across venues, even with an empty filter', async () => {
  jest.useFakeTimers({ now: new Date(2026, 3, 1, 12, 55) });
  try {
    mockSchedule.findSessions.mockResolvedValueOnce([
      { id: 'a', session_date: '2026-04-01', venue: '东馆' },
      { id: 'b', session_date: '2026-04-01', venue: '西馆' },
      { id: 'c', session_date: '2026-04-02', venue: '西馆' },
    ]);
    await act(async () => { tree = create(<TimetableScreen />); });
    const findAction = (label: string) => tree.root.findAll(node =>
      node.props.accessibilityLabel === label && node.props.onPress)[0];
    const currentLine = () => tree.root.findAllByProps({ testID: 'timetable-current-line' });

    expect(findAction('东馆 · A调整延迟')).toBeDefined();
    expect(findAction('西馆 · A调整延迟')).toBeDefined();
    expect(findAction('回到现在').props.disabled).toBe(false);
    expect(StyleSheet.flatten(currentLine()[0].props.style)).toMatchObject({ top: 125, height: 2, right: 0 });
    const liveCard = findAction('a，未标记，切换优先级');
    expect(liveCard.props.onLongPress).toBeUndefined();
    expect(liveCard.props.accessibilityValue.text).toBe('12:30–13:00，0 颗心，进行中');

    const timeline = tree.root.findAll(node => node.props.stickyHeaderIndices?.[0] === 0 && typeof node.instance?.scrollTo === 'function')[0];
    const scroll = jest.spyOn(timeline.instance, 'scrollTo').mockImplementation(() => {});
    await act(async () => { findAction('回到现在').props.onPress(); });
    expect(scroll).toHaveBeenCalledWith({ y: 29 });
    scroll.mockRestore();

    await act(async () => { findAction('必看').props.onPress(); });
    expect(StyleSheet.flatten(currentLine()[0].props.style).top).toBe(125);
    act(() => { jest.advanceTimersByTime(60_000); });
    expect(StyleSheet.flatten(currentLine()[0].props.style).top).toBe(130);
    expect(JSON.stringify(tree.toJSON())).toContain('当前时间 12:56');

    await act(async () => { await findAction('2026-04-02').props.onPress(); });
    expect(currentLine()).toHaveLength(0);
    await act(async () => { findAction('回到现在').props.onPress(); });
    expect(findAction('2026-04-01').props.accessibilityState.selected).toBe(true);
    expect(findAction('必看').props.accessibilityState.selected).toBe(true);
    expect(StyleSheet.flatten(currentLine()[0].props.style).top).toBe(130);
  } finally {
    jest.useRealTimers();
  }
});

test('repositions the line after the device clock changes on resume or while open', async () => {
  jest.useFakeTimers({ now: new Date(2026, 3, 1, 11, 30) });
  const appState = jest.spyOn(AppState, 'addEventListener');
  try {
    await act(async () => { tree = create(<TimetableScreen />); });
    const line = () => tree.root.findAllByProps({ testID: 'timetable-current-line' })[0];
    const timeline = tree.root.findAll(node => node.props.stickyHeaderIndices?.[0] === 0 && typeof node.instance?.scrollTo === 'function')[0];
    const scroll = jest.spyOn(timeline.instance, 'scrollTo').mockImplementation(() => {});
    expect(line()).toBeUndefined();

    const onAppStateChange = appState.mock.calls.find(([event]) => event === 'change')![1];
    act(() => {
      jest.setSystemTime(new Date(2026, 3, 1, 12, 55));
      onAppStateChange('active');
    });
    expect(StyleSheet.flatten(line().props.style).top).toBe(125);
    expect(scroll).toHaveBeenCalledWith({ y: 29 });
    scroll.mockRestore();

    act(() => {
      jest.setSystemTime(new Date(2026, 3, 2, 12, 45));
      jest.advanceTimersByTime(15_000);
    });
    const secondDay = tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === '2026-04-02');
    expect(secondDay?.props.accessibilityState.selected).toBe(true);
    expect(StyleSheet.flatten(line().props.style).top).toBe(76.25);
  } finally {
    appState.mockRestore();
    jest.useRealTimers();
  }
});
