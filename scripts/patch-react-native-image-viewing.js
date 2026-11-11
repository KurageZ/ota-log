const fs = require('fs');
const path = require('path');

const packageRoot = path.join(__dirname, '..', 'node_modules', 'react-native-image-viewing');

function patchFile(relativePath, replacements) {
  const filePath = path.join(packageRoot, relativePath);
  if (!fs.existsSync(filePath)) {
    console.warn(`[patch-react-native-image-viewing] missing ${relativePath}, skipping`);
    return;
  }

  let source = fs.readFileSync(filePath, 'utf8');
  let changed = false;

  for (const [before, after] of replacements) {
    if (source.includes(after)) continue;
    const match = (Array.isArray(before) ? before : [before]).find((candidate) => source.includes(candidate));
    if (!match) {
      throw new Error(`[patch-react-native-image-viewing] expected snippet not found in ${relativePath}`);
    }
    source = source.replace(match, after);
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(filePath, source);
    console.log(`[patch-react-native-image-viewing] patched ${relativePath}`);
  }
}

patchFile('dist/ImageViewing.d.ts', [
  [
    '    onLongPress?: (image: ImageSource) => void;\n    onImageIndexChange?: (imageIndex: number) => void;\n',
    '    onLongPress?: (image: ImageSource) => void;\n    onTap?: () => void;\n    onImageLoad?: (imageIndex: number) => void;\n    imageHidden?: boolean;\n    onImageIndexChange?: (imageIndex: number) => void;\n',
  ],
  [
    '    onTap?: () => void;\n    onImageIndexChange?: (imageIndex: number) => void;\n',
    '    onTap?: () => void;\n    onImageLoad?: (imageIndex: number) => void;\n    imageHidden?: boolean;\n    onImageIndexChange?: (imageIndex: number) => void;\n',
  ],
]);

patchFile('dist/ImageViewing.d.ts', [
  ['    onRequestClose: () => void;', '    onRequestClose: () => void;\n    onSwipeClose?: () => void;'],
]);

patchFile('dist/ImageViewing.js', [
  [
    [
      'function ImageViewing({ images, keyExtractor, imageIndex, visible, onRequestClose, onLongPress = () => { }, onImageIndexChange, animationType = DEFAULT_ANIMATION_TYPE, backgroundColor = DEFAULT_BG_COLOR, presentationStyle, swipeToCloseEnabled, doubleTapToZoomEnabled, delayLongPress = DEFAULT_DELAY_LONG_PRESS, HeaderComponent, FooterComponent, }) {',
      'function ImageViewing({ images, keyExtractor, imageIndex, visible, onRequestClose, onLongPress = () => { }, onTap, onImageIndexChange, animationType = DEFAULT_ANIMATION_TYPE, backgroundColor = DEFAULT_BG_COLOR, presentationStyle, swipeToCloseEnabled, doubleTapToZoomEnabled, delayLongPress = DEFAULT_DELAY_LONG_PRESS, HeaderComponent, FooterComponent, }) {',
      'function ImageViewing({ images, keyExtractor, imageIndex, visible, onRequestClose, onLongPress = () => { }, onTap, onImageLoad, imageHidden, onImageIndexChange, animationType = DEFAULT_ANIMATION_TYPE, backgroundColor = DEFAULT_BG_COLOR, presentationStyle, swipeToCloseEnabled, doubleTapToZoomEnabled, delayLongPress = DEFAULT_DELAY_LONG_PRESS, HeaderComponent, FooterComponent, }) {',
    ],
    'function ImageViewing({ images, keyExtractor, imageIndex, visible, onRequestClose, onLongPress = () => { }, onTap, onSwipeClose, onImageLoad, imageHidden, onImageIndexChange, animationType = DEFAULT_ANIMATION_TYPE, backgroundColor = DEFAULT_BG_COLOR, presentationStyle, swipeToCloseEnabled, doubleTapToZoomEnabled, delayLongPress = DEFAULT_DELAY_LONG_PRESS, HeaderComponent, FooterComponent, }) {',
  ],
  [
    [
      'renderItem={({ item: imageSrc }) => (<ImageItem onZoom={onZoom} imageSrc={imageSrc} onRequestClose={onRequestCloseEnhanced} onLongPress={onLongPress} delayLongPress={delayLongPress} swipeToCloseEnabled={swipeToCloseEnabled} doubleTapToZoomEnabled={doubleTapToZoomEnabled}/>)}',
      'renderItem={({ item: imageSrc }) => (<ImageItem onZoom={onZoom} imageSrc={imageSrc} onRequestClose={onRequestCloseEnhanced} onLongPress={onLongPress} onTap={onTap} delayLongPress={delayLongPress} swipeToCloseEnabled={swipeToCloseEnabled} doubleTapToZoomEnabled={doubleTapToZoomEnabled}/>)}',
      'renderItem={({ item: imageSrc, index }) => (<ImageItem onZoom={onZoom} imageSrc={imageSrc} onRequestClose={onRequestCloseEnhanced} onLongPress={onLongPress} onTap={onTap} onLoad={() => { if (typeof onImageLoad === "function") { onImageLoad(index); } }} imageHidden={imageHidden} delayLongPress={delayLongPress} swipeToCloseEnabled={swipeToCloseEnabled} doubleTapToZoomEnabled={doubleTapToZoomEnabled}/>)}',
    ],
    'renderItem={({ item: imageSrc, index }) => (<ImageItem onZoom={onZoom} imageSrc={imageSrc} onRequestClose={onSwipeClose ?? onRequestCloseEnhanced} onLongPress={onLongPress} onTap={onTap} onLoad={() => { if (typeof onImageLoad === "function") { onImageLoad(index); } }} imageHidden={imageHidden} delayLongPress={delayLongPress} swipeToCloseEnabled={swipeToCloseEnabled} doubleTapToZoomEnabled={doubleTapToZoomEnabled}/>)}',
  ],
  [
    'onLoad={() => { if (typeof onImageLoad === "function") { onImageLoad(index); } }} delayLongPress=',
    'onLoad={() => { if (typeof onImageLoad === "function") { onImageLoad(index); } }} imageHidden={imageHidden} delayLongPress=',
  ],
  [
    'onRequestClose={onRequestCloseEnhanced} supportedOrientations',
    'onRequestClose={onRequestClose} supportedOrientations',
  ],
]);

patchFile('dist/components/StatusBarManager.js', [
  [
    '    //Can\'t get an actual state of app status bar with default RN. Gonna rely on "presentationStyle === overFullScreen" prop and guess application status bar state to be visible in this case.\n    StatusBar.setHidden(true);\n    useEffect(() => {\n        return () => StatusBar.setHidden(false);\n    }, []);\n    return null;\n',
    '    // Keep the app status bar state stable; hiding it shifts the underlying Android screen after source measurement.\n    return null;\n',
  ],
]);

for (const platform of ['ios', 'android']) {
  patchFile(`dist/components/ImageItem/ImageItem.${platform}.d.ts`, [
    [
      '    onLongPress: (image: ImageSource) => void;\n    delayLongPress: number;\n',
      '    onLongPress: (image: ImageSource) => void;\n    onTap?: () => void;\n    onLoad?: () => void;\n    imageHidden?: boolean;\n    delayLongPress: number;\n',
    ],
    [
      '    onTap?: () => void;\n    delayLongPress: number;\n',
      '    onTap?: () => void;\n    onLoad?: () => void;\n    imageHidden?: boolean;\n    delayLongPress: number;\n',
    ],
    [
      '    onLoad?: () => void;\n    delayLongPress: number;\n',
      '    onLoad?: () => void;\n    imageHidden?: boolean;\n    delayLongPress: number;\n',
    ],
    [
      'doubleTapToZoomEnabled, }: Props)',
      'doubleTapToZoomEnabled, onTap, onLoad, imageHidden, }: Props)',
    ],
    [
      'doubleTapToZoomEnabled, onTap, }: Props)',
      'doubleTapToZoomEnabled, onTap, onLoad, imageHidden, }: Props)',
    ],
    [
      'doubleTapToZoomEnabled, onTap, onLoad, }: Props)',
      'doubleTapToZoomEnabled, onTap, onLoad, imageHidden, }: Props)',
    ],
  ]);
}

patchFile('dist/hooks/useDoubleTapToZoom.d.ts', [
  [
    'declare function useDoubleTapToZoom(scrollViewRef: React.RefObject<ScrollView>, scaled: boolean, screen: Dimensions): (event: NativeSyntheticEvent<NativeTouchEvent>) => void;',
    'declare function useDoubleTapToZoom(scrollViewRef: React.RefObject<ScrollView>, scaled: boolean, screen: Dimensions, doubleTapToZoomEnabled?: boolean, onTap?: () => void): (event: NativeSyntheticEvent<NativeTouchEvent>) => void;',
  ],
]);

patchFile('dist/hooks/useDoubleTapToZoom.js', [
  [
    'import { useCallback } from "react";',
    'import { useCallback, useEffect, useRef } from "react";',
  ],
  [
    'function useDoubleTapToZoom(scrollViewRef, scaled, screen) {\n    const handleDoubleTap = useCallback((event) => {',
    'function useDoubleTapToZoom(scrollViewRef, scaled, screen, doubleTapToZoomEnabled = true, onTap) {\n    const singleTapTimeoutRef = useRef(null);\n    useEffect(() => () => {\n        if (singleTapTimeoutRef.current) {\n            clearTimeout(singleTapTimeoutRef.current);\n        }\n    }, []);\n    const handleDoubleTap = useCallback((event) => {',
  ],
  [
    '        if (lastTapTS && nowTS - lastTapTS < DOUBLE_TAP_DELAY) {\n            const { pageX, pageY } = event.nativeEvent;',
    '        if (doubleTapToZoomEnabled && lastTapTS && nowTS - lastTapTS < DOUBLE_TAP_DELAY) {\n            if (singleTapTimeoutRef.current) {\n                clearTimeout(singleTapTimeoutRef.current);\n                singleTapTimeoutRef.current = null;\n            }\n            const { pageX, pageY } = event.nativeEvent;',
  ],
  [
    '        }\n        else {\n            lastTapTS = nowTS;\n        }\n    }, [scaled]);',
    '            lastTapTS = null;\n        }\n        else {\n            lastTapTS = nowTS;\n            if (typeof onTap === "function") {\n                if (singleTapTimeoutRef.current) {\n                    clearTimeout(singleTapTimeoutRef.current);\n                }\n                singleTapTimeoutRef.current = setTimeout(() => {\n                    singleTapTimeoutRef.current = null;\n                    onTap();\n                }, doubleTapToZoomEnabled ? DOUBLE_TAP_DELAY : 0);\n            }\n        }\n    }, [scaled, doubleTapToZoomEnabled, onTap]);',
  ],
]);

patchFile('dist/components/ImageItem/ImageItem.ios.js', [
  [
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, imageHidden, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
  ],
  [
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, imageHidden, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
  ],
  [
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, imageHidden, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
  ],
  [
    '    const handleDoubleTap = useDoubleTapToZoom(scrollViewRef, scaled, SCREEN);',
    '    const handleDoubleTap = useDoubleTapToZoom(scrollViewRef, scaled, SCREEN, doubleTapToZoomEnabled, onTap);',
  ],
  [
    '<TouchableWithoutFeedback onPress={doubleTapToZoomEnabled ? handleDoubleTap : undefined} onLongPress={onLongPressHandler} delayLongPress={delayLongPress}>',
    '<TouchableWithoutFeedback onPress={handleDoubleTap} onLongPress={onLongPressHandler} delayLongPress={delayLongPress}>',
  ],
  [
    'const imageStylesWithOpacity = { ...imagesStyles, opacity: imageOpacity };\n',
    'const imageStylesWithOpacity = { ...imagesStyles, opacity: imageOpacity };\n    const displayedImageStyles = imageHidden ? { ...imageStylesWithOpacity, opacity: 0 } : imageStylesWithOpacity;\n',
  ],
  [
    '<Animated.Image source={imageSrc} style={imageStylesWithOpacity} onLoad={() => setLoaded(true)}/>',
    '<Animated.Image source={imageSrc} fadeDuration={0} style={displayedImageStyles} onLoad={() => { setLoaded(true); if (typeof onLoad === "function") { onLoad(); } }}/>',
  ],
  [
    '<Animated.Image source={imageSrc} style={imageStylesWithOpacity} onLoad={() => { setLoaded(true); if (typeof onLoad === "function") { onLoad(); } }}/>',
    '<Animated.Image source={imageSrc} fadeDuration={0} style={displayedImageStyles} onLoad={() => { setLoaded(true); if (typeof onLoad === "function") { onLoad(); } }}/>',
  ],
  [
    '<Animated.Image source={imageSrc} fadeDuration={0} style={imageStylesWithOpacity} onLoad={() => { setLoaded(true); if (typeof onLoad === "function") { onLoad(); } }}/>',
    '<Animated.Image source={imageSrc} fadeDuration={0} style={displayedImageStyles} onLoad={() => { setLoaded(true); if (typeof onLoad === "function") { onLoad(); } }}/>',
  ],
  [
    '{(!loaded || !imageDimensions) && <ImageLoading />}',
    '{!imageHidden && (!loaded || !imageDimensions) && <ImageLoading />}',
  ],
]);

patchFile('dist/hooks/usePanResponder.d.ts', [
  [
    '    onLongPress: () => void;\n',
    '    onLongPress: () => void;\n    onTap?: () => void;\n',
  ],
  [
    'delayLongPress, }: Props)',
    'delayLongPress, onTap, }: Props)',
  ],
]);

// Swiping starts disabled during the opening overlay, then becomes available.
patchFile('dist/components/ImageItem/ImageItem.ios.js', [
  ['}, [scaled]);', '}, [onZoom, onRequestClose, swipeToCloseEnabled]);'],
]);

patchFile('dist/hooks/usePanResponder.js', [
  [
    'const usePanResponder = ({ initialScale, initialTranslate, onZoom, doubleTapToZoomEnabled, onLongPress, delayLongPress, }) => {',
    'const usePanResponder = ({ initialScale, initialTranslate, onZoom, doubleTapToZoomEnabled, onLongPress, delayLongPress, onTap, }) => {',
  ],
  [
    '    let longPressHandlerRef = null;\n    const meaningfulShift = MIN_DIMENSION * 0.01;',
    '    let longPressHandlerRef = null;\n    let didMove = false;\n    const meaningfulShift = MIN_DIMENSION * 0.01;',
  ],
  [
    '            numberInitialTouches = gestureState.numberActiveTouches;\n            if (gestureState.numberActiveTouches > 1)',
    '            numberInitialTouches = gestureState.numberActiveTouches;\n            didMove = false;\n            if (gestureState.numberActiveTouches > 1)',
  ],
  [
    '                cancelLongPressHandle();\n            }',
    '                cancelLongPressHandle();\n                didMove = true;\n            }',
  ],
  [
    ['            if (isDoubleTapPerformed) {\n                isDoubleTapPerformed = false;\n            }\n            if (tmpScale > 0) {', '            if (isDoubleTapPerformed) {\n                isDoubleTapPerformed = false;\n            }\n            else if (!didMove && numberInitialTouches === 1 && typeof onTap === "function") {\n                onTap();\n            }\n            if (tmpScale > 0) {'],
    '            if (isDoubleTapPerformed) {\n                isDoubleTapPerformed = false;\n            }\n            else if (!didMove && numberInitialTouches === 1 && typeof onTap === "function") {\n                clearTimeout(singleTapTimeoutRef.current);\n                singleTapTimeoutRef.current = setTimeout(onTap, doubleTapToZoomEnabled ? DOUBLE_TAP_DELAY : 0);\n            }\n            if (tmpScale > 0) {',
  ],
]);

patchFile('dist/components/ImageItem/ImageItem.android.js', [
  [
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, imageHidden, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
  ],
  [
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, imageHidden, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
  ],
  [
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
    'const ImageItem = ({ imageSrc, onZoom, onRequestClose, onLongPress, onTap, onLoad, imageHidden, delayLongPress, swipeToCloseEnabled = true, doubleTapToZoomEnabled = true, }) => {',
  ],
  [
    '    const onLoaded = useCallback(() => setLoadEnd(true), []);',
    '    const onLoaded = useCallback(() => { setLoadEnd(true); if (typeof onLoad === "function") { onLoad(); } }, [onLoad]);',
  ],
  [
    'const imageStylesWithOpacity = { ...imagesStyles, opacity: imageOpacity };\n',
    'const imageStylesWithOpacity = { ...imagesStyles, opacity: imageOpacity };\n    const displayedImageStyles = imageHidden ? { ...imageStylesWithOpacity, opacity: 0 } : imageStylesWithOpacity;\n',
  ],
  [
    '<Animated.Image {...panHandlers} source={imageSrc} style={imageStylesWithOpacity} onLoad={onLoaded}/>',
    '<Animated.Image {...panHandlers} source={imageSrc} fadeDuration={0} style={displayedImageStyles} onLoad={onLoaded}/>',
  ],
  [
    '<Animated.Image {...panHandlers} source={imageSrc} fadeDuration={0} style={imageStylesWithOpacity} onLoad={onLoaded}/>',
    '<Animated.Image {...panHandlers} source={imageSrc} fadeDuration={0} style={displayedImageStyles} onLoad={onLoaded}/>',
  ],
  [
    '        delayLongPress,\n    });',
    '        delayLongPress,\n        onTap,\n    });',
  ],
  [
    '{(!isLoaded || !imageDimensions) && <ImageLoading />}',
    '{!imageHidden && (!isLoaded || !imageDimensions) && <ImageLoading />}',
  ],
]);

// A foldable's physical screen and current app window are not interchangeable.
// Keep paging, image fitting and zoom targets on the same reactive window size.
patchFile('dist/ImageViewing.js', [
  ['Animated, Dimensions, StyleSheet', 'Animated, useWindowDimensions, StyleSheet'],
  ['const SCREEN = Dimensions.get("screen");\nconst SCREEN_WIDTH = SCREEN.width;', '// Window geometry is read inside ImageViewing.'],
  ['    const imageList = useRef(null);', '    const SCREEN = useWindowDimensions();\n    const SCREEN_WIDTH = SCREEN.width;\n    const imageList = useRef(null);'],
  ['<VirtualizedList ref={imageList}', '<VirtualizedList key={`${SCREEN.width}:${SCREEN.height}`} ref={imageList}'],
  ['initialScrollIndex={imageIndex}', 'initialScrollIndex={currentImageIndex}'],
]);

patchFile('dist/components/ImageItem/ImageItem.ios.js', [
  ['Animated, Dimensions, ScrollView', 'Animated, useWindowDimensions, ScrollView'],
  ['const SCREEN = Dimensions.get("screen");\nconst SCREEN_WIDTH = SCREEN.width;\nconst SCREEN_HEIGHT = SCREEN.height;', '// Window geometry is read inside ImageItem.'],
  ['    const scrollViewRef = useRef(null);', '    const SCREEN = useWindowDimensions();\n    const scrollViewRef = useRef(null);'],
  ['style={styles.listItem}', 'style={{ width: SCREEN.width, height: SCREEN.height }}'],
  ['contentContainerStyle={styles.imageScrollContainer}', 'contentContainerStyle={{ height: SCREEN.height }}'],
  ['const styles = StyleSheet.create({\n    listItem: {\n        width: SCREEN_WIDTH,\n        height: SCREEN_HEIGHT,\n    },\n    imageScrollContainer: {\n        height: SCREEN_HEIGHT,\n    },\n});', '// Item styles follow the current window size.'],
]);

patchFile('dist/components/ImageItem/ImageLoading.js', [
  ['ActivityIndicator, Dimensions, StyleSheet', 'ActivityIndicator, useWindowDimensions, StyleSheet'],
  ['const SCREEN = Dimensions.get("screen");\nconst SCREEN_WIDTH = SCREEN.width;\nconst SCREEN_HEIGHT = SCREEN.height;', '// Loading geometry follows the current window size.'],
  ['export const ImageLoading = () => (<View style={styles.loading}>', 'export const ImageLoading = () => {\n  const { width, height } = useWindowDimensions();\n  return (<View style={[styles.loading, { width, height }]}>'],
  ['  </View>);', '  </View>);\n};'],
  ['    listItem: {\n        width: SCREEN_WIDTH,\n        height: SCREEN_HEIGHT,\n    },', '    // The loading view uses its current window dimensions.'],
  ['        width: SCREEN_WIDTH,\n        height: SCREEN_HEIGHT,', '        // Width and height are provided at render time.'],
  ['    imageScrollContainer: {\n        height: SCREEN_HEIGHT,\n    },', '    // No cached screen dimensions.'],
]);

patchFile('dist/components/ImageItem/ImageItem.android.js', [
  ['ScrollView, Dimensions, StyleSheet', 'ScrollView, useWindowDimensions, StyleSheet'],
  ['const SCREEN = Dimensions.get("window");\nconst SCREEN_WIDTH = SCREEN.width;\nconst SCREEN_HEIGHT = SCREEN.height;', '// Window geometry is read inside ImageItem.'],
  ['    const imageContainer = useRef(null);', '    const SCREEN = useWindowDimensions();\n    const SCREEN_HEIGHT = SCREEN.height;\n    const imageContainer = useRef(null);'],
  ['style={styles.listItem}', 'style={{ width: SCREEN.width, height: SCREEN.height }}'],
  ['contentContainerStyle={styles.imageScrollContainer}', 'contentContainerStyle={{ height: SCREEN.height * 2 }}'],
  ['const styles = StyleSheet.create({\n    listItem: {\n        width: SCREEN_WIDTH,\n        height: SCREEN_HEIGHT,\n    },\n    imageScrollContainer: {\n        height: SCREEN_HEIGHT * 2,\n    },\n});', '// Item styles follow the current window size.'],
]);

patchFile('dist/hooks/usePanResponder.js', [
  ['Animated, Dimensions,', 'Animated, useWindowDimensions,'],
  ['const SCREEN = Dimensions.get("window");\nconst SCREEN_WIDTH = SCREEN.width;\nconst SCREEN_HEIGHT = SCREEN.height;\nconst MIN_DIMENSION = Math.min(SCREEN_WIDTH, SCREEN_HEIGHT);', '// Gesture geometry follows the current window size.'],
  ['    let numberInitialTouches = 1;', '    const SCREEN = useWindowDimensions();\n    const SCREEN_WIDTH = SCREEN.width;\n    const SCREEN_HEIGHT = SCREEN.height;\n    const MIN_DIMENSION = Math.min(SCREEN_WIDTH, SCREEN_HEIGHT);\n    let numberInitialTouches = 1;'],
]);

// Delay Android single taps until a second tap can cancel them.
patchFile('dist/hooks/usePanResponder.js', [
  ['import { useMemo, useEffect }', 'import { useMemo, useEffect, useRef }'],
  ['    const SCREEN = useWindowDimensions();', '    const singleTapTimeoutRef = useRef(null);\n    useEffect(() => () => clearTimeout(singleTapTimeoutRef.current), []);\n    const SCREEN = useWindowDimensions();'],
  ['            if (doubleTapToZoomEnabled && isDoubleTapPerformed) {', '            if (doubleTapToZoomEnabled && isDoubleTapPerformed) {\n                clearTimeout(singleTapTimeoutRef.current);'],
]);
