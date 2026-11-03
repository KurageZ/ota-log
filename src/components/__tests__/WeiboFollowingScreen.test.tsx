import React from 'react';
import { NativeTextToolbar } from '../native-text-toolbar';
import Clipboard from '@react-native-clipboard/clipboard';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadWeiboCookie } from '../../utils/weibo/cookieStore';
import { AppSwitch } from '../AppSwitch';
import { FlatList, Platform, Text, TextInput } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import WeiboFollowingScreen from '../../../app/tools/weibo-following';

const createdArtist = {
  id: 'artist-1',
  name: '测试艺人',
  short_name: null,
  artist_type: null,
  parent_id: null,
  avatar_uri: 'https://example.com/avatar.jpg',
  background_uri: null,
  background_color: null,
  url: 'https://m.weibo.cn/u/123',
  is_favorite: 0,
  created_at: '2026-08-21T00:00:00.000Z',
};

const mockDb = {
  artists: {
    create: jest.fn(),
    findAll: jest.fn(),
  },
};

const mockFetchWeiboFollowingPage = jest.fn();
const mockFetchLoggedInWeiboUrl = jest.fn();
const mockFetchWeiboUser = jest.fn();
const mockShowFailureAlert = jest.fn();
let mockFocusCallback: () => void | (() => void);

jest.mock('../native-text-toolbar', () => ({ NativeTextToolbar: () => null }));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn() },
}));
jest.mock('../AppSwitch', () => ({ AppSwitch: () => null }));
jest.mock('../adaptive/AppContainers', () => ({
  ReadingContainer: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  __esModule: true,
  default: { getString: jest.fn().mockResolvedValue('') },
}));

jest.mock('expo-router', () => {
  const ReactModule = require('react');
  return {
    Stack: { Screen: ({ options }: any) => options.headerRight?.() ?? null },
    router: { push: jest.fn() },
    useFocusEffect: (callback: () => void | (() => void)) => {
      ReactModule.useEffect(() => {
        mockFocusCallback = callback;
        return callback();
      }, [callback]);
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('../../context/DBContext', () => ({
  useDB: () => mockDb,
}));

jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000' }),
  }),
}));

jest.mock('../AppIcon', () => ({ AppIcon: () => null }));

jest.mock('../../utils/weibo/cookieStore', () => ({
  loadWeiboCookie: jest.fn().mockResolvedValue('cookie'),
}));

jest.mock('../../utils/weibo/fetchFollowing', () => ({
  fetchLoggedInWeiboUrl: (...args: unknown[]) => mockFetchLoggedInWeiboUrl(...args),
  fetchWeiboFollowingPage: (...args: unknown[]) => mockFetchWeiboFollowingPage(...args),
}));

jest.mock('../../utils/weibo/fetchUser', () => ({
  cleanOfficialSuffix: (value: string) => value,
  fetchWeiboUser: (...args: unknown[]) => mockFetchWeiboUser(...args),
}));

jest.mock('../../utils/failureAlert', () => ({
  showFailureAlert: (...args: unknown[]) => mockShowFailureAlert(...args),
}));

function pressableContaining(root: ReactTestInstance, text: string): ReactTestInstance {
  const label = root.findAllByType(Text).find((node) => node.props.children === text);
  if (!label) throw new Error(`Missing text: ${text}`);

  let current: ReactTestInstance | null = label;
  while (current && typeof current.props.onPress !== 'function') current = current.parent;
  if (!current) throw new Error(`Missing pressable for: ${text}`);
  return current;
}

describe('WeiboFollowingScreen', () => {
  let renderer: ReactTestRenderer;

  beforeEach(() => {
    jest.resetAllMocks();
    (loadWeiboCookie as jest.Mock).mockResolvedValue('cookie');
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
    mockFetchLoggedInWeiboUrl.mockResolvedValue({ ok: true, url: 'https://m.weibo.cn/u/1234567890' });
    mockDb.artists.findAll
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('refresh failed'));
    mockDb.artists.create.mockResolvedValue(createdArtist);
    mockFetchWeiboUser.mockResolvedValue({
      ok: true,
      screen_name: '账号主人',
      avatar_url: null,
      following_count: 1,
    });
    mockFetchWeiboFollowingPage.mockResolvedValue({
      ok: true,
      uid: 'owner',
      containerId: 'container',
      users: [{
        id: '123',
        screenName: '测试艺人',
        description: null,
        avatarUrl: 'https://example.com/avatar.jpg',
        profileUrl: 'https://m.weibo.cn/u/123',
        isMutual: false,
      }],
      hasMore: false,
    });
  });

  afterEach(async () => {
    await act(async () => {
      renderer?.unmount();
    });
  });

  const primaryAction = () => renderer.root.findByType(NativeTextToolbar).props.right;

  const readOtherAccount = async (url = 'https://weibo.com/u/1234567890') => {
    await act(async () => { pressableContaining(renderer.root, '其他账号').props.onPress(); });
    await act(async () => { renderer.root.findByType(TextInput).props.onChangeText(url); });
    await act(async () => { await primaryAction().onPress(); });
  };

  test('starts with account selection and reads the saved login only on demand', async () => {
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    expect(pressableContaining(renderer.root, '我的微博').props.accessibilityState.checked).toBe(true);
    expect(renderer.root.findAllByType(TextInput)).toHaveLength(0);
    expect(renderer.root.findAllByType(AppSwitch)).toHaveLength(0);
    expect(mockFetchLoggedInWeiboUrl).not.toHaveBeenCalled();
    expect(primaryAction().label).toBe('读取');
    await act(async () => { await primaryAction().onPress(); });
    expect(mockFetchLoggedInWeiboUrl).toHaveBeenCalledWith('cookie');
    expect(mockFetchWeiboFollowingPage).toHaveBeenCalledWith(expect.objectContaining({ userUrl: 'https://m.weibo.cn/u/1234567890', page: 1 }));
    expect(renderer.root.findAllByType(TextInput)).toHaveLength(0);
    expect(renderer.root.findAllByType(AppSwitch)).toHaveLength(1);
    expect(primaryAction().label).toBe('加入');
    expect(primaryAction().disabled).toBe(true);
  });

  test('reads the previous account without replacing the custom-link draft', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('https://weibo.com/u/2345678901');
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await act(async () => { pressableContaining(renderer.root, '其他账号').props.onPress(); });
    await act(async () => { renderer.root.findByType(TextInput).props.onChangeText('https://weibo.com/u/3456789012'); });
    await act(async () => { pressableContaining(renderer.root, '上次使用的账号').props.onPress(); });
    expect(renderer.root.findAllByType(TextInput)).toHaveLength(0);
    await act(async () => { await primaryAction().onPress(); });
    expect(mockFetchLoggedInWeiboUrl).not.toHaveBeenCalled();
    expect(mockFetchWeiboFollowingPage).toHaveBeenCalledWith(expect.objectContaining({ userUrl: 'https://weibo.com/u/2345678901' }));
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('weiboFollowing.lastUrl', 'https://weibo.com/u/2345678901');
    await act(async () => { pressableContaining(renderer.root, '更换账号').props.onPress(); });
    await act(async () => { pressableContaining(renderer.root, '其他账号').props.onPress(); });
    expect(renderer.root.findByType(TextInput).props.value).toBe('https://weibo.com/u/3456789012');
  });

  test('keeps successfully created artists marked as existing when refreshing fails', async () => {
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await readOtherAccount();
    await act(async () => { pressableContaining(renderer.root, '测试艺人').props.onPress(); });
    expect(primaryAction().label).toBe('加入（1）');
    await act(async () => { await primaryAction().onPress(); });
    expect(mockDb.artists.create).toHaveBeenCalledTimes(1);
    expect(mockShowFailureAlert).toHaveBeenCalledWith(expect.objectContaining({ title: '刷新失败' }));
    expect(renderer.root.findAllByType(Text).some((node) => node.props.children === '已在艺人数据库中')).toBe(true);
  });

  test('filters selected mutual accounts out of the import count and restores them when disabled', async () => {
    const response = await mockFetchWeiboFollowingPage();
    mockFetchWeiboFollowingPage.mockResolvedValue({ ...response, users: [{ ...response.users[0], isMutual: true }], hasMore: true });
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await readOtherAccount();
    await act(async () => { pressableContaining(renderer.root, '测试艺人').props.onPress(); });
    await act(async () => { renderer.root.findByType(AppSwitch).props.onValueChange(true); });
    expect(renderer.root.findByType(FlatList).props.data).toEqual([]);
    expect(pressableContaining(renderer.root, '点击或继续下滑加载更多').props.disabled).toBe(false);
    expect(primaryAction().disabled).toBe(true);
    await act(async () => { renderer.root.findByType(AppSwitch).props.onValueChange(false); });
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
    expect(primaryAction().label).toBe('加入（1）');
    expect(primaryAction().disabled).toBe(false);
  });

  test('retains results on a page failure and retries the same page', async () => {
    jest.useFakeTimers();
    const response = await mockFetchWeiboFollowingPage();
    mockFetchWeiboFollowingPage.mockResolvedValueOnce({ ...response, hasMore: true })
      .mockResolvedValueOnce({ ok: false, kind: 'error', message: '网络中断' })
      .mockResolvedValueOnce({ ...response, users: [{ ...response.users[0], id: '456', screenName: '第二位艺人' }], hasMore: false });
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await readOtherAccount();
    await act(async () => {
      const pending = pressableContaining(renderer.root, '点击或继续下滑加载更多').props.onPress();
      await jest.advanceTimersByTimeAsync(800);
      await pending;
    });
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
    await act(async () => {
      const pending = pressableContaining(renderer.root, '网络中断 点击重试').props.onPress();
      await jest.advanceTimersByTimeAsync(800);
      await pending;
    });
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(2);
    expect(mockFetchWeiboFollowingPage.mock.calls.slice(-2).map(([args]) => args.page)).toEqual([2, 2]);
  });

  test('preserves previous results and selections when changing accounts fails', async () => {
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await readOtherAccount();
    await act(async () => { pressableContaining(renderer.root, '测试艺人').props.onPress(); });
    await act(async () => { pressableContaining(renderer.root, '更换账号').props.onPress(); });
    mockFetchWeiboFollowingPage.mockResolvedValueOnce({ ok: false, kind: 'error', message: '请求失败' });
    await readOtherAccount('https://weibo.com/u/2345678901');
    expect(renderer.root.findAllByType(AppSwitch)).toHaveLength(0);
    expect(renderer.root.findByType(TextInput).props.value).toBe('https://weibo.com/u/2345678901');
    await act(async () => { pressableContaining(renderer.root, '返回上次结果').props.onPress(); });
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
    expect(primaryAction().label).toBe('加入（1）');
    expect(primaryAction().disabled).toBe(false);
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  });

  test('allows clipboard and login while unavailable account sources are disabled', async () => {
    (loadWeiboCookie as jest.Mock).mockResolvedValue('');
    (Clipboard.getString as jest.Mock).mockResolvedValue('https://weibo.com/u/1234567890');
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    expect(pressableContaining(renderer.root, '我的微博').props.disabled).toBe(true);
    expect(pressableContaining(renderer.root, '上次使用的账号').props.disabled).toBe(true);
    expect(primaryAction().disabled).toBe(true);
    await act(async () => { pressableContaining(renderer.root, '登录微博').props.onPress(); });
    expect(router.push).toHaveBeenCalledWith('/weibo');
    await act(async () => { await pressableContaining(renderer.root, '粘贴').props.onPress(); });
    expect(renderer.root.findByType(TextInput).props.value).toBe('https://weibo.com/u/1234567890');
    await act(async () => { await renderer.root.findByType(TextInput).props.onSubmitEditing(); });
    expect(mockFetchWeiboFollowingPage).toHaveBeenCalledWith(expect.objectContaining({ userUrl: 'https://weibo.com/u/1234567890', page: 1 }));
  });

  test('keeps the account chooser visible when saved login requires verification', async () => {
    mockFetchLoggedInWeiboUrl.mockResolvedValue({ ok: false, kind: 'captcha' });
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await act(async () => { await primaryAction().onPress(); });
    expect(mockFetchWeiboFollowingPage).not.toHaveBeenCalled();
    expect(pressableContaining(renderer.root, '我的微博').props.accessibilityState.checked).toBe(true);
    expect(mockShowFailureAlert).toHaveBeenCalledWith(expect.objectContaining({ title: '需要微博登录' }));
    expect(primaryAction().disabled).toBe(false);
  });

  test('provides the read action in the Android header', async () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    try {
      await act(async () => { renderer = create(<WeiboFollowingScreen />); });
      await act(async () => { await pressableContaining(renderer.root, '读取').props.onPress(); });
      expect(mockFetchLoggedInWeiboUrl).toHaveBeenCalledWith('cookie');
      expect(pressableContaining(renderer.root, '加入').props.disabled).toBe(true);
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
    }
  });
  test('waits for account history before selecting the previous account when logged out', async () => {
    (loadWeiboCookie as jest.Mock).mockResolvedValue('');
    let resolveSaved: (value: string) => void;
    (AsyncStorage.getItem as jest.Mock).mockReturnValue(new Promise<string>((resolve) => { resolveSaved = resolve; }));
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    expect(renderer.root.findAllByType(TextInput)).toHaveLength(0);
    expect(primaryAction().disabled).toBe(true);
    await act(async () => { resolveSaved!('https://weibo.com/u/2345678901'); });
    expect(pressableContaining(renderer.root, '上次使用的账号').props.accessibilityState.checked).toBe(true);
    expect(primaryAction().disabled).toBe(false);
    await act(async () => { await primaryAction().onPress(); });
    expect(mockFetchWeiboFollowingPage).toHaveBeenCalledWith(expect.objectContaining({ userUrl: 'https://weibo.com/u/2345678901' }));
    expect(mockFetchLoggedInWeiboUrl).not.toHaveBeenCalled();
  });

  test('does not load more results while choosing a different account', async () => {
    const response = await mockFetchWeiboFollowingPage();
    mockFetchWeiboFollowingPage.mockClear().mockResolvedValue({ ...response, hasMore: true });
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await readOtherAccount();
    await act(async () => { renderer.root.findByType(FlatList).props.onScrollBeginDrag(); });
    await act(async () => { pressableContaining(renderer.root, '更换账号').props.onPress(); });
    await act(async () => {
      renderer.root.findByType(FlatList).props.onScrollBeginDrag();
      renderer.root.findByType(FlatList).props.onEndReached();
    });
    expect(mockFetchWeiboFollowingPage).toHaveBeenCalledTimes(1);
    await act(async () => { pressableContaining(renderer.root, '返回上次结果').props.onPress(); });
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
  });

  test('suspends cached mutual filtering after login changes until the list is read again', async () => {
    mockDb.artists.findAll.mockReset().mockResolvedValue([]);
    const response = await mockFetchWeiboFollowingPage();
    mockFetchWeiboFollowingPage.mockResolvedValue({ ...response, users: [{ ...response.users[0], isMutual: true }] });
    await act(async () => { renderer = create(<WeiboFollowingScreen />); });
    await readOtherAccount();
    await act(async () => { pressableContaining(renderer.root, '测试艺人').props.onPress(); });
    await act(async () => { renderer.root.findByType(AppSwitch).props.onValueChange(true); });
    expect(renderer.root.findByType(FlatList).props.data).toEqual([]);
    (loadWeiboCookie as jest.Mock).mockResolvedValue('another-login');
    await act(async () => { mockFocusCallback(); });
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
    expect(renderer.root.findByType(AppSwitch).props.value).toBe(false);
    expect(renderer.root.findByType(AppSwitch).props.disabled).toBe(true);
    expect(primaryAction().label).toBe('加入（1）');
    mockFetchWeiboFollowingPage.mockResolvedValue({ ...response, users: [{ ...response.users[0], isMutual: false }] });
    await act(async () => { pressableContaining(renderer.root, '更换账号').props.onPress(); });
    await readOtherAccount();
    expect(renderer.root.findByType(AppSwitch).props.disabled).toBe(false);
    expect(renderer.root.findByType(AppSwitch).props.value).toBe(true);
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
    expect(mockFetchWeiboFollowingPage).toHaveBeenLastCalledWith(expect.objectContaining({ cookie: 'another-login' }));
  });

});
