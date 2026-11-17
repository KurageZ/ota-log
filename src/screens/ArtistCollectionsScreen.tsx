import { AppSwitch } from '../components/AppSwitch';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Text, TouchableOpacity, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useDB } from '../context/DBContext';
import { useAppTheme } from '../theme/appTheme';
import { getAdaptiveContentWidth, ReadingContainer } from '../components/adaptive/AppContainers';
import { TagCard } from '../components/TagCard';
import { AppIcon } from '../components/AppIcon';
import { useWindowMode } from '../utils/windowMode';
import { SearchCreateField } from '../components/SearchCreateField';
import { BottomSheetAction, BottomSheetDialog } from '../components/BottomSheetDialog';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { NativeAddToolbar } from '../components/native-add-toolbar';
import { showOperationFailedAlert } from '../utils/failureAlert';
import type { ArtistCollection, CollectionArtist } from '../repositories/ArtistCollectionRepository';

type CollectionRow = ArtistCollection & { manualIds: string[]; sourceNames: string[]; artists: CollectionArtist[] };

export function ArtistCollectionsScreen({ artistId }: { artistId?: string }) {
  const db = useDB();
  const { colors } = useAppTheme();
  const window = useWindowMode();
  const width = getAdaptiveContentWidth(window.width, window.mode, 'reading');
  const columns = Math.max(2, Math.floor((width + 12) / 160));
  const cardWidth = (width - (columns - 1) * 12) / columns;
  const [query, setQuery] = useState('');
  const [searchReset, setSearchReset] = useState(0);
  const [name, setName] = useState('');
  const [initialName, setInitialName] = useState('');
  const [autoIncludeMembers, setAutoIncludeMembers] = useState(true);
  const [creating, setCreating] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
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

  const create = () => {
    const prefill = query.trim();
    setName(prefill); setInitialName(prefill); setAutoIncludeMembers(true);
    setSaveError(null);
    setCreating(true);
  };
  const saveName = async (value = name) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      await db.artistCollections.save(null, value, artistId ? [artistId] : [], autoIncludeMembers);
      setCreating(false);
      setQuery('');
      setSearchReset((value) => value + 1);
      setReload((current) => current + 1);
    } catch (err) {
      setSaveError(String(err));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  const visibleCollections = collections.filter((collection) => collection.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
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
    <Stack.Screen options={{
      title: artistName ? `${artistName}的标签` : '艺人标签',
      headerRight: Platform.OS === 'ios' ? undefined : () => <TouchableOpacity accessibilityRole="button" accessibilityLabel="新建标签" disabled={saving} onPress={create} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><AppIcon name="add" size={24} color={colors.accent} /></TouchableOpacity>,
    }} />
    {Platform.OS === 'ios' && !saving ? <NativeAddToolbar accessibilityLabel="新建标签" onPress={create} /> : null}
    <FlatList
      key={columns}
      numColumns={columns}
      columnWrapperStyle={{ width, alignSelf: 'center', gap: 12 }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.screen }}
      contentContainerStyle={{ paddingTop: 20, paddingBottom: 48 }}
      data={loading || error ? [] : visibleCollections}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={<ReadingContainer style={{ marginBottom: 16, gap: 12 }}>
        {!loading && !error ? <SearchCreateField key={searchReset} preserveComposition searchValue={query} onSearchChange={setQuery}
          placeholder="搜索标签" entityLabel="标签" createIcon="add" disabled={saving} creating={saving}
          onCreate={query.trim() && !collections.some((item) => item.name.toLocaleLowerCase() === query.trim().toLocaleLowerCase())
            ? () => void saveName(query) : undefined} /> : null}
        {saveError && !creating ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{saveError}</Text> : null}
      </ReadingContainer>}
      ListEmptyComponent={query.trim() && !loading && !error ? undefined : <ReadingContainer>
        {loading ? <ActivityIndicator color={colors.accent} /> : error ? <View style={{ gap: 12 }}>
          <Text selectable accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>
          <BottomSheetAction label="重试" variant="secondary" onPress={() => setReload((value) => value + 1)} />
        </View> : <Text style={{ color: colors.textSecondary }}>点击右上角 +，创建第一个艺人标签</Text>}
      </ReadingContainer>}
      renderItem={({ item }) => <View style={{ width: cardWidth, marginBottom: 18, gap: 6 }}>
        <TagCard kind="artist" name={item.name} count={item.artists.length} artists={item.artists}
          width={cardWidth} disabled={saving} onPress={() => router.push(`/artist-collections/${item.id}`)} />
        {artistId ? <>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{[
            item.manualIds.includes(artistId) ? '手动收录' : '',
            item.sourceNames.length ? `随 ${item.sourceNames.join('、')} 包含` : '',
          ].filter(Boolean).join(' · ') || '尚未加入'}</Text>
          <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={() => toggle(item)}
            style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: colors.accentSoft }}>
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>
              {item.manualIds.includes(artistId) ? '移出手动收录' : item.sourceNames.length ? '单独保留' : '加入'}
            </Text>
          </TouchableOpacity>
        </> : null}
      </View>}
    />
    <BottomSheetDialog visible={creating} title="新建标签" dismissible={!saving} onClose={() => setCreating(false)}
      footer={<BottomSheetAction label="创建标签" loading={saving} disabled={!name.trim()} onPress={() => void saveName()} />}>
      {creating ? <View style={{ gap: 16 }}>
        <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>标签名称 *</Text>
        <BottomSheetTextInput accessibilityLabel="标签名称" autoFocus={creating} placeholder="输入标签名称"
          placeholderTextColor={colors.placeholder} defaultValue={initialName} onChangeText={setName} editable={!saving}
          style={{ minHeight: 44, padding: 12, borderRadius: 12, backgroundColor: colors.input, color: colors.text }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, color: colors.text }}>自动包含所属艺人</Text>
          <AppSwitch accessibilityLabel="自动包含所属艺人" value={autoIncludeMembers} onValueChange={setAutoIncludeMembers} disabled={saving} />
        </View>
        {saveError ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{saveError}</Text> : null}
      </View> : null}
    </BottomSheetDialog>
  </>;
}
