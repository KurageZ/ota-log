import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { copyToDocuments } from './copyToDocuments';

// Keep tool-only records outside ota.db and its backup payload.
const STORAGE_KEY = 'ota-log.cheki-poses.v1';

export interface ChekiPose {
  id: string;
  photoUri: string;
  width: number;
  height: number;
}

type StoredPose = Omit<ChekiPose, 'photoUri'> & { filename: string };

export async function loadChekiPoses(): Promise<ChekiPose[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const stored: StoredPose[] = JSON.parse(raw);
  return stored.map(({ filename, ...pose }) => ({
    ...pose, photoUri: new File(Paths.document, filename).uri,
  }));
}

export async function saveChekiPoses(poses: ChekiPose[]): Promise<void> {
  // Relative filenames survive iOS app-container changes on update.
  const stored: StoredPose[] = poses.map(({ photoUri, ...pose }) => ({
    ...pose, filename: new File(photoUri).name,
  }));
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
}

export async function addChekiPoses(poses: ChekiPose[], assets: ImagePickerAsset[]): Promise<ChekiPose[]> {
  const added: ChekiPose[] = [];
  for (const asset of assets) {
    if (asset.width <= 0 || asset.height <= 0) throw new Error('无法读取图片尺寸，请重新选择图片。');
    const photoUri = await copyToDocuments(asset.uri, {
      filenamePrefix: 'cheki_pose',
      sourceSize: { width: asset.width, height: asset.height },
    });
    added.push({ id: randomUUID(), photoUri, width: asset.width, height: asset.height });
  }
  const next = [...poses, ...added];
  await saveChekiPoses(next);
  return next;
}
