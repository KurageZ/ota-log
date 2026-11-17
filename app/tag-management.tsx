import { AppSwitch } from '../src/components/AppSwitch';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, SectionList, Text, TouchableOpacity, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useDB } from '../src/context/DBContext';
import { getAdaptiveContentWidth, ReadingContainer } from '../src/components/adaptive/AppContainers';
import { BottomSheetAction, BottomSheetDialog } from '../src/components/BottomSheetDialog';
import { MenuCard, MenuItem, SectionLabel } from '../src/components/SettingsMenu';
import { NativeAddToolbar } from '../src/components/native-add-toolbar';
import { SearchCreateField } from '../src/components/SearchCreateField';
import { TagCard } from '../src/components/TagCard';
import { AppIcon } from '../src/components/AppIcon';
import { useAppTheme } from '../src/theme/appTheme';
import { useWindowMode } from '../src/utils/windowMode';
import type { CollectionArtist } from '../src/repositories/ArtistCollectionRepository';

type TagKind = 'artist' | 'cheki';
type Tag = { id: string; name: string; count: number } & (
  { kind: 'artist'; artists: CollectionArtist[] } | { kind: 'cheki'; previews: string[] }
);

export default function TagManagementScreen() {
  const db = useDB();
  const { colors } = useAppTheme();
  const window = useWindowMode();
  const width = getAdaptiveContentWidth(window.width, window.mode, 'reading');
  const columns = Math.max(2, Math.floor((width + 12) / 160));
  const cardWidth = (width - (columns - 1) * 12) / columns;
  const [tags, setTags] = useState<Tag[]>([]);
  const [query, setQuery] = useState('');
  const [searchReset, setSearchReset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [creating, setCreating] = useState<'choose' | TagKind | null>(null);
  const [name, setName] = useState('');
  const [initialName, setInitialName] = useState('');
  const [autoIncludeMembers, setAutoIncludeMembers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const busy = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setLoadError(null);
    (async () => {
      const [collections, chekiTags, entries, records] = await Promise.all([
        db.artistCollections.list(), db.chekiTags.list(), db.chekiTags.entries(), db.chekiRecords.findRecords(),
      ]);
      const artistTags: Tag[] = await Promise.all(collections.map(async (collection) => {
        const artists = await db.artistCollections.resolveArtists(collection.id);
        return { ...collection, kind: 'artist' as const, count: artists.length, artists };
      }));
      const items = records.flatMap((record) => record.items);
      const photoTags: Tag[] = chekiTags.map((tag) => {
        const ids = new Set(entries.filter((entry) => entry.tag_id === tag.id).map((entry) => entry.item_id));
        const previews = items.filter((item) => ids.has(item.id) && item.images.length).slice(0, 3).map((item) => item.images[0].photo_uri);
        return { ...tag, kind: 'cheki', count: ids.size, previews };
      });
      if (active) setTags([...artistTags, ...photoTags]);
    })().catch((err: unknown) => { if (active) setLoadError(String(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, reload]));

  const openCreate = () => { setName(query.trim()); setInitialName(query.trim()); setAutoIncludeMembers(true); setSaveError(null); setCreating('choose'); };
  const save = async () => {
    if (busy.current || (creating !== 'artist' && creating !== 'cheki')) return;
    busy.current = true; setSaving(true); setSaveError(null);
    try {
      if (creating === 'artist') await db.artistCollections.save(null, name, [], autoIncludeMembers);
      else await db.chekiTags.save(null, name);
      setCreating(null);
      setQuery('');
      setSearchReset((value) => value + 1);
      setReload((value) => value + 1);
    } catch (err) { setSaveError(String(err)); }
    finally { busy.current = false; setSaving(false); }
  };
  const sections = (['artist', 'cheki'] as const).map((kind) => {
    const matching = tags.filter((tag) => tag.kind === kind && tag.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    const data: Tag[][] = [];
    for (let index = 0; index < matching.length; index += columns) data.push(matching.slice(index, index + columns));
    return { key: kind, title: kind === 'artist' ? '艺人标签' : '拍立得标签', data };
  });

  return <>
    <Stack.Screen options={{ title: '标签管理', headerRight: Platform.OS === 'ios' ? undefined : () => (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="新建标签" disabled={saving} onPress={openCreate}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <AppIcon name="add" size={24} color={colors.accent} />
      </TouchableOpacity>
    ) }} />
    {Platform.OS === 'ios' && !saving ? <NativeAddToolbar accessibilityLabel="新建标签" onPress={openCreate} /> : null}
    <SectionList sections={loading || loadError ? [] : sections} stickySectionHeadersEnabled={false}
      keyExtractor={(row) => `${row[0].kind}-${row[0].id}`} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.screen }} contentContainerStyle={{ paddingTop: 20, paddingBottom: 48 }}
      ListHeaderComponent={<ReadingContainer style={{ marginBottom: 16, gap: 12 }}>
        <SearchCreateField key={searchReset} preserveComposition searchValue={query} onSearchChange={setQuery} placeholder="搜索标签" disabled={saving} />
        {loading ? <ActivityIndicator color={colors.accent} /> : null}
        {loadError ? <>
          <Text selectable accessibilityRole="alert" style={{ color: colors.danger }}>{loadError}</Text>
          <BottomSheetAction label="重试" variant="secondary" onPress={() => setReload((value) => value + 1)} />
        </> : null}
      </ReadingContainer>}
      renderSectionHeader={({ section }) => <ReadingContainer><SectionLabel label={section.title} /></ReadingContainer>}
      renderSectionFooter={({ section }) => <ReadingContainer style={{ marginBottom: 20 }}>
        {!section.data.length ? <Text style={{ color: colors.textSecondary }}>{query.trim() ? '没有匹配的标签' : `暂无${section.title}`}</Text> : null}
      </ReadingContainer>}
      renderItem={({ item }) => <ReadingContainer style={{ marginBottom: 18 }}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {item.map((tag) => <TagCard key={tag.id} {...tag} width={cardWidth} disabled={saving}
            onPress={() => tag.kind === 'artist' ? router.push(`/artist-collections/${tag.id}`) : router.push(`/cheki-tags/${tag.id}`)} />)}
        </View>
      </ReadingContainer>} />
    <BottomSheetDialog visible={creating !== null}
      title={creating === 'artist' ? '新建艺人标签' : creating === 'cheki' ? '新建拍立得标签' : '新建标签'}
      dismissible={!saving} onClose={() => setCreating(null)}
      footer={creating === 'artist' || creating === 'cheki' ? <BottomSheetAction label="创建标签" loading={saving} disabled={!name.trim()} onPress={() => void save()} /> : undefined}>
      {creating === 'choose' ? <MenuCard>
        <MenuItem icon="artist" label="艺人标签" accessibilityLabel="新建艺人标签" onPress={() => setCreating('artist')} />
        <MenuItem icon="cheki" label="拍立得标签" accessibilityLabel="新建拍立得标签" isLast onPress={() => setCreating('cheki')} />
      </MenuCard> : creating !== null ? <View style={{ gap: 16 }}>
        <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>标签名称 *</Text>
        <BottomSheetTextInput accessibilityLabel="标签名称" autoFocus={creating === 'artist' || creating === 'cheki'}
          // Keep the native IME composition intact; only seed text when this form mounts.
          placeholder="输入标签名称" placeholderTextColor={colors.placeholder} defaultValue={initialName} onChangeText={setName} editable={!saving}
          style={{ minHeight: 44, padding: 12, borderRadius: 12, backgroundColor: colors.input, color: colors.text }} />
        {creating === 'artist' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, color: colors.text }}>自动包含所属艺人</Text>
          <AppSwitch accessibilityLabel="自动包含所属艺人" value={autoIncludeMembers} onValueChange={setAutoIncludeMembers} disabled={saving} />
        </View> : null}
        {saveError ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{saveError}</Text> : null}
      </View> : null}
    </BottomSheetDialog>
  </>;
}
