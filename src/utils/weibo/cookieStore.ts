import { File, Paths } from 'expo-file-system';
import { readFetchCookies, setFetchCookies } from './cookieBridge';

const FILENAME = 'weibo_cookie.txt';

function cookieFile(): File {
  return new File(Paths.document, FILENAME);
}

export async function loadWeiboCookie(): Promise<string> {
  const f = cookieFile();
  if (!f.exists) return '';
  const current = await readFetchCookies();
  if (current) return current;
  const saved = (await f.text()).trim();
  if (saved) await setFetchCookies(saved);
  return saved;
}

export async function saveWeiboCookie(cookie: string): Promise<void> {
  const f = cookieFile();
  if (!f.exists) f.create();
  f.write(cookie);
}

export async function clearWeiboCookieFile(): Promise<void> {
  const f = cookieFile();
  if (f.exists) f.delete();
}

// Only update a snapshot for users who have explicitly saved their login.
export async function updateSavedWeiboCookie(cookie: string): Promise<void> {
  const f = cookieFile();
  if (f.exists) f.write(cookie);
}
