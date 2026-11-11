import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BottomSheet, Host, RNHostView } from '@expo/ui';
import { BottomSheet as ExpandableBottomSheet } from '@expo/ui/community/bottom-sheet';
import { MenuView } from '@expo/ui/community/menu';
import ImageViewing from 'react-native-image-viewing';
import Reanimated, { cancelAnimation, Easing as UIEasing, interpolate, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { cacheImageSize, getCachedImageSize } from '../utils/imageTransition';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from './AppIcon';
import { useAppTheme } from '../theme/appTheme';
import { withAlpha } from '../utils/color';
import { useReducedMotionEnabled } from '../utils/useReducedMotionEnabled';

const HEADER_HEIGHT = 64;
const COLLAPSED_PILL_HEIGHT = 44;
const CONTROLS_ANIMATION_DURATION_MS = 180;
const OPEN_TRANSITION_DURATION_MS = 220;
const OPEN_TRANSITION_FALLBACK_MS = 400;
const DETAILS_VERTICAL_PADDING = 20;
const INITIAL_DETAILS_SUMMARY_HEIGHT = 172;

export interface FullscreenImageItem {
  id: string;
  photoUri: string;
}

export interface FullscreenImageTransitionOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
  borderRadius?: number;
  imageSize?: { width: number; height: number };
  rotation?: number;
}

interface FullscreenImageTransitionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function getAndroidModalSourceYOffset(): number {
  return Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;
}

function normalizeSourceOriginForModal(
  origin: FullscreenImageTransitionOrigin,
): FullscreenImageTransitionOrigin {
  const yOffset = getAndroidModalSourceYOffset();
  if (yOffset === 0) return origin;
  return {
    ...origin,
    y: origin.y + yOffset,
  };
}

interface FullscreenImageViewerProps<T extends FullscreenImageItem> {
  visible: boolean;
  items: T[];
  selectedId: string | null;
  onClose: () => void;
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => void;
  footerAction?: { label: string; onPress: () => void };
  isFavorite?: (item: T) => boolean;
  onToggleFavorite?: (item: T) => void;
  getAlternateItem?: (item: T) => T | null;
  getAlternateActionLabel?: (item: T) => string;
  getSideLabel?: (item: T) => string;
  getDetailSummary?: (item: T) => string;
  hasAdditionalDetails?: (item: T) => boolean;
  renderDetails?: (item: T, onSummaryHeightChange: (height: number) => void) => React.ReactNode;
  initialTransitionOrigin?: FullscreenImageTransitionOrigin | null;
  getTransitionOrigin?: (item: T, done: (origin: FullscreenImageTransitionOrigin | null) => void) => void;
}

type IndexComponentProps = {
  imageIndex: number;
};

function HeaderButton({
  icon,
  accessibilityLabel,
  color,
  onPress,
  restBackgroundColor,
  pressedBackgroundColor,
  variant,
}: {
  icon: AppIconName;
  accessibilityLabel: string;
  color: string;
  onPress: () => void;
  restBackgroundColor: string;
  pressedBackgroundColor: string;
  variant?: 'active' | 'inactive';
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? pressedBackgroundColor : restBackgroundColor,
      })}
    >
      <AppIcon name={icon} variant={variant} size={20} color={color} />
    </Pressable>
  );
}

function FavoriteHeaderButton({
  isFavorite,
  reducedMotion,
  accessibilityLabel,
  color,
  onPress,
  restBackgroundColor,
  pressedBackgroundColor,
}: {
  isFavorite: boolean;
  reducedMotion: boolean;
  accessibilityLabel: string;
  color: string;
  onPress: () => void;
  restBackgroundColor: string;
  pressedBackgroundColor: string;
}) {
  const popScale = useRef(new Animated.Value(1)).current;
  const popOpacity = useRef(new Animated.Value(1)).current;

  const handlePress = () => {
    if (!reducedMotion) {
      if (isFavorite) {
        // 取消收藏：先缩小淡出，再回到静止态，作为"收回"反馈。
        popScale.setValue(1);
        popOpacity.setValue(1);
        Animated.parallel([
          Animated.sequence([
            Animated.timing(popScale, { toValue: 0.9, duration: 90, useNativeDriver: true }),
            Animated.timing(popScale, { toValue: 1, duration: 140, useNativeDriver: true }),
          ]),
          Animated.sequence([
            Animated.timing(popOpacity, { toValue: 0.5, duration: 90, useNativeDriver: true }),
            Animated.timing(popOpacity, { toValue: 1, duration: 140, useNativeDriver: true }),
          ]),
        ]).start();
      } else {
        // 收藏：一个轻快的 spring pop。
        popScale.setValue(1);
        Animated.sequence([
          Animated.spring(popScale, { toValue: 1.25, speed: 24, bounciness: 10, useNativeDriver: true }),
          Animated.spring(popScale, { toValue: 1, speed: 18, bounciness: 6, useNativeDriver: true }),
        ]).start();
      }
    }
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={12}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? pressedBackgroundColor : restBackgroundColor,
      })}
    >
      <Animated.View style={{ transform: [{ scale: popScale }], opacity: popOpacity }}>
        <AppIcon name="favorite" variant={isFavorite ? 'active' : 'inactive'} size={20} color={color} />
      </Animated.View>
    </Pressable>
  );
}

export function FullscreenImageViewer<T extends FullscreenImageItem>({
  visible,
  items,
  selectedId,
  onClose,
  onEdit,
  onDelete,
  footerAction,
  isFavorite,
  onToggleFavorite,
  getAlternateItem,
  getAlternateActionLabel,
  getSideLabel,
  getDetailSummary,
  hasAdditionalDetails,
  renderDetails,
  initialTransitionOrigin: requestedTransitionOrigin,
  getTransitionOrigin,
}: FullscreenImageViewerProps<T>) {
  const reducedMotion = useReducedMotionEnabled(useReducedMotion());
  const initialTransitionOrigin = reducedMotion ? null : requestedTransitionOrigin;
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showingAlternate, setShowingAlternate] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [detailsSummaryHeight, setDetailsSummaryHeight] = useState(INITIAL_DETAILS_SUMMARY_HEIGHT);
  const [transitionOrigin, setTransitionOrigin] = useState<FullscreenImageTransitionOrigin | null>(null);
  const [transitionTargetRect, setTransitionTargetRect] = useState<FullscreenImageTransitionRect | null>(null);
  const [transitionActive, setTransitionActive] = useState(false);
  const [transitionReady, setTransitionReady] = useState(false);
  const [viewerContentLoaded, setViewerContentLoaded] = useState(false);
  const [transitionCoverLoaded, setTransitionCoverLoaded] = useState(false);
  const controlsAnimation = useRef(new Animated.Value(1)).current;
  const transitionAnimation = useSharedValue(0);
  const [closing, setClosing] = useState<{ item: T; origin: FullscreenImageTransitionOrigin | null } | null>(null);
  const closeRequestedRef = useRef(false);
  const closeFinishedRef = useRef(false);
  const openingRequestRef = useRef<{
    origin: FullscreenImageTransitionOrigin;
    index: number;
  } | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const selectedIndex = useMemo(() => {
    if (!selectedId) return 0;
    const index = items.findIndex((item) => item.id === selectedId);
    return index >= 0 ? index : 0;
  }, [items, selectedId]);

  const displayItems = useMemo(
    () => items.map((item, index) => (
      showingAlternate && index === currentIndex
        ? getAlternateItem?.(item) ?? item
        : item
    )),
    [currentIndex, getAlternateItem, items, showingAlternate],
  );

  const images = useMemo(
    () => displayItems.map((item) => ({ uri: item.photoUri })),
    [displayItems],
  );

  const clampIndex = useCallback((index: number) => {
    if (items.length === 0) return 0;
    return Math.min(Math.max(index, 0), items.length - 1);
  }, [items.length]);

  useEffect(() => {
    if (!visible) return;
    if (items.length === 0) {
      onCloseRef.current();
      return;
    }
    const nextIndex = clampIndex(selectedIndex);
    const opensWithTransition = Boolean(initialTransitionOrigin);
    setCurrentIndex(nextIndex);
    setShowingAlternate(false);
    setTransitionReady(!opensWithTransition);
    setViewerContentLoaded(!opensWithTransition);
    setControlsVisible(!opensWithTransition);
    controlsAnimation.setValue(opensWithTransition ? 0 : 1);
    setDetailsExpanded(false);
  }, [clampIndex, controlsAnimation, requestedTransitionOrigin, items.length, selectedIndex, visible]);

  useEffect(() => {
    if (!visible || items.length === 0) return;
    setCurrentIndex((index) => clampIndex(index));
  }, [clampIndex, items.length, visible]);

  const handleImageIndexChange = useCallback((imageIndex: number) => {
    setShowingAlternate(false);
    setCurrentIndex(imageIndex);
    setDetailsExpanded(false);
  }, []);

  const handleViewerImageLoad = useCallback((imageIndex: number) => {
    if (imageIndex === selectedIndex) {
      setViewerContentLoaded(true);
    }
  }, [selectedIndex]);

  useEffect(() => {
    Animated.timing(controlsAnimation, {
      toValue: controlsVisible ? 1 : 0,
      duration: reducedMotion ? 0 : CONTROLS_ANIMATION_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [controlsAnimation, controlsVisible, reducedMotion]);

  const currentItem = displayItems[clampIndex(currentIndex)] ?? null;
  const hasDetails = Boolean(getDetailSummary && renderDetails);
  // The fullscreen modal must not inherit the presenting screen's navigation-bar inset.
  const modalTopInset = Platform.OS === 'ios'
    ? initialWindowMetrics?.insets.top ?? insets.top
    : insets.top;
  const modalBottomInset = Platform.OS === 'ios'
    ? initialWindowMetrics?.insets.bottom ?? insets.bottom
    : insets.bottom;
  const sheetBackgroundColor = 'rgba(17,24,39,0.88)';
  const footerBottomPadding = Platform.OS === 'ios'
    ? Math.max(modalBottomInset - 8, 8)
    : modalBottomInset + 12;
  const initialTransitionOriginForModal = useMemo(() => (
    visible && initialTransitionOrigin
      ? normalizeSourceOriginForModal(initialTransitionOrigin)
      : null
  ), [initialTransitionOrigin, visible]);
  const activeTransitionOrigin = closing ? (reducedMotion ? null : closing.origin) : transitionOrigin ?? initialTransitionOriginForModal;
  const headerAnimatedStyle = useMemo(() => ({
    opacity: controlsAnimation,
    transform: [{
      translateY: controlsAnimation.interpolate({
        inputRange: [0, 1],
        outputRange: [reducedMotion ? 0 : -14, 0],
      }),
    }],
  }), [controlsAnimation, reducedMotion]);
  const footerAnimatedStyle = useMemo(() => ({
    opacity: controlsAnimation,
    transform: [{
      translateY: controlsAnimation.interpolate({
        inputRange: [0, 1],
        outputRange: [reducedMotion ? 0 : 18, 0],
      }),
    }],
  }), [controlsAnimation, reducedMotion]);
  const transitionTarget = transitionTargetRect ?? activeTransitionOrigin;
  // The photo keeps one full-size layout. Only its transform runs each frame on the UI runtime.
  const transitionAnimatedStyle = useAnimatedStyle(() => {
    if (!transitionTarget) return {};
    const progress = transitionAnimation.get();
    const origin = activeTransitionOrigin;
    const rotation = origin?.rotation ?? 0;
    const rotated = Math.abs(rotation) === 90;
    const sourceScale = origin ? origin.width / (rotated ? transitionTarget.height : transitionTarget.width) : 1;
    const scale = interpolate(progress, [0, 1], [sourceScale, 1]);
    return {
      opacity: closing && !origin ? progress : 1,
      borderRadius: interpolate(progress, [0, 1], [origin?.borderRadius ?? 0, 0]) / scale,
      transform: [
        { translateX: interpolate(progress, [0, 1], [origin ? origin.x + origin.width / 2 - transitionTarget.x - transitionTarget.width / 2 : 0, 0]) },
        { translateY: interpolate(progress, [0, 1], [origin ? origin.y + origin.height / 2 - transitionTarget.y - transitionTarget.height / 2 : 0, 0]) },
        { scale },
        { rotate: `${interpolate(progress, [0, 1], [rotation, 0])}deg` },
      ],
    };
  });
  const transitionBackdropStyle = useAnimatedStyle(() => ({ opacity: transitionAnimation.get() }));
  const openingWithTransition = Boolean(initialTransitionOrigin);
  const showOpeningTransition = closing !== null || (openingWithTransition && (transitionActive || (!transitionReady && transitionOrigin === null)));
  const transitionItem = closing?.item ?? items[clampIndex(selectedIndex)] ?? currentItem;

  const finishClose = useCallback(() => {
    if (closeFinishedRef.current) return;
    closeFinishedRef.current = true;
    onCloseRef.current();
  }, []);
  const handleClose = useCallback(() => {
    if (closeRequestedRef.current || !currentItem) return;
    closeRequestedRef.current = true;
    const closeToOrigin = (origin: FullscreenImageTransitionOrigin | null) => {
      if (!visible) return;
      const source = !reducedMotion && origin ? normalizeSourceOriginForModal(origin) : null;
      const size = origin?.imageSize ?? getCachedImageSize(currentItem.photoUri);
      const scale = size ? Math.min(screenWidth / size.width, screenHeight / size.height) : 1;
      const width = size ? size.width * scale : screenWidth;
      const height = size ? size.height * scale : screenHeight;
      setTransitionActive(false);
      setTransitionTargetRect({ x: (screenWidth - width) / 2, y: (screenHeight - height) / 2, width, height });
      setTransitionCoverLoaded(false);
      setControlsVisible(false);
      transitionAnimation.set(1);
      setClosing({ item: currentItem, origin: source });
    };
    if (getTransitionOrigin && !reducedMotion) getTransitionOrigin(currentItem, closeToOrigin);
    else closeToOrigin(null);
  }, [currentItem, getTransitionOrigin, reducedMotion, screenHeight, screenWidth, transitionAnimation, visible]);

  useEffect(() => {
    if (!visible) { setClosing(null); closeRequestedRef.current = false; closeFinishedRef.current = false; }
  }, [visible, closing]);

  useEffect(() => {
    if (closing) return;
    if (!visible || !initialTransitionOrigin || items.length === 0) {
      openingRequestRef.current = visible && requestedTransitionOrigin
        ? { origin: requestedTransitionOrigin, index: selectedIndex }
        : null;
      setTransitionActive(false);
      setTransitionReady(false);
      setTransitionOrigin(null);
      setTransitionTargetRect(null);
      setTransitionCoverLoaded(false);
      if (!visible || items.length === 0) {
        setViewerContentLoaded(false);
      }
      transitionAnimation.set(0);
      if (visible) setControlsVisible(true);
      return;
    }

    // Resizing invalidates the thumbnail's screen coordinates. Reveal the current
    // photo instead of replaying the original photo's opening transition.
    if (openingRequestRef.current?.origin === initialTransitionOrigin
      && openingRequestRef.current.index === selectedIndex) {
      setTransitionActive(false);
      setTransitionReady(true);
      setControlsVisible(true);
      return;
    }
    openingRequestRef.current = { origin: initialTransitionOrigin, index: selectedIndex };

    let cancelled = false;
    const item = items[clampIndex(selectedIndex)] ?? null;
    const viewport = { width: screenWidth, height: screenHeight };
    const modalSourceOrigin = normalizeSourceOriginForModal(initialTransitionOrigin);

    const buildTargetRect = (imageWidth: number, imageHeight: number) => {
      const fallbackAspect = initialTransitionOrigin.width > 0 && initialTransitionOrigin.height > 0
        ? initialTransitionOrigin.width / initialTransitionOrigin.height
        : 54 / 86;
      const imageAspect = imageWidth > 0 && imageHeight > 0
        ? imageWidth / imageHeight
        : fallbackAspect;
      let width = viewport.width;
      let height = width / imageAspect;

      if (height > viewport.height) {
        height = viewport.height;
        width = height * imageAspect;
      }

      return {
        x: (viewport.width - width) / 2,
        y: (viewport.height - height) / 2,
        width,
        height,
      };
    };

    setTransitionOrigin(modalSourceOrigin);
    setTransitionTargetRect(null);
    setTransitionActive(true);
    setTransitionReady(false);
    setViewerContentLoaded(false);
    setTransitionCoverLoaded(false);
    transitionAnimation.set(0);

    const setFallbackTarget = () => {
      if (!cancelled) {
        const fallbackTarget = buildTargetRect(initialTransitionOrigin.width, initialTransitionOrigin.height);
        setTransitionTargetRect(fallbackTarget);
      }
    };

    if (!item?.photoUri) {
      setFallbackTarget();
      return () => {
        cancelled = true;
      };
    }

    const knownSize = initialTransitionOrigin.imageSize ?? getCachedImageSize(item.photoUri);
    if (knownSize) {
      setTransitionTargetRect(buildTargetRect(knownSize.width, knownSize.height));
      return () => { cancelled = true; };
    }

    Image.getSizeWithHeaders(
      item.photoUri,
      {},
      (imageWidth, imageHeight) => {
        if (!cancelled) {
          cacheImageSize(item.photoUri, { width: imageWidth, height: imageHeight });
          const imageTarget = buildTargetRect(imageWidth, imageHeight);
          setTransitionTargetRect(imageTarget);
        }
      },
      setFallbackTarget,
    );

    return () => {
      cancelled = true;
    };
  }, [
    clampIndex,
    initialTransitionOrigin,
    requestedTransitionOrigin,
    items.length,
    selectedIndex,
    screenWidth,
    screenHeight,
    transitionAnimation,
    visible,
    closing,
  ]);

  const handleTransitionCoverLoad = useCallback(() => {
    setTransitionCoverLoaded(true);
  }, []);

  const handleTransitionCoverError = useCallback(() => {
    setTransitionCoverLoaded(true);
  }, []);

  const finishOpening = useCallback(() => setTransitionReady(true), []);
  useEffect(() => {
    if (!visible || !transitionCoverLoaded || (!closing && (!transitionActive || !transitionTargetRect))) return;
    transitionAnimation.set(withTiming(closing ? 0 : 1, {
      duration: closing ? (reducedMotion ? 120 : 180) : OPEN_TRANSITION_DURATION_MS,
      easing: UIEasing.bezier(0.23, 1, 0.32, 1),
      reduceMotion: ReduceMotion.Never,
    }, (finished) => {
      if (finished) scheduleOnRN(closing ? finishClose : finishOpening);
    }));
    return () => cancelAnimation(transitionAnimation);
  }, [closing, finishClose, finishOpening, reducedMotion, transitionActive, transitionAnimation, transitionCoverLoaded, transitionTargetRect, visible]);

  useEffect(() => {
    if (!visible || !transitionActive || !transitionReady || !viewerContentLoaded) return;
    setTransitionActive(false);
    setControlsVisible(true);
  }, [transitionActive, transitionReady, viewerContentLoaded, visible]);

  useEffect(() => {
    if (!visible || !initialTransitionOrigin || !transitionActive) return;

    const timeout = setTimeout(() => {
      setTransitionActive(false);
      setTransitionReady(true);
      setControlsVisible(true);
    }, OPEN_TRANSITION_FALLBACK_MS);

    return () => clearTimeout(timeout);
  }, [initialTransitionOrigin, transitionActive, visible]);

  useEffect(() => {
    if (!visible || !closing) return;
    const timeout = setTimeout(finishClose, OPEN_TRANSITION_FALLBACK_MS);
    return () => clearTimeout(timeout);
  }, [closing, finishClose, visible]);

  const HeaderComponent = useCallback(({ imageIndex }: IndexComponentProps) => {
    const item = displayItems[clampIndex(imageIndex)] ?? null;
    const nextAlternateItem = item ? getAlternateItem?.(item) ?? null : null;

    return (
      <>
        {showOpeningTransition && transitionAnimatedStyle && transitionItem ? (
          <View
            testID={closing ? "image-closing-transition" : "image-opening-transition"}
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: screenWidth,
              height: screenHeight,
            }}
          >
            <Reanimated.View
              style={[{ position: 'absolute', inset: 0, backgroundColor: '#000000' }, transitionBackdropStyle]}
            />
            <Reanimated.View
              style={[{
                position: 'absolute', overflow: 'hidden',
                left: transitionTarget?.x, top: transitionTarget?.y,
                width: transitionTarget?.width, height: transitionTarget?.height,
              }, transitionAnimatedStyle]}
            >
              <Image
                source={{ uri: transitionItem.photoUri }}
                resizeMode="contain"
                fadeDuration={0}
                onLoad={handleTransitionCoverLoad}
                onError={handleTransitionCoverError}
                style={{ width: '100%', height: '100%' }}
              />
            </Reanimated.View>
          </View>
        ) : null}

        <Animated.View
          testID="image-viewer-header-controls"
          pointerEvents={!showOpeningTransition && controlsVisible ? 'auto' : 'none'}
          style={{
            paddingTop: modalTopInset + (Platform.OS === 'ios' ? 0 : 6),
            minHeight: modalTopInset + (Platform.OS === 'ios' ? 40 : HEADER_HEIGHT),
            paddingHorizontal: 16,
            flexDirection: 'row',
            alignItems: 'center',
            ...headerAnimatedStyle,
            opacity: showOpeningTransition ? 0 : headerAnimatedStyle.opacity,
          }}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: modalTopInset + (Platform.OS === 'ios' ? 0 : 6),
              right: 0,
              bottom: 0,
              left: 0,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
                color: colors.heroEyebrow,
              }}
            >
              {items.length > 0 ? imageIndex + 1 : 0} / {items.length}
            </Text>
          </View>
          <HeaderButton
            icon="close"
            accessibilityLabel="关闭图片查看"
            color={colors.white}
            onPress={handleClose}
            restBackgroundColor={colors.heroDecorWeak}
            pressedBackgroundColor={colors.heroDecor}
          />
          <View style={{ flex: 1 }} />
          {item && (nextAlternateItem || onToggleFavorite || onEdit || onDelete) ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {nextAlternateItem ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={getAlternateActionLabel?.(item) ?? '查看关联图片'}
                  onPress={() => { setShowingAlternate((current) => !current); setDetailsExpanded(false); }}
                  style={({ pressed }) => ({ minWidth: 44, height: 44, paddingHorizontal: 10,
                    borderRadius: 22, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: pressed ? colors.heroDecor : colors.heroDecorWeak })}
                >
                  <Text style={{ color: colors.white, fontSize: 13, fontWeight: '600' }}>{getSideLabel?.(item) ?? '翻面'}</Text>
                </Pressable>
              ) : null}
              {onToggleFavorite ? (
                <FavoriteHeaderButton
                  isFavorite={isFavorite?.(item) ?? false}
                  reducedMotion={reducedMotion}
                  accessibilityLabel={isFavorite?.(item) ? '取消收藏这张拍立得' : '收藏这张拍立得'}
                  color={isFavorite?.(item) ? colors.danger : colors.white}
                  onPress={() => onToggleFavorite(item)}
                  restBackgroundColor={colors.heroDecorWeak}
                  pressedBackgroundColor={colors.heroDecor}
                />
              ) : null}
              {onEdit || onDelete ? (
                <MenuView
                  testID="image-viewer-more-menu"
                  colorScheme={isDark ? 'dark' : 'light'}
                  actions={[
                    ...(onEdit ? [{ id: 'edit', title: '编辑' }] : []),
                    ...(onDelete ? [{ id: 'delete', title: '删除', attributes: { destructive: true } }] : []),
                  ]}
                  onPressAction={({ nativeEvent }) => {
                    if (nativeEvent.event === 'edit') onEdit?.(item);
                    if (nativeEvent.event === 'delete') onDelete?.(item);
                  }}
                >
                  <View accessibilityRole="button" accessibilityLabel="更多操作"
                    style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.heroDecorWeak }}>
                    <AppIcon name="more" size={20} color={colors.white} />
                  </View>
                </MenuView>
              ) : null}
            </View>
          ) : <View style={{ width: 40, height: 40 }} />}
        </Animated.View>
      </>
    );
  }, [
    clampIndex,
    controlsVisible,
    colors.heroDecor,
    colors.heroDecorWeak,
    colors.heroEyebrow,
    colors.danger,
    colors.white,
    getAlternateActionLabel,
  getSideLabel,
    getAlternateItem,
    headerAnimatedStyle,
    handleTransitionCoverError,
    handleTransitionCoverLoad,
    modalTopInset,
    displayItems,
    isFavorite,
    isDark,
    handleClose,
    reducedMotion,
    closing,
    onDelete,
    onEdit,
    onToggleFavorite,
    screenHeight,
    screenWidth,
    showOpeningTransition,
    transitionAnimatedStyle,
    transitionBackdropStyle,
    transitionCoverLoaded,
    transitionItem,
    transitionTarget,
  ]);

  const FooterComponent = useCallback(({ imageIndex }: IndexComponentProps) => {
    const item = displayItems[clampIndex(imageIndex)] ?? null;
    if (!item) return null;

    const compactDetailsHeight = Math.min(
      Math.ceil(detailsSummaryHeight) + DETAILS_VERTICAL_PADDING * 2,
      Math.floor(screenHeight * 0.62),
    );
    const canExpandDetails = hasAdditionalDetails?.(item);
    const detailsBackgroundColor = withAlpha(colors.card, 0.2);
    const detailsContent = detailsExpanded && renderDetails ? (
      <ScrollView
        testID="image-viewer-details-scroll"
        style={canExpandDetails ? { flex: 1 } : { height: compactDetailsHeight, flexGrow: 0 }}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingVertical: DETAILS_VERTICAL_PADDING, paddingHorizontal: 8 }}
      >
        {renderDetails(item, setDetailsSummaryHeight)}
      </ScrollView>
    ) : null;

    return (
      <View
        testID="image-viewer-footer-controls"
        pointerEvents={controlsVisible ? 'box-none' : 'none'}
        style={{
          paddingHorizontal: 16,
          paddingBottom: footerBottomPadding,
          minHeight: COLLAPSED_PILL_HEIGHT + footerBottomPadding,
          alignItems: 'center',
        }}
      >
        {hasDetails && getDetailSummary && renderDetails ? (
          <Animated.View
            style={{
              minWidth: 160,
              maxWidth: '88%',
              borderRadius: 999,
              overflow: 'hidden',
              backgroundColor: sheetBackgroundColor,
              ...footerAnimatedStyle,
              opacity: showOpeningTransition ? 0 : footerAnimatedStyle.opacity,
            }}
          >
            <Pressable
              onPress={() => {
                setDetailsSummaryHeight(INITIAL_DETAILS_SUMMARY_HEIGHT);
                setDetailsExpanded(true);
              }}
              accessibilityLabel="展开图片信息"
              accessibilityState={{ expanded: detailsExpanded }}
              accessibilityRole="button"
              style={({ pressed }) => ({
                minHeight: COLLAPSED_PILL_HEIGHT,
                paddingHorizontal: 18,
                paddingVertical: 11,
                opacity: pressed ? 0.82 : 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              })}
            >
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  fontSize: 13,
                  lineHeight: 18,
                  fontWeight: '700',
                  color: colors.white,
                }}
              >
                {getDetailSummary(item)}
              </Text>
              <AppIcon
                name="disclosure"
                variant="up"
                size={14}
                color={colors.heroEyebrow}
              />
            </Pressable>


          </Animated.View>
        ) : null}

        {footerAction ? (
          <Animated.View style={footerAnimatedStyle}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={footerAction.label}
              onPress={footerAction.onPress}
              style={({ pressed }) => ({
                minHeight: 44, paddingHorizontal: 24, paddingVertical: 12,
                borderRadius: 24, backgroundColor: sheetBackgroundColor,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ color: colors.white, fontSize: 16, fontWeight: '700' }}>{footerAction.label}</Text>
            </Pressable>
          </Animated.View>
        ) : null}
        {hasDetails && (canExpandDetails ? (
          <ExpandableBottomSheet
            index={detailsExpanded ? 0 : -1}
            snapPoints={[compactDetailsHeight, '100%']}
            enableDynamicSizing={false}
            enablePanDownToClose
            onClose={() => setDetailsExpanded(false)}
            backgroundStyle={{ backgroundColor: detailsBackgroundColor }}
          >
            {detailsContent}
          </ExpandableBottomSheet>
        ) : (
          <Host colorScheme={isDark ? 'dark' : 'light'} style={{ position: 'absolute', width: screenWidth }} pointerEvents="box-none">
            <BottomSheet isPresented={detailsExpanded} onDismiss={() => setDetailsExpanded(false)}
              containerColor={detailsBackgroundColor} contentPadding={0}>
              <RNHostView matchContents={{ vertical: true }}>
                <View style={{ width: '100%' }}>{detailsContent}</View>
              </RNHostView>
            </BottomSheet>
          </Host>
        ))}
      </View>
    );
  }, [
    clampIndex,
    controlsVisible,
    colors.danger,
    colors.dangerBorder,
    colors.dangerSoft,
    colors.shadow,
    colors.white,
    detailsExpanded,
    detailsSummaryHeight,
    footerAnimatedStyle,
    footerBottomPadding,
    footerAction,
    getDetailSummary,
    hasAdditionalDetails,
    hasDetails,
    displayItems,
    onDelete,
    renderDetails,
    sheetBackgroundColor,
    isDark,
    screenWidth,
    screenHeight,
    colors.card,
    showOpeningTransition,
  ]);

  const footerRenderer = useRef(FooterComponent);
  footerRenderer.current = FooterComponent;
  const StableFooter = useCallback((props: IndexComponentProps) => footerRenderer.current(props), []);

  if (!visible || images.length === 0 || !currentItem) {
    return null;
  }

  return (
    <ImageViewing
      images={images}
      imageIndex={selectedIndex}
      visible={visible}
      onRequestClose={handleClose}
      onSwipeClose={onClose}
      onImageIndexChange={handleImageIndexChange}
      onImageLoad={handleViewerImageLoad}
      onTap={() => { if (!showOpeningTransition && !detailsExpanded) setControlsVisible((current) => !current); }}
      imageHidden={showOpeningTransition}
      keyExtractor={(_, index) => {
        const item = displayItems[index];
        return item ? `${item.id}:${item.photoUri}` : String(index);
      }}
      HeaderComponent={HeaderComponent}
      FooterComponent={hasDetails || footerAction ? StableFooter : undefined}
      presentationStyle="overFullScreen"
      animationType={initialTransitionOrigin || closing ? 'none' : 'fade'}
      backgroundColor={showOpeningTransition ? 'transparent' : '#000000'}
      swipeToCloseEnabled={!showOpeningTransition && !detailsExpanded}
      doubleTapToZoomEnabled
    />
  );
}
