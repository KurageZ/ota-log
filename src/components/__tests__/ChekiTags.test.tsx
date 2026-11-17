jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: require('react-native').View }, cubicBezier: jest.fn() }));
import React from 'react';
import { BackHandler, Text, TextInput, TouchableOpacity, FlatList } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { router } from 'expo-router';
import { ChekiTagsScreen } from '../../screens/ChekiTagsScreen';
import { ChekiTagPicker } from '../ChekiTagPicker';
import { SettingsChoiceCard } from '../SettingsMenu';
import { SearchCreateField } from '../SearchCreateField';
import { ChekiGridThumbnail } from '../ChekiAlbumThumbnail';
import { ChekiViewerModal } from '../ChekiViewerModal';
const mockParams = { id: 'tag', recordMode: '1' };
const mockTag = { id: 'tag', name: '生日衣装', created_at: '', updated_at: '' };
const mockRecord = { id: 'record', artist_id: 'artist', date: '2026-11-03', quantity: 2, items: [
  { id: 'photo', record_id: 'record', images: [{ side: 'front', photo_uri: 'file:///front.jpg' }], unit_price: 100, notes: null, spec: 'square', is_favorite: 0 },
  { id: 'no-photo', record_id: 'record', images: [], unit_price: 100, notes: null, spec: 'square', is_favorite: 0 },
] };
const mockDb = {
  userConfig: { getConfig: jest.fn(async () => ({ oshi_artist_id: null })) },
  chekiTags: { list: jest.fn(async () => [mockTag]), entries: jest.fn(async () => [{ tag_id: 'tag', item_id: 'photo' }, { tag_id: 'tag', item_id: 'no-photo' }]),
    save: jest.fn(async () => 'new'), delete: jest.fn(async () => {}), changeItems: jest.fn(async () => {}) },
  chekiRecords: { findRecords: jest.fn(async () => [mockRecord]) },
  artists: { findAll: jest.fn(async () => [{ id: 'artist', name: '艺人' }]) }, events: { findAll: jest.fn(async () => []) },
};
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams, useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]) }));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }), isDark: false }) }));
jest.mock('../adaptive/AppContainers', () => ({
  ...jest.requireActual('../adaptive/AppContainers'), ReadingContainer: require('react-native').View,
}));
let mockContentWidth = 390;
jest.mock('../../utils/contentWidth', () => ({ useContentWidth: () => mockContentWidth }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('@gorhom/bottom-sheet', () => ({ BottomSheetTextInput: require('react-native').TextInput }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 34 }) }));
jest.mock('../BottomSheetDialog', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return ({
  BottomSheetDialog: ({ visible, children, footer }: any) => visible ? <>{children}{footer}</> : null,
  BottomSheetAction: ({ label, onPress, disabled }: any) => <TouchableOpacity accessibilityLabel={label} disabled={disabled} onPress={onPress}><Text>{label}</Text></TouchableOpacity>,
}); });
jest.mock('../native-add-toolbar', () => {
  const { TouchableOpacity } = require('react-native');
  return { NativeAddToolbar: (props: any) => <TouchableOpacity {...props} /> };
});
jest.mock('../native-text-toolbar', () => {
  const { TouchableOpacity } = require('react-native');
  return { NativeTextToolbar: ({ right }: any) => <TouchableOpacity accessibilityLabel={right.accessibilityLabel} disabled={right.disabled} onPress={right.onPress} /> };
});
jest.mock('../ChekiViewerModal', () => ({ ChekiViewerModal: () => null }));

describe('cheki tag flows', () => {
  let tree: ReactTestRenderer;
  afterEach(() => { if (tree) act(() => tree.unmount()); mockContentWidth = 390; });
  const button = (label: string) => tree.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === label)!;
  test('list counts imageless items and opens the tag', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="list" />); });
    expect(tree.root.findAllByType(Text).some((node) => node.props.children === '收录 2 张')).toBe(true);
    const card = tree.root.findAllByType(TouchableOpacity).find((node) => node.props.onLongPress === undefined && node.findAllByType(Text).some((text) => text.props.children === '收录 2 张'))!;
    act(() => card.props.onPress()); expect(router.push).toHaveBeenCalledWith('/cheki-tags/tag');
  });
  test('header add opens a blank form and retains its draft on save failure', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="list" />); });
    act(() => button('新建标签').props.onPress());
    const nameInput = () => tree.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === '标签名称')!;
    const name = nameInput();
    expect(name.props.defaultValue).toBe('');
    expect(button('创建标签').props.disabled).toBe(true);
    expect(button('删除标签')).toBeUndefined();
    act(() => nameInput().props.onChangeText('演出衣装'));
    mockDb.chekiTags.save.mockRejectedValueOnce(new Error('disk full') as never);
    await act(async () => { await button('创建标签').props.onPress(); });
    expect(nameInput()).toBe(name);
    expect(name.props.value).toBeUndefined();
    expect(name.props.defaultValue).toBe('');
    expect(name.props.maxLength).toBeUndefined();
    await act(async () => { await button('创建标签').props.onPress({ nativeEvent: {} }); });
    expect(mockDb.chekiTags.save).toHaveBeenLastCalledWith(null, '演出衣装');
    expect(button('创建标签')).toBeUndefined();
  });
  test('record batch includes every item and supports remove without changing other fields', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="batch" />); });
    act(() => tree.root.findByType(ChekiTagPicker).props.onChange(['tag']));
    act(() => button('全选当前列表').props.onPress());
    act(() => tree.root.findByType(SettingsChoiceCard).props.onSelect('remove'));
    await act(async () => { await button('保存（2 张）').props.onPress(); });
    expect(mockDb.chekiTags.changeItems).toHaveBeenLastCalledWith(['photo', 'no-photo'], ['tag'], 'remove');
  });
  test('detail opens photos in viewer, imageless entries in record, and removes selected only', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="detail" />); });
    const cards = () => tree.root.findAllByType(TouchableOpacity).filter((node) => node.props.onLongPress);
    act(() => cards()[0].props.onPress()); expect(tree.root.findByType(ChekiViewerModal).props.selectedId).toBe('photo');
    expect(tree.root.findByType(ChekiViewerModal).props.items[0].recordId).toBe('record');
    act(() => cards()[1].props.onPress()); expect(router.push).toHaveBeenLastCalledWith('/cheki/records/record');
    act(() => cards()[1].props.onLongPress());
    await act(async () => { await button('移出所选 1 张').props.onPress(); });
    expect(mockDb.chekiTags.changeItems).toHaveBeenLastCalledWith(['no-photo'], ['tag'], 'remove');
  });
  test('Android back exits selection without leaving the tag', async () => {
    const listener = jest.spyOn(BackHandler, 'addEventListener');
    await act(async () => { tree = create(<ChekiTagsScreen mode="detail" />); });
    act(() => button('标签操作').props.onPress());
    act(() => button('多选移出').props.onPress());
    const handler = listener.mock.calls[listener.mock.calls.length - 1][1] as () => boolean;
    act(() => { expect(handler()).toBe(true); });
    expect(button('取消选择')).toBeUndefined();
    expect(button('标签操作')).toBeDefined();
    listener.mockRestore();
  });
  test('an empty tag opens item selection directly', async () => {
    mockDb.chekiTags.entries.mockResolvedValueOnce([]);
    await act(async () => { tree = create(<ChekiTagsScreen mode="detail" />); });
    act(() => button('添加拍立得').props.onPress());
    expect(button('添加所选 0 张')).toBeDefined();
    expect(tree.root.findByType(FlatList).props.data.map((row: { id: string }) => row.id)).toEqual(['photo']);
    expect(tree.root.findByType(FlatList).props.numColumns).toBe(4);
    const thumbnail = tree.root.findByType(ChekiGridThumbnail);
    expect(thumbnail.props.variant).toBe('original');
    expect(thumbnail.props.height).toBe(thumbnail.props.width);
    act(() => button('全选当前列表').props.onPress());
    await act(async () => { await button('添加所选 1 张').props.onPress(); });
    expect(mockDb.chekiTags.changeItems).toHaveBeenLastCalledWith(['photo'], ['tag'], 'add');
  });
  test('adding excludes existing members and imageless items and shows an empty state', async () => {
    mockDb.chekiTags.entries.mockResolvedValueOnce([{ tag_id: 'tag', item_id: 'photo' }]);
    await act(async () => { tree = create(<ChekiTagsScreen mode="detail" />); });
    act(() => button('标签操作').props.onPress());
    act(() => button('添加拍立得').props.onPress());
    expect(tree.root.findByType(FlatList).props.data).toEqual([]);
    expect(tree.root.findAllByType(Text).some((node) => node.props.children === '没有可添加的拍立得')).toBe(true);
    expect(button('全选当前列表').props.disabled).toBe(true);
    expect(button('添加所选 0 张').props.disabled).toBe(true);
  });
  test('detail uses a responsive album with imageless tiles and preserves selection across resizing', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="detail" />); });
    const list = () => tree.root.findByType(FlatList);
    expect(list().props.numColumns).toBe(3);
    expect(tree.root.findByType(ChekiGridThumbnail).props.uri).toBe('file:///front.jpg');
    expect(tree.root.findAllByType(Text).some((node) => node.props.children === '未添加图片')).toBe(true);
    act(() => button('标签操作').props.onPress());
    act(() => button('多选移出').props.onPress());
    expect(list().props.numColumns).toBe(4);
    expect(tree.root.findByType(ChekiGridThumbnail).props.variant).toBe('original');
    expect(tree.root.findByType(ChekiGridThumbnail).props.height).toBe(tree.root.findByType(ChekiGridThumbnail).props.width);
    act(() => tree.root.findAllByType(TouchableOpacity).find((node) => node.props.onLongPress)!.props.onPress());
    mockContentWidth = 800;
    act(() => tree.update(<ChekiTagsScreen mode="detail" />));
    expect(list().props.numColumns).toBe(5);
    expect(button('移出所选 1 张')).toBeDefined();
    act(() => button('取消选择').props.onPress());
    expect(list().props.numColumns).toBe(4);
    expect(tree.root.findByType(ChekiGridThumbnail).props.variant).toBe('portrait');
  });
  test('search narrows tags and offers creation alongside partial matches', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="list" />); });
    expect(tree.root.findByType(TextInput).props.placeholder).toBe('搜索标签');
    act(() => tree.root.findByType(TextInput).props.onChangeText('生日'));
    expect(button('新建标签生日')).toBeDefined();
    expect(tree.root.findByType(FlatList).props.data).toHaveLength(1);
    act(() => tree.root.findByType(TextInput).props.onChangeText('生日衣装'));
    expect(tree.root.findByType(SearchCreateField).props.onCreate).toBeUndefined();
    act(() => tree.root.findByType(TextInput).props.onChangeText('新衣装'));
    expect(button('新建标签新衣装')).toBeDefined();
    expect(tree.root.findByType(FlatList).props.ListEmptyComponent).toBeUndefined();
    expect(tree.root.findAllByType(Text).some((node) => node.props.children === '收录 2 张')).toBe(false);
  });
  test('picker keeps selected tags visible while searching and selects created tag', async () => {
    const onChange = jest.fn(), onCreated = jest.fn();
    await act(async () => { tree = create(<ChekiTagPicker tags={[mockTag]} selectedIds={['tag']} onChange={onChange} onCreated={onCreated} />); });
    const search = tree.root.findByType(TextInput);
    for (const text of ['s', 'sheng', '生日']) {
      act(() => search.props.onChangeText(text));
      expect(tree.root.findByType(TextInput)).toBe(search);
      expect(search.props.value).toBeUndefined();
      expect(search.props.defaultValue).toBe('');
      expect(search.props.maxLength).toBeUndefined();
    }
    expect(button('移除标签 生日衣装')).toBeDefined();
    await act(async () => { await button('新建标签生日').props.onPress(); });
    expect(onChange).toHaveBeenLastCalledWith(['tag', 'new']);
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ name: '生日' }));
    expect(tree.root.findByType(TextInput)).not.toBe(search);
    expect(tree.root.findByType(TextInput).props.defaultValue).toBe('');
  });
  test('detail keeps editing separate and exposes explicit selection mode', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="detail" />); });
    expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
    expect(button('添加拍立得')).toBeUndefined();
    expect(button('编辑标签')).toBeUndefined();
    act(() => button('标签操作').props.onPress());
    act(() => button('多选移出').props.onPress());
    expect(button('取消选择')).toBeDefined();
    act(() => button('取消选择').props.onPress());
    act(() => button('标签操作').props.onPress());
    expect(button('删除标签')).toBeDefined();
    act(() => button('编辑标签').props.onPress());
    expect(tree.root.findByType(TextInput).props.defaultValue).toBe('生日衣装');
    expect(button('删除标签')).toBeUndefined();
  });
  test('failed name save preserves draft; failed loads expose retry', async () => {
    await act(async () => { tree = create(<ChekiTagsScreen mode="list" />); });
    const search = tree.root.findByType(TextInput);
    act(() => search.props.onChangeText('我的标签'));
    mockDb.chekiTags.save.mockRejectedValueOnce(new Error('disk full') as never);
    await act(async () => { await button('新建标签我的标签').props.onPress(); });
    expect(tree.root.findByType(TextInput)).toBe(search);
    expect(search.props.value).toBeUndefined();
    expect(search.props.defaultValue).toBe('');
    expect(mockDb.chekiTags.save).toHaveBeenCalledWith(null, '我的标签');
    act(() => tree.unmount());
    mockDb.chekiTags.list.mockRejectedValueOnce(new Error('load failure'));
    await act(async () => { tree = create(<ChekiTagsScreen mode="list" />); });
    expect(button('重试')).toBeDefined();
    await act(async () => { await button('重试').props.onPress(); });
    expect(tree.root.findAllByType(Text).some((node) => node.props.children === '收录 2 张')).toBe(true);
  });
});
