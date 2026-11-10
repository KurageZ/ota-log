import AsyncStorage from '@react-native-async-storage/async-storage';

export const PROFILE_VISIBILITY_STORAGE_KEY = 'ota-log.profile-visibility.v1';

export async function loadProfileVisibility(): Promise<boolean> {
  return (await AsyncStorage.getItem(PROFILE_VISIBILITY_STORAGE_KEY)) !== 'false';
}

export async function saveProfileVisibility(visible: boolean): Promise<void> {
  await AsyncStorage.setItem(PROFILE_VISIBILITY_STORAGE_KEY, String(visible));
}
