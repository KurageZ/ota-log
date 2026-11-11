import React from 'react';
import { Image } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ThemeColors } from '../../theme/appTheme';
import { ChekiGridThumbnail } from '../ChekiAlbumThumbnail';
import { getCachedImageSize } from '../../utils/imageTransition';

const colors = {
  card: '#ffffff',
  cardAlt: '#eeeeee',
  shadow: '#000000',
} as ThemeColors;

describe('ChekiGridThumbnail landscape rotation', () => {
  let renderer: ReactTestRenderer | undefined;
  const originalGetSize = Image.getSize;

  afterEach(() => {
    act(() => renderer?.unmount());
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test('swaps the image frame and reports a clockwise rotation after resolving a landscape image', async () => {
    jest.spyOn(Image, 'getSize').mockImplementation(() => Promise.resolve({ width: 1080, height: 720 }));
    const onRotationChange = jest.fn();

    await act(async () => {
      renderer = create(
        <ChekiGridThumbnail
          uri="file:///clockwise-landscape.jpg"
          width={90}
          height={144}
          colors={colors}
          variant="portrait"
          spec="three_inch_landscape"
          landscapeRotation="clockwise"
          onRotationChange={onRotationChange}
        />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const image = renderer!.root.findByType(Image);
    expect(image.props.style).toEqual(expect.objectContaining({
      width: 144,
      height: 90,
      opacity: 1,
      transform: [{ rotate: '90deg' }],
    }));
    expect(onRotationChange).toHaveBeenLastCalledWith(true);
  });

  test('keeps the original image direction when reading its size fails', async () => {
    jest.spyOn(Image, 'getSize').mockImplementation(() => Promise.reject(new Error('unavailable')));
    const onRotationChange = jest.fn();

    await act(async () => {
      renderer = create(
        <ChekiGridThumbnail
          uri="file:///unavailable-landscape.jpg"
          width={90}
          height={144}
          colors={colors}
          variant="portrait"
          spec="five_inch_landscape"
          landscapeRotation="counterclockwise"
          onRotationChange={onRotationChange}
        />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const image = renderer!.root.findByType(Image);
    expect(image.props.style).toEqual(expect.objectContaining({
      width: '100%',
      height: '100%',
      opacity: 1,
    }));
    expect(image.props.style.transform).toBeUndefined();
    expect(onRotationChange).toHaveBeenLastCalledWith(false);
  });

  test.each(['#ffffff', '#202020'])('renders five-inch portrait horizontally on %s and resets in square mode', (card) => {
    jest.spyOn(Image, 'getSize').mockImplementation(originalGetSize);
    const onRotationChange = jest.fn();
    const props = {
      uri: 'file:///five-inch-portrait.jpg',
      width: 188,
      height: 144,
      colors: { ...colors, card },
      spec: 'five_inch_portrait' as const,
      landscapeRotation: 'counterclockwise' as const,
      fiveInchLandscape: true,
      onRotationChange,
    };
    act(() => {
      renderer = create(<ChekiGridThumbnail {...props} variant="portrait" />);
    });
    const image = renderer!.root.findByType(Image);
    expect(image.props.resizeMode).toBe('contain');
    expect(image.props.style).toEqual(expect.objectContaining({
      width: 144, height: 188, opacity: 1, transform: [{ rotate: '90deg' }],
    }));
    expect(image.parent!.props.style.backgroundColor).toBe(card);
    expect(onRotationChange).toHaveBeenLastCalledWith(true);
    expect(Image.getSize).not.toHaveBeenCalled();

    act(() => {
      renderer!.update(<ChekiGridThumbnail {...props} width={90} height={90} variant="original" />);
    });
    expect(renderer!.root.findByType(Image).props.style.transform).toBeUndefined();
    expect(onRotationChange).toHaveBeenLastCalledWith(false);
  });

  test('does not resolve or rotate images in the square grid', () => {
    jest.spyOn(Image, 'getSize').mockImplementation(originalGetSize);

    act(() => {
      renderer = create(
        <ChekiGridThumbnail
          uri="file:///square-grid.jpg"
          width={90}
          height={90}
          colors={colors}
          variant="original"
          spec="three_inch_landscape"
          landscapeRotation="clockwise"
        />,
      );
    });

    expect(Image.getSize).not.toHaveBeenCalled();
    const image = renderer!.root.findByType(Image);
    expect(image.props.style.transform).toBeUndefined();
  });

  test('reuses dimensions decoded by a square thumbnail when switching to a rotated layout', () => {
    const getSize = jest.spyOn(Image, 'getSize');
    const uri = 'file:///decoded-landscape.jpg';
    act(() => {
      renderer = create(<ChekiGridThumbnail uri={uri} width={90} height={90} colors={colors} variant="original" spec="three_inch_landscape" landscapeRotation="clockwise" />);
    });
    act(() => renderer!.root.findByType(Image).props.onLoad({ nativeEvent: { source: { width: 1080, height: 720 } } }));
    expect(getCachedImageSize(uri)).toEqual({ width: 1080, height: 720 });
    act(() => renderer!.update(<ChekiGridThumbnail uri={uri} width={90} height={144} colors={colors} variant="portrait" spec="three_inch_landscape" landscapeRotation="clockwise" />));
    expect(getSize).not.toHaveBeenCalled();
    expect(renderer!.root.findByType(Image).props.style.transform).toEqual([{ rotate: '90deg' }]);
  });
});
