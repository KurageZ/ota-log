import { TrendBarChart } from '../../../src/components/TrendBarChart';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import SegmentedControl from '@expo/ui/community/segmented-control';
import { useDB } from '../../../src/context/DBContext';
import { useAppTheme } from '../../../src/theme/appTheme';
import { ReadingContainer } from '../../../src/components/adaptive/AppContainers';
import { StatsRangePicker, type StatsRangePickerMode } from '../../../src/components/StatsRangePicker';
import { ArtistRankingList } from '../../../src/components/ArtistRankingList';
import { OshiAvatar } from '../../../src/components/Oshi';
import { resolveAvatarSource } from '../../../src/utils/avatarSource';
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
  const [showArtists, setShowArtists] = useState(false);
  const [showRanking, setShowRanking] = useState(false);
  const [rankingMode, setRankingMode] = useState<'activityCount' | 'chekiCount'>('activityCount');

  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    const load = async () => {
      const current = ++generation;
      setLoading(true); setError(null);
      try {
        const [collection, artists, config] = await Promise.all([db.artistCollections.get(id), db.artistCollections.resolveArtists(id), db.userConfig.getConfig()]);
        if (!collection) throw new Error('标签已不存在');
        const stats = await db.artistCollections.statistics(artists.map((artist) => artist.id), period);
        if (active && current === generation) setData({ collection, artists, stats, oshiId: config.oshi_artist_id });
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
  const retainArtist = async (artistId: string) => {
    if (!data || saving) return;
    setSaving(true);
    try {
      await db.artistCollections.save(id, data.collection.name, [...data.artists.filter((artist) => artist.manual).map((artist) => artist.id), artistId]);
      setReload((value) => value + 1);
    } catch (err) { showOperationFailedAlert('保留艺人失败', '请重试。', err); }
    finally { setSaving(false); }
  };

  return <>
    <Stack.Screen options={{ title: data?.collection.name ?? '艺人标签', headerRight: Platform.OS === 'ios' ? undefined : () => <TouchableOpacity accessibilityRole="button" disabled={!data || saving} onPress={() => router.push(`/artist-collections/${id}/edit`)} style={{ padding: 10 }}><Text style={{ color: colors.accent }}>编辑</Text></TouchableOpacity> }} />
    {Platform.OS === 'ios' ? (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button disabled={!data || saving} onPress={() => router.push(`/artist-collections/${id}/edit`)}>
          编辑
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
    ) : null}
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: colors.screen }} contentContainerStyle={{ paddingVertical: 16, paddingBottom: 40 }}>
      <ReadingContainer style={{ gap: 18 }}>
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
        {loading ? <ActivityIndicator color={colors.accent} /> : null}
        {error ? <><Text selectable style={{ color: colors.danger }}>{error}</Text><TouchableOpacity onPress={() => setReload((value) => value + 1)}><Text style={{ color: colors.accent }}>重试</Text></TouchableOpacity></> : data ? <View style={{ gap: 18, opacity: loading ? 0.5 : 1 }} pointerEvents={loading ? 'none' : 'auto'}>
          {!data.artists.length ? <Text style={{ color: colors.textSecondary }}>标签尚未收录艺人，点击「编辑」添加。</Text> : null}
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
          <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16, gap: 12 }}>
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>收录艺人 · {data.artists.length}</Text>
            {(showArtists ? data.artists : data.artists.slice(0, 10)).map((artist) => <View key={artist.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
              <TouchableOpacity accessibilityRole="button" onPress={() => router.push(`/artists/${artist.id}`)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}><OshiAvatar source={resolveAvatarSource(artist.avatar_uri)} size={38} isOshi={artist.id === data.oshiId} name={artist.name} /><View style={{ flex: 1, gap: 4 }}><Text style={{ color: colors.text, fontWeight: '600' }}>{artist.name}</Text><Text style={{ color: colors.textSecondary, fontSize: 12 }}>{[artist.manual ? '手动收录' : '', artist.sourceNames.length ? `随 ${artist.sourceNames.join('、')} 包含` : ''].filter(Boolean).join(' · ')}</Text></View></TouchableOpacity>
              {!artist.manual ? <TouchableOpacity accessibilityLabel={`单独保留${artist.name}`} disabled={saving} onPress={() => retainArtist(artist.id)} style={{ paddingVertical: 12 }}><Text style={{ color: colors.accent }}>单独保留</Text></TouchableOpacity> : null}
            </View>)}
            {data.artists.length > 10 ? <TouchableOpacity onPress={() => setShowArtists(!showArtists)} style={{ paddingVertical: 10 }}><Text style={{ color: colors.accent }}>{showArtists ? '收起' : '展开全部艺人'}</Text></TouchableOpacity> : null}
          </View>
        </View> : null}
      </ReadingContainer>
    </ScrollView>
    <StatsRangePicker visible={pickerVisible} mode={pickerMode} period={period} initialCustomStartDate={period.startDate} initialCustomEndDate={period.endDate} onClose={() => setPickerVisible(false)} onSelect={(range) => { setPeriod(range); setPickerVisible(false); }} />
  </>;
}
