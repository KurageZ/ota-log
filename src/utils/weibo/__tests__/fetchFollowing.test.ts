jest.mock('../request', () => ({
  requestWeibo: (...args: Parameters<typeof fetch>) => fetch(...args),
  refreshWeiboSession: jest.fn().mockResolvedValue(undefined),
}));
import { refreshWeiboSession } from '../request';

import { extractWeiboUid, fetchWeiboUser } from '../fetchUser';
import { fetchWeiboFollowingPage, fetchLoggedInWeiboUrl, parseWeiboFollowingResponse } from '../fetchFollowing';
import { findExistingWeiboUserIds } from '../importFollowing';

describe('extractWeiboUid', () => {
  it.each([
    ['https://weibo.com/u/1234567890', '1234567890'],
    ['https://m.weibo.cn/u/1234567890?foo=bar', '1234567890'],
    ['https://weibo.com/1234567890/profile', '1234567890'],
  ])('extracts the uid from %s', (url, expected) => {
    expect(extractWeiboUid(url)).toBe(expected);
  });

  it('rejects links without a numeric uid', () => {
    expect(() => extractWeiboUid('https://weibo.com/example')).toThrow('无法从 URL 解析 UID');
  });
});

describe('fetchWeiboUser', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the profile following count', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      status: 200,
      type: 'default',
      json: async () => ({
        ok: 1,
        data: {
          userInfo: {
            screen_name: 'Example User',
            avatar_hd: 'https://example.com/avatar.jpg',
            follow_count: '120',
          },
        },
      }),
    } as Response);

    await expect(fetchWeiboUser('https://m.weibo.cn/u/1234567890', '')).resolves.toEqual({
      ok: true,
      screen_name: 'Example User',
      avatar_url: 'https://example.com/avatar.jpg',
      following_count: 120,
    });
  });

  it('returns null when the profile following count is unavailable', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      status: 200,
      type: 'default',
      json: async () => ({
        ok: 1,
        data: {
          userInfo: {
            screen_name: 'Example User',
          },
        },
      }),
    } as Response);

    const result = await fetchWeiboUser('https://m.weibo.cn/u/1234567890', '');

    expect(result.ok && result.following_count).toBeNull();
  });
});

describe('parseWeiboFollowingResponse', () => {
  it('reads nested card groups and removes duplicate users', () => {
    const users = parseWeiboFollowingResponse({
      ok: 1,
      data: {
        cards: [
          {
            card_group: [
              {
                desc1: '团体账号',
                user: {
                  id: 1234567890,
                  screen_name: 'Example_official',
                  profile_url: '/u/1234567890',
                  avatar_hd: 'https://example.com/avatar.jpg',
                },
              },
              {
                card_group: [
                  {
                    desc2: '<span>个人简介</span>',
                    user: {
                      idstr: '2345678901',
                      screen_name: 'Second User',
                    },
                  },
                  {
                    user: {
                      id: 1234567890,
                      screen_name: 'Example_official',
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    expect(users).toEqual([
      {
        id: '1234567890',
        screenName: 'Example_official',
        description: '团体账号',
        avatarUrl: 'https://example.com/avatar.jpg',
        isMutual: false,
        profileUrl: 'https://m.weibo.cn/u/1234567890',
      },
      {
        id: '2345678901',
        screenName: 'Second User',
        description: '个人简介',
        avatarUrl: null,
        isMutual: false,
        profileUrl: 'https://m.weibo.cn/u/2345678901',
      },
    ]);
  });

  it('returns an empty list for malformed responses', () => {
    expect(parseWeiboFollowingResponse({ ok: 1 })).toEqual([]);
    expect(parseWeiboFollowingResponse(null)).toEqual([]);
  });
});

describe('findExistingWeiboUserIds', () => {
  const users = [
    {
      id: '1234567890',
      screenName: 'Example_official',
      description: null,
      avatarUrl: null,
      isMutual: false,
      profileUrl: 'https://m.weibo.cn/u/1234567890',
    },
    {
      id: '2345678901',
      screenName: '名字不同',
      description: null,
      avatarUrl: null,
      isMutual: false,
      profileUrl: 'https://m.weibo.cn/u/2345678901',
    },
    {
      id: '3456789012',
      screenName: 'New Artist',
      description: null,
      avatarUrl: null,
      isMutual: false,
      profileUrl: 'https://m.weibo.cn/u/3456789012',
    },
  ];

  it('matches existing artists by normalized name or Weibo UID', () => {
    const existingIds = findExistingWeiboUserIds(users, [
      {
        id: 'artist-1',
        name: 'Example',
        short_name: null,
        artist_type: null,
        parent_id: null,
        avatar_uri: null,
        background_uri: null,
        background_color: null,
        url: null,
        is_favorite: 0,
        created_at: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'artist-2',
        name: '另一个名字',
        short_name: null,
        artist_type: null,
        parent_id: null,
        avatar_uri: null,
        background_uri: null,
        background_color: null,
        url: 'https://weibo.com/u/2345678901',
        is_favorite: 0,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ]);

    expect([...existingIds]).toEqual(['1234567890', '2345678901']);
  });

  it('does not treat numeric IDs on non-Weibo URLs as Weibo matches', () => {
    const existingIds = findExistingWeiboUserIds(users, [
      {
        id: 'artist-1',
        name: 'Unrelated',
        short_name: null,
        artist_type: null,
        parent_id: null,
        avatar_uri: null,
        background_uri: null,
        background_color: null,
        url: 'https://example.com/u/2345678901',
        is_favorite: 0,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ]);

    expect(existingIds.size).toBe(0);
  });
});

describe('following requests', () => {
  const user = { id: 1234567890, screen_name: '艺人', following: true, follow_me: true };
  const success = () => ({ ok: true, status: 200, json: async () => ({ ok: 1, data: { cards: [{ user }] } }) } as Response);

  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); jest.clearAllMocks(); });

  it('only marks explicit mutual relationships', () => {
    const users = parseWeiboFollowingResponse({ data: { cards: [
      { user },
      { user: { ...user, id: 2345678901, following: false } },
      { user: { id: 3456789012, screen_name: '未知关系' } },
    ] } });
    expect(users.map((item) => item.isMutual)).toEqual([true, false, false]);
  });

  it('resolves the account from the saved cookie', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, status: 200, json: async () => ({ ok: 1, data: { login: true, uid: '1234567890' } }),
    } as Response);
    await expect(fetchLoggedInWeiboUrl('SUB=login')).resolves.toEqual({ ok: true, url: 'https://m.weibo.cn/u/1234567890' });
    expect(fetchMock).toHaveBeenCalledWith('https://m.weibo.cn/api/config', expect.objectContaining({ headers: expect.objectContaining({ Referer: 'https://m.weibo.cn/' }) }));
  });

  it('rejects an expired login', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, status: 200, json: async () => ({ ok: 1, data: { login: false } }),
    } as Response);
    await expect(fetchLoggedInWeiboUrl('SUB=expired')).resolves.toEqual({ ok: false, kind: 'captcha' });
  });

  it('restores once and retries the same following page after authentication failure', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 401 } as Response)
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: { login: true, uid: '1234567890' } }) } as Response)
      .mockResolvedValueOnce(success());
    await expect(fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: 'saved', page: 2, containerId: 'existing' })).resolves.toMatchObject({ ok: true });
    expect(refreshWeiboSession).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[2][0]).toBe(fetchMock.mock.calls[0][0]);
  });

  it('does not restore a security challenge even with saved credentials', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 418 } as Response);
    await expect(fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: 'saved', page: 1 })).resolves.toEqual({ ok: false, kind: 'captcha' });
    expect(refreshWeiboSession).not.toHaveBeenCalled();
  });

  it('backs off and retries transient failures' , async () => {
    jest.useFakeTimers();
    const fetchMock = jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: false, status: 503 } as Response).mockResolvedValueOnce(success());
    const pending = fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: '', page: 2, containerId: 'existing' });
    await jest.advanceTimersByTimeAsync(3000);
    await expect(pending).resolves.toMatchObject({ ok: true, hasMore: true, users: [{ isMutual: true }] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('stops after three rate-limited attempts without trying other containers', async () => {
    jest.useFakeTimers();
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 429 } as Response);
    const pending = fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: '', page: 1 });
    await jest.advanceTimersByTimeAsync(10000);
    await expect(pending).resolves.toMatchObject({ ok: false, kind: 'error', message: expect.stringContaining('频率') });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry a verification challenge', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 418 } as Response);
    await expect(fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: '', page: 1 })).resolves.toEqual({ ok: false, kind: 'captcha' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not present an unexpected response as an empty completed list', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: 1, data: {} }) } as Response);
    await expect(fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: '', page: 1 })).resolves.toMatchObject({ ok: false, kind: 'error' });
  });
  it('leaves a long server cooldown for the user to retry later', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false, status: 429, headers: new Headers({ 'Retry-After': '120' }),
    } as Response);
    await expect(fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: '', page: 1 })).resolves.toMatchObject({ ok: false, kind: 'error' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries when reading the response body times out', async () => {
    jest.useFakeTimers();
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementationOnce(async (_url, options) => ({
      ok: true,
      status: 200,
      json: () => new Promise((_resolve, reject) => {
        options!.signal!.addEventListener('abort', () => reject(Object.assign(new Error('body timed out'), { name: 'AbortError' })));
      }),
    } as Response)).mockResolvedValueOnce(success());
    const pending = fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: '', page: 2, containerId: 'existing' });
    await jest.advanceTimersByTimeAsync(16000);
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry an invalid JSON body as a network failure', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, status: 200, json: jest.fn().mockRejectedValue(new SyntaxError('invalid JSON')),
    } as unknown as Response);
    await expect(fetchWeiboFollowingPage({ userUrl: 'https://weibo.com/u/1234567890', cookie: '', page: 2, containerId: 'existing' })).resolves.toMatchObject({ ok: false, kind: 'error', message: expect.stringContaining('无法解析') });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

});
