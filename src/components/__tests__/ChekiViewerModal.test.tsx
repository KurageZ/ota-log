import React from 'react';
import { TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { router } from 'expo-router';
import { ChekiViewerModal } from '../ChekiViewerModal';
import { FullscreenImageViewer } from '../FullscreenImageViewer';
import type { ChekiViewerItem } from '../../types/chekiViewer';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('../FullscreenImageViewer', () => ({ FullscreenImageViewer: () => null }));
jest.mock('../ChekiItemTagLinks', () => ({ ChekiItemTagLinks: 'ChekiItemTagLinks' }));
jest.mock('../Oshi', () => ({ OshiAvatar: () => null }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../../theme/appTheme', () => ({
  useAppTheme: () => ({ colors: { text: '#111827' }, isDark: false }),
}));

const items: ChekiViewerItem[] = ['first', 'second'].map((id) => ({
  id, itemId: id, recordId: `record-${id}`, photoUri: `file:///${id}.jpg`,
  frontPhotoUri: `file:///${id}.jpg`, backPhotoUri: `file:///${id}-back.jpg`, side: 'front',
  date: null, price: null, notes: null, artistId: null, artistName: null, eventId: null, eventTitle: null,
}));

test('opens the displayed photo’s record after closing the viewer, including its back side', () => {
  let viewer: ReactTestRenderer;
  let details: ReactTestRenderer;
  const onClose = jest.fn();
  act(() => {
    viewer = create(<ChekiViewerModal visible items={items} selectedId="first" onClose={onClose}
      onEdit={jest.fn()} onToggleFavorite={jest.fn()} />);
  });
  const props = viewer!.root.findByType(FullscreenImageViewer).props;
  const displayedItems = [items[0], items[1], props.getAlternateItem(items[1])];
  for (const item of displayedItems) {
    act(() => { details = create(props.renderDetails(item, jest.fn())); });
    const recordLink = details!.root.findAllByType(TouchableOpacity).find(
      (link) => link.props.accessibilityLabel === '查看所属记录',
    )!;
    expect(recordLink.props.accessibilityRole).toBe('link');
    expect(recordLink.props.accessibilityLabel).toBe('查看所属记录');
    act(() => recordLink.props.onPress());
    expect(router.navigate).toHaveBeenLastCalledWith(`/cheki/records/${item.recordId}`);
    const navigation = jest.mocked(router.navigate);
    const callIndex = navigation.mock.calls.length - 1;
    expect(onClose.mock.invocationCallOrder[callIndex]).toBeLessThan(navigation.mock.invocationCallOrder[callIndex]);
    act(() => details!.unmount());
  }
  expect(onClose).toHaveBeenCalledTimes(3);
  act(() => viewer!.unmount());
});

test('links the artist heading for the displayed photo when it has an artist', () => {
  let viewer: ReactTestRenderer;
  let details: ReactTestRenderer;
  const onClose = jest.fn();
  act(() => {
    viewer = create(<ChekiViewerModal visible items={items} selectedId="first" onClose={onClose}
      onEdit={jest.fn()} onToggleFavorite={jest.fn()} />);
  });
  const { renderDetails } = viewer!.root.findByType(FullscreenImageViewer).props;
  act(() => { details = create(renderDetails(items[0], jest.fn())); });
  expect(details!.root.findAllByType(TouchableOpacity)[0].props.disabled).toBe(true);

  act(() => { details!.update(renderDetails({ ...items[1], artistId: 'artist-2', artistName: '艺人二' }, jest.fn())); });
  const artistLink = details!.root.findAllByType(TouchableOpacity)[0];
  expect(artistLink.props.accessibilityRole).toBe('link');
  expect(artistLink.props.accessibilityLabel).toBe('查看艺人 艺人二');
  act(() => artistLink.props.onPress());
  expect(router.navigate).toHaveBeenLastCalledWith('/artists/artist-2');
  expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(router.navigate).mock.invocationCallOrder.at(-1)!);
  act(() => { details!.unmount(); viewer!.unmount(); });
});

test('measures the summary including tags separately from the expandable notes', () => {
  let viewer: ReactTestRenderer;
  let details: ReactTestRenderer;
  act(() => {
    viewer = create(<ChekiViewerModal visible items={items} selectedId="first" onClose={jest.fn()}
      onEdit={jest.fn()} onToggleFavorite={jest.fn()} showPrice={false} />);
  });
  const { renderDetails, hasAdditionalDetails } = viewer!.root.findByType(FullscreenImageViewer).props;
  const onSummaryHeightChange = jest.fn();
  const item = { ...items[0], notes: '活动结束后拍摄' };
  expect(hasAdditionalDetails(items[0])).toBe(false);
  expect(hasAdditionalDetails(item)).toBe(true);
  act(() => { details = create(renderDetails(item, onSummaryHeightChange)); });
  const summary = details!.root.findAllByProps({ testID: 'cheki-details-summary' })[0];
  expect(summary.findAllByProps({ testID: 'cheki-details-notes' })).toHaveLength(0);
  expect(details!.root.findAllByProps({ testID: 'cheki-details-notes' }).length).toBeGreaterThan(0);
  expect(summary.findByType('ChekiItemTagLinks' as any).props.itemId).toBe(items[0].id);
  act(() => summary.props.onLayout({ nativeEvent: { layout: { height: 194 } } }));
  expect(onSummaryHeightChange).toHaveBeenLastCalledWith(194);
  act(() => summary.props.onLayout({ nativeEvent: { layout: { height: 254 } } }));
  expect(onSummaryHeightChange).toHaveBeenLastCalledWith(254);
  act(() => { details!.unmount(); viewer!.unmount(); });
});
