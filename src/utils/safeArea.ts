import { Platform } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

/**
 * ScreenContent owns horizontal safe areas on iOS; scroll views still adjust
 * their vertical insets. Android keeps the existing bottom safe-area guard.
 */
export const SCROLL_SCREEN_SAFE_AREA_EDGES: Edge[] = Platform.OS === 'ios' ? [] : ['bottom'];
