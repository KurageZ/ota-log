import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Text, TouchableOpacity, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useDB } from '../context/DBContext';
import { useAppTheme } from '../theme/appTheme';
import { ReadingContainer } from '../components/adaptive/AppContainers';
import { OshiAvatar } from '../components/Oshi';
import { AppIcon } from '../components/AppIcon';
import { NativeAddToolbar } from '../components/native-add-toolbar';
import { showOperationFailedAlert } from '../utils/failureAlert';
import type { ArtistCollection, CollectionArtist } from '../repositories/ArtistCollectionRepository';

type CollectionRow = ArtistCollection & { manualIds: string[]; sourceNames: string[]; artists: CollectionArtist[] };

export function ArtistCollectionsScreen({ artistId, embedded = false }: { artistId?: string; embedded?: boolean }) {
  const db = useDB();
  const { colors } = useAppTheme();
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const [artistName, setArtistName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    (async () => {
      const [rows, artist] = await Promise.all([
        db.artistCollections.list(), artistId ? db.artists.findById(artistId) : null,
      ]);
      if (artistId && !artist) throw new Error('艺人已不存在');
      const entries = await Promise.all(rows.map(async (row) => {
        const artists = await db.artistCollections.resolveArtists(row.id);
        return {
          ...row,
          artists,
          manualIds: artists.filter((entry) => entry.manual).map((entry) => entry.id),
          sourceNames: artists.find((entry) => entry.id === artistId)?.sourceNames ?? [],
        };
      }));
      if (active) { setCollections(entries); setArtistName(artist?.name ?? ''); }
    })().catch((err: unknown) => { if (active) setError(String(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, artistId, reload]));

  const create = () => router.push({ pathname: '/artist-collections/new', params: artistId ? { artist_id: artistId } : {} });
  const toggle = async (collection: CollectionRow) => {
    if (!artistId || busy.current) return;
    busy.current = true; setSaving(true);
    try {
      const ids = collection.manualIds.includes(artistId)
        ? collection.manualIds.filter((id) => id !== artistId)
        : [...collection.manualIds, artistId];
      await db.artistCollections.save(collection.id, collection.name, ids);
      setReload((value) => value + 1);
    } catch (err) { showOperationFailedAlert('修改标签失败', '请重试。', err); }
    finally { busy.current = false; setSaving(false); }
  };

  return <>
    {!embedded ? <Stack.Screen options={{
      title: artistName ? `${artistName}的标签` : '艺人标签',
      headerRight: Platform.OS === 'ios' ? undefined : () => <TouchableOpacity accessibilityRole="button" accessibilityLabel="新建标签" onPress={create} style={{ padding: 10 }}><AppIcon name="add" size={24} color={colors.accent} /></TouchableOpacity>,
    }} /> : null}
    {!embedded && Platform.OS === 'ios' ? <NativeAddToolbar accessibilityLabel="新建标签" onPress={create} /> : null}
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: colors.screen }}
      contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}
      data={loading || error ? [] : collections}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={<ReadingContainer>{loading ? <ActivityIndicator color={colors.accent} /> : error ? <>
        <Text selectable style={{ color: colors.danger }}>{error}</Text>
        <TouchableOpacity onPress={() => setReload((value) => value + 1)} style={{ paddingVertical: 14 }}><Text style={{ color: colors.accent }}>重试</Text></TouchableOpacity>
      </> : <View style={{ gap: 12, paddingVertical: 24 }}>
        <Text style={{ color: colors.text }}>还没有艺人标签</Text>
        <TouchableOpacity onPress={create} style={{ paddingVertical: 12 }}><Text style={{ color: colors.accent }}>创建标签</Text></TouchableOpacity>
      </View>}</ReadingContainer>}
      renderItem={({ item }) => <ReadingContainer>
        <View style={{ flexDirection: 'row', alignItems: 'stretch', marginBottom: 12, backgroundColor: colors.card, borderRadius: 16, overflow: 'hidden' }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`查看标签${item.name}，收录 ${item.artists.length} 位艺人`}
            activeOpacity={0.65}
            onPress={() => router.push(`/artist-collections/${item.id}`)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}
          >
            <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 60, height: 60, borderRadius: 14, backgroundColor: colors.accentSofter, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', alignContent: 'center', gap: 4 }}>
              {item.artists.length ? item.artists.slice(0, 4).map((artist) => <OshiAvatar
                key={artist.id}
                source={artist.avatar_uri ? { uri: artist.avatar_uri } : null}
                name={artist.name}
                size={item.artists.length === 1 ? 44 : 24}
                isOshi={false}
              />) : <AppIcon name="artists" size={28} color={colors.accent} />}
            </View>
            <View style={{ flex: 1, gap: 5 }}>
              <Text numberOfLines={2} style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>{item.name}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{item.artists.length ? `收录 ${item.artists.length} 位艺人` : '尚未收录艺人'}</Text>
              {artistId ? <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{[
                item.manualIds.includes(artistId) ? '手动收录' : '',
                item.sourceNames.length ? `随 ${item.sourceNames.join('、')} 包含` : '',
              ].filter(Boolean).join(' · ') || '尚未加入'}</Text> : null}
            </View>
            {!artistId ? <AppIcon name="chevron" variant="forward" size={18} color={colors.textMuted} /> : null}
          </TouchableOpacity>
          {artistId ? <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={() => toggle(item)} style={{ justifyContent: 'center', paddingHorizontal: 14, maxWidth: 112 }}>
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '500' }}>{item.manualIds.includes(artistId) ? '移出手动收录' : item.sourceNames.length ? '单独保留' : '加入'}</Text>
          </TouchableOpacity> : null}
        </View>
      </ReadingContainer>}
    />
  </>;
}
