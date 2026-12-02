import { Platform } from 'react-native';
import CookieManager from '@react-native-cookies/cookies';
import { mirrorWebViewToFetch, parseCookieString, stringifyCookies, setFetchCookies, clearWeiboCookies } from '../cookieBridge';

jest.mock('@react-native-cookies/cookies', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    set: jest.fn().mockResolvedValue(true),
    clearAll: jest.fn().mockResolvedValue(true),
    flush: jest.fn().mockResolvedValue(true),
  },
}));

const mockGet = CookieManager.get as jest.Mock;

const LOGIN_COOKIES = {
  SUB: { name: 'SUB', value: 'session-token-123' },
  SUBP: { name: 'SUBP', value: '0033' },
  XSRF_TOKEN: { name: 'XSRF_TOKEN', value: 'csrf-456' },
};

describe('cookie string helpers', () => {
  it('round-trips a cookie string without losing values', () => {
    const raw = 'SUB=session-token-123; SUBP=0033; _T_WM=wm-value';
    expect(stringifyCookies(parseCookieString(raw))).toBe(raw);
  });
});

describe('mirrorWebViewToFetch (iOS)', () => {
  beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'ios'); });
  afterEach(() => {
    mockGet.mockReset();
    jest.clearAllMocks();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reads the login cookie from the persistent WebKit store', async () => {
    // WebView with the default (persistent) WKWebsiteDataStore: CookieManager.get(url, true)
    // sees the cookies the WebView just set.
    mockGet.mockImplementation(async (_url: string, useWebKit: boolean) => {
      if (useWebKit) return { ...LOGIN_COOKIES };
      return {};
    });

    const cookie = await mirrorWebViewToFetch();

    expect(cookie).toContain('SUB=session-token-123');
    expect(cookie).toContain('SUBP=0033');
  });

  it('keeps domains and server attributes separate while copying', async () => {
    const mobile = { name: 'SUB', value: 'mobile', domain: '.weibo.cn', path: '/', expires: '2030-01-01T00:00:00Z', httpOnly: true, secure: true };
    const desktop = { ...mobile, value: 'desktop', domain: '.weibo.com' };
    mockGet.mockImplementation(async (url: string) => ({ SUB: url.includes('.com') ? desktop : mobile }));
    expect(await mirrorWebViewToFetch()).toBe('SUB=mobile');
    expect(CookieManager.set).toHaveBeenCalledWith('https://m.weibo.cn', mobile, false);
    expect(CookieManager.set).toHaveBeenCalledWith('https://weibo.com', desktop, false);
  });

  it('does not overwrite an existing native session with a legacy snapshot', async () => {
    mockGet.mockResolvedValue(LOGIN_COOKIES);
    await setFetchCookies('SUB=old');
    expect(CookieManager.set).not.toHaveBeenCalled();
  });

  it('restores a legacy snapshot only to the mobile host', async () => {
    mockGet.mockResolvedValue({});
    await setFetchCookies('SUB=old');
    expect(CookieManager.set).toHaveBeenCalledTimes(1);
    expect(CookieManager.set).toHaveBeenCalledWith('https://m.weibo.cn', { name: 'SUB', value: 'old', path: '/' }, false);
  });

  it('flushes the shared Android store without calling WebKit', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockGet.mockResolvedValue(LOGIN_COOKIES);
    await mirrorWebViewToFetch();
    expect(mockGet).toHaveBeenCalledWith('https://m.weibo.cn', false);
    expect(CookieManager.flush).toHaveBeenCalledTimes(1);
    expect(CookieManager.set).not.toHaveBeenCalled();
  });

  it('reports cookie deletion errors', async () => {
    (CookieManager.clearAll as jest.Mock).mockRejectedValueOnce(new Error('native failure'));
    await expect(clearWeiboCookies()).rejects.toThrow('native failure');
  });

  it('keeps polling while the cookie store is still settling', async () => {
    jest.useFakeTimers();
    let calls = 0;
    mockGet.mockImplementation(async () => {
      calls += 1;
      // First full pass across all domains returns nothing; the store catches up later.
      return calls <= 1 ? {} : { ...LOGIN_COOKIES };
    });

    const promise = mirrorWebViewToFetch();
    await jest.advanceTimersByTimeAsync(2500);
    const cookie = await promise;

    expect(cookie).toContain('SUB=session-token-123');
  });
});
