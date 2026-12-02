import { requestWeibo, refreshWeiboSession } from '../request';
import { readFetchCookies } from '../cookieBridge';
import { updateSavedWeiboCookie } from '../cookieStore';
jest.mock('../cookieBridge', () => ({
  WEIBO_MOBILE_URL: 'https://m.weibo.cn', readFetchCookies: jest.fn(),
}));
jest.mock('../cookieStore', () => ({ updateSavedWeiboCookie: jest.fn() }));
jest.mock('@react-native-cookies/cookies', () => ({ __esModule: true, default: { flush: jest.fn() } }));

afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

it('uses the target cookie store and saves the updated mobile session', async () => {
  (readFetchCookies as jest.Mock).mockResolvedValueOnce('SUB=current').mockResolvedValueOnce('SUB=renewed');
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
  await requestWeibo('https://m.weibo.cn/api/config');
  expect((fetchMock.mock.calls[0][1]!.headers as Headers).get('Cookie')).toBe('SUB=current');
  expect(updateSavedWeiboCookie).toHaveBeenCalledWith('SUB=renewed');
});

it('does not send mobile credentials to an image host', async () => {
  (readFetchCookies as jest.Mock).mockResolvedValueOnce('').mockResolvedValueOnce('SUB=mobile');
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
  await requestWeibo('https://wx1.sinaimg.cn/photo.jpg');
  expect(readFetchCookies).toHaveBeenNthCalledWith(1, 'https://wx1.sinaimg.cn/photo.jpg');
  expect((fetchMock.mock.calls[0][1]!.headers as Headers).has('Cookie')).toBe(false);
});

it('bounds session restoration with a timeout', async () => {
  jest.useFakeTimers();
  (readFetchCookies as jest.Mock).mockResolvedValue('SUB=current');
  jest.spyOn(global, 'fetch').mockImplementation((_url, options) => new Promise((_resolve, reject) => {
    options!.signal!.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const pending = expect(refreshWeiboSession()).rejects.toThrow('aborted');
  await jest.advanceTimersByTimeAsync(15000);
  await pending;
});
