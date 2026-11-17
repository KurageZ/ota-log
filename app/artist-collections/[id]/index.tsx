import { AppSwitch } from '../../../src/components/AppSwitch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { BottomSheetAction, BottomSheetDialog } from '../../../src/components/BottomSheetDialog';
import { NativeTextToolbar } from '../../../src/components/native-text-toolbar';
import { MenuCard, MenuItem, MenuIconTile, MenuRowSeparator, SectionLabel } from '../../../src/components/SettingsMenu';
import { SearchCreateField } from '../../../src/components/SearchCreateField';
import { filterArtistsByQuery } from '../../../src/utils/filter';
import type { Artist } from '../../../src/types/models';
import { TrendBarChart } from '../../../src/components/TrendBarChart';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, SectionList, Platform, Text, TouchableOpacity, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import SegmentedControl from '@expo/ui/community/segmented-control';
import { useDB } from '../../../src/context/DBContext';
import { useAppTheme } from '../../../src/theme/appTheme';
import { ReadingContainer } from '../../../src/components/adaptive/AppContainers';
import { StatsRangePicker, type StatsRangePickerMode } from '../../../src/components/StatsRangePicker';
import { ArtistRankingList } from '../../../src/components/ArtistRankingList';
import { OshiAvatar, OshiBadge } from '../../../src/components/Oshi';
import { resolveAvatarSource } from '../../../src/utils/avatarSource';
import { getArtistDisplayText } from '../../../src/utils/artistDisplay';
import { AppIcon } from '../../../src/components/AppIcon';
import { createPresetStatsRange, formatStatsPeriodLabel, shiftStatsDateRange, buildStatsTrendBuckets } from '../../../src/utils/statsDateRange';
import { showOperationFailedAlert } from '../../../src/utils/failureAlert';
import type { ArtistCollection, CollectionArtist, CollectionStatistics } from '../../../src/repositories/ArtistCollectionRepository';

export default function ArtistCollectionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDB();
  const { colors, isDark } = useAppTheme();
  const [period, setPeriod] = useState(() => createPresetStatsRange('all'));
  const [pickerMode, setPickerMode] = useState<StatsRangePickerMode>('custom');
  const [pickerVisible, setPickerVisible] = useState(false);
  const [data, setData] = useState<{ collection: ArtistCollection; artists: CollectionArtist[]; stats: CollectionStatistics; oshiId: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const insets = useSafeAreaInsets();
  const busy = useRef(false);
  const [view, setView] = useState<'artists' | 'stats'>('artists');
  const [mode, setMode] = useState<'browse' | 'add' | 'remove'>('browse');
  const [allArtists, setAllArtists] = useState<Artist[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [actionsVisible, setActionsVisible] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [initialName, setInitialName] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showRanking, setShowRanking] = useState(false);
  const [rankingMode, setRankingMode] = useState<'activityCount' | 'chekiCount'>('activityCount');

  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    const load = async () => {
      const current = ++generation;
      setLoading(true); setError(null);
      try {
        const [collection, artists, config, all] = await Promise.all([db.artistCollections.get(id), db.artistCollections.resolveArtists(id), db.userConfig.getConfig(), db.artists.findAll()]);
        if (!collection) throw new Error('标签已不存在');
        const stats = await db.artistCollections.statistics(artists.map((artist) => artist.id), period);
        if (active && current === generation) {
          setData({ collection, artists, stats, oshiId: config.oshi_artist_id });
          setAllArtists(all);
        }
      } catch (err) { if (active && current === generation) setError(String(err)); }
      finally { if (active && current === generation) setLoading(false); }
    };
    void load();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void load(); });
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(() => setReload((value) => value + 1), midnight.getTime() - now.getTime());
    return () => { active = false; subscription.remove(); clearTimeout(timer); };
  }, [db, id, period, reload]));

  const ranking = useMemo(() => {
    if (!data) return [];
    const byId = new Map(data.artists.map((artist) => [artist.id, artist]));
    return data.stats.ranking.filter((row) => row[rankingMode] > 0).map((row) => {
      const artist = byId.get(row.artistId)!;
      return { id: artist.id, name: artist.name, avatarUri: artist.avatar_uri, value: row[rankingMode] };
    }).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  }, [data, rankingMode]);
  const trend = useMemo(() => {
    if (!data?.stats.trend.length) return [];
    const rows = data.stats.trend;
    const bounds = period.preset === 'all' ? { preset: 'custom' as const, startDate: rows[0].date, endDate: rows[rows.length - 1].date } : period;
    return buildStatsTrendBuckets(bounds).map((bucket) => {
      const days = rows.filter((row) => row.date >= bucket.startDate && row.date <= bucket.endDate);
      return { key: bucket.key, label: bucket.label, activityCount: days.reduce((sum, day) => sum + day.activityCount, 0), chekiCount: days.reduce((sum, day) => sum + day.chekiCount, 0) };
    });
  }, [data, period]);
  const openRecords = (kind: 'activity' | 'cheki', artistId?: string) => {
    if (!data || loading || error) return;
    const ids = artistId ? [artistId] : data.artists.map((artist) => artist.id);
    if (!ids.length) return;
    const params = { artist_id: ids.join(','), ...(period.startDate && period.endDate ? { startDate: period.startDate, endDate: period.endDate } : { preset: 'all' }) };
    if (kind === 'activity') router.push({ pathname: '/events', params: { ...params, status: 'completed', dateBasis: 'first' } });
    else router.push({ pathname: '/(tabs)/cheki', params: { ...params, browse: 'record' } });
  };
  const manualIds = data?.artists.filter((artist) => artist.manual).map((artist) => artist.id) ?? [];
  const manualSet = new Set(manualIds);
  const members = new Map(data?.artists.map((artist) => [artist.id, artist]));
  const candidates = mode === 'add'
    ? allArtists.filter((artist) => !manualSet.has(artist.id))
    : (data?.artists ?? []).filter((artist) => mode !== 'remove' || artist.manual);
  const filtered = new Set(filterArtistsByQuery(candidates, query, undefined, allArtists).map((artist) => artist.id));
  const rows = candidates.filter((artist) => filtered.has(artist.id));
  const selecting = mode !== 'browse';
  const startSelection = (next: 'add' | 'remove') => {
    setActionsVisible(false);
    setView('artists');
    setMode(next);
    setSelectedIds([]);
    setQuery('');
    setSaveError(null);
  };
  const toggle = (artistId: string) => setSelectedIds((current) => current.includes(artistId)
    ? current.filter((value) => value !== artistId) : [...current, artistId]);
  const save = async (nextName: string, ids: string[], autoInclude?: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      if (autoInclude === undefined) await db.artistCollections.save(id, nextName, ids);
      else await db.artistCollections.save(id, nextName, ids, autoInclude);
      if (autoInclude !== undefined) setData((current) => current && ({
        ...current, collection: { ...current.collection, auto_include_members: Number(autoInclude) },
      }));
      setEditing(false);
      setMode('browse');
      setSelectedIds([]);
      setQuery('');
      setReload((value) => value + 1);
    } catch (err) {
      setSaveError(String(err));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  const removeTag = () => {
    setActionsVisible(false);
    Alert.alert('删除标签？', '艺人、活动和拍立得记录都会保留。', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: async () => {
        if (busy.current) return;
        busy.current = true;
        setSaving(true);
        try {
          await db.artistCollections.delete(id);
          router.dismissTo('/tag-management');
        } catch (err) {
          busy.current = false;
          setSaving(false);
          showOperationFailedAlert('删除标签失败', '请重试。', err);
        }
      } },
    ]);
  };
  const headerAction = selecting ? {
    label: '取消', accessibilityLabel: '取消选择', disabled: saving,
    onPress: () => { setMode('browse'); setSelectedIds([]); setQuery(''); setSaveError(null); },
  } : {
    label: '更多', accessibilityLabel: '标签操作', icon: 'more' as const,
    disabled: !data || loading || Boolean(error) || saving,
    onPress: () => { setSaveError(null); setActionsVisible(true); },
  };

  return <>
    <Stack.Screen options={{
      title: data?.collection.name ?? '艺人标签',
      headerRight: Platform.OS === 'ios' ? undefined : () => (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={headerAction.accessibilityLabel}
          disabled={headerAction.disabled} onPress={headerAction.onPress}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: headerAction.disabled ? 0.5 : 1 }}>
          {headerAction.icon ? <AppIcon name={headerAction.icon} size={24} color={colors.accent} />
            : <Text style={{ color: colors.accent, fontSize: 16, fontWeight: '700' }}>{headerAction.label}</Text>}
        </TouchableOpacity>
      ),
    }} />
    <NativeTextToolbar right={headerAction} />
    <SectionList
      sections={view === 'artists' && !loading && !error ? (selecting ? [{ title: '', data: rows }] : [
        { title: '手动收录', data: rows.filter((artist) => members.get(artist.id)!.manual) },
        { title: '自动收录', data: rows.filter((artist) => !members.get(artist.id)!.manual) },
      ]).filter((section) => section.data.length) : []}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => section.title ? <ReadingContainer><SectionLabel label={section.title} /></ReadingContainer> : null}
      renderSectionFooter={() => <View style={{ height: 20 }} />}
      keyExtractor={(artist) => artist.id}
      contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.screen }}
      contentContainerStyle={{ paddingTop: 20, paddingBottom: 48 }}
      ListHeaderComponent={<ReadingContainer style={{ gap: 12, marginBottom: 16 }}>
        {!selecting ? <SegmentedControl values={['艺人', '统计']} selectedIndex={view === 'artists' ? 0 : 1}
          appearance={isDark ? 'dark' : 'light'} onChange={({ nativeEvent }) => setView(nativeEvent.selectedSegmentIndex === 0 ? 'artists' : 'stats')} /> : null}
        {loading ? <ActivityIndicator color={colors.accent} /> : null}
        {error ? <>
          <Text accessibilityRole="alert" selectable style={{ color: colors.danger }}>{error}</Text>
          <BottomSheetAction label="重试" variant="secondary" onPress={() => setReload((value) => value + 1)} />
        </> : null}
        {saveError && !editing ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{saveError}</Text> : null}
        {data && !loading && !error && view === 'artists' ? <>
          <Text style={{ color: colors.textSecondary }}>
            {mode === 'add' ? '选择要添加的艺人' : mode === 'remove' ? '选择要移出的手动收录艺人' : `收录 ${data.artists.length} 位艺人`}
          </Text>
          {mode === 'remove' && data.artists.some((artist) => artist.sourceNames.length) ? (
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>随团体加入的成员需移出对应团体；移出手动收录后仍可能随团体包含。</Text>
          ) : null}
          <SearchCreateField searchValue={query} onSearchChange={setQuery} placeholder="搜索艺人…" disabled={saving} />
          {selecting ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.textSecondary }}>已选择 {selectedIds.length} 位</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="全选当前列表" disabled={saving || !rows.length}
              onPress={() => setSelectedIds((current) => rows.every((artist) => current.includes(artist.id))
                ? current.filter((value) => !filtered.has(value))
                : [...new Set([...current, ...rows.map((artist) => artist.id)])])}
              style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: colors.accent }}>{rows.length && rows.every((artist) => selectedIds.includes(artist.id)) ? '取消全选' : '全选当前列表'}</Text>
            </TouchableOpacity>
          </View> : null}
        </> : null}
      </ReadingContainer>}
      ListEmptyComponent={loading || error || view === 'stats' ? undefined : <ReadingContainer style={{ gap: 12 }}>
        <Text style={{ color: colors.textSecondary }}>{query.trim() ? '没有匹配的艺人' : mode === 'add' ? '没有可添加的艺人'
          : mode === 'remove' ? '没有可移出的手动收录艺人' : '这个标签还没有收录艺人'}</Text>
        {mode === 'browse' && !query.trim() ? <BottomSheetAction label="添加艺人" onPress={() => startSelection('add')} /> : null}
      </ReadingContainer>}
      renderItem={({ item: artist, index, section }) => {
        const member = members.get(artist.id);
        const source = member?.sourceNames.length ? `随 ${member.sourceNames.join('、')} 包含` : '';
        const display = getArtistDisplayText({ artist, mode: 'management' });
        const isOshi = artist.id === data?.oshiId;
        const isFirst = index === 0;
        const isLast = index === section.data.length - 1;
        return <ReadingContainer>
          <View style={{ backgroundColor: colors.card,
            borderTopLeftRadius: isFirst ? 18 : 0, borderTopRightRadius: isFirst ? 18 : 0,
            borderBottomLeftRadius: isLast ? 18 : 0, borderBottomRightRadius: isLast ? 18 : 0,
            overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: isLast ? 0 : 1, borderBottomColor: colors.divider }}>
              <TouchableOpacity accessibilityRole={selecting ? 'checkbox' : 'button'} accessibilityLabel={`${artist.name}${source ? `，${source}` : ''}`}
                accessibilityState={{ checked: selecting ? selectedIds.includes(artist.id) : undefined, disabled: saving }}
                disabled={saving} activeOpacity={0.7}
                onPress={() => selecting ? toggle(artist.id) : router.push(`/artists/${artist.id}`)}
                onLongPress={!selecting && member?.manual ? () => { startSelection('remove'); setSelectedIds([artist.id]); } : undefined}
                style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12, opacity: saving ? 0.5 : 1 }}>
                <OshiAvatar source={resolveAvatarSource(artist.avatar_uri)} size={40} isOshi={isOshi} name={display.title} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.text, fontSize: 15, fontWeight: '600' }}>{display.title}</Text>
                    {isOshi ? <OshiBadge /> : null}
                  </View>
                  {source ? <Text numberOfLines={2} style={{ color: colors.textSecondary, fontSize: 12, marginTop: 1 }}>{source}</Text> : null}
                </View>
                {selecting ? <AppIcon name="checkbox" variant={selectedIds.includes(artist.id) ? 'selected' : 'unselected'} size={22} color={colors.accent} /> : null}
              </TouchableOpacity>
              {!selecting && member && !member.manual ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`单独保留${artist.name}`}
                disabled={saving || loading} onPress={() => void save(data!.collection.name, [...manualIds, artist.id])}
                style={{ minHeight: 44, paddingHorizontal: 16, flexShrink: 0, justifyContent: 'center' }}><Text style={{ color: colors.accent, fontSize: 13 }}>单独保留</Text></TouchableOpacity> : null}
            </View>
          </View>
        </ReadingContainer>;
      }}
      ListFooterComponent={view === 'stats' && data && !loading && !error ? <ReadingContainer style={{ gap: 18 }}>
        <SegmentedControl values={['周', '月', '年', '自定义']} selectedIndex={period.preset === 'week' ? 0 : period.preset === 'month' ? 1 : period.preset === 'year' ? 2 : 3} appearance={isDark ? 'dark' : 'light'} onChange={({ nativeEvent }) => {
          const preset = (['week', 'month', 'year', 'custom'] as const)[nativeEvent.selectedSegmentIndex];
          if (preset === 'custom') { setPickerMode('custom'); setPickerVisible(true); }
          else setPeriod(createPresetStatsRange(preset));
        }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity accessibilityLabel="上一周期" disabled={period.preset === 'all' || period.preset === 'custom'} onPress={() => setPeriod(shiftStatsDateRange(period, -1))} style={{ padding: 12, opacity: period.preset === 'all' || period.preset === 'custom' ? 0 : 1 }}><AppIcon name="chevron" variant="back" size={20} color={colors.accent} /></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => { setPickerMode(period.preset === 'all' ? 'custom' : period.preset); setPickerVisible(true); }} style={{ flex: 1, paddingVertical: 12 }}><Text style={{ color: colors.text, textAlign: 'center', fontWeight: '600' }}>{formatStatsPeriodLabel(period)}</Text></TouchableOpacity>
          <TouchableOpacity accessibilityLabel="下一周期" disabled={period.preset === 'all' || period.preset === 'custom'} onPress={() => setPeriod(shiftStatsDateRange(period, 1))} style={{ padding: 12, opacity: period.preset === 'all' || period.preset === 'custom' ? 0 : 1 }}><AppIcon name="chevron" variant="forward" size={20} color={colors.accent} /></TouchableOpacity>
        </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[
              { label: '已完成活动', value: `${data.stats.activityCount} 场`, kind: 'activity' as const },
              { label: '拍立得', value: `${data.stats.chekiCount} 张`, kind: 'cheki' as const },
              { label: '相关活动入场支出', value: `¥${data.stats.ticketSpend}`, kind: 'activity' as const },
              { label: '拍立得支出', value: `¥${data.stats.chekiSpend}`, kind: 'cheki' as const },
            ].map((item) => <TouchableOpacity key={item.label} accessibilityRole="button" disabled={!data.artists.length} onPress={() => openRecords(item.kind)} style={{ flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, padding: 16, borderRadius: 16, gap: 8 }}><Text style={{ color: colors.textSecondary }}>{item.label}</Text><Text selectable style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{item.value}</Text></TouchableOpacity>)}
          </View>
          {data.stats.missingTicketCount > 0 ? <Text style={{ color: colors.textMuted, fontSize: 12 }}>{data.stats.missingTicketCount} 场未填写入场支出</Text> : null}
          <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16, gap: 12 }}>
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>标签内排行</Text>
            <SegmentedControl values={['活动', '拍立得']} selectedIndex={rankingMode === 'activityCount' ? 0 : 1} appearance={isDark ? 'dark' : 'light'} onChange={({ nativeEvent }) => setRankingMode(nativeEvent.selectedSegmentIndex === 0 ? 'activityCount' : 'chekiCount')} />
            <ArtistRankingList items={showRanking ? ranking : ranking.slice(0, 10)} colors={colors} suffix={rankingMode === 'activityCount' ? '场' : '张'} onPressItem={(item) => openRecords(rankingMode === 'activityCount' ? 'activity' : 'cheki', item.id!)} />
            {!ranking.length ? <Text style={{ color: colors.textSecondary }}>所选时间暂无记录</Text> : null}
            {ranking.length > 10 ? <TouchableOpacity onPress={() => setShowRanking(!showRanking)} style={{ paddingVertical: 10 }}><Text style={{ color: colors.accent }}>{showRanking ? '收起' : '展开全部排行'}</Text></TouchableOpacity> : null}
          </View>
          {trend.length > 0 ? (
            <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16, gap: 16 }}>
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>记录趋势</Text>
              <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>活动 · 场</Text>
              <TrendBarChart
                counts={trend.map((bucket) => bucket.activityCount)}
                labels={trend.map((bucket) => bucket.label)}
                colors={colors}
                showBarValues
              />
              <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>拍立得 · 张</Text>
              <TrendBarChart
                counts={trend.map((bucket) => bucket.chekiCount)}
                labels={trend.map((bucket) => bucket.label)}
                colors={colors}
                showBarValues
              />
            </View>
          ) : null}
      </ReadingContainer> : undefined}
    />
    {selecting && data && !loading && !error ? <ReadingContainer style={{ paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: colors.screen }}>
      <BottomSheetAction label={mode === 'add' ? `添加所选 ${selectedIds.length} 位` : `移出所选 ${selectedIds.length} 位`}
        loading={saving} disabled={!selectedIds.length}
        onPress={() => void save(data.collection.name, mode === 'add' ? [...new Set([...manualIds, ...selectedIds])]
          : manualIds.filter((artistId) => !selectedIds.includes(artistId)))} />
    </ReadingContainer> : null}
    <BottomSheetDialog visible={actionsVisible} title="标签操作" dismissible={!saving} onClose={() => setActionsVisible(false)}>
      <MenuCard>
        <MenuItem icon="add" label="添加艺人" accessibilityLabel="添加艺人" disabled={saving || loading} onPress={() => startSelection('add')} />
        <MenuItem icon="checkbox" label="多选移出" accessibilityLabel="多选移出" disabled={saving || loading || !manualIds.length} onPress={() => startSelection('remove')} />
        <MenuItem icon="edit" label="编辑标签" accessibilityLabel="编辑标签" disabled={saving || loading} onPress={() => {
          const currentName = data!.collection.name;
          setActionsVisible(false); setName(currentName); setInitialName(currentName); setSaveError(null); setEditing(true);
        }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 }}>
          <MenuIconTile name="artist" tint={colors.accent} />
          <Text style={{ flex: 1, paddingRight: 12, fontSize: 15, fontWeight: '500', color: colors.text }}>自动包含所属艺人</Text>
          <AppSwitch accessibilityLabel="自动包含所属艺人" value={Boolean(data?.collection.auto_include_members)}
            onValueChange={(value) => void save(data!.collection.name, manualIds, value)} disabled={saving || loading} />
        </View>
        <MenuRowSeparator />
        <MenuItem icon="trash" disabled={saving || loading} label="删除标签" accessibilityLabel="删除标签" tint={colors.danger} isLast onPress={removeTag} />
      </MenuCard>
      {saveError ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 12 }}>{saveError}</Text> : null}
    </BottomSheetDialog>
    <BottomSheetDialog visible={editing} title="编辑标签" dismissible={!saving} onClose={() => setEditing(false)}
      footer={<BottomSheetAction label="保存标签" loading={saving} disabled={!name.trim() || loading || !!error}
        onPress={() => void save(name, manualIds)} />}>
      {editing ? <View style={{ gap: 16 }}>
        <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>标签名称 *</Text>
        <BottomSheetTextInput accessibilityLabel="标签名称" autoFocus={editing} placeholder="输入标签名称" placeholderTextColor={colors.placeholder}
          defaultValue={initialName} onChangeText={setName} editable={!saving}
          style={{ minHeight: 44, padding: 12, borderRadius: 12, backgroundColor: colors.input, color: colors.text }} />
        {saveError ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{saveError}</Text> : null}
      </View> : null}
    </BottomSheetDialog>
    <StatsRangePicker visible={pickerVisible} mode={pickerMode} period={period} initialCustomStartDate={period.startDate} initialCustomEndDate={period.endDate} onClose={() => setPickerVisible(false)} onSelect={(range) => { setPeriod(range); setPickerVisible(false); }} />
  </>;
}
