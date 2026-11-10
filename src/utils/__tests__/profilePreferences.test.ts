import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadProfileVisibility, saveProfileVisibility, PROFILE_VISIBILITY_STORAGE_KEY } from '../profilePreferences';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

beforeEach(async () => { await AsyncStorage.clear(); });

test('shows identity by default, persists hiding and allows re-enabling', async () => {
  expect(await loadProfileVisibility()).toBe(true);
  await saveProfileVisibility(false);
  expect(await AsyncStorage.getItem(PROFILE_VISIBILITY_STORAGE_KEY)).toBe('false');
  expect(await loadProfileVisibility()).toBe(false);
  await saveProfileVisibility(true);
  expect(await loadProfileVisibility()).toBe(true);
});

test('resetting local preferences restores the visible default', async () => {
  await saveProfileVisibility(false);
  await AsyncStorage.clear();
  expect(await loadProfileVisibility()).toBe(true);
});

test('propagates storage failures so saving cannot report false success', async () => {
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));
  await expect(saveProfileVisibility(false)).rejects.toThrow('disk full');
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('read failed'));
  await expect(loadProfileVisibility()).rejects.toThrow('read failed');
});
