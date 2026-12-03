import { Skia } from '@shopify/react-native-skia';
import { File } from 'expo-file-system';
import { appendImportedEventMedia, isSameImportedImage } from '../importedEventMedia';

jest.mock('@shopify/react-native-skia', () => ({
  AlphaType: { Unpremul: 0 },
  ColorType: { RGBA_8888: 0 },
  Skia: {
    Data: { fromURI: async (uri: string) => ({ uri, dispose: jest.fn() }) },
    Image: {
      MakeImageFromEncoded: jest.fn(({ uri }: { uri: string }) => uri.includes('broken') ? null : ({
        width: () => uri.includes('large') ? 2400 : 1, height: () => uri.includes('large') ? 2400 : 1, dispose: jest.fn(),
        readPixels: jest.fn(() => new Uint8Array([uri.includes('different') ? 255 : 0, 0, 0, 255])),
      })),
    },
  },
}));

jest.mock('expo-file-system', () => ({ File: jest.fn() }));

describe('appendImportedEventMedia', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(File).mockImplementation((uri) => ({ md5: String(uri) }) as File);
  });

  test('keeps one copy when different URLs download identical content', async () => {
    const deleteDuplicate = jest.fn();
    const deleteKept = jest.fn();
    jest.mocked(File).mockImplementation((uri) => ({
      md5: String(uri).includes('different') ? 'different-content' : 'same-content',
      delete: String(uri).includes('timetable') ? deleteDuplicate : deleteKept,
    }) as unknown as File);
    const downloader = jest.fn()
      .mockResolvedValueOnce('file:///documents/cover.jpg')
      .mockResolvedValueOnce('file:///documents/timetable.jpg')
      .mockResolvedValueOnce('file:///documents/different.jpg');

    await expect(appendImportedEventMedia(
      ['file:///documents/existing.jpg'],
      [
        'https://image.ievent.life/cover/cea9269f668f0875be2ccabfd5c37400.jpg',
        'https://idols-events.oss-cn-hangzhou.aliyuncs.com/event_timetable/eb1810558b17b656d487f0aa9e7990e6.jpg',
        'https://image.ievent.life/cover/different.jpg',
      ],
      downloader,
    )).resolves.toEqual({
      photoUris: ['file:///documents/existing.jpg', 'file:///documents/cover.jpg', 'file:///documents/different.jpg'],
      downloadFailed: false,
    });
    expect(deleteDuplicate).toHaveBeenCalledTimes(1);
    expect(deleteKept).not.toHaveBeenCalled();
    expect(downloader).toHaveBeenCalledTimes(3);
  });

  test('removes recompressed duplicates with different file hashes', async () => {
    const deleteFile = jest.fn();
    jest.mocked(File).mockImplementation((uri) => ({ md5: String(uri), delete: deleteFile }) as unknown as File);
    const downloader = jest.fn()
      .mockResolvedValueOnce('file:///cover.jpg')
      .mockResolvedValueOnce('file:///timetable.jpg');
    await expect(appendImportedEventMedia([], ['https://cover.jpg', 'https://timetable.jpg'], downloader))
      .resolves.toEqual({ photoUris: ['file:///cover.jpg'], downloadFailed: false });
    expect(deleteFile).toHaveBeenCalledTimes(1);
  });

  test.each([['broken'], ['broken', 'different']])('discards failed images and preserves the draft: %j', async (...names) => {
    const deleted: string[] = [];
    jest.mocked(File).mockImplementation((uri) => ({ md5: String(uri), delete: () => deleted.push(String(uri)) }) as unknown as File);
    const urls = names.map(name => `file:///${name}.jpg`);
    const result = await appendImportedEventMedia(['existing.jpg'], urls, async url => url);
    expect(result).toEqual({ photoUris: ['existing.jpg', ...urls.filter(url => !url.includes('broken'))], downloadFailed: true });
    expect(deleted).toEqual(['file:///broken.jpg']);
  });

  test('does not abort the event when failed-image cleanup also fails', async () => {
    jest.mocked(File).mockImplementation(() => ({ md5: null, delete: () => { throw new Error('disk error'); } }) as unknown as File);
    await expect(appendImportedEventMedia([], ['broken'], async url => url))
      .resolves.toEqual({ photoUris: [], downloadFailed: true });
  });

  test('keeps large images without allocating full comparison buffers', async () => {
    const urls = ['large-cover', 'large-timetable'];
    await expect(appendImportedEventMedia([], urls, async url => url))
      .resolves.toEqual({ photoUris: urls, downloadFailed: false });
    for (const result of jest.mocked(Skia.Image.MakeImageFromEncoded).mock.results) {
      expect(result.value.readPixels).toHaveBeenCalledWith(0, 0, expect.objectContaining({ width: 1, height: 1 }));
    }
  });

  test('does not call the downloader when there is no media', async () => {
    const downloader = jest.fn();

    await expect(appendImportedEventMedia([], [], downloader)).resolves.toEqual({
      photoUris: [],
      downloadFailed: false,
    });
    expect(downloader).not.toHaveBeenCalled();
  });

  test('downloads unique cover and timetable images while keeping partial success', async () => {
    const downloader = jest.fn(async (url: string) => (
      url.includes('timetable') ? null : 'file:///documents/event.jpg'
    ));

    await expect(appendImportedEventMedia(
      ['file:///documents/existing.jpg'],
      [
        'https://image.ievent.life/cover/event.jpg',
        'https://image.ievent.life/cover/event.jpg',
        'https://idols-events.oss-cn-hangzhou.aliyuncs.com/event_timetable/test.jpg',
      ],
      downloader,
    )).resolves.toEqual({
      photoUris: [
        'file:///documents/existing.jpg',
        'file:///documents/event.jpg',
      ],
      downloadFailed: true,
    });
    expect(downloader).toHaveBeenCalledTimes(2);
  });
});

describe('isSameImportedImage', () => {
  const makeImage = (value: number, width = 64, height = 64) => ({
    width, height,
    pixels: Uint8Array.from({ length: width * height * 4 }, (_, i) => i % 4 === 3 ? 255 : value),
  });

  test('accepts small compression differences', () => {
    expect(isSameImportedImage(makeImage(100), makeImage(102))).toBe(true);
  });

  test('keeps a local text change even when the overall difference is small', () => {
    const original = makeImage(100, 256, 256);
    const changed = makeImage(100, 256, 256);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        changed.pixels[(y * 256 + x) * 4] = 255;
      }
    }
    expect(isSameImportedImage(original, changed)).toBe(false);
  });

  test.each([0, 2, 30, 31])('preserves a 5x5 text change at offset %i, including block boundaries', (start) => {
    const original = makeImage(0, 256, 256);
    const changed = makeImage(0, 256, 256);
    for (let y = start; y < start + 5; y++) {
      for (let x = start; x < start + 5; x++) {
        for (let c = 0; c < 3; c++) changed.pixels[(y * 256 + x) * 4 + c] = 255;
      }
    }
    expect(isSameImportedImage(original, changed)).toBe(false);
  });

  test('keeps different dimensions and different images', () => {
    expect(isSameImportedImage(makeImage(100), makeImage(100, 32))).toBe(false);
    expect(isSameImportedImage(makeImage(100), makeImage(110))).toBe(false);
  });
});
