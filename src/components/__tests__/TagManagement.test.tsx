import React from 'react';
import { SectionList, Text, TextInput, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { router } from 'expo-router';
import TagManagementScreen from '../../../app/tag-management';
import { TagCard } from '../TagCard';
import { SectionLabel } from '../SettingsMenu';

const mockArtist = { id: 'artist', name: '艺人', avatar_uri: null };
const mockDb = {
  artistCollections: {
    list: jest.fn(async () => [{ id: 'artist-tag', name: '常看' }]),
    resolveArtists: jest.fn(async () => [mockArtist]),
    save: jest.fn(async () => 'new-artist'),
  },
  chekiTags: {
    list: jest.fn(async () => [{ id: 'cheki-tag', name: '衣装' }]),
    entries: jest.fn(async () => [{ tag_id: 'cheki-tag', item_id: 'photo' }, { tag_id: 'cheki-tag', item_id: 'imageless' }]),
    save: jest.fn(async () => 'new-cheki'),
  },
  chekiRecords: { findRecords: jest.fn(async () => [{ items: [
    { id: 'photo', images: [{ photo_uri: 'file:///photo.jpg' }] }, { id: 'imageless', images: [] },
  ] }]) },
};
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, router: { push: jest.fn() },
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]) }));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }) }));
jest.mock('../adaptive/AppContainers', () => ({ ...jest.requireActual('../adaptive/AppContainers'), ReadingContainer: require('react-native').View }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../Oshi', () => ({ OshiAvatar: () => null }));
jest.mock('../ChekiAlbumThumbnail', () => ({ ChekiGridThumbnail: () => null }));
jest.mock('@gorhom/bottom-sheet', () => ({ BottomSheetTextInput: require('react-native').TextInput }));
jest.mock('../native-add-toolbar', () => {
  const { TouchableOpacity } = require('react-native');
  return { NativeAddToolbar: (props: any) => <TouchableOpacity {...props} /> };
});
jest.mock('../BottomSheetDialog', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return ({
  BottomSheetDialog: ({ visible, children, footer }: any) => visible ? <>{children}{footer}</> : null,
  BottomSheetAction: ({ label, onPress, disabled }: any) => <TouchableOpacity accessibilityLabel={label} disabled={disabled} onPress={onPress}><Text>{label}</Text></TouchableOpacity>,
}); });

describe('unified tag management', () => {
  let tree: ReactTestRenderer;
  const button = (label: string) => tree.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === label)!;
  beforeEach(() => { jest.clearAllMocks(); });
  afterEach(() => { if (tree) act(() => tree.unmount()); });

  test('shows both sections with previews, counts and direct detail navigation', async () => {
    await act(async () => { tree = create(<TagManagementScreen />); });
    expect(tree.root.findAllByType(SectionLabel).map((node) => node.props.label)).toEqual(['艺人标签', '拍立得标签']);
    const cards = tree.root.findAllByType(TagCard);
    expect(cards.map((card) => card.props.count)).toEqual([1, 2]);
    expect(cards[1].props.previews).toEqual(['file:///photo.jpg']);
    act(() => cards[0].props.onPress());
    expect(router.push).toHaveBeenLastCalledWith('/artist-collections/artist-tag');
    act(() => cards[1].props.onPress());
    expect(router.push).toHaveBeenLastCalledWith('/cheki-tags/cheki-tag');
    act(() => tree.root.findByType(TextInput).props.onChangeText('衣装'));
    expect(tree.root.findByType(SectionList).props.sections.map((section: any) => section.data.length)).toEqual([0, 1]);
  });

  test.each(['artist', 'cheki'] as const)('creates a %s tag after selecting its type and retains failed drafts', async (kind) => {
    await act(async () => { tree = create(<TagManagementScreen />); });
    act(() => button('新建标签').props.onPress());
    expect(button('新建艺人标签')).toBeDefined();
    expect(button('新建拍立得标签')).toBeDefined();
    act(() => button(kind === 'artist' ? '新建艺人标签' : '新建拍立得标签').props.onPress());
    expect(button('创建标签').props.disabled).toBe(true);
    const input = () => tree.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === '标签名称')!;
    const originalInput = input();
    for (const text of ['x', 'xi', 'xin', '新', '新标签']) {
      act(() => input().props.onChangeText(text));
      expect(input()).toBe(originalInput);
      expect(input().props.value).toBeUndefined();
      expect(input().props.defaultValue).toBe('');
    }
    expect(button('创建标签').props.disabled).toBe(false);
    const repository = kind === 'artist' ? mockDb.artistCollections : mockDb.chekiTags;
    repository.save.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => button('创建标签').props.onPress());
    expect(input()).toBe(originalInput);
    await act(async () => button('创建标签').props.onPress());
    expect(repository.save).toHaveBeenLastCalledWith(null, '新标签', ...(kind === 'artist' ? [[], true] : []));
    expect((kind === 'artist' ? mockDb.chekiTags : mockDb.artistCollections).save).not.toHaveBeenCalled();
    expect(button('创建标签')).toBeUndefined();
    act(() => button('新建标签').props.onPress());
    act(() => button('新建拍立得标签').props.onPress());
    expect(input()).not.toBe(originalInput);
    expect(input().props.defaultValue).toBe('');
    expect(button('创建标签').props.disabled).toBe(true);
  });

  test('seeds a new tag from the search and keeps that seed unchanged while typing', async () => {
    await act(async () => { tree = create(<TagManagementScreen />); });
    const search = tree.root.findByType(TextInput);
    act(() => search.props.onChangeText('  演出  '));
    expect(search.props.value).toBeUndefined();
    expect(search.props.defaultValue).toBe('');
    act(() => button('新建标签').props.onPress());
    act(() => button('新建拍立得标签').props.onPress());
    const input = tree.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === '标签名称')!;
    expect(input.props.defaultValue).toBe('演出');
    expect(input.props.maxLength).toBeUndefined();
    act(() => input.props.onChangeText('演出衣装'));
    expect(input.props.defaultValue).toBe('演出');
    await act(async () => button('创建标签').props.onPress());
    expect(mockDb.chekiTags.save).toHaveBeenLastCalledWith(null, '演出衣装');
    expect(tree.root.findByType(TextInput)).not.toBe(search);
    expect(tree.root.findByType(TextInput).props.defaultValue).toBe('');
  });

  test('retries failed loading and shows both empty sections', async () => {
    mockDb.artistCollections.list.mockRejectedValueOnce(new Error('read failed'));
    await act(async () => { tree = create(<TagManagementScreen />); });
    expect(button('重试')).toBeDefined();
    mockDb.artistCollections.list.mockResolvedValueOnce([]);
    mockDb.chekiTags.list.mockResolvedValueOnce([]);
    await act(async () => button('重试').props.onPress());
    expect(tree.root.findAllByType(Text).map((node) => node.props.children)).toEqual(expect.arrayContaining(['暂无艺人标签', '暂无拍立得标签']));
  });
});
