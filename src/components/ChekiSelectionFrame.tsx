import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { useAppTheme } from '../theme/appTheme';
import { withAlpha } from '../utils/color';
import { useReducedMotionEnabled } from '../utils/useReducedMotionEnabled';
import { CHEKI_BARE_THUMBNAIL_RADIUS } from './ChekiAlbumThumbnail';

/** Shared album selection feedback; ordered pickers can additionally show their position. */
export function ChekiSelectionFrame({ children, selected, order, radius = CHEKI_BARE_THUMBNAIL_RADIUS }: {
  children: ReactNode;
  selected: boolean;
  order?: number;
  radius?: number;
}) {
  const { colors } = useAppTheme();
  const reducedMotion = useReducedMotionEnabled();
  return <Animated.View style={{
    transform: [{ scale: selected ? 0.92 : 1 }], transitionProperty: 'transform',
    transitionDuration: reducedMotion ? 0 : 120,
    transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
  }}>
    {children}
    <Animated.View pointerEvents="none" style={{
      position: 'absolute', inset: 0, borderWidth: 3, borderRadius: radius,
      borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.12),
      opacity: selected ? 1 : 0, transitionProperty: 'opacity',
      transitionDuration: reducedMotion ? 0 : 120,
      transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
    }} />
    {selected && order !== undefined ? <View pointerEvents="none" style={{
      position: 'absolute', top: 7, right: 7, minWidth: 27, height: 27,
      paddingHorizontal: 4, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.accent,
    }}>
      <Text style={{ color: colors.onAccent, fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{order}</Text>
    </View> : null}
  </Animated.View>;
}
