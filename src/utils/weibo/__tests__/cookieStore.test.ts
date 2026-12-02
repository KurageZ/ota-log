import { loadWeiboCookie, updateSavedWeiboCookie } from '../cookieStore';
import { readFetchCookies, setFetchCookies } from '../cookieBridge';
const mockFile = { exists: true, text: jest.fn(), write: jest.fn() };
jest.mock('expo-file-system', () => ({ File: jest.fn(() => mockFile), Paths: { document: 'documents' } }));
jest.mock('../cookieBridge', () => ({ readFetchCookies: jest.fn(), setFetchCookies: jest.fn() }));
beforeEach(() => {
  jest.clearAllMocks();
  mockFile.exists = true;
  mockFile.text.mockResolvedValue('SUB=old');
});
it('prefers the native session over the saved snapshot', async () => {
  (readFetchCookies as jest.Mock).mockResolvedValue('SUB=new');
  await expect(loadWeiboCookie()).resolves.toBe('SUB=new');
  expect(setFetchCookies).not.toHaveBeenCalled();
  expect(mockFile.text).not.toHaveBeenCalled();
});
it('restores the existing snapshot if the native store is empty', async () => {
  (readFetchCookies as jest.Mock).mockResolvedValue('');
  await expect(loadWeiboCookie()).resolves.toBe('SUB=old');
  expect(setFetchCookies).toHaveBeenCalledWith('SUB=old');
});
it('does not create saved login state from an anonymous request', async () => {
  mockFile.exists = false;
  await updateSavedWeiboCookie('visitor=1');
  expect(mockFile.write).not.toHaveBeenCalled();
});
it('records server cookie removal instead of resurrecting the old snapshot', async () => {
  await updateSavedWeiboCookie('');
  expect(mockFile.write).toHaveBeenCalledWith('');
});
