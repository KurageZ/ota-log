import { Platform } from 'react-native';
import CookieManager from '@react-native-cookies/cookies';

const WEIBO_DOMAINS = [
  'https://m.weibo.cn',
  'https://passport.weibo.cn',
  'https://weibo.com',
  'https://weibo.cn',
];

const SETTLE_DELAY_MS = 400;
const MAX_SETTLE_ATTEMPTS = 4;

export function parseCookieString(cookie: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of cookie.split(';')) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

export function stringifyCookies(map: Record<string, string>): string {
  return Object.entries(map)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

export const WEIBO_MOBILE_URL = 'https://m.weibo.cn';

// Only restore a legacy snapshot when the native store has no cookies. Never
// replay it over a newer session or copy mobile cookies to unrelated domains.
export async function setFetchCookies(cookie: string): Promise<void> {
  const current = await CookieManager.get(WEIBO_MOBILE_URL, false);
  if (Object.keys(current).length) return;
  for (const [name, value] of Object.entries(parseCookieString(cookie))) {
    await CookieManager.set(WEIBO_MOBILE_URL, { name, value, path: '/' }, false);
  }
  if (Platform.OS === 'android') await CookieManager.flush();
}

export async function readFetchCookies(url = WEIBO_MOBILE_URL): Promise<string> {
  const cookies = await CookieManager.get(url, false);
  return stringifyCookies(Object.fromEntries(
    Object.values(cookies).map(({ name, value }) => [name, value]),
  ));
}

export async function pullWebViewCookies(url: string): Promise<string> {
  const cookies = await CookieManager.get(url, Platform.OS === 'ios');
  return stringifyCookies(Object.fromEntries(
    Object.values(cookies).map(({ name, value }) => [name, value]),
  ));
}

export async function clearWeiboCookies(): Promise<void> {
  if (Platform.OS === 'ios') await CookieManager.clearAll(true);
  await CookieManager.clearAll(false);
  if (Platform.OS === 'android') await CookieManager.flush();
}

async function copyWebViewCookies(): Promise<void> {
  if (Platform.OS === 'ios') {
    await CookieManager.clearAll(false);
    // Keep the server's domain, path, expiry and security attributes intact.
    // Do not merge cookies from different domains by name.
    for (const url of WEIBO_DOMAINS) {
      const cookies = await CookieManager.get(url, true);
      for (const cookie of Object.values(cookies)) {
        await CookieManager.set(url, cookie, false);
      }
    }
  } else {
    await CookieManager.flush();
  }
}

export async function mirrorWebViewToFetch(): Promise<string> {
  // WKHTTPCookieStore propagates cookies set by the web content process
  // asynchronously. The user may tap "完成" right after the login redirect, so
  // wait until two consecutive reads agree before treating the state as final.
  let previous = '';
  for (let attempt = 1; attempt <= MAX_SETTLE_ATTEMPTS; attempt++) {
    const cookie = await pullWebViewCookies(WEIBO_MOBILE_URL);
    if (cookie && cookie === previous) {
      await copyWebViewCookies();
      return cookie;
    }
    previous = cookie;
    if (attempt < MAX_SETTLE_ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_DELAY_MS));
    }
  }

  if (previous) await copyWebViewCookies();
  return previous;
}
