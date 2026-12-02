import { WEIBO_HEADERS } from './headers';
import { Platform } from 'react-native';
import CookieManager from '@react-native-cookies/cookies';
import { readFetchCookies, WEIBO_MOBILE_URL } from './cookieBridge';
import { updateSavedWeiboCookie } from './cookieStore';

export async function requestWeibo(url: string, options: RequestInit = {}): Promise<Response> {
  const cookie = await readFetchCookies(url);
  const headers = new Headers(options.headers);
  if (cookie) headers.set('Cookie', cookie);
  const response = await fetch(url, { ...options, headers, credentials: 'include' });
  if (Platform.OS === 'android') await CookieManager.flush();
  await updateSavedWeiboCookie(await readFetchCookies(WEIBO_MOBILE_URL));
  return response;
}

// HTTP redirects can restore a session without user interaction. JavaScript,
// SMS and captcha challenges must still be completed in the login WebView.
export async function refreshWeiboSession(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await requestWeibo(`${WEIBO_MOBILE_URL}/`, {
      headers: WEIBO_HEADERS, redirect: 'follow', signal: controller.signal,
    });
    if (!response.ok) throw new Error(`微博会话恢复失败（HTTP ${response.status}）`);
    await response.text();
  } finally {
    clearTimeout(timer);
  }
}
