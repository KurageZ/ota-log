import AsyncStorage from '@react-native-async-storage/async-storage';
import { Paths } from 'expo-file-system';
import { addChekiPoses, loadChekiPoses, saveChekiPoses } from '../../utils/chekiPoses';
import { copyToDocuments } from '../../utils/copyToDocuments';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../../utils/copyToDocuments', () => ({ copyToDocuments: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'pose-id') }));
jest.mock('expo-file-system', () => ({
  Paths: { document: { uri: 'file:///old/Documents/' } },
  File: class {
    uri: string;
    name: string;
    constructor(base: string | { uri: string }, filename?: string) {
      const uri = typeof base === 'string' ? base : base.uri;
      this.uri = filename ? `${uri}${filename}` : uri;
      this.name = this.uri.split('/').pop()!;
    }
  },
}));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(copyToDocuments).mockReset();
});

test('persists a batch in selection order with permanent photos and reloads after container changes', async () => {
  jest.mocked(copyToDocuments).mockImplementation(async uri => uri.replace('cache/', 'old/Documents/cheki_pose_'));
  const poses = await addChekiPoses([], [
    { uri: 'file:///cache/a.jpg', width: 500, height: 800 },
    { uri: 'file:///cache/b.jpg', width: 800, height: 500 },
  ]);
  expect(poses.map(p => p.photoUri)).toEqual(['file:///old/Documents/cheki_pose_a.jpg', 'file:///old/Documents/cheki_pose_b.jpg']);
  expect(copyToDocuments).toHaveBeenCalledWith('file:///cache/a.jpg', {
    filenamePrefix: 'cheki_pose', sourceSize: { width: 500, height: 800 },
  });
  (Paths.document as { uri: string }).uri = 'file:///new/Documents/';
  expect((await loadChekiPoses()).map(p => p.photoUri)).toEqual(['file:///new/Documents/cheki_pose_a.jpg', 'file:///new/Documents/cheki_pose_b.jpg']);
});

test('failed import preserves the previously saved library', async () => {
  const existing = [{ id: 'old', photoUri: 'file:///old/Documents/cheki_pose_old.jpg', width: 10, height: 20 }];
  await saveChekiPoses(existing);
  jest.mocked(copyToDocuments).mockRejectedValueOnce(new Error('disk full'));
  await expect(addChekiPoses(existing, [{ uri: 'file:///cache/new.jpg', width: 10, height: 20 }])).rejects.toThrow('disk full');
  expect((await loadChekiPoses()).map(p => p.id)).toEqual(['old']);
  await saveChekiPoses([]);
  expect(await loadChekiPoses()).toEqual([]);
});

test('surfaces storage errors instead of treating the library as empty', async () => {
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('read failed'));
  await expect(loadChekiPoses()).rejects.toThrow('read failed');
});
