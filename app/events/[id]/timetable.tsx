import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, AppState, Modal, Platform, Pressable, ScrollView, SectionList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DashboardContainer, ReadingContainer } from '../../../src/components/adaptive/AppContainers';
import { AppIcon } from '../../../src/components/AppIcon';
import { useDB } from '../../../src/context/DBContext';
import { shareTimetable } from '../../../src/features/event-share/share-timetable';
import { useAppTheme } from '../../../src/theme/appTheme';
import { getArtistPrimaryName } from '../../../src/utils/artistDisplay';
import { toISODate } from '../../../src/utils/date';
import { showFailureAlert } from '../../../src/utils/failureAlert';
import { relatedBenefits, clockLabel, kindNames, planConflicts, planGrid, planItem, priorities, type PlanItem } from '../../../src/utils/timetable';

const filters = [
  { value: 0, label: '全部' },
  { value: 1, label: '想看及以上' },
  { value: 2, label: '必看' },
] as const;
const timeColumnWidth = 52;

type Priority = PlanItem['entry']['priority'];

function PriorityHearts({ priority, showEmpty = false }: { priority: Priority; showEmpty?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View accessible={false} style={{ flexDirection: 'row', gap: 4 }}>
      {Array.from({ length: showEmpty ? 2 : priority }, (_, index) => (
        <AppIcon key={index} name="favorite" size={12} variant={index < priority ? 'selected' : 'unselected'}
          color={index < priority ? colors.accentText : colors.textSecondary} />
      ))}
    </View>
  );
}

function Choice({ label, active, chip = false, disabled = false, hearts, onPress }: {
  label: string; active?: boolean; chip?: boolean; disabled?: boolean; hearts?: Priority; onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active, disabled }}
      activeOpacity={0.78} disabled={disabled} onPress={onPress}
      style={{ minWidth: 44, minHeight: 44, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8,
        borderRadius: chip ? 999 : 12, opacity: disabled ? 0.5 : 1, backgroundColor: active ? colors.accentSoft : colors.card }}>
      {hearts !== undefined && <PriorityHearts priority={hearts} />}
      <Text style={{ color: colors.text, fontWeight: active ? '800' : chip ? '600' : '500', fontSize: chip ? 12 : 14 }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export default function TimetableScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDB();
  const { colors } = useAppTheme();
  const [showArtists, setShowArtists] = useState(false);
  const [query, setQuery] = useState('');
  const [names, setNames] = useState(new Map<string, string>());
  const [title, setTitle] = useState('');
  const [items, setItems] = useState<PlanItem[]>([]);
  const [message, setMessage] = useState('正在加载时间表…');
  const [date, setDate] = useState('');
  const [filter, setFilter] = useState<Priority>(0);
  const [scale, setScale] = useState(5);
  const [{ now, clockRevision }, setClock] = useState(() => ({ now: new Date(), clockRevision: 0 }));
  const [selected, setSelected] = useState<PlanItem | null>(null);
  const [delayStage, setDelayStage] = useState<PlanItem | null>(null);
  const [delay, setDelay] = useState(0);
  const [width, setWidth] = useState(0);
  const vertical = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const horizontalOffset = useRef(new Animated.Value(0)).current;
  const positionedDate = useRef('');
  const handledClockRevision = useRef(0);
  const previousClock = useRef({ time: now.getTime(), elapsed: performance.now(), timezone: now.getTimezoneOffset() });
  const priorityWrites = useRef(new Map<string, { priority: Priority; write: Promise<void> }>());
  const dayKey = 'timetable.day.' + id;

  useFocusEffect(useCallback(() => {
    let active = true;
    async function load() {
      const [event, sessions, lastDay, zoom, artists] = await Promise.all([
        db.events.findById(id), db.eventSchedules.findSessions(id),
        AsyncStorage.getItem(dayKey), AsyncStorage.getItem('timetable.zoom'), db.events.getArtists(id),
      ]);
      const rows = (await Promise.all(sessions.map(async session =>
        (await db.eventSchedules.findTimetable(session.id)).map(entry => planItem(session, entry))
      ))).flat();
      if (!active) return;
      if (!event || !rows.length) {
        setMessage('暂无时间表，请在活动编辑页的「高级」中添加。');
        return;
      }
      const dates = [...new Set(rows.map(row => row.date))].sort();
      const today = toISODate(new Date());
      setDate(previous => dates.includes(previous) ? previous
        : dates.includes(today) ? today : lastDay && dates.includes(lastDay) ? lastDay : dates[0]);
      if (zoom) setScale(Number(zoom));
      setNames(new Map(artists.map(artist => [artist.id, getArtistPrimaryName(artist)])));
      setTitle(event.title);
      setItems(rows);
      setMessage('');
    }
    load().catch(error => {
      if (active) {
        console.warn('Failed to load timetable', error);
        setMessage('无法加载时间表。请返回活动详情后重试。');
      }
    });
    return () => { active = false; };
  }, [db, id, dayKey]));

  const refreshClock = useCallback(() => {
    const time = new Date();
    const sample = { time: time.getTime(), elapsed: performance.now(), timezone: time.getTimezoneOffset() };
    const previous = previousClock.current;
    const clockShift = (sample.time - previous.time) - (sample.elapsed - previous.elapsed);
    const clockChanged = Math.abs(clockShift) > 2000 || previous.timezone !== sample.timezone;
    previousClock.current = sample;
    setClock(clock => ({ now: time, clockRevision: clock.clockRevision + (clockChanged ? 1 : 0) }));
  }, []);

  useFocusEffect(useCallback(() => { refreshClock(); }, [refreshClock]));

  useEffect(() => {
    const timer = setInterval(refreshClock, 15000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refreshClock();
    });
    return () => { clearInterval(timer); listener.remove(); };
  }, [refreshClock]);

  const dates = [...new Set(items.map(item => item.date))].sort();
  const scheduledItems = items.filter(item => item.entry.kind !== 'benefit');
  const benefitTimesById = useMemo(() => {
    const benefits = items.filter(item => item.entry.kind === 'benefit');
    return new Map(items.filter(item => item.entry.kind === 'live').map(item => [
      item.entry.id, relatedBenefits(item, benefits).map(benefit => benefit.time),
    ]));
  }, [items]);
  const daySchedule = items.filter(item => item.date === date);
  const day = daySchedule.filter(item => item.entry.kind !== 'benefit');
  const conflicts = planConflicts(day);
  const visible = day.filter(({ entry }) => entry.priority >= filter)
    .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
  const emptyMessage = filter === 0 ? '当天暂无演出安排。' : '暂无符合条件的标记。切换到「全部」后，点卡片即可标记。';
  const minCardHeight = (item: PlanItem) => Math.max(96, 72 + (benefitTimesById.get(item.entry.id)?.length ?? 0) * 18);
  const dayGrid = planGrid(daySchedule, scale, { minCardHeight });
  const grid = visible.length === daySchedule.length ? dayGrid : planGrid(visible, scale, { timeline: dayGrid, minCardHeight });
  const lanes = [...grid.columns.values()].reduce((total, column) => total + column.length, 0);
  const laneWidth = Math.max(136, (width - timeColumnWidth) / Math.max(1, lanes));
  const contentWidth = Math.max(width, timeColumnWidth + lanes * laneWidth);
  const today = toISODate(now);
  const previousDay = new Date(now);
  previousDay.setDate(previousDay.getDate() - 1);
  const yesterday = toISODate(previousDay);
  const minute = now.getHours() * 60 + now.getMinutes();
  const elapsedMinute = minute + now.getSeconds() / 60;
  const currentDate = [date, today, yesterday].find(candidate => {
    if (candidate !== today && candidate !== yesterday) return false;
    const timeline = candidate === date ? dayGrid : planGrid(items.filter(item => item.date === candidate), scale, { minCardHeight });
    const time = candidate === today ? elapsedMinute : elapsedMinute + 1440;
    return timeline.height > 0 && time >= timeline.first && (time - timeline.first) * scale <= timeline.height;
  });
  const current = currentDate === date ? elapsedMinute + (date === yesterday ? 1440 : 0) : null;
  const currentTop = current === null ? null : (current - grid.first) * scale;

  function chooseDate(nextDate: string) {
    setDate(nextDate);
    AsyncStorage.setItem(dayKey, nextDate).catch(error => showFailureAlert({
      title: '日期偏好保存失败', reason: '下次打开观演计划时可能无法恢复这个日期。', nextStep: '请重新选择日期。', details: error,
    }));
  }

  const scrollToCurrentLine = useCallback(() => {
    if (currentTop !== null) vertical.current?.scrollTo({ y: Math.max(0, currentTop - 96) });
  }, [currentTop]);

  useEffect(() => {
    if (clockRevision === handledClockRevision.current || showArtists) return;
    handledClockRevision.current = clockRevision;
    if (!currentDate) return;
    if (currentDate === date) {
      scrollToCurrentLine();
    } else {
      positionedDate.current = '';
      setDate(currentDate);
    }
  }, [clockRevision, currentDate, date, showArtists, scrollToCurrentLine]);

  function returnToNow() {
    if (!currentDate) return;
    if (currentDate === date) {
      scrollToCurrentLine();
    } else {
      positionedDate.current = '';
      chooseDate(currentDate);
    }
  }

  async function update(item: PlanItem, changes: Partial<Pick<PlanItem['entry'], 'priority' | 'watched'>>) {
    try {
      await db.eventSchedules.updateTimetableEntry(item.entry.id, changes);
      setItems(rows => rows.map(row => row.entry.id === item.entry.id
        ? { ...row, entry: { ...row.entry, ...changes } } : row));
      setSelected(null);
    } catch (error) {
      showFailureAlert({ title: '标记保存失败', reason: '这条安排的标记未能保存。', nextStep: '请重新点按标记。', details: error });
    }
  }

  async function cyclePriority(item: PlanItem) {
    const id = item.entry.id;
    const pending = priorityWrites.current.get(id);
    const currentPriority = pending?.priority ?? item.entry.priority;
    const priority = currentPriority === 0 ? 1 : currentPriority === 1 ? 2 : 0;
    const write = pending ? pending.write.then(() => update(item, { priority })) : update(item, { priority });
    priorityWrites.current.set(id, { priority, write });
    await write;
    if (priorityWrites.current.get(id)?.write === write) priorityWrites.current.delete(id);
  }

  const groups = new Map<string, { name: string; rows: PlanItem[] }>();
  if (showArtists) {
    for (const row of scheduledItems) {
      const key = row.entry.artist_id ?? 'title:' + row.entry.title;
      const name = names.get(key) ?? row.entry.title;
      const group = groups.get(key) ?? { name, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }
  }
  const search = query.trim().toLowerCase();
  const artistSections = [...groups]
    .filter(([, group]) => [group.name, ...group.rows.map(row => row.entry.title)].some(text => text.toLowerCase().includes(search)))
    .map(([key, { name, rows }]) => ({
      key, name, data: rows.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? Infinity) - (b.start ?? Infinity)),
    }));

  async function markGroup(rows: readonly PlanItem[], priority: Priority) {
    const ids = new Set(rows.map(row => row.entry.id));
    try {
      await db.eventSchedules.updatePlanEntries([...ids], { priority });
      setItems(currentRows => currentRows.map(row => ids.has(row.entry.id)
        ? { ...row, entry: { ...row.entry, priority } } : row));
    } catch (error) {
      showFailureAlert({ title: '批量标记失败', reason: '这组安排的标记未能保存。', nextStep: '请重新选择批量标记。', details: error });
    }
  }

  async function saveDelay() {
    if (!delayStage) return;
    const stageItems = day.filter(item => item.stageKey === delayStage.stageKey);
    try {
      await db.eventSchedules.updatePlanEntries(stageItems.map(item => item.entry.id), { delay_minutes: delay });
      setItems(rows => rows.map(row => row.entry.kind !== 'benefit' && row.date === date && row.stageKey === delayStage.stageKey
        ? planItem(row.session, { ...row.entry, delay_minutes: delay })
        : row));
      setDelayStage(null);
    } catch (error) {
      showFailureAlert({ title: '延迟保存失败', reason: '舞台的延迟时间未能保存。', nextStep: '请再次点按「应用延迟」。', details: error });
    }
  }

  function card(item: PlanItem) {
    const { entry, start, end } = item;
    const benefitTimes = benefitTimesById.get(entry.id) ?? [];
    const conflict = conflicts.has(entry.id);
    const live = current !== null && start !== null && end !== null && current >= start && current < end;
    const status = [conflict && '冲突', live && '进行中', entry.watched && '已看'].filter(Boolean).join(' · ');
    const label = [entry.title, priorities[entry.priority], ...benefitTimes.map(time => `特典 ${time}`), '切换优先级'].join('，');
    const detailsColor = entry.priority === 2 ? colors.text : colors.textSecondary;
    return (
      <View style={{ flex: 1, borderWidth: 1, borderRadius: 14, overflow: 'hidden',
        borderColor: conflict ? colors.danger : entry.priority ? colors.accent : colors.divider, backgroundColor: colors.card }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={label}
          accessibilityValue={{ text: [item.time, `${entry.priority} 颗心`, status].filter(Boolean).join('，') }}
          activeOpacity={0.72} onPress={() => cyclePriority(item)}
          style={{ flexGrow: 1, minHeight: 44, paddingHorizontal: 8, paddingVertical: 4,
            backgroundColor: entry.priority === 2 ? colors.accentSoft : undefined }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.1} adjustsFontSizeToFit style={{ flexShrink: 1, fontSize: 12, color: detailsColor, fontVariant: ['tabular-nums'] }}>{item.time}</Text>
            <PriorityHearts priority={entry.priority} showEmpty />
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{entry.title}</Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: detailsColor, fontSize: 12 }}>{kindNames[entry.kind]}{status ? ` · ${status}` : ''}</Text>
          {benefitTimes.map((time, index) => (
            <Text key={index} maxFontSizeMultiplier={1.1} adjustsFontSizeToFit numberOfLines={1}
              style={{ fontSize: 12, lineHeight: 16, color: detailsColor }}>{`特典 ${time}`}</Text>
          ))}
        </TouchableOpacity>
      </View>
    );
  }

  const close = () => { setSelected(null); setDelayStage(null); };
  const share = async (rows: PlanItem[]) => {
    try {
      await shareTimetable(title, date, rows, benefitTimesById);
    } catch (error) {
      showFailureAlert({ title: '生成分享图失败', reason: '未能生成观演计划图片。', nextStep: '请稍后再次点按「分享」。', details: error });
    }
  };
  return (
    <SafeAreaView edges={Platform.OS === 'ios' ? [] : ['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.screen }}>
      <DashboardContainer style={{ flex: 1, paddingTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text numberOfLines={2} style={{ flex: 1, minWidth: 92, color: colors.text, fontSize: 17, fontWeight: '700' }}>{title}</Text>
          <Choice label={showArtists ? '时间表' : '出演列表'} active={showArtists} onPress={() => setShowArtists(!showArtists)} />
          <Choice label="编辑" onPress={() => router.push(`/events/${id}/edit`)} />
          {!showArtists && visible.length > 0 && <Choice label="分享" onPress={() => {
            if (visible.length <= 32) return void share(visible);
            const pages = Math.ceil(visible.length / 32);
            const choose = (page: number): void => Alert.alert('分享观演计划', `第 ${page + 1} / ${pages} 张`, [
              { text: '取消', style: 'cancel' },
              { text: '下一张', onPress: () => choose((page + 1) % pages) },
              { text: '分享此张', onPress: () => void share(visible.slice(page * 32, page * 32 + 32)) },
            ]);
            choose(0);
          }} />}
        </View>
        {message ? <Text style={{ color: colors.text, marginTop: 30 }}>{message}</Text> : showArtists ? (
          <SectionList sections={artistSections} keyExtractor={item => item.entry.id} stickySectionHeadersEnabled={false}
            contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: 12 }}
            ListHeaderComponent={(
              <TextInput accessibilityLabel="搜索艺人或节目" placeholder="搜索艺人或节目" value={query} onChangeText={setQuery}
                placeholderTextColor={colors.textSecondary} style={{ minHeight: 44, backgroundColor: colors.input, color: colors.text,
                  borderRadius: 12, padding: 12, marginBottom: 12 }} />
            )}
            ListEmptyComponent={<Text style={{ color: colors.text }}>没有匹配的出演</Text>}
            renderSectionHeader={({ section }) => (
              <View style={{ backgroundColor: colors.card, borderTopLeftRadius: 14, borderTopRightRadius: 14, padding: 12, paddingBottom: 4 }}>
                <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700', fontSize: 17 }}>{section.name}</Text>
              </View>
            )}
            renderItem={({ item, section }) => {
              const details = [item.entry.title !== section.name && item.entry.title, item.stage, kindNames[item.entry.kind],
                priorities[item.entry.priority], item.entry.watched && '已看'].filter(Boolean);
              const benefitTimes = benefitTimesById.get(item.entry.id) ?? [];
              return (
                <View style={{ backgroundColor: colors.card, paddingHorizontal: 12 }}>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${item.entry.title}，${item.date}，查看详情`}
                    accessibilityValue={{ text: [item.time, ...details, ...benefitTimes.map(time => `特典 ${time}`)].join('，') }}
                    activeOpacity={0.7} onPress={() => setSelected(item)}
                    style={{ minHeight: 44, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.divider }}>
                    <Text style={{ color: colors.text, fontWeight: '600' }}>{item.date}　{item.time}</Text>
                    <Text style={{ color: colors.textSecondary }}>{details.join(' · ')}</Text>
                    {benefitTimes.map((time, index) => (
                      <Text key={index} style={{ color: colors.textSecondary, fontSize: 13 }}>{`特典 ${time}`}</Text>
                    ))}
                  </TouchableOpacity>
                </View>
              );
            }}
            renderSectionFooter={({ section }) => (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: colors.card, borderBottomLeftRadius: 14,
                borderBottomRightRadius: 14, padding: 12, paddingTop: 4, marginBottom: 12 }}>
                {([0, 1, 2] as const).map(priority => (
                  <Choice key={priority} label={priority ? '全部' + priorities[priority] : '全部取消'}
                    active={section.data.every(item => item.entry.priority === priority)}
                    onPress={() => markGroup(section.data, priority)} />
                ))}
              </View>
            )}
          />
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }}>
              <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ gap: 8 }}>
                {dates.map(d => <Choice key={d} label={d} active={date === d} onPress={() => chooseDate(d)} />)}
                <Choice label={'缩放 ' + scale * 20 + '%'} onPress={() => {
                  const zoom = scale === 5 ? 7 : scale === 7 ? 3 : 5;
                  setScale(zoom);
                  AsyncStorage.setItem('timetable.zoom', String(zoom)).catch(error => showFailureAlert({
                    title: '缩放偏好保存失败', reason: '下次打开观演计划时可能无法恢复这个缩放比例。', nextStep: '请重新选择缩放比例。', details: error,
                  }));
                }} />
              </ScrollView>
              <Choice label="回到现在" disabled={!currentDate} onPress={returnToNow} />
            </View>
            <View style={{ flex: 1 }} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
              {visible.length === 0 && currentTop === null ? <Text style={{ marginTop: 32, textAlign: 'center', color: colors.text }}>{emptyMessage}</Text> : (
                <Animated.ScrollView horizontal key={date} contentContainerStyle={{ width: contentWidth }}
                  onLayout={() => horizontalOffset.setValue(0)} scrollEventThrottle={16}
                  onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: horizontalOffset } } }], { useNativeDriver: true })}>
                  <ScrollView ref={vertical} contentInsetAdjustmentBehavior="automatic" nestedScrollEnabled stickyHeaderIndices={[0]} style={{ width: contentWidth }}
                    onContentSizeChange={() => {
                      if (currentTop !== null && positionedDate.current !== date) {
                        positionedDate.current = date;
                        scrollToCurrentLine();
                      }
                    }}>
                    <View style={{ backgroundColor: colors.screen }}>
                      <View style={{ flexDirection: 'row', minHeight: 44, paddingLeft: timeColumnWidth }}>
                        {[...grid.columns].map(([key, tracks]) => {
                          const item = day.find(row => row.stageKey === key)!;
                          const venue = item.session.venue !== item.stage ? item.session.venue : null;
                          const label = [venue, item.stage].filter(Boolean).join(' · ');
                          const offset = item.entry.delay_minutes;
                          return (
                            <TouchableOpacity key={key} accessibilityRole="button" accessibilityLabel={label + '调整延迟'}
                              activeOpacity={0.7} onPress={() => { setDelay(offset); setDelayStage(item); }}
                              style={{ width: laneWidth * tracks.length, minHeight: 44, padding: 8, borderLeftWidth: 1, borderColor: colors.divider }}>
                              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', textAlign: 'center' }}>{item.stage}</Text>
                              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12, textAlign: 'center' }}>
                                {[venue, offset ? '+' + offset + ' 分钟' : '调整延迟'].filter(Boolean).join(' · ')}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: timeColumnWidth, backgroundColor: colors.screen,
                          justifyContent: 'center', alignItems: 'center', transform: [{ translateX: horizontalOffset }] }}>
                          <Text style={{ color: colors.text, fontSize: 12 }}>时间</Text>
                        </Animated.View>
                      </View>
                      {visible.length === 0 && <Text style={{ padding: 8, color: colors.text }}>{emptyMessage}</Text>}
                    </View>
                    <View style={{ height: grid.height, flexDirection: 'row', paddingLeft: timeColumnWidth }}>
                      {grid.ticks.map(tick => (
                        <View key={tick} style={{ position: 'absolute', top: (tick - grid.first) * scale, left: timeColumnWidth, right: 0, borderTopWidth: 1, borderTopColor: colors.divider }} />
                      ))}
                      {[...grid.columns].map(([key, tracks]) => (
                        <View key={key} style={{ width: laneWidth * tracks.length, borderLeftWidth: 1, borderColor: colors.divider }}>
                          {grid.cards.filter(c => c.item.stageKey === key).map(c => (
                            <View key={c.item.entry.id} style={{ position: 'absolute', top: c.top, height: c.height - 3, left: c.lane * laneWidth + 2, width: laneWidth - 4 }}>
                              {card(c.item)}
                            </View>
                          ))}
                        </View>
                      ))}
                      {currentTop !== null && (
                        <View pointerEvents="none" testID="timetable-current-line"
                          style={{ position: 'absolute', top: currentTop, left: timeColumnWidth, right: 0, height: 2, backgroundColor: colors.danger, zIndex: 1 }} />
                      )}
                      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: timeColumnWidth, backgroundColor: colors.screen,
                        zIndex: 2, transform: [{ translateX: horizontalOffset }] }}>
                        {grid.ticks.map(tick => (
                          <Text key={tick} adjustsFontSizeToFit numberOfLines={1} style={{ position: 'absolute', top: (tick - grid.first) * scale, width: timeColumnWidth,
                            fontSize: 12, fontVariant: ['tabular-nums'], textAlign: 'center', color: colors.text }}>{clockLabel(tick)}</Text>
                        ))}
                        {currentTop !== null && (
                          <Text accessibilityLabel={'当前时间 ' + clockLabel(minute)} style={{ position: 'absolute', top: Math.max(0, currentTop - 9), width: timeColumnWidth,
                            fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center', color: colors.text, backgroundColor: colors.screen }}>
                            {clockLabel(minute)}
                          </Text>
                        )}
                      </Animated.View>
                    </View>
                    {visible.filter(item => item.start === null).map(item => (
                      <View key={item.entry.id} style={{ marginTop: 10, width }}>
                        <Text style={{ color: colors.text }}>{item.stage}</Text>
                        {card(item)}
                      </View>
                    ))}
                  </ScrollView>
                </Animated.ScrollView>
              )}
            </View>
            <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : []}>
              <Text style={{ fontSize: 12, marginVertical: 8, color: colors.text }}>点卡片按 0、1、2 颗心循环标记</Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
                {filters.map(({ value, label }) => (
                  <Choice key={value} chip label={label} active={filter === value}
                    hearts={value || undefined} onPress={() => setFilter(value)} />
                ))}
                {conflicts.size > 0 && <Text style={{ color: colors.text }}>{conflicts.size} 项冲突</Text>}
              </View>
            </SafeAreaView>
          </>
        )}
      </DashboardContainer>
      <Modal visible={!!selected || !!delayStage} transparent animationType="fade" onRequestClose={close}>
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.scrim }}>
          <Pressable style={{ position: 'absolute', inset: 0 }} onPress={close} />
          <ReadingContainer style={{ maxHeight: '85%' }}>
            <ScrollView style={{ borderRadius: 16, backgroundColor: colors.card }} contentContainerStyle={{ padding: 16, gap: 12 }}>
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{selected ? selected.entry.title : delayStage?.stage}</Text>
              {selected ? (
                <>
                  <Text style={{ color: colors.textSecondary }}>{[selected.time, selected.stage, kindNames[selected.entry.kind], selected.session.title !== selected.stage && selected.session.title].filter(Boolean).join(' · ')}</Text>
                  {!!selected.entry.notes && <Text style={{ color: colors.text }}>{selected.entry.notes}</Text>}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {([0, 1, 2] as const).map(priority =>
                      <Choice key={priority} label={priorities[priority]} active={selected.entry.priority === priority} onPress={() => update(selected, { priority })} />)}
                  </View>
                  <Choice label={selected.entry.watched ? '已看 · 取消记录' : '标记为已看'} active={!!selected.entry.watched}
                    onPress={() => update(selected, { watched: selected.entry.watched ? 0 : 1 })} />
                </>
              ) : (
                <>
                  <Text style={{ color: colors.textSecondary }}>{date} · 整个舞台延迟 {delay} 分钟</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {[-5, -1, 1, 5].map(step => <Choice key={step} label={step > 0 ? '+' + step : String(step)}
                      onPress={() => setDelay(Math.min(1439, Math.max(0, delay + step)))} />)}
                    <Choice label="归零" onPress={() => setDelay(0)} />
                  </View>
                  <Choice label="应用延迟" active onPress={saveDelay} />
                </>
              )}
              <Choice label="关闭" onPress={close} />
            </ScrollView>
          </ReadingContainer>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
