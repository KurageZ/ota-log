import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import { usePreventRemove } from 'expo-router/react-navigation';
import ChekiPosesScreen from '../../../app/tools/cheki-poses';
import { MenuItem } from '../SettingsMenu';
import { BottomSheetAction, BottomSheetDialog } from '../BottomSheetDialog';
import { FullscreenImageViewer } from '../FullscreenImageViewer';
import { NativeTextToolbar } from '../native-text-toolbar';
import { addChekiPoses, loadChekiPoses, saveChekiPoses } from '../../utils/chekiPoses';
import * as ImagePicker from 'expo-image-picker';

jest.mock('react-native/Libraries/Lists/FlatList', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { __esModule: true, default: ({ data, renderItem, ListHeaderComponent, ListEmptyComponent }: {
    data: unknown[]; renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
    ListHeaderComponent: React.ReactNode; ListEmptyComponent: React.ReactNode;
  }) => React.createElement(View, null, ListHeaderComponent,
    data.length ? data.map((item, index) => React.createElement(React.Fragment, { key: index }, renderItem({ item, index }))) : ListEmptyComponent,
  ) };
});
jest.mock('../../utils/chekiPoses', () => ({ addChekiPoses: jest.fn(), loadChekiPoses: jest.fn(), saveChekiPoses: jest.fn() }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: jest.fn() }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: require('react-native').View }, cubicBezier: () => 'ease-out' }));
jest.mock('../../utils/useReducedMotionEnabled', () => ({ useReducedMotionEnabled: () => false }));
jest.mock('../native-text-toolbar', () => ({ NativeTextToolbar: 'NativeTextToolbar' }));
jest.mock('../AppIcon', () => ({ AppIcon: 'AppIcon' }));
jest.mock('../FullscreenImageViewer', () => ({ FullscreenImageViewer: 'FullscreenImageViewer' }));
jest.mock('../SettingsMenu', () => ({ MenuCard: 'MenuCard', MenuItem: 'MenuItem' }));
jest.mock('../BottomSheetDialog', () => ({ BottomSheetAction: 'BottomSheetAction', BottomSheetDialog: 'BottomSheetDialog' }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
let mockDark = false;
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: new Proxy({}, { get: (_, key) => `${mockDark ? 'dark' : 'light'}-${String(key)}` }) }) }));

const poses = [
  { id: 'one', photoUri: 'file:///one.jpg', width: 500, height: 800 },
  { id: 'two', photoUri: 'file:///two.jpg', width: 800, height: 500 },
];
let renderer: ReactTestRenderer;
const menu = (label: string) => renderer.root.findAllByType(MenuItem).find(item => item.props.label === label)!;
const photos = () => renderer.root.findAll(node => node.props.accessibilityLabel === '姿势参考图' && typeof node.props.onLongPress === 'function' && typeof node.type !== 'string');
const viewer = () => renderer.root.findByType(FullscreenImageViewer);
const toolbarActions = () => renderer.root.findByType(NativeTextToolbar).props.right;
const selectionAction = () => Array.isArray(toolbarActions()) ? toolbarActions()[1] : toolbarActions();

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(loadChekiPoses).mockResolvedValue(poses);
  jest.mocked(saveChekiPoses).mockResolvedValue();
});
afterEach(() => { act(() => renderer.unmount()); jest.restoreAllMocks(); });

async function mount() { await act(async () => { renderer = create(<ChekiPosesScreen />); }); }

test.each([false, true])('supports selection, deletion and theme colors (dark=%s)', async dark => {
  mockDark = dark;
  await mount();
  expect(renderer.root.findAllByType(Text).some(text => text.props.style?.color === `${dark ? 'dark' : 'light'}-textSecondary`)).toBe(true);
  expect(selectionAction().label).toBe('选择');
  expect(selectionAction().disabled).toBe(false);
  act(() => selectionAction().onPress());
  expect(photos().every(photo => photo.props.accessibilityRole === 'checkbox' && !photo.props.accessibilityState.checked)).toBe(true);
  expect(renderer.root.findAllByType(BottomSheetDialog).find(node => node.props.title === '已选择 0 张')!.props.visible).toBe(false);
  act(() => toolbarActions()[0].onPress());
  expect(renderer.root.findAllByType(BottomSheetDialog).find(node => node.props.title === '已选择 0 张')!.props.visible).toBe(true);
  expect(menu('删除所选图片').props.disabled).toBe(true);
  act(() => renderer.root.findAllByType(BottomSheetDialog).find(node => node.props.title === '已选择 0 张')!.props.onClose());
  expect(selectionAction().label).toBe('取消');
  act(() => selectionAction().onPress());
  expect(photos().every(photo => photo.props.accessibilityRole === 'button')).toBe(true);
  act(() => photos()[0].props.onLongPress());
  expect(viewer().props.visible).toBe(false);
  act(() => photos()[1].props.onPress());
  expect(photos().every(photo => photo.props.accessibilityState.checked)).toBe(true);
  act(() => menu('删除所选图片').props.onPress());
  await act(async () => renderer.root.findAllByType(BottomSheetAction).find(item => item.props.label === '确认删除')!.props.onPress());
  expect(saveChekiPoses).toHaveBeenCalledWith([]);
  expect(photos()).toHaveLength(0);
});

test('opens the tapped image and draws from the complete library, allowing repeats', async () => {
  await mount();
  act(() => photos()[1].props.onPress());
  expect(viewer().props.selectedId).toBe('two');
  expect(viewer().props.items).toEqual(poses);
  act(() => viewer().props.onClose());
  const random = jest.spyOn(Math, 'random').mockReturnValue(0);
  act(() => menu('随机抽选').props.onPress());
  expect(viewer().props.selectedId).toBe('one');
  act(() => viewer().props.footerAction.onPress());
  expect(viewer().props.selectedId).toBe('one');
  random.mockReturnValue(0.999);
  act(() => viewer().props.footerAction.onPress());
  expect(viewer().props.selectedId).toBe('two');
});

test('failed deletion retains the selection and supports retry', async () => {
  await mount();
  act(() => photos()[0].props.onLongPress());
  act(() => menu('删除所选图片').props.onPress());
  jest.mocked(saveChekiPoses).mockRejectedValueOnce(new Error('save failed'));
  const confirm = () => renderer.root.findAllByType(BottomSheetAction).find(item => item.props.label === '确认删除')!;
  await act(async () => confirm().props.onPress());
  expect(photos()).toHaveLength(2);
  expect(photos()[0].props.accessibilityState.checked).toBe(true);
  expect(renderer.root.findAllByType(Text).some(text => text.props.children === 'save failed')).toBe(true);
  await act(async () => confirm().props.onPress());
  expect(saveChekiPoses).toHaveBeenLastCalledWith([poses[1]]);
  expect(photos()).toHaveLength(1);
});

test('empty library disables drawing and imports multiple selections', async () => {
  jest.mocked(loadChekiPoses).mockResolvedValue([]);
  await mount();
  expect(menu('随机抽选').props.disabled).toBe(true);
  expect(selectionAction().disabled).toBe(true);
  const assets = [{ uri: 'file:///cache.jpg', width: 50, height: 80 }];
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets });
  jest.mocked(addChekiPoses).mockResolvedValue(poses);
  await act(async () => menu('添加图片').props.onPress());
  expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({ allowsMultipleSelection: true }));
  expect(addChekiPoses).toHaveBeenCalledWith([], assets);
  expect(photos()).toHaveLength(2);
});

test('load failure blocks writes until a successful retry', async () => {
  jest.mocked(loadChekiPoses).mockRejectedValueOnce(new Error('read failed'));
  await mount();
  expect(menu('添加图片').props.disabled).toBe(true);
  await act(async () => renderer.root.findAllByType(BottomSheetAction).find(item => item.props.label === '重新加载')!.props.onPress());
  expect(menu('添加图片').props.disabled).toBe(false);
  expect(photos()).toHaveLength(2);
});

test.each([false, true])('blocks leaving during import and releases after settlement (failure=%s)', async failure => {
  await mount();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const guard = () => jest.mocked(usePreventRemove).mock.calls.at(-1)!;
  expect(guard()[0]).toBe(false);
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [] });
  let resolveImport!: (value: typeof poses) => void;
  let rejectImport!: (error: Error) => void;
  jest.mocked(addChekiPoses).mockReturnValue(new Promise((resolve, reject) => {
    resolveImport = resolve;
    rejectImport = reject;
  }));
  await act(async () => { menu('添加图片').props.onPress(); });
  expect(guard()[0]).toBe(true);
  expect(selectionAction().disabled).toBe(true);
  act(() => guard()[1]!({ data: { action: { type: 'GO_BACK' } }, repeat: jest.fn() }));
  expect(alert).toHaveBeenCalledWith('正在处理图片', '请等待处理完成后再返回。');
  await act(async () => {
    if (failure) rejectImport(new Error('save failed'));
    else resolveImport(poses);
  });
  expect(guard()[0]).toBe(false);
});

test('blocks leaving until deletion has been persisted', async () => {
  await mount();
  let finishSave!: () => void;
  jest.mocked(saveChekiPoses).mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
  act(() => photos()[0].props.onLongPress());
  act(() => menu('删除所选图片').props.onPress());
  act(() => { renderer.root.findAllByType(BottomSheetAction).find(item => item.props.label === '确认删除')!.props.onPress(); });
  expect(jest.mocked(usePreventRemove).mock.calls.at(-1)![0]).toBe(true);
  await act(async () => { finishSave(); });
  expect(jest.mocked(usePreventRemove).mock.calls.at(-1)![0]).toBe(false);
  expect(photos()).toHaveLength(1);
});
