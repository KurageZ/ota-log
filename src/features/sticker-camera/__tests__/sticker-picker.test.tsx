import React from 'react';
import { Image } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { StickerPicker } from '../sticker-picker';

jest.mock('../../../components/ChekiPickerScreen', () => {
  const ReactModule = require('react');
  return {
    ChekiPickerScreen: (props: object) => ReactModule.createElement('ChekiPickerScreen', props),
  };
});

jest.mock('../../../utils/failureAlert', () => ({ showFailureAlert: jest.fn() }));

describe('StickerPicker', () => {
  const originalGetSize = Image.getSize;
  let renderer: ReactTestRenderer | undefined;

  afterEach(async () => {
    await act(async () => {
      renderer?.unmount();
    });
    renderer = undefined;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('uses the same native picker page as widget selection with a nine-photo limit', async () => {
    await act(async () => {
      renderer = create(
        <StickerPicker initialSelection={[]} onCancel={jest.fn()} onConfirm={jest.fn()} />,
      );
    });

    const picker = renderer!.root.findByType('ChekiPickerScreen' as never);

    expect(picker.props.presentation).toBeUndefined();
    expect(picker.props.maxSelection).toBe(9);
    expect(picker.props.minSelection).toBe(1);
    expect(picker.props.showSelectionSummary).not.toBe(false);
    expect(picker.props.showSelectAll).toBe(true);
  });

  test('uses the portrait fallback when reading an image size does not settle', async () => {
    jest.useFakeTimers();
    jest.spyOn(Image, 'getSize').mockImplementation(() => new Promise(() => {}));
    const onConfirm = jest.fn();

    await act(async () => {
      renderer = create(
        <StickerPicker initialSelection={[]} onCancel={jest.fn()} onConfirm={onConfirm} />,
      );
    });

    const picker = renderer!.root.findByType('ChekiPickerScreen' as never);
    const confirmation = picker.props.onConfirm([{
      id: 'cheki-1',
      uri: 'file:///cheki-1.jpg',
      spec: 'five_inch_landscape',
    }]);

    await act(async () => {
      jest.runOnlyPendingTimers();
      await confirmation;
    });

    expect(onConfirm).toHaveBeenCalledWith([{
      id: 'cheki-1',
      uri: 'file:///cheki-1.jpg',
      spec: 'five_inch_landscape',
      width: 3,
      height: 4,
    }]);
  });
});
