import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Platform, Text } from 'react-native';
import { ScreenContent } from '../adaptive/ScreenContent';
import { useContentWidth } from '../../utils/contentWidth';
import { useWindowMode } from '../../utils/windowMode';

let mockFrameWidth = 1000;
let mockLeft = 0;
let mockRight = 100;

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: 'SafeAreaView',
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: mockFrameWidth, height: 700 }),
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: mockLeft, right: mockRight }),
}));

function Probe() {
  const width = useContentWidth();
  const { mode } = useWindowMode();
  return <Text testID="geometry">{`${width}:${mode}`}</Text>;
}

describe('screen content geometry', () => {
  let renderer: ReactTestRenderer;
  const originalOS = Platform.OS;

  afterEach(() => {
    act(() => renderer.unmount());
    Platform.OS = originalOS;
  });

  test('uses the local safe width for layout breakpoints and follows resizing or a rail moving sides', () => {
    Platform.OS = 'ios';
    mockFrameWidth = 1000;
    mockLeft = 0;
    mockRight = 100;
    act(() => { renderer = create(<ScreenContent><Probe /></ScreenContent>); });
    expect(renderer.root.findByProps({ testID: 'geometry' }).props.children).toBe('900:regular');
    // Leave vertical adjustment with native navigation and the existing scroll views.
    expect(renderer.root.findByType('SafeAreaView' as any).props.edges).toEqual(['left', 'right']);

    mockLeft = 100;
    mockRight = 0;
    act(() => { renderer.update(<ScreenContent><Probe /></ScreenContent>); });
    expect(renderer.root.findByProps({ testID: 'geometry' }).props.children).toBe('900:regular');

    mockFrameWidth = 640;
    act(() => { renderer.update(<ScreenContent><Probe /></ScreenContent>); });
    expect(renderer.root.findByProps({ testID: 'geometry' }).props.children).toBe('540:compact');
  });

  test('does not add another safe-area wrapper on Android', () => {
    Platform.OS = 'android';
    act(() => { renderer = create(<ScreenContent><Probe /></ScreenContent>); });
    expect(renderer.root.findAllByType('SafeAreaView' as any)).toHaveLength(0);
  });
});
