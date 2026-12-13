import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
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
import { benefitGaps, relatedBenefits, clockLabel, kindNames, planConflicts, planGrid, planItem, priorities, type PlanItem } from '../../../src/utils/timetable';

function Choice({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} onPress={onPress}
      style={{ paddingHorizontal: 11, paddingVertical: 10, borderRadius: 12, backgroundColor: active ? colors.accentSoft : colors.card }}>
      <Text style={{ color: active ? colors.accent : colors.text, fontWeight: active ? '800' : '500', fontSize: 14 }}>
        {label}
      </Text>
    </Pressable>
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
  const [filter, setFilter] = useState(0);
  const [scale, setScale] = useState(5);
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState<PlanItem | null>(null);
  const [stageName, setStageName] = useState('');
  const [delay, setDelay] = useState(0);
  const [width, setWidth] = useState(0);
  const vertical = useRef<React.ComponentRef<typeof ScrollView>>(null);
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
    load().catch(error => { if (active) setMessage('加载失败 · ' + String(error)); });
    return () => { active = false; };
  }, [db, id, dayKey]));

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 15000);
    const listener = AppState.addEventListener('change', refresh);
    return () => { clearInterval(timer); listener.remove(); };
  }, []);

  const dates = [...new Set(items.map(item => item.date))].sort();
  const day = items.filter(item => item.date === date);
  const conflicts = planConflicts(day);
  const selectedBenefits = selected ? relatedBenefits(selected, items) : [];
  const gaps = selected?.entry.kind === 'benefit' ? benefitGaps(selected, items) : null;
  const visible = day.filter(item => filter === 3 ? item.entry.kind === 'benefit' : item.entry.priority >= filter)
    .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
  const grid = planGrid(visible, scale);
  const lanes = [...grid.columns.values()].reduce((total, column) => total + column.length, 0);
  const laneWidth = Math.max(152, (width - 50) / Math.max(1, lanes));
  const contentWidth = Math.max(width, 50 + lanes * laneWidth);
  const nextDay = date ? new Date(date + 'T12:00:00') : new Date(now);
  nextDay.setDate(nextDay.getDate() + 1);
  const today = toISODate(now);
  const minute = now.getHours() * 60 + now.getMinutes();
  const current = date === today ? minute : toISODate(nextDay) === today && grid.first + grid.height / scale >= 1440 ? minute + 1440 : null;
  const line = current === null ? null : (current - grid.first) * scale;
  const stageItems = day.filter(item => item.stage === stageName);

  async function update(item: PlanItem, changes: Partial<Pick<PlanItem['entry'], 'priority' | 'watched'>>) {
    try {
      await db.eventSchedules.updateTimetableEntry(item.entry.id, changes);
      setItems(rows => rows.map(row => row.entry.id === item.entry.id
        ? { ...row, entry: { ...row.entry, ...changes } } : row));
      setSelected(null);
    } catch (error) {
      Alert.alert('标记保存失败', String(error));
    }
  }

  const groups = new Map<string, { name: string; rows: PlanItem[] }>();
  if (showArtists) {
    for (const row of items) {
      const key = row.entry.artist_id ?? 'title:' + row.entry.title;
      const name = names.get(key) ?? row.entry.title;
      const group = groups.get(key) ?? { name, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }
  }
  const matches = [...groups].filter(([, group]) =>
    [group.name, ...group.rows.map(row => row.entry.title)].some(text => text.toLowerCase().includes(query.trim().toLowerCase())));

  async function markGroup(rows: PlanItem[], priority: 0 | 1 | 2) {
    const ids = new Set(rows.map(row => row.entry.id));
    try {
      await db.eventSchedules.updatePlanEntries([...ids], { priority });
      setItems(currentRows => currentRows.map(row => ids.has(row.entry.id)
        ? { ...row, entry: { ...row.entry, priority } } : row));
    } catch (error) {
      Alert.alert('批量标记失败', String(error));
    }
  }

  async function saveDelay() {
    try {
      await db.eventSchedules.updatePlanEntries(stageItems.map(item => item.entry.id), { delay_minutes: delay });
      setItems(rows => rows.map(row => row.date === date && row.stage === stageName
        ? planItem(row.session, { ...row.entry, delay_minutes: delay })
        : row));
      setStageName('');
    } catch (error) {
      Alert.alert('延迟保存失败', String(error));
    }
  }

  function card(item: PlanItem) {
    const { entry, start, end } = item;
    const benefits = relatedBenefits(item, day);
    const conflict = conflicts.has(entry.id);
    const live = current !== null && start !== null && end !== null && current >= start && current < end;
    const status = [entry.priority ? priorities[entry.priority] : '', conflict && '冲突', entry.watched && (entry.kind === 'benefit' ? '已参加' : '已看'), live && '进行中'].filter(Boolean).join(' · ');
    return (
      <View style={{ flex: 1, borderWidth: 1, borderRadius: 10, overflow: 'hidden',
        borderColor: conflict ? colors.danger : entry.priority ? colors.accent : colors.divider, backgroundColor: colors.card }}>
        <View style={{ flex: 1, padding: 6, backgroundColor: entry.priority === 2 ? colors.accentSoft : 'transparent' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={entry.title + '，' + priorities[entry.priority] + '，切换优先级'}
            onPress={() => update(item, { priority: entry.priority === 0 ? 1 : entry.priority === 1 ? 2 : 0 })}
            onLongPress={() => setSelected(item)}
            style={{ flexGrow: 1 }}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.1} adjustsFontSizeToFit style={{ fontSize: 12, color: colors.textSecondary, fontVariant: ['tabular-nums'] }}>{item.time}</Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginVertical: 2 }}>{entry.title}</Text>
            {!benefits.length && <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: colors.textSecondary, fontSize: 12, marginRight: 26 }}>{kindNames[entry.kind]}</Text>}
            <Text adjustsFontSizeToFit maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ marginRight: 24, fontSize: 12, fontWeight: '700', color: conflict ? colors.danger : colors.accent }}>{status}</Text>
          </Pressable>
          {benefits.length > 0 && (
            <Pressable accessibilityRole="button" accessibilityLabel={entry.title + '查看特典时间'}
              onPress={() => setSelected(benefits.length === 1 ? benefits[0] : item)}
              style={{ alignSelf: 'flex-start', marginRight: 22, maxWidth: '83%', paddingVertical: 3 }}>
              <Text maxFontSizeMultiplier={1.1} adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: colors.accentText }}>
                {benefits.length === 1 ? '特典 ' + benefits[0].time : '查看 ' + benefits.length + ' 场特典'}
              </Text>
            </Pressable>
          )}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={entry.title + '详情与观看记录'} onPress={() => setSelected(item)}
          style={{ position: 'absolute', bottom: 0, right: 0, padding: 9 }}>
          <AppIcon name="more" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
    );
  }

  const close = () => { setSelected(null); setStageName(''); };
  const share = async (rows: PlanItem[]) => {
    try {
      await shareTimetable(title, date, rows);
    } catch (error) {
      Alert.alert('生成分享图失败', String(error));
    }
  };
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.screen }}>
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
        {message ? <Text style={{ color: colors.textSecondary, marginTop: 30 }}>{message}</Text> : showArtists ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingVertical: 10 }}>
            <TextInput placeholder="搜索艺人或节目" value={query} onChangeText={setQuery}
              placeholderTextColor={colors.placeholder}
              style={{ backgroundColor: colors.input, color: colors.text, borderRadius: 12, padding: 12 }} />
            {matches.length === 0 && <Text style={{ color: colors.textSecondary }}>没有匹配的出演</Text>}
            {matches.map(([key, { name, rows }]) => (
              <View key={key} style={{ backgroundColor: colors.card, borderRadius: 14, padding: 12, gap: 6 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17 }}>{name}</Text>
                {rows.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? Infinity) - (b.start ?? Infinity)).map(item => (
                  <Pressable key={item.entry.id} accessibilityRole="button" onPress={() => setSelected(item)}
                    style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.divider }}>
                    <Text style={{ color: colors.text, fontWeight: '600' }}>{item.date}　{item.time}</Text>
                    <Text style={{ color: colors.textSecondary }}>
                      {[item.entry.title !== name && item.entry.title, item.stage, kindNames[item.entry.kind], priorities[item.entry.priority], item.entry.watched && (item.entry.kind === 'benefit' ? '已参加' : '已看')].filter(Boolean).join(' · ')}
                    </Text>
                  </Pressable>
                ))}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {([0, 1, 2] as const).map(priority => (
                    <Choice key={priority} label={priority ? '全部' + priorities[priority] : '全部取消'}
                      active={rows.every(item => item.entry.priority === priority)}
                      onPress={() => markGroup(rows, priority)} />
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        ) : (
          <>
            <ScrollView horizontal style={{ flexGrow: 0, marginVertical: 8 }} contentContainerStyle={{ gap: 6 }}>
              {dates.map(d => <Choice key={d} label={d} active={date === d} onPress={() => {
                setDate(d);
                AsyncStorage.setItem(dayKey, d).catch(error => Alert.alert('日期偏好保存失败', String(error)));
              }} />)}
              <Choice label={'缩放 ' + scale * 20 + '%'} onPress={() => {
                const zoom = scale === 5 ? 7 : scale === 7 ? 3 : 5;
                setScale(zoom);
                AsyncStorage.setItem('timetable.zoom', String(zoom)).catch(error => Alert.alert('缩放保存失败', String(error)));
              }} />
              {line !== null && grid.cards.length > 0 && <Choice label={'现在 ' + clockLabel(minute)} onPress={() => vertical.current?.scrollTo({ y: Math.max(0, line - 100) })} />}
            </ScrollView>
            <View style={{ flex: 1 }} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
              {visible.length === 0 ? <Text style={{ marginTop: 32, textAlign: 'center', color: colors.textSecondary }}>{filter === 3 ? '当天暂无特典会' : '暂无标记，去「全部」点选演出'}</Text> : (
                <ScrollView horizontal key={date + filter} contentContainerStyle={{ width: contentWidth }}>
                  <ScrollView ref={vertical} nestedScrollEnabled stickyHeaderIndices={[0]} style={{ width: contentWidth }}>
                    <View style={{ flexDirection: 'row', paddingLeft: 50, backgroundColor: colors.screen }}>
                      {[...grid.columns].map(([stage, tracks]) => {
                        const offset = day.find(item => item.stage === stage)!.entry.delay_minutes;
                        return (
                          <Pressable key={stage} accessibilityRole="button" accessibilityLabel={stage + '调整延迟'}
                            onPress={() => { setDelay(offset); setStageName(stage); }}
                            style={{ width: laneWidth * tracks.length, padding: 6 }}>
                            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', textAlign: 'center' }}>{stage}</Text>
                            <Text style={{ color: colors.accent, fontSize: 12, textAlign: 'center' }}>{offset ? '+' + offset + ' 分钟' : '调整延迟'}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={{ height: grid.height, flexDirection: 'row', paddingLeft: 50 }}>
                      {grid.ticks.map(tick => (
                        <View key={tick} style={{ position: 'absolute', top: (tick - grid.first) * scale, left: 0, right: 0, borderTopWidth: 1, borderTopColor: colors.divider }}>
                          <Text style={{ color: colors.textSecondary, fontSize: 12, width: 48 }}>{clockLabel(tick)}</Text>
                        </View>
                      ))}
                      {[...grid.columns].map(([stage, tracks]) => (
                        <View key={stage} style={{ width: laneWidth * tracks.length }}>
                          {grid.cards.filter(c => c.item.stage === stage).map(c => (
                            <View key={c.item.entry.id} style={{ position: 'absolute', top: c.top, height: c.height - 3, left: c.lane * laneWidth + 2, width: laneWidth - 4 }}>
                              {card(c.item)}
                            </View>
                          ))}
                        </View>
                      ))}
                      {line !== null && line >= 0 && line <= grid.height && (
                        <View pointerEvents="none" style={{ position: 'absolute', top: line, left: 0, right: 0, height: 2, backgroundColor: colors.danger }} />
                      )}
                    </View>
                    {visible.filter(item => item.start === null).map(item => (
                      <View key={item.entry.id} style={{ marginTop: 10, width }}>
                        <Text style={{ color: colors.textSecondary }}>{item.stage}</Text>
                        {card(item)}
                      </View>
                    ))}
                  </ScrollView>
                </ScrollView>
              )}
            </View>
            <Text style={{ fontSize: 12, marginVertical: 7, color: colors.textSecondary }}>点按切换想看、必看或取消 · 长按记录参与情况</Text>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
              {['全部', '想看及以上', '必看', '特典会'].map((label, index) =>
                <Choice key={label} label={label} active={filter === index} onPress={() => setFilter(index)} />)}
              {conflicts.size > 0 && <Text style={{ color: colors.danger }}>{conflicts.size} 项冲突</Text>}
            </View>
          </>
        )}
      </DashboardContainer>
      <Modal visible={!!selected || !!stageName} transparent animationType="fade" onRequestClose={close}>
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Pressable style={{ position: 'absolute', inset: 0 }} onPress={close} />
          <ReadingContainer style={{ maxHeight: '85%' }}>
            <ScrollView style={{ borderRadius: 20, backgroundColor: colors.card }} contentContainerStyle={{ padding: 20, gap: 12 }}>
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{selected ? selected.entry.title : stageName}</Text>
              {selected ? (
                <>
                  <Text style={{ color: colors.textSecondary }}>{[selected.time, selected.stage, kindNames[selected.entry.kind], selected.session.title !== selected.stage && selected.session.title].filter(Boolean).join(' · ')}</Text>
                  {gaps && gaps[0] !== selected.time && (
                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                      {gaps.length ? '避开已标记时段 · ' + gaps.join('、') : '整个特典时段都与已标记的安排重叠'}
                    </Text>
                  )}
                  {!!selected.entry.notes && <Text style={{ color: colors.text }}>{selected.entry.notes}</Text>}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {([0, 1, 2] as const).map(priority =>
                      <Choice key={priority} label={priorities[priority]} active={selected.entry.priority === priority} onPress={() => update(selected, { priority })} />)}
                  </View>
                  <Choice label={selected.entry.kind === 'benefit'
                    ? (selected.entry.watched ? '已参加 · 取消记录' : '标记为已参加')
                    : (selected.entry.watched ? '已看 · 取消记录' : '标记为已看')} active={!!selected.entry.watched}
                    onPress={() => update(selected, { watched: selected.entry.watched ? 0 : 1 })} />
                  {selectedBenefits.length > 0 && <Text style={{ fontWeight: '700', color: colors.text }}>同日特典</Text>}
                  {selectedBenefits.map(benefit => (
                    <Choice key={benefit.entry.id} active={!!benefit.entry.priority}
                      label={[benefit.time, benefit.stage, priorities[benefit.entry.priority]].join(' · ')}
                      onPress={() => setSelected(benefit)} />
                  ))}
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
