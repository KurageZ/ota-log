import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import EditArtistScreen from '../../../app/artists/[id]/edit';
import { SearchCreateField } from '../SearchCreateField';
import { NativeTextToolbar } from '../native-text-toolbar';
import { showSaveFailedAlert } from '../../utils/failureAlert';

const mockGroup = { id: 'group', name: '团体', artist_type: 'group', aliases: [], parent_id: null };
const mockDb = {
  artists: {
    findById: jest.fn(async () => ({ id: 'person', name: '个人', artist_type: 'person', parent_id: null })),
    findAll: jest.fn(async () => [mockGroup]),
    findMembershipsForPerson: jest.fn(async () => [{ id: 'membership', group_artist_id: 'group', person_artist_id: 'person', artist: mockGroup, start_date: null, end_date: null }]),
    update: jest.fn(async () => {}),
    replaceMembershipsForPerson: jest.fn(async () => {}),
  },
  userConfig: { getConfig: jest.fn(async () => ({ oshi_artist_id: null })) },
  artistCollections: {
    list: jest.fn(async () => [
      { id: 'manual', name: '收藏', auto_include_members: 1 },
      { id: 'auto', name: '团体标签', auto_include_members: 1 },
      { id: 'disabled', name: '不开启', auto_include_members: 0 },
    ]),
    entries: jest.fn(async () => [
      { collection_id: 'manual', artist_id: 'person' },
      { collection_id: 'auto', artist_id: 'group' },
      { collection_id: 'disabled', artist_id: 'group' },
    ]),
    setForArtist: jest.fn(async () => {}),
  },
};
jest.mock('../../context/DBContext', () => ({ useDB: () => mockDb }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, router: { back: jest.fn(), push: jest.fn() }, useLocalSearchParams: () => ({ id: 'person' }) }));
jest.mock('../native-text-toolbar', () => ({ NativeTextToolbar: () => null }));
jest.mock('../../utils/contentWidth', () => ({ useContentWidth: () => 390 }));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ isDark: false, colors: new Proxy({}, { get: () => '#000000' }) }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('react-native-keyboard-aware-scroll-view', () => ({ KeyboardAwareScrollView: require('react-native').ScrollView }));
jest.mock('@gorhom/bottom-sheet', () => ({ BottomSheetTextInput: require('react-native').TextInput }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../ArtistSearchPicker', () => ({ ArtistSearchPicker: () => null }));
jest.mock('../ArtistTypeSelector', () => ({ ArtistTypeSelector: () => null }));
jest.mock('../AspectCropModal', () => ({ AspectCropModal: () => null }));
jest.mock('../../utils/artistBackdrop', () => ({ extractArtistBackgroundColor: jest.fn() }));
jest.mock('../../utils/weibo/fetchUser', () => ({ fetchWeiboUser: jest.fn(), cleanOfficialSuffix: jest.fn() }));
jest.mock('../../utils/weibo/cookieStore', () => ({ loadWeiboCookie: jest.fn(async () => '') }));
jest.mock('../../utils/weibo/downloadFile', () => ({ downloadWeiboFile: jest.fn() }));
jest.mock('../../utils/failureAlert', () => ({ showSaveFailedAlert: jest.fn() }));
jest.mock('../../utils/haptics', () => ({ hapticSaveSuccess: jest.fn() }));

describe('artist edit inline tags', () => {
  let tree: ReactTestRenderer;
  const button = (label: string) => tree.root.findAllByType(TouchableOpacity).find((node) => node.props.accessibilityLabel === label)!;
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => act(() => tree.unmount()));

  test('searches and selects on the page, labels automatic tags, and saves manual selections', async () => {
    await act(async () => { tree = create(<EditArtistScreen />); });
    expect(button('移除标签 收藏')).toBeDefined();
    expect(button('选择标签 团体标签（自动收录）')).toBeDefined();
    expect(button('选择标签 不开启')).toBeDefined();
    act(() => tree.root.findByType(SearchCreateField).props.onSearchChange('团体'));
    expect(button('选择标签 不开启')).toBeUndefined();
    act(() => button('选择标签 团体标签（自动收录）').props.onPress());
    act(() => button('移除标签 收藏').props.onPress());
    expect(mockDb.artistCollections.setForArtist).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    mockDb.artistCollections.setForArtist.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => tree.root.findByType(NativeTextToolbar).props.right.onPress());
    expect(showSaveFailedAlert).toHaveBeenCalled();
    expect(router.back).not.toHaveBeenCalled();
    expect(button('移除标签 团体标签（自动收录）')).toBeDefined();
    await act(async () => tree.root.findByType(NativeTextToolbar).props.right.onPress());
    expect(mockDb.artistCollections.setForArtist).toHaveBeenLastCalledWith('person', ['auto']);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('cancel discards tag selections', async () => {
    await act(async () => { tree = create(<EditArtistScreen />); });
    act(() => button('移除标签 收藏').props.onPress());
    act(() => tree.root.findByType(NativeTextToolbar).props.left.onPress());
    expect(mockDb.artistCollections.setForArtist).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
  });
});
