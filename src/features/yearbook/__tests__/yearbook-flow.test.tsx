import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { hapticPageChange } from '../../../utils/haptics';
import { EventSearchPicker } from '../../../components/EventSearchPicker';
import { AppSwitch } from '../../../components/AppSwitch';
import { ArtistSearchPicker } from '../../../components/ArtistSearchPicker';
import { ImageResultPreview } from '../../../components/ImageResultPreview';
import { saveImageToAlbum } from '../../../utils/imageShare';
import { capturePoster } from '../capture-poster';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import Share from 'react-native-share';
import YearbookScreen from '../../../../app/yearbook';
import { loadYearbook } from '../yearbook';

jest.mock('../../../components/EventSearchPicker', () => ({ EventSearchPicker: () => null }));
jest.mock('../../../components/ArtistSearchPicker', () => ({ ArtistSearchPicker: () => null }));
jest.mock('@gorhom/bottom-sheet', () => ({ BottomSheetFlatList: require('react-native').FlatList }));
jest.mock('../../../components/ChekiSelectionFrame', () => ({
  ChekiSelectionFrame: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../components/BottomSheetDialog', () => ({
  BottomSheetAction: ({ label, onPress }: { label: string; onPress: () => void }) =>
    require('react').createElement(require('react-native').TouchableOpacity, { accessibilityLabel: label, onPress }),
  BottomSheetDialog: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../utils/haptics', () => ({ hapticPageChange: jest.fn() }));
jest.mock('react-native-gesture-handler', () => ({
  Gesture: jest.requireActual('react-native-gesture-handler').Gesture,
  GestureHandlerRootView: require('react-native').View,
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: Function, ...args: unknown[]) => fn(...args) }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: require('react-native').View, createAnimatedComponent: (component: unknown) => component },
  useSharedValue: (value: number) => ({ value }), useAnimatedStyle: (fn: Function) => fn(),
  useReducedMotion: () => false, FadeInLeft: { duration: jest.fn() }, FadeInRight: { duration: jest.fn() },
}));
jest.mock('../yearbook', () => ({ loadYearbook: jest.fn() }));
jest.mock('../../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock('../../../context/DBContext', () => {
  const db = {};
  return { useDB: () => db };
});
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ year: '2025' }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-share', () => ({ __esModule: true, default: { open: jest.fn() } }));
jest.mock('../capture-poster', () => ({ capturePoster: jest.fn() }));
jest.mock('../../../utils/imageShare', () => ({ saveImageToAlbum: jest.fn() }));
jest.mock('../../../utils/failureAlert', () => ({}));
jest.mock('../../../components/ImageResultPreview', () => ({ ImageResultPreview: ({ toggleRow, previewContent }: { toggleRow: React.ReactNode; previewContent?: React.ReactNode }) => <>{toggleRow}{previewContent}</> }));

it('reveals the winning photos and shares the searched names with optional counts', async () => {
  const events = ['初次见面', '毕业公演'].map((title, i) => ({
    id: String(i), title, uri: 'poster-' + i + '.jpg', date: '2025-06-0' + (i + 1),
  }));
  const artist = {
    id: 'artist-1', name: '星', artist_type: 'person' as const, short_name: null, parent_id: null,
    avatar_uri: null, background_uri: null, background_color: null, url: null, created_at: '', is_favorite: 0,
  };
  jest.mocked(loadYearbook).mockResolvedValueOnce({
    events, artistOptions: [artist],
    cuts: Array.from({ length: 11 }, (_, i) => ({
      ...events[0], id: 'cut-' + i, uri: `cut-${i}.jpg`, artistId: artist.id,
      eventId: i < 10 ? events[0].id : null,
      spec: i < 4 ? 'three_inch_landscape' : 'three_inch_portrait',
    })),
    winners: [{ artistId: artist.id, name: artist.name, avatarUri: null, count: 11 }],
    topChekiEvents: [{ id: events[0].id, title: events[0].title, count: 10 }], end: '2025-12-31', total: 11, peak: 2,
    monthlyCheki: [0, 0, 0, 0, 0, 11, 0, 0, 0, 0, 0, 0],
    months: Array.from({ length: 12 }, (_, i) => i === 5 ? events : []),
  });
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<GestureHandlerRootView><YearbookScreen /></GestureHandlerRootView>); });
  const activePoster = () => tree.root.findAllByType(View).find(node => node.props.collapsable === false && node.props.onLayout)!;
  const photos = () => activePoster().findAllByType(Image).filter(node => node.props.source.uri);
  const buttons = () => tree.root.findAllByType(TouchableOpacity);
  const press = (label: string) => act(async () => buttons().find(node => node.props.accessibilityLabel === label)!.props.onPress());
  const next = () => act(async () => buttons().find(node => node.props.accessibilityLabel === '下一页')!.props.onPress());
  const swipe = (translationX: number) => act(async () => {
    tree.root.findByType(GestureDetector).props.gesture.handlers.onEnd({ translationX }, true);
  });
  await swipe(90);
  expect(hapticPageChange).not.toHaveBeenCalled();
  expect(buttons().some(node => node.props.accessibilityLabel === '上一页')).toBe(false);
  await swipe(-90);
  expect(hapticPageChange).toHaveBeenCalledTimes(1);
  expect(photos().map(node => node.props.source.uri)).toEqual(['poster-0.jpg', 'poster-1.jpg']);
  expect(buttons().some(node => node.props.accessibilityLabel === '上一页')).toBe(true);
  await swipe(90);
  expect(buttons().some(node => node.props.accessibilityLabel === '上一页')).toBe(false);
  await next();
  await next();
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '哪一场活动拍的切最多？')).toBe(true);
  await press('揭晓活动');
  expect(tree.root.findAllByType(Text).some(node => node.props.children.includes?.('截至 '))).toBe(true);
  expect(photos()).toHaveLength(10);
  await press('选择拍立得');
  const eventChoices = buttons().filter(node => node.props.accessibilityRole === 'checkbox');
  expect(eventChoices).toHaveLength(10);
  await press(eventChoices[0].props.accessibilityLabel);
  await press('确定（9/10）');
  const eventSelection = photos().map(node => node.props.source.uri);
  expect(eventSelection).toHaveLength(9);
  await next();
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '每个月拍了多少切？')).toBe(true);
  expect(tree.root.findAllByType(View).some(node => node.props.accessibilityLabel === '6 月，11 张拍立得')).toBe(true);
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '这一年的 11 张拍立得都拍在 6 月。')).toBe(true);
  await next();
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '和谁拍的切最多？')).toBe(true);
  expect(photos()).toHaveLength(0);
  await press('揭晓艺人');
  const gallery = photos();
  const draw = gallery.map(node => node.props.source.uri);
  expect(draw).toHaveLength(10);
  expect(new Set(draw).size).toBe(10);
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '06-01')).toBe(false);
  expect(gallery[0].props.style.height).toBeGreaterThan(gallery[0].props.style.width);
  expect(gallery[8].props.style.width).toBeGreaterThan(gallery[8].props.style.height);
  await swipe(90);
  await next();
  expect(photos().map(node => node.props.source.uri)).toEqual(draw);
  await press('选择拍立得');
  const checkboxes = () => buttons().filter(node => node.props.accessibilityRole === 'checkbox');
  const unchecked = checkboxes().find(node => !node.props.accessibilityState.checked)!;
  expect(unchecked.props.disabled).toBe(true);
  const replacementLabel = unchecked.props.accessibilityLabel;
  const removed = checkboxes().find(node => node.props.accessibilityState.checked)!;
  await press(removed.props.accessibilityLabel);
  await press(replacementLabel);
  await press('确定（10/10）');
  const chosen = photos().map(node => node.props.source.uri);
  expect(chosen).toHaveLength(10);
  expect(chosen).not.toEqual(draw);
  await next();
  await press('选择年度活动');
  await act(async () => tree.root.findByType(EventSearchPicker).props.onSelect(events[1].id));
  await press('选择年度推し');
  await act(async () => tree.root.findByType(ArtistSearchPicker).props.onSelectArtist(artist));
  expect(tree.root.findAllByType(AppSwitch)).toHaveLength(0);
  expect(tree.root.findAllByType(Text).some(node => Array.isArray(node.props.children) && node.props.children.includes(' 个活动　·　'))).toBe(true);
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '星')).toBe(true);
  expect(tree.root.findAllByType(Text).some(node => node.props.children === '毕业公演')).toBe(true);
  await act(async () => activePoster().findByType(Image).props.onLoad());
  expect(buttons().find(node => node.props.accessibilityLabel === '分享')?.props.disabled).toBe(false);
  jest.useFakeTimers();
  try {
    let fileNumber = 0;
    jest.mocked(capturePoster).mockImplementation(async () => `poster-${++fileNumber}.jpg`);
    jest.mocked(saveImageToAlbum).mockResolvedValue(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await press('分享');
    await act(async () => { jest.advanceTimersByTime(32); });
    const result = () => tree.root.findByType(ImageResultPreview);
    const saveAll = () => act(async () => result().props.saveAll.onPress());
    const finishPage = async () => {
      for (const photo of photos()) expect(photo.props.fadeDuration).toBe(0);
      await act(async () => {
        tree.root.findAllByType(View).find(node => node.props.collapsable === false && node.props.onLayout)!.props.onLayout();
        tree.root.findAllByType(Image).forEach(node => node.props.onLoad?.());
      });
      await act(async () => { jest.advanceTimersByTime(32); });
    };
    expect(result().props.uri).toBe('poster-1.jpg');
    expect(result().props.onSave).toBeUndefined();
    const tiles = tree.root.findAllByType(View).filter(node => /^第 [1-6] 张，/.test(node.props.accessibilityLabel ?? ''));
    expect(tiles).toHaveLength(6);
    expect(tiles.every(tile => tile.findAllByType(Text).some(node => node.props.children === 'ota log'))).toBe(true);
    expect(tiles.every(tile => tile.findAllByType(Image).some(node => node.props.resizeMode === 'contain' && !node.props.source.uri))).toBe(true);
    const toggle = (label: string) => act(async () => tree.root.findAllByType(AppSwitch)
      .find(node => node.props.accessibilityLabel === label)!.props.onValueChange(true));
    await toggle('隐藏 App 水印');
    await act(async () => { jest.advanceTimersByTime(32); });
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'ota log')).toBe(false);
    expect(tree.root.findAllByType(Text).some(node => node.props.children.includes?.('截至 '))).toBe(true);
    await toggle('隐藏具体数值');
    expect(result().props.busyAction).toBe('composing');
    await act(async () => { jest.advanceTimersByTime(32); });
    expect(result().props.uri).toBe('poster-3.jpg');
    const expectHidden = () => {
      const text = tree.root.findAllByType(Text).flatMap(node => node.props.children).filter(value => typeof value === 'string').join('');
      expect(text).not.toMatch(/ota log|个活动|张切|张拍立得/);
      expect(text).toContain('截至 2025-12-31');
      expect(text).toContain('2025-06-01');
      expect(text).toContain('6 月最热闹。');
      expect(text).toContain('6 月拍得最多。');
      expect(tiles[1].findAllByType(View).filter(node => /^\d+ 月$/.test(node.props.accessibilityLabel ?? ''))).toHaveLength(12);
      expect(tiles[3].findAllByType(View).filter(node => /^\d+ 月$/.test(node.props.accessibilityLabel ?? ''))).toHaveLength(12);
      expect(tree.root.findAll(node => /月，.*个活动/.test(node.props.accessibilityLabel ?? ''))).toHaveLength(0);
    };
    expectHidden();
    await saveAll();
    expectHidden();
    await finishPage();
    await finishPage();
    expect(result().props.saveAll.label).toBe('保存全部');
    await saveAll();
    for (let i = 1; i < 6; i++) {
      expectHidden();
      if (i === 2) expect(photos().map(node => node.props.source.uri)).toEqual(eventSelection);
      if (i === 4) expect(photos().map(node => node.props.source.uri)).toEqual(chosen);
      await finishPage();
    }
    expect(result().props.saveAll.label).toBe('已保存全部');
    expect(jest.mocked(saveImageToAlbum).mock.calls.flat()).toEqual([
      'poster-4.jpg', 'poster-5.jpg', 'poster-6.jpg', 'poster-7.jpg', 'poster-8.jpg', 'poster-9.jpg', 'poster-3.jpg',
    ]);
    await act(async () => result().props.onShare());
    for (let index = 0; index < 6; index++) {
      expect(Share.open).not.toHaveBeenCalled();
      await finishPage();
    }
    expect(Share.open).toHaveBeenCalledTimes(1);
    expect(Share.open).toHaveBeenCalledWith(expect.objectContaining({
      type: 'image/jpeg',
      urls: ['poster-10.jpg', 'poster-11.jpg', 'poster-12.jpg', 'poster-13.jpg', 'poster-14.jpg', 'poster-3.jpg'],
    }));
    expect(saveImageToAlbum).toHaveBeenCalledTimes(7);
    expect(result().props.busyAction).toBeNull();
    await act(async () => result().props.onClose());
    await act(async () => activePoster().findByType(Image).props.onLoad());
    expect(tree.root.findAllByType(Text).some(node => Array.isArray(node.props.children) && node.props.children.includes(' 个活动　·　'))).toBe(true);
    expect(buttons().find(node => node.props.accessibilityLabel === '分享')?.props.disabled).toBe(false);
  } finally {
    await act(async () => tree.unmount());
    jest.useRealTimers();
  }
});
