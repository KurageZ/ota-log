import { shareTimetable } from '../share-timetable';
import { planItem } from '../../../utils/timetable';

const mockText: string[] = [];
const mockWrite = jest.fn();
const mockShare = jest.fn();
jest.mock('../../../utils/imageShare', () => ({
  shareImageFile: (...args: unknown[]) => mockShare(...args),
}));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri = 'file:///timetable.jpg';
    write = mockWrite;
  },
}));
jest.mock('@shopify/react-native-skia', () => ({
  FontWeight: { SemiBold: 600 }, ImageFormat: { JPEG: 'jpeg' },
  Skia: {
    Color: (value: string) => value,
    Surface: { MakeOffscreen: () => ({
      getCanvas: () => ({ clear: jest.fn() }),
      flush: jest.fn(), dispose: jest.fn(),
      makeImageSnapshot: () => ({
        encodeToBytes: (format: string) => format, dispose: jest.fn(),
      }),
    }) },
    ParagraphBuilder: { Make: () => ({
      pushStyle: jest.fn(), addText: (text: string) => mockText.push(text),
      build: () => ({ layout: jest.fn(), paint: jest.fn(), dispose: jest.fn() }),
    }) },
  },
}));

test('shares the adjusted plan as JPEG with inline benefit times and without private notes or attendance', async () => {
  const date = '2026-09-02';
  const item = planItem(
    { session_date: date, end_date: null, start_time: null, open_time: null, venue: null, title: null },
    { id: '1', session_id: 'a', title: '团体', artist_id: null, stage: 'A区', kind: 'live',
      priority: 2, watched: 1, delay_minutes: 7, start_time: '12:00', end_time: '12:20',
      sort_order: 0, created_at: '', updated_at: '', notes: '私人备注' },
  );
  let finishWrite!: () => void;
  mockWrite.mockReturnValueOnce(new Promise<void>(resolve => { finishWrite = resolve; }));
  const sharing = shareTimetable('Festival', date, [item], new Map([['1', ['12:40–13:10', '13:30–14:00']]]));
  expect(mockWrite).toHaveBeenCalledWith('jpeg');
  expect(mockShare).not.toHaveBeenCalled();
  finishWrite();
  await sharing;
  expect(mockText).toEqual(expect.arrayContaining(['Festival', '团体', '12:07–12:27', '必看', 'A区 · Live · 延迟 7 分钟', '特典 12:40–13:10、13:30–14:00']));
  expect(mockText.join('')).not.toMatch(/私人备注|已看/);
  expect(mockShare).toHaveBeenCalledWith('file:///timetable.jpg', '分享观演计划');
});
