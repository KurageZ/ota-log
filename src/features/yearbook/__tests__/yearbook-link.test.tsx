import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import { YearbookLink } from '../yearbook-link';

jest.mock('../../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: {} }) }));

jest.mock('../../../utils/failureAlert', () => ({ showOperationFailedAlert: jest.fn() }));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

it('remembers a dismissed home prompt for its year and opens the next year independently', async () => {
  await AsyncStorage.clear();
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<YearbookLink year={2026} />); });
  const buttons = () => tree.root.findAllByType(TouchableOpacity);
  await act(async () => {
    await buttons().find(button => button.props.accessibilityLabel === '关闭本年度总结提示')!.props.onPress();
  });
  expect(mockPush).not.toHaveBeenCalled();
  expect(buttons()).toHaveLength(0);

  act(() => tree.unmount());
  await act(async () => { tree = create(<YearbookLink year={2026} />); });
  expect(buttons()).toHaveLength(0);
  await act(async () => { tree.update(<YearbookLink year={2027} />); });
  act(() => buttons()[0].props.onPress());
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/yearbook', params: { year: '2027' } });
  act(() => tree.unmount());
});

it('keeps the home prompt usable when its dismissal preference cannot be read', async () => {
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('read failed'));
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<YearbookLink year={2026} />); });
  const [open, close] = tree.root.findAllByType(TouchableOpacity);
  act(() => open.props.onPress());
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/yearbook', params: { year: '2026' } });
  await act(async () => { await close.props.onPress(); });
  expect(tree.root.findAllByType(TouchableOpacity)).toHaveLength(0);
  act(() => tree.unmount());
});
