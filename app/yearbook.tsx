import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { ActivityIndicator, Image, Modal, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { AppSwitch } from '../src/components/AppSwitch';
import { getChekiSpecAspectRatio } from '../src/domain/chekiSpec';
import { DEFAULT_STICKER_PRESET, resolveStickerStackLayouts } from '../src/features/sticker-camera/sticker-preset';
import { ArtistSearchPicker } from '../src/components/ArtistSearchPicker';
import { EventSearchPicker } from '../src/components/EventSearchPicker';
import { BottomSheetDialog } from '../src/components/BottomSheetDialog';
import { getArtistPrimaryName } from '../src/utils/artistDisplay';
import { useWindowMode } from '../src/utils/windowMode';
import { hapticPageChange } from '../src/utils/haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Stack, useLocalSearchParams } from 'expo-router';
import { MAX_YEARBOOK_PHOTOS, YearbookPhotoPicker } from '../src/features/yearbook/yearbook-photo-picker';
import { capturePoster } from '../src/features/yearbook/capture-poster';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAdaptiveContentWidth, ReadingContainer } from '../src/components/adaptive/AppContainers';
import { ImageResultPreview, type ImagePreviewBusyAction } from '../src/components/ImageResultPreview';
import { useDB } from '../src/context/DBContext';
import { loadYearbook, type Yearbook } from '../src/features/yearbook/yearbook';
import { useAppTheme } from '../src/theme/appTheme';
import { showOperationFailedAlert } from '../src/utils/failureAlert';
import { saveImageToAlbum, shareImageFile } from '../src/utils/imageShare';

// Print inks belong to the exported artwork. Navigation uses the app theme.
const posterInks = [
  { paper: '#FFF1D5', ink: '#321D20', accent: '#A32F18', motif: '#FFB08B' },
  { paper: '#18263C', ink: '#F7FAF0', accent: '#DBFF71', motif: '#314564' },
  { paper: '#D9EEE5', ink: '#0C392F', accent: '#165E4C', motif: '#A7D4C0' },
  { paper: '#FBE8DD', ink: '#462821', accent: '#963D29', motif: '#F2C9B6' },
  { paper: '#482359', ink: '#FFFAF3', accent: '#FFD0F0', motif: '#713B80' },
  { paper: '#241E39', ink: '#FFF5E9', accent: '#FFBA8D', motif: '#4A365C' },
];

function PosterText(props: ComponentProps<typeof Text>) {
  return <Text allowFontScaling={false} {...props} />;
}

function Action({ label, onPress, primary, disabled }: {
  label: string; onPress: () => void; primary?: boolean; disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{
      opacity: disabled ? 0.5 : 1, minHeight: 46, justifyContent: 'center', alignItems: 'center',
      borderRadius: 14, paddingHorizontal: 12, flexShrink: 1, backgroundColor: primary ? colors.accent : colors.cardAlt,
    }}>
      <Text style={{ color: primary ? colors.onAccent : colors.text, fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  );
}

function portraitFirst(a: Yearbook['cuts'][number], b: Yearbook['cuts'][number]) {
  return Number(getChekiSpecAspectRatio(b.spec) < 1) - Number(getChekiSpecAspectRatio(a.spec) < 1);
}

function Story({ data, year }: { data: Yearbook; year: string }) {
  const { colors, isDark } = useAppTheme();
  const { width, mode } = useWindowMode();
  const posterWidth = Math.min(450, getAdaptiveContentWidth(width, mode, 'reading'));
  const scale = posterWidth / 360;
  const insets = useSafeAreaInsets();
  const [currentPage, setPage] = useState(0);
  const [batchPage, setBatchPage] = useState<number | null>(null);
  const shareFiles = useRef<string[]>([]);
  const page = batchPage ?? currentPage;
  const [laidOutPage, setLaidOutPage] = useState<number | null>(null);
  const [artistRevealed, setArtistRevealed] = useState(false);
  const [eventRevealed, setEventRevealed] = useState(false);
  const first = data.events[0] ?? data.cuts[0];
  const [eventId, setEventId] = useState<string | null>(data.events[0]?.id ?? null);
  const [oshiId, setOshiId] = useState<string | null>(data.winners[0]?.artistId ?? null);
  const [picker, setPicker] = useState<'event' | 'oshi' | 'photos' | null>(null);
  const [query, setQuery] = useState('');
  const [hideShareData, setHideShareData] = useState(false);
  const selectedEvent = data.events.find(event => event.id === eventId);
  const selectedOshi = data.artistOptions.find(artist => artist.id === oshiId);
  const eventOptions = useMemo(() => data.events.map(event => ({
    id: event.id, title: event.title, event_date: event.date,
  })), [data.events]);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState<ImagePreviewBusyAction>(null);
  const [hideWatermark, setHideWatermark] = useState(false);
  const exporting = !!preview || busy === 'composing';
  const showData = !exporting || !hideShareData;
  const showWatermark = !exporting || !hideWatermark;
  const chekiPeak = Math.max(...data.monthlyCheki);
  const peakChekiMonths = data.monthlyCheki.flatMap((count, index) => count === chekiPeak ? [index + 1] : []);
  const peakMonthLabel = peakChekiMonths.length <= 3 ? peakChekiMonths.join('、') + ' 月' : peakChekiMonths.length + ' 个月';
  const monthlySummary = chekiPeak === 0 ? '这一年还没有拍切记录。'
    : data.total === chekiPeak ? `这一年的 ${data.total} 张拍立得都拍在 ${peakMonthLabel}。`
    : `这一年共拍了 ${data.total} 张。${peakMonthLabel}${peakChekiMonths.length === 1 ? '拍得最多，共' : '并列最多，各'} ${chekiPeak} 张。`;
  const [savedPages, setSavedPages] = useState<ReadonlySet<number>>(new Set());
  const card = useRef<ComponentRef<typeof View>>(null);
  const { winners, months, peak } = data;
  const leaders = winners.map(row => row.name).join('、');
  const artistPhotos = useMemo(() => {
    const leaderIds = new Set(winners.map(row => row.artistId));
    return data.cuts.filter(cut => cut.uri && leaderIds.has(cut.artistId));
  }, [data.cuts, winners]);
  const [randomArtistPhotos] = useState(() => {
    const shuffled = [...artistPhotos];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.sort(portraitFirst);
  });
  const [chosenArtistPhotos, setChosenArtistPhotos] = useState<Yearbook['cuts'] | null>(null);
  const peakMonths = months.flatMap((month, i) => month.length === peak && peak > 0 ? [i] : []);
  const titles = [data.events.length ? '这一年的第一场' : '这一年的第一张切', '这一年的现场节奏',
    '哪一场活动拍的切最多？', '每个月拍了多少切？', '和谁拍的切最多？', '我的年度总结'];
  const eventTrend = peakMonths.map(i => (i + 1) + ' 月').join('、') + (peakMonths.length > 1 ? '并列最热闹' : '最热闹');
  const eventSummary = !peak ? '这一年还没有已完成的活动记录。'
    : eventTrend + (showData ? (peakMonths.length > 1 ? '，各有 ' : '，有 ') + peak + ' 个活动。' : '。');
  const chekiSummary = showData || !chekiPeak ? monthlySummary
    : peakChekiMonths.map(month => month + ' 月').join('、') + (peakChekiMonths.length > 1 ? '并列拍得最多。' : '拍得最多。');
  const lastPage = titles.length - 1;
  const reducedMotion = useReducedMotion();
  const offset = useSharedValue(0);
  const [direction, setDirection] = useState(0);
  const turn = useCallback((step: number) => {
    const next = page + step;
    if (next < 0 || next > lastPage || busy || preview) return;
    setSettledImages(new Set());
    setDirection(step);
    setPage(next);
    hapticPageChange();
  }, [page, lastPage, busy, preview]);
  const swipe = useMemo(() => Gesture.Pan()
    .enabled(!busy && !preview && !picker)
    .activeOffsetX([-24, 24])
    .failOffsetY([-16, 16])
    .onUpdate(({ translationX }) => {
      if (!reducedMotion) offset.value = Math.max(-40, Math.min(40, translationX / 3));
    })
    .onEnd(({ translationX }, completed) => {
      if (completed && Math.abs(translationX) >= 48) scheduleOnRN(turn, translationX < 0 ? 1 : -1);
    })
    .onFinalize(() => { offset.value = withSpring(0, { duration: 280, dampingRatio: 1 }); }),
    [busy, preview, picker, reducedMotion, offset, turn]);
  const panStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
  const [failedUris, setFailedUris] = useState<ReadonlySet<string>>(new Set());
  const [settledImages, setSettledImages] = useState<ReadonlySet<string>>(new Set());
  const wall = peakMonths.flatMap(i => months[i]).filter(event => event.uri && !failedUris.has(event.uri)).slice(0, 8);
  const wallRows = wall.length > 4 ? 2 : 1;
  const wallColumns = Math.ceil(wall.length / wallRows);
  const eventPhotos = useMemo(() => {
    const topEventIds = new Set(data.topChekiEvents.map(event => event.id));
    return data.cuts.filter(cut => cut.uri && topEventIds.has(cut.eventId ?? '')).sort(portraitFirst);
  }, [data.cuts, data.topChekiEvents]);
  const [chosenEventPhotos, setChosenEventPhotos] = useState<Yearbook['cuts'] | null>(null);
  const showGallery = (page === 2 && (eventRevealed || batchPage !== null))
    || (page === 4 && (artistRevealed || batchPage !== null));
  const candidates = page === 2 ? eventPhotos : artistPhotos;
  function photosForPage(index: number) {
    const selected = index === 2 ? chosenEventPhotos ?? eventPhotos : chosenArtistPhotos ?? randomArtistPhotos;
    return selected.filter(cut => !failedUris.has(cut.uri!)).slice(0, MAX_YEARBOOK_PHOTOS);
  }
  const samples = showGallery ? photosForPage(page) : [];
  const shownUris = page === 0 ? [first.uri] : page === 1 ? wall.map(event => event.uri)
    : samples.map(cut => cut.uri);
  const ready = (!showWatermark || settledImages.has('app-logo')) && shownUris.every(uri => !uri || failedUris.has(uri) || settledImages.has(uri));
  function imageSettled(uri: string | null) {
    if (uri) setSettledImages(previous => previous.has(uri) ? previous : new Set(previous).add(uri));
  }
  function imageFailed(uri: string) {
    setFailedUris(previous => new Set(previous).add(uri));
    imageSettled(uri);
  }
  useEffect(() => {
    if (busy !== 'composing' || batchPage !== null || !ready) return;
    const frame = requestAnimationFrame(async () => {
      try {
        setPreview(await capturePoster(card.current));
        setSavedPages(new Set());
      } catch (error) {
        setPreview('');
        showOperationFailedAlert('年度总结图片生成失败。', '请重试。', error);
      } finally {
        setBusy(null);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [busy, batchPage, ready, hideShareData, hideWatermark]);
  useEffect(() => {
    if (batchPage === null || laidOutPage !== batchPage || !ready) return;
    const frame = requestAnimationFrame(async () => {
      try {
        const uri = batchPage === currentPage ? preview : await capturePoster(card.current);
        let next: number | undefined;
        if (busy === 'sharing') {
          shareFiles.current[batchPage] = uri;
          if (batchPage < lastPage) {
            next = batchPage + 1;
          } else {
            const { default: Share } = require('react-native-share') as typeof import('react-native-share');
            await Share.open({ urls: shareFiles.current, type: 'image/jpeg', title: '分享年度总结', failOnCancel: false });
          }
        } else {
          if (!await saveImageToAlbum(uri)) {
            setBatchPage(null);
            setBusy(null);
            return;
          }
          const completed = new Set(savedPages).add(batchPage);
          setSavedPages(completed);
          next = Array.from({ length: lastPage + 1 }, (_, index) => index).find(index => !completed.has(index));
        }
        if ((next ?? currentPage) !== batchPage) setSettledImages(new Set());
        setBatchPage(next ?? null);
        if (next === undefined) setBusy(null);
      } catch (error) {
        setBatchPage(null);
        setBusy(null);
        showOperationFailedAlert(busy === 'sharing' ? '六张年度总结海报分享失败。' : '年度总结图片生成失败。', '请重试。', error);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [batchPage, laidOutPage, ready, savedPages, currentPage, preview, lastPage, busy]);

  function renderPoster(page: number, thumbnail = false) {
    const samples = page === 2 || page === 4 ? photosForPage(page) : [];
    const palette = posterInks[page];
    const heading = { color: palette.ink, fontSize: 30 * scale, fontWeight: '900' } as const;
    const caption = { color: palette.ink, fontSize: 15 * scale, lineHeight: 21 * scale };
    const rowCount = Math.ceil(samples.length / 5);
    const rowSize = rowCount ? Math.ceil(samples.length / rowCount) : 0;
    const gallery = samples.length ? (
      <View>
        {Array.from({ length: rowCount }, (_, row) => {
          const cuts = samples.slice(row * rowSize, (row + 1) * rowSize);
          const height = (rowCount === 2 ? 105 : 205) * scale;
          // Keep short rows close enough for neighboring prints to overlap.
          const spread = cuts.reduce((sum, cut) => sum + getChekiSpecAspectRatio(cut.spec) * height * 0.82, 0);
          const width = cuts.length === 1 ? 320 * scale : Math.min(320 * scale, spread);
          const layouts = resolveStickerStackLayouts(width, height, cuts.map(cut => ({
            spec: cut.spec, width: getChekiSpecAspectRatio(cut.spec), height: 1,
          })), {
            ...DEFAULT_STICKER_PRESET,
            singleMaxWidthRatio: 0.82, singleMaxHeightRatio: 0.85,
            fanMaxWidthRatio: 0.48, fanMaxHeightRatio: 0.84,
            horizontalMarginRatio: 0.08, bottomMarginRatio: 0.08,
            fanArcDropRatio: 0.065,
          });
          return (
            <View key={row} style={{ width, height, alignSelf: 'center' }}>
              {cuts.map((cut, i) => {
                const layout = layouts[i];
                return (
                  <View key={cut.id} style={{
                    position: 'absolute', left: cuts.length === 1 ? (width - layout.width) / 2 : layout.x,
                    top: layout.y, borderRadius: layout.cornerRadius,
                    boxShadow: `0 ${2 * scale}px ${5 * scale}px rgba(0, 0, 0, 0.30)`,
                    transform: [{ rotate: `${layout.rotationDegrees}deg` }],
                  }}>
                    <Image fadeDuration={0} source={{ uri: cut.uri! }} resizeMode="contain"
                      style={{ width: layout.width, height: layout.height, borderRadius: layout.cornerRadius }}
                      onError={() => imageFailed(cut.uri!)} onLoad={thumbnail ? undefined : () => imageSettled(cut.uri)} />
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>
    ) : <PosterText style={caption}>这份拍立得记录还没有可展示的照片。</PosterText>;
    return (
      <View key={page} onLayout={thumbnail ? undefined : () => setLaidOutPage(page)} ref={thumbnail ? undefined : card} collapsable={false} style={{ backgroundColor: palette.paper, padding: 20 * scale, gap: 8 * scale,
        overflow: 'hidden', width: posterWidth, height: posterWidth * 5 / 3, justifyContent: 'space-between' }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: -88, right: -98,
          width: 250, height: 250, alignItems: 'center', justifyContent: 'center',
          transform: [{ rotate: page % 2 === 0 ? '-22deg' : '22deg' }] }}>
          {[220, 168, 116].map(size => <View key={size} style={{ position: 'absolute', width: size,
            height: size * 0.58, borderRadius: size, borderWidth: 9, borderColor: palette.motif }} />)}
        </View>
        <PosterText style={{ color: palette.ink, fontWeight: '900', letterSpacing: 2 }}>{year}  /  年度总结</PosterText>
        <PosterText accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit style={heading}>{titles[page]}</PosterText>
        {page === 0 && <>
          {first.uri && !failedUris.has(first.uri) && <Image fadeDuration={0} source={{ uri: first.uri }} resizeMode="contain"
            onError={() => imageFailed(first.uri!)} onLoad={thumbnail ? undefined : () => imageSettled(first.uri)}
            style={{ flex: 1, width: '100%' }} />}
          <PosterText style={{ ...caption, fontWeight: '800', color: palette.accent }}>{first.date}</PosterText>
          <PosterText numberOfLines={3} adjustsFontSizeToFit style={heading}>{first.title}</PosterText>
        </>}
        {page === 1 && <>
          {showData && <PosterText style={heading}><PosterText style={{ fontSize: 64 * scale, letterSpacing: -3, color: palette.accent }}>{data.events.length}</PosterText> 个活动</PosterText>}
          <View style={{ flexDirection: 'row', gap: 2, alignItems: 'flex-end' }}>
            {months.map((month, i) => <View key={i} accessibilityLabel={showData ? `${i + 1} 月，${month.length} 个活动` : `${i + 1} 月`}
              style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              {showData && <PosterText adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 11, color: palette.ink }}>{month.length || ''}</PosterText>}
              <View style={{ width: '84%', borderTopLeftRadius: 8, borderTopRightRadius: 8, height: peak ? 4 + month.length / peak * 58 * scale : 4,
                backgroundColor: month.length === peak && peak > 0 ? palette.accent : month.length ? '#A8CBF1' : palette.motif }} />
              <PosterText style={{ fontSize: 10, color: palette.ink }}>{i + 1}</PosterText>
            </View>)}
          </View>
          <PosterText style={caption}>{eventSummary}</PosterText>
          {!!wall.length && <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' }}>
            {wall.map(event => (
              <View key={event.id} style={{ width: `${100 / wallColumns}%`, height: wallRows === 2 ? '50%' : '100%', padding: 1 }}>
                <Image fadeDuration={0} source={{ uri: event.uri! }} resizeMode="cover" style={{ flex: 1 }}
                  onLoad={thumbnail ? undefined : () => imageSettled(event.uri)} onError={() => imageFailed(event.uri!)} />
              </View>
            ))}
          </View>}
        </>}
        {page === 2 && (data.topChekiEvents.length ? (thumbnail || eventRevealed || batchPage !== null) ? <>
          <View style={{ gap: 8 }}>
            {showData && <PosterText style={{ color: palette.accent, fontSize: 64 * scale, fontWeight: '900' }}>
              {data.topChekiEvents[0].count}<PosterText style={{ fontSize: 22 }}> 张切</PosterText>
            </PosterText>}
            {data.topChekiEvents.length > 1 && <PosterText style={caption}>并列第一</PosterText>}
          </View>
          <PosterText numberOfLines={3} adjustsFontSizeToFit style={heading}>{data.topChekiEvents.map(event => event.title).join('、')}</PosterText>
          {gallery}
        </> : <Action primary label="揭晓活动" onPress={() => setEventRevealed(true)} /> : <PosterText style={caption}>{data.total ? '这一年的拍立得还没有关联活动。' : '这一年还没有拍立得记录。'}</PosterText>)}
        {page === 3 && (
          <View style={{ gap: 8 * scale }}>
            {data.monthlyCheki.map((count, index) => (
              <View key={index} accessible accessibilityLabel={showData ? `${index + 1} 月，${count} 张拍立得` : `${index + 1} 月`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * scale }}>
                <PosterText style={{ ...caption, width: 42 * scale }}>{index + 1} 月</PosterText>
                <View style={{ flex: 1, height: 10 * scale, backgroundColor: palette.motif, borderRadius: 5 * scale }}>
                  <View style={{ width: `${count / Math.max(1, chekiPeak) * 100}%`, height: '100%', borderRadius: 5 * scale, backgroundColor: palette.accent }} />
                </View>
                {showData && <PosterText style={{ ...caption, fontWeight: '800', minWidth: 42 * scale, textAlign: 'right' }}>{count} 张</PosterText>}
              </View>
            ))}
            <PosterText style={{ ...caption, marginTop: 6 * scale, fontWeight: '700' }}>{chekiSummary}</PosterText>
          </View>
        )}
        {page === 4 && (winners.length ? (thumbnail || artistRevealed || batchPage !== null) ? <>
          <PosterText numberOfLines={3} adjustsFontSizeToFit style={{ ...heading, fontSize: 36 * scale, color: palette.accent }}>{leaders}</PosterText>
          {showData && <PosterText style={caption}>{winners.length > 1 ? '并列第一，各 ' : '一起拍了 '}{winners[0].count} 张切</PosterText>}
          {!showData && winners.length > 1 && <PosterText style={caption}>并列第一</PosterText>}
          {gallery}
        </> : <Action primary label="揭晓艺人" onPress={() => setArtistRevealed(true)} />
          : <PosterText style={caption}>{data.total ? '这一年的拍立得还没有关联艺人。' : '这一年还没有拍立得记录。'}</PosterText>)}
        {page === lastPage && <>
          <View style={{ gap: 6 }}>
            <PosterText style={caption}>年度活动</PosterText>
            <PosterText numberOfLines={3} adjustsFontSizeToFit style={heading}>{selectedEvent?.title ?? '尚未选择'}</PosterText>
          </View>
          <View style={{ gap: 6 }}>
            <PosterText style={caption}>年度推し</PosterText>
            <PosterText numberOfLines={3} adjustsFontSizeToFit style={{ ...heading, color: palette.accent }}>
              {selectedOshi ? getArtistPrimaryName(selectedOshi) : '尚未选择'}
            </PosterText>
          </View>
          {showData && <PosterText style={caption}>{data.events.length} 个活动　·　{data.total} 张拍立得</PosterText>}
        </>}
        <View style={{ borderTopWidth: 1, borderColor: palette.accent, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
          <PosterText style={{ color: palette.ink }}>截至 {data.end}</PosterText>
          {showWatermark && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 * scale }}>
            <Image source={require('../assets/icon.png')} resizeMode="contain" onLoad={thumbnail ? undefined : () => imageSettled('app-logo')}
              style={{ width: 19 * scale, height: 19 * scale, borderRadius: 4 * scale }} />
            <PosterText style={{ color: palette.ink, fontWeight: '900', letterSpacing: 1 }}>ota log</PosterText>
          </View>}
        </View>
      </View>
    );
  }

  const previewWidth = Math.min(posterWidth, width - 32);
  const tileWidth = (previewWidth - 16) / 3;
  const finalPreview = currentPage === lastPage && !!preview;
  return (
    <ScrollView
      key={currentPage}
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: colors.screen }}
      contentContainerStyle={{ paddingBottom: 24 + (Platform.OS === 'android' ? insets.bottom : 0) }}
    >
      <ReadingContainer style={{ gap: 14, paddingTop: 12 }}>
        <View accessibilityLabel={`第 ${page + 1} 页，共 ${titles.length} 页`} style={{ flexDirection: 'row', gap: 5 }}>
          {titles.map((title, i) => <View key={title} style={{ flex: 1, height: 4, borderRadius: 2,
            backgroundColor: i <= page ? colors.accent : colors.divider }} />)}
        </View>
        <Animated.View style={{ alignSelf: 'center', width: posterWidth }}
          entering={reducedMotion || !direction ? undefined : (direction > 0 ? FadeInRight : FadeInLeft).duration(200)}>
          <GestureDetector gesture={swipe}>
            <Animated.View style={panStyle}>
              {renderPoster(page)}
            </Animated.View>
          </GestureDetector>
        </Animated.View>
        {showGallery && batchPage === null && candidates.some(cut => !failedUris.has(cut.uri!)) && <>
          {picker === 'photos' && <YearbookPhotoPicker candidates={candidates.filter(cut => !failedUris.has(cut.uri!))}
            initialSelection={samples} onClose={() => setPicker(null)} onConfirm={cuts => {
              if (page === 2) setChosenEventPhotos(cuts);
              else setChosenArtistPhotos(cuts);
              setPicker(null);
            }} />}
        </>}
        {page === lastPage && <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Action label="选择年度活动" disabled={!eventOptions.length} onPress={() => { setQuery(''); setPicker('event'); }} /></View>
            <View style={{ flex: 1 }}><Action label="选择年度推し" disabled={!data.artistOptions.length} onPress={() => { setQuery(''); setPicker('oshi'); }} /></View>
          </View>
          {picker && <BottomSheetDialog visible title={picker === 'event' ? '年度活动' : '年度推し'}
            onClose={() => setPicker(null)} scrollable="child" snapPoints={['78%']}>
            {picker === 'event'
              ? <EventSearchPicker events={eventOptions} expanded selectedIds={eventId ? [eventId] : []}
                  searchValue={query} onSearchChange={setQuery}
                  onSelect={id => { setEventId(id); setPicker(null); }}
                  onRemove={() => { setEventId(null); setPicker(null); }} />
              : <ArtistSearchPicker artists={data.artistOptions} isDark={isDark} expanded inputVariant="bottomSheet"
                  usePlainScroll={false} selectedIds={oshiId ? [oshiId] : []} searchValue={query} onSearchChange={setQuery}
                  onSelectArtist={artist => { setOshiId(artist.id); setPicker(null); }}
                  onRemoveArtist={() => { setOshiId(null); setPicker(null); }} />}
          </BottomSheetDialog>}
        </>}
        <View style={{ gap: 10, flexDirection: page === lastPage ? 'row' : 'column' }}>
          <View style={{ flexDirection: 'row', justifyContent: page === 0 ? 'flex-end' : 'space-between', gap: 8 }}>
            {page > 0 && <Action label="上一页" disabled={!!busy} onPress={() => turn(-1)} />}
            {showGallery && batchPage === null && candidates.some(cut => !failedUris.has(cut.uri!)) &&
              <Action label="选择拍立得" onPress={() => setPicker('photos')} />}
            {page < lastPage && <Action primary label="下一页" disabled={!!busy} onPress={() => turn(1)} />}
          </View>
          {(page !== 2 || eventRevealed || !data.topChekiEvents.length) && (page !== 4 || artistRevealed || !winners.length) && (
            <View style={page === lastPage ? { flex: 1 } : undefined}>
              <Action primary={page === lastPage} disabled={!!busy || !ready}
                label={busy === 'composing' ? '正在生成…' : page === lastPage ? '分享' : '分享这一页'} onPress={() => setBusy('composing')} />
            </View>
          )}
        </View>
      </ReadingContainer>
      <Modal visible={!!preview} onRequestClose={() => { if (!busy) setPreview(''); }}>
        <ImageResultPreview title="分享" uri={preview} saved={savedPages.has(currentPage)} busyAction={busy} onClose={() => setPreview('')}
          previewContent={finalPreview ? (
            <ScrollView style={{ width: '100%' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center' }}>
              <View style={{ width: previewWidth, gap: 8, flexDirection: 'row', flexWrap: 'wrap' }}>
                {titles.map((title, index) => (
                  <View key={title} accessibilityLabel={`第 ${index + 1} 张，${title}`} style={{ width: tileWidth, height: tileWidth * 5 / 3, overflow: 'hidden' }}>
                    <View style={{ width: posterWidth, height: posterWidth * 5 / 3, transformOrigin: 'top left', transform: [{ scale: tileWidth / posterWidth }] }}>
                      {renderPoster(index, true)}
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          ) : undefined}
          onSave={finalPreview ? undefined : async () => { setBusy('saving'); if (await saveImageToAlbum(preview)) setSavedPages(previous => new Set(previous).add(currentPage)); setBusy(null); }}
          toggleRow={<><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
            <Text style={{ color: '#fff', fontSize: 16 }}>隐藏具体数值</Text>
            <AppSwitch accessibilityLabel="隐藏具体数值" value={hideShareData} disabled={!!busy}
              onValueChange={hidden => { setHideShareData(hidden); setBusy('composing'); }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
            <Text style={{ color: '#fff', fontSize: 16 }}>隐藏 App 水印</Text>
            <AppSwitch accessibilityLabel="隐藏 App 水印" value={hideWatermark} disabled={!!busy}
              onValueChange={hidden => { setHideWatermark(hidden); setBusy('composing'); }} />
          </View></>}
          saveAll={{ label: savedPages.size === titles.length ? '已保存全部' : batchPage !== null && busy !== 'sharing' ? `正在保存 ${savedPages.size + 1}/${titles.length}…` : '保存全部',
            saved: savedPages.size === titles.length, onPress: () => {
              setBusy('composing');
              const next = titles.findIndex((_, index) => !savedPages.has(index));
              if (currentPage !== next) setSettledImages(new Set());
              setBatchPage(next);
            } }}
          onShare={async () => {
            setBusy('sharing');
            if (finalPreview) {
              shareFiles.current = [];
              setSettledImages(new Set());
              setBatchPage(0);
            } else {
              await shareImageFile(preview, '分享年度总结');
              setBusy(null);
            }
          }} />
      </Modal>
    </ScrollView>
  );
}

export default function YearbookScreen() {
  const params = useLocalSearchParams<{ year?: string }>();
  const year = /^\d{4}$/.test(params.year ?? '') ? params.year! : String(new Date().getFullYear());
  const db = useDB();
  const { colors } = useAppTheme();
  const [data, setData] = useState<Yearbook | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setData(null);
    setFailed(false);
    loadYearbook(db, year).then(result => { if (active) setData(result); }, error => {
      if (active) {
        setFailed(true);
        showOperationFailedAlert('年度总结读取失败。', '请重试。', error);
      }
    });
    return () => { active = false; };
  }, [attempt, db, year]);
  return <>
    <Stack.Screen options={{ title: year + ' 年度总结', gestureEnabled: false }} />
    {data && (data.events.length > 0 || data.cuts.length > 0) ? <Story key={year} data={data} year={year} /> :
      <View style={{ flex: 1, backgroundColor: colors.screen, alignItems: 'center', justifyContent: 'center' }}>
        {failed ? <Action label="重新读取" onPress={() => setAttempt(v => v + 1)} /> :
          data ? <Text style={{ color: colors.textSecondary }}>这一年还没有已完成的活动或拍立得记录。</Text> :
            <ActivityIndicator color={colors.accent} />}
      </View>}
  </>;
}
