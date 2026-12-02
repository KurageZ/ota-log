import React from 'react';
import { Alert, Text } from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import WeiboScreen from '../../../app/weibo';
import { clearWeiboCookies, mirrorWebViewToFetch } from '../../utils/weibo/cookieBridge';
import { saveWeiboCookie } from '../../utils/weibo/cookieStore';
import { fetchLoggedInWeiboUrl } from '../../utils/weibo/fetchFollowing';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('react-native-webview', () => ({ WebView: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: any) => children }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }) }));
jest.mock('../../utils/weibo/cookieBridge', () => ({
  clearWeiboCookies: jest.fn(), mirrorWebViewToFetch: jest.fn(), readFetchCookies: jest.fn().mockResolvedValue('SUB=verified'),
}));
jest.mock('../../utils/weibo/cookieStore', () => ({
  loadWeiboCookie: jest.fn().mockResolvedValue('SUB=saved'), saveWeiboCookie: jest.fn(), clearWeiboCookieFile: jest.fn(),
}));
jest.mock('../../utils/weibo/fetchFollowing', () => ({ fetchLoggedInWeiboUrl: jest.fn() }));

let renderer: ReactTestRenderer;
async function press(label: string) {
  const text = renderer.root.findAllByType(Text).find(node => node.props.children === label)!;
  let button = text;
  while (!button.props.onPress) button = button.parent!;
  await act(async () => { await button.props.onPress(); });
}

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  (mirrorWebViewToFetch as jest.Mock).mockResolvedValue('visitor=1');
  await act(async () => { renderer = create(<WeiboScreen />); });
});
afterEach(async () => { await act(async () => renderer.unmount()); jest.restoreAllMocks(); });

it('preserves the existing session when opening the login page', async () => {
  await press('打开微博');
  expect(clearWeiboCookies).not.toHaveBeenCalled();
});

it.each([
  [{ ok: false, kind: 'captcha' }, '请先完成微博登录或验证'],
  [{ ok: false, kind: 'error', message: 'offline' }, '暂时无法检查登录状态，请重试'],
])('does not save unverified cookies: %s', async (result, title) => {
  (fetchLoggedInWeiboUrl as jest.Mock).mockResolvedValue(result);
  await press('打开微博');
  await press('保存');
  expect(saveWeiboCookie).not.toHaveBeenCalled();
  expect(Alert.alert).toHaveBeenCalledWith(title);
  expect(fetchLoggedInWeiboUrl).toHaveBeenCalledWith('visitor=1', false);
});

it('saves the latest cookie only after account verification succeeds', async () => {
  (fetchLoggedInWeiboUrl as jest.Mock).mockResolvedValue({ ok: true, url: 'https://m.weibo.cn/u/1234567890' });
  await press('打开微博');
  await press('保存');
  expect(saveWeiboCookie).toHaveBeenCalledWith('SUB=verified');
  expect(Alert.alert).not.toHaveBeenCalled();
});
