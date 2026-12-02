import { requestWeibo, refreshWeiboSession } from './request';
import { WEIBO_HEADERS } from './fetchPost';
import { extractWeiboUid } from './fetchUser';

export interface WeiboFollowingUser {
  id: string;
  screenName: string;
  description: string | null;
  avatarUrl: string | null;
  profileUrl: string;
  isMutual: boolean;
}

export type FetchWeiboFollowingResult =
  | {
      ok: true;
      uid: string;
      containerId: string;
      users: WeiboFollowingUser[];
      hasMore: boolean;
    }
  | { ok: false; kind: 'captcha' | 'error'; message?: string };

const REQUEST_TIMEOUT_MS = 15_000;

function stripHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function normalizeProfileUrl(value: unknown, uid: string): string {
  const url = String(value ?? '').trim();
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('/')) return `https://m.weibo.cn${url}`;
  if (/^https?:\/\//.test(url)) return url;
  return `https://m.weibo.cn/u/${uid}`;
}

function parseUser(card: Record<string, unknown>): WeiboFollowingUser | null {
  const rawUser = card.user;
  if (!rawUser || typeof rawUser !== 'object') return null;

  const user = rawUser as Record<string, unknown>;
  const id = String(user.id ?? user.idstr ?? '').trim();
  const screenName = String(user.screen_name ?? '').trim();
  if (!id || !screenName) return null;

  const description =
    stripHtml(user.description) ||
    stripHtml(card.desc1) ||
    stripHtml(card.desc2) ||
    null;

  const avatarUrl = String(
    user.avatar_hd ?? user.avatar_large ?? user.profile_image_url ?? '',
  ).trim() || null;

  return {
    id,
    screenName,
    description,
    avatarUrl,
    profileUrl: normalizeProfileUrl(user.profile_url, id),
    // These flags describe the relationship with the logged-in account.
    isMutual: user.following === true && user.follow_me === true,
  };
}

function collectUsers(value: unknown, users: Map<string, WeiboFollowingUser>) {
  if (!Array.isArray(value)) return;

  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const card = item as Record<string, unknown>;
    const user = parseUser(card);
    if (user && !users.has(user.id)) users.set(user.id, user);
    collectUsers(card.card_group, users);
  }
}

export function parseWeiboFollowingResponse(value: unknown): WeiboFollowingUser[] {
  if (!value || typeof value !== 'object') return [];
  const data = (value as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') return [];

  const users = new Map<string, WeiboFollowingUser>();
  const record = data as Record<string, unknown>;
  collectUsers(record.cards, users);
  collectUsers(record.card_group, users);
  return [...users.values()];
}

function isAuthenticationMessage(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes('login') ||
    normalized.includes('auth') ||
    normalized.includes('登录') ||
    normalized.includes('验证')
  );
}

type ApiResult =
  | { kind: 'success'; data: Record<string, unknown> }
  | { kind: 'captcha'; challenge?: true }
  | { kind: 'error'; message: string; retryable?: boolean; retryAfterMs?: number };

async function requestApiOnce(url: string): Promise<ApiResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await requestWeibo(url, {
      headers: WEIBO_HEADERS,
      signal: controller.signal,
    });
    if ([401, 403, 418, 432].includes(response.status) || response.type === 'opaqueredirect') {
      return [403, 418, 432].includes(response.status)
        ? { kind: 'captcha', challenge: true }
        : { kind: 'captcha' };
    }
    if (!response.ok) {
      const retryAfter = response.headers?.get('Retry-After');
      const retryAfterMs = retryAfter
        ? /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now()
        : undefined;
      return {
        kind: 'error',
        message: response.status === 429 ? '微博暂时限制了请求频率，请稍后继续加载' : `微博接口返回 HTTP ${response.status}`,
        retryable: response.status === 429 || response.status >= 500,
        retryAfterMs: retryAfterMs ?? (response.status === 429 ? 5000 : undefined),
      };
    }
    let json: unknown;
    try {
      json = await response.json();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return { kind: 'error', message: '微博返回了无法解析的数据，可能需要在微博中完成验证' };
    }
    const record = json && typeof json === 'object' ? json as Record<string, unknown> : null;
    if (record?.ok === 0) {
      const message = String(record.msg ?? '');
      if (message.includes('验证')) return { kind: 'captcha', challenge: true };
      return isAuthenticationMessage(message)
        ? { kind: 'captcha' }
        : { kind: 'error', message: message || '微博接口返回错误' };
    }
    if (!record?.data || typeof record.data !== 'object') {
      return { kind: 'error', message: '微博返回的数据不完整，请稍后重试' };
    }
    return { kind: 'success', data: record.data as Record<string, unknown> };
  } catch (error) {
    return {
      kind: 'error',
      message: error instanceof Error && error.name === 'AbortError'
        ? '请求超时，请检查网络后重试'
        : `请求失败：${error instanceof Error ? error.message : String(error)}`,
      retryable: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function requestApi(url: string, cookie: string, recover = true): Promise<ApiResult> {
  for (let attempt = 0; ; attempt++) {
    const result = await requestApiOnce(url);
    if (result.kind === 'captcha' && !result.challenge && recover && cookie) {
      const restored = await restoreSession();
      if (restored.kind !== 'success') return restored;
      return requestApiOnce(url);
    }
    if (result.kind !== 'error' || !result.retryable || attempt === 2 || (result.retryAfterMs ?? 0) > 30_000) return result;
    const delay = Math.max(1000 * 2 ** attempt, result.retryAfterMs || 0);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

export async function fetchLoggedInWeiboUrl(cookie: string, recover = true): Promise<
  { ok: true; url: string } | { ok: false; kind: 'captcha' | 'error'; message?: string }
> {
  if (!cookie) return { ok: false, kind: 'captcha' };
  const result = await requestApi('https://m.weibo.cn/api/config', cookie, false);
  if (result.kind !== 'success') {
    if (result.kind === 'captcha' && !result.challenge && recover) {
      const restored = await restoreSession();
      if (restored.kind === 'success') return { ok: true, url: `https://m.weibo.cn/u/${restored.data.uid}` };
      return { ok: false, ...restored };
    }
    return { ok: false, ...result };
  }
  const uid = String(result.data.uid ?? '');
  if (result.data.login !== true || !/^\d{7,12}$/.test(uid)) {
    if (recover) {
      const restored = await restoreSession();
      if (restored.kind !== 'success') return { ok: false, ...restored };
      return { ok: true, url: `https://m.weibo.cn/u/${restored.data.uid}` };
    }
    return { ok: false, kind: 'captcha' };
  }
  return { ok: true, url: `https://m.weibo.cn/u/${uid}` };
}

export async function fetchWeiboFollowingPage({
  userUrl,
  cookie,
  page,
  containerId,
}: {
  userUrl: string;
  cookie: string;
  page: number;
  containerId?: string;
}): Promise<FetchWeiboFollowingResult> {
  let uid: string;
  try {
    uid = extractWeiboUid(userUrl);
  } catch (error) {
    return {
      ok: false,
      kind: 'error',
      message: error instanceof Error ? error.message : '无法解析微博用户链接',
    };
  }

  const candidates = containerId
    ? [containerId]
    : [
        `231051_-_followers_-_${uid}`,
        `231051_-_followersrecomm_-_${uid}`,
      ];
  let emptyResult: { containerId: string; users: WeiboFollowingUser[] } | null = null;

  for (const candidate of candidates) {
    const query = new URLSearchParams({ containerid: candidate, page: String(page) });
    const result = await requestApi(`https://m.weibo.cn/api/container/getIndex?${query}`, cookie);
    if (result.kind === 'captcha') return { ok: false, kind: 'captcha' };
    if (result.kind === 'error') {
      if (result.retryable || containerId || candidate === candidates[candidates.length - 1]) {
        return { ok: false, kind: 'error', message: result.message };
      }
      continue;
    }
    if (!Array.isArray(result.data.cards) && !Array.isArray(result.data.card_group)) {
      return { ok: false, kind: 'error', message: '微博未返回关注列表，请稍后重试' };
    }
    const users = parseWeiboFollowingResponse({ data: result.data });
    if (users.length > 0) {
      return {
        ok: true,
        uid,
        containerId: candidate,
        users,
        hasMore: true,
      };
    }
    emptyResult = { containerId: candidate, users };
  }

  return {
    ok: true,
    uid,
    containerId: emptyResult?.containerId ?? candidates[0],
    users: [],
    hasMore: false,
  };
}

async function restoreSession(): Promise<ApiResult> {
  try {
    await refreshWeiboSession();
  } catch (error) {
    console.error('微博会话恢复失败', error);
    return { kind: 'error', message: '暂时无法连接微博，请稍后重试' };
  }
  const result = await requestApiOnce('https://m.weibo.cn/api/config');
  if (result.kind !== 'success') return result;
  return result.data.login === true && /^\d{7,12}$/.test(String(result.data.uid ?? ''))
    ? result
    : { kind: 'captcha' };
}
