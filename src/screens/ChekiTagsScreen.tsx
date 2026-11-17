import { useImageViewerTransition } from '../utils/useImageViewerTransition';
import { ChekiSelectionFrame } from '../components/ChekiSelectionFrame';
import { hapticToggle } from '../utils/haptics';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, FlatList, Image, Platform, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDB } from '../context/DBContext';
import { useAppTheme } from '../theme/appTheme';
import { getAdaptiveContentWidth, ReadingContainer } from '../components/adaptive/AppContainers';
import { useWindowMode } from '../utils/windowMode';
import { ChekiGridThumbnail, CHEKI_GRID_GAP, CHEKI_SQUARE_GRID_GAP, CHEKI_SQUARE_CARD_RADIUS, useChekiAlbumGridLayout } from '../components/ChekiAlbumThumbnail';
import { TagCard } from '../components/TagCard';
import { AppIcon } from '../components/AppIcon';
import { NativeTextToolbar } from '../components/native-text-toolbar';
import { NativeAddToolbar } from '../components/native-add-toolbar';
import { ChekiTagPicker } from '../components/ChekiTagPicker';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { BottomSheetAction, BottomSheetDialog } from '../components/BottomSheetDialog';
import { SearchCreateField } from '../components/SearchCreateField';
import { MenuCard, MenuItem, SettingsChoiceCard } from '../components/SettingsMenu';
import { ChekiViewerModal } from '../components/ChekiViewerModal';
import type { ChekiViewerItem } from '../types/chekiViewer';
import type { ChekiTag, ChekiTagEntry } from '../repositories/ChekiTagRepository';
import type { ChekiRecordWithItems } from '../repositories/ChekiRecordRepository';

export function ChekiTagsScreen({ mode }: { mode: 'list' | 'detail' | 'batch' }) {
  const { id, recordMode, itemIds } = useLocalSearchParams<{ id: string; recordMode?: string; itemIds?: string }>();
  const db = useDB();
  const imageTransition = useImageViewerTransition();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const window = useWindowMode();
  const { height } = useWindowDimensions();
  const albumWidth = getAdaptiveContentWidth(window.width, window.mode, 'reading');
  const tagColumns = Math.max(2, Math.floor((albumWidth + 12) / 160));
  const tagCardWidth = (albumWidth - (tagColumns - 1) * 12) / tagColumns;
  const [tags, setTags] = useState<ChekiTag[]>([]);
  const [entries, setEntries] = useState<ChekiTagEntry[]>([]);
  const [records, setRecords] = useState<ChekiRecordWithItems[]>([]);
  const [artistNames, setArtistNames] = useState<Record<string, string>>({});
  const [oshiArtistId, setOshiArtistId] = useState<string | null>(null);
  const [artistAvatars, setArtistAvatars] = useState<Record<string, string | null>>({});
  const [eventNames, setEventNames] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>(itemIds ? JSON.parse(itemIds) : []);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [action, setAction] = useState<'add' | 'remove'>('add');
  const [name, setName] = useState('');
  const [initialName, setInitialName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ChekiViewerItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [actionsVisible, setActionsVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [searchReset, setSearchReset] = useState(0);
  const isPickingItems = (mode === 'detail' && (adding || selecting)) || (mode === 'batch' && recordMode !== '1');
  const grid = useChekiAlbumGridLayout({ density: isPickingItems ? 'medium' : 'large', availableWidth: albumWidth, availableHeight: height, displayMode: isPickingItems ? 'original' : 'portrait' });
  const columns = mode === 'list' ? tagColumns : mode === 'detail' || isPickingItems ? grid.columns : 1;
  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      const [nextTags, nextEntries, nextRecords, artists, events, config] = await Promise.all([
        db.chekiTags.list(), db.chekiTags.entries(), db.chekiRecords.findRecords(), db.artists.findAll(), db.events.findAll(), db.userConfig.getConfig(),
      ]);
      if (mode === 'detail' && !nextTags.some((tag) => tag.id === id)) throw new Error('标签已不存在');
      setTags(nextTags); setEntries(nextEntries); setRecords(nextRecords);
      setOshiArtistId(config.oshi_artist_id);
      setArtistAvatars(Object.fromEntries(artists.map((artist) => [artist.id, artist.avatar_uri])));
      setArtistNames(Object.fromEntries(artists.map((artist) => [artist.id, artist.name])));
      setEventNames(Object.fromEntries(events.map((event) => [event.id, event.title])));
      setName(mode === 'detail' ? nextTags.find((tag) => tag.id === id)!.name : '');
    } catch (err) { setLoadError(String(err)); }
    finally { setLoading(false); }
  }, [db, id, mode]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useFocusEffect(useCallback(() => {
    if (!adding && !selecting) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) { setAdding(false); setSelecting(false); setSelected([]); }
      return true;
    });
    return () => subscription.remove();
  }, [adding, selecting, busy]));
  const items = records.flatMap((record) => record.items.map((item) => ({ ...item, record })));
  const members = new Set(entries.filter((entry) => entry.tag_id === id).map((entry) => entry.item_id));
  const rows = mode === 'list' ? tags.filter((tag) => tag.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map((tag) => {
    const ids = new Set(entries.filter((entry) => entry.tag_id === tag.id).map((entry) => entry.item_id));
    const previews = items.filter((item) => ids.has(item.id) && item.images.length).slice(0, 3).map((item) => item.images[0].photo_uri);
    return { id: tag.id, title: tag.name, subtitle: `收录 ${ids.size} 张`, previews, ids: [...ids], item: null };
  }) : mode === 'batch' && recordMode === '1' ? records.map((record) => ({
    id: record.id, title: artistNames[record.artist_id ?? ''] ?? '未关联艺人', subtitle: `${record.date ?? '日期未填写'} · ${record.quantity} 张`,
    previews: record.items.flatMap((item) => item.images.length ? [item.images[0].photo_uri] : []).slice(0, 4), ids: record.items.map((item) => item.id), item: null,
  })) : items.filter((item) => ((mode !== 'batch' && !adding) || item.images.length > 0) && (mode !== 'detail' || (adding ? !members.has(item.id) : members.has(item.id)))).map((item) => ({
    id: item.id, title: artistNames[item.record.artist_id ?? ''] ?? '未关联艺人', subtitle: `${item.record.date ?? '日期未填写'} · ${item.images.length ? '有图片' : '无图片'}`,
    previews: item.images.slice(0, 1).map((image) => image.photo_uri), ids: [item.id], item,
  }));
  const run = async (operation: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await operation(); setSelected([]); await load(); }
    catch (err) { setError(String(err)); }
    finally { setBusy(false); }
  };
  const select = (ids: string[]) => setSelected((current) => ids.every((key) => current.includes(key)) ? current.filter((key) => !ids.includes(key)) : [...new Set([...current, ...ids])]);
  const startAdding = () => {
    setActionsVisible(false);
    setSelected([]);
    setAdding(true);
  };
  const removing = mode === 'batch' && action === 'remove';
  const selectedItems = new Set(selected);
  const removableIds = new Set(removing ? entries.filter((entry) => selectedItems.has(entry.item_id)).map((entry) => entry.tag_id) : []);
  const batchTagIds = removing ? tagIds.filter((tagId) => removableIds.has(tagId)) : tagIds;
  const openNameEditor = (prefill: string) => {
    setName(prefill); setInitialName(prefill); setError(null); setEditing(true);
  };
  const saveName = (value: string) => void run(async () => {
    await db.chekiTags.save(mode === 'detail' ? id : null, value);
    setEditing(false);
    setQuery('');
    setSearchReset((current) => current + 1);
  });
  const removeTag = () => Alert.alert('删除标签？', '拍立得、记录和图片都会保留。', [
    { text: '取消', style: 'cancel' }, { text: '删除', style: 'destructive', onPress: () => {
      setBusy(true); setError(null);
      void db.chekiTags.delete(id).then(() => { setEditing(false); router.back(); }, (err) => { setError(String(err)); setBusy(false); });
    } },
  ]);
  const open = (row: typeof rows[number]) => {
    if (mode === 'list') { router.push(`/cheki-tags/${row.id}`); return; }
    if (mode === 'batch' || adding || selecting) { select(row.ids); return; }
    const item = row.item!;
    if (!item.images.length) { router.push(`/cheki/records/${item.record_id}`); return; }
    const photo = viewerItems.find((photo) => photo.id === row.id)!;
    imageTransition.open(photo, () => setViewer(photo));
  };
  const viewerItems: ChekiViewerItem[] = rows.flatMap((row) => {
    const item = row.item;
    if (!item?.images.length) return [];
    const front = item.images.find((image) => image.side === 'front')?.photo_uri ?? null;
    const back = item.images.find((image) => image.side === 'back')?.photo_uri ?? null;
    return [{ id: item.id, itemId: item.id, recordId: item.record_id, photoUri: front ?? back!, frontPhotoUri: front, backPhotoUri: back, side: front ? 'front' : 'back',
      date: item.record.date, price: item.unit_price, notes: item.notes, spec: item.spec, isFavorite: item.is_favorite === 1,
      artistAvatarUri: artistAvatars[item.record.artist_id ?? ''] ?? null, artistId: item.record.artist_id, artistName: row.title, eventId: item.record.event_id, eventTitle: eventNames[item.record.event_id ?? ''] ?? null }];
  });
  const detailHeaderAction = adding || selecting ? {
    label: '取消', accessibilityLabel: '取消选择', disabled: busy,
    onPress: () => { setAdding(false); setSelecting(false); setSelected([]); },
  } : {
    label: '更多', accessibilityLabel: '标签操作', icon: 'more' as const,
    disabled: busy || loading || Boolean(loadError),
    onPress: () => setActionsVisible(true),
  };
  return <>
    <Stack.Screen options={{
      title: mode === 'list' ? '拍立得标签' : mode === 'batch' ? '批量标签' : tags.find((tag) => tag.id === id)?.name ?? '标签详情',
      headerRight: mode === 'detail' && Platform.OS !== 'ios' ? () => (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={detailHeaderAction.accessibilityLabel}
          disabled={detailHeaderAction.disabled} onPress={detailHeaderAction.onPress}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: detailHeaderAction.disabled ? 0.5 : 1 }}>
          {detailHeaderAction.icon ? <AppIcon name={detailHeaderAction.icon} size={24} color={colors.accent} /> : <Text style={{ color: colors.accent, fontSize: 16, fontWeight: '700' }}>{detailHeaderAction.label}</Text>}
        </TouchableOpacity>
      ) : mode === 'list' && Platform.OS !== 'ios' ? () => (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="新建标签" disabled={busy}
          onPress={() => openNameEditor(query.trim())} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}>
          <AppIcon name="add" size={24} color={colors.accent} />
        </TouchableOpacity>
      ) : undefined,
    }} />
    {mode === 'list' && Platform.OS === 'ios' && !busy ? <NativeAddToolbar accessibilityLabel="新建标签" onPress={() => openNameEditor(query.trim())} /> : null}
    {mode === 'detail' ? <NativeTextToolbar right={detailHeaderAction} /> : null}
    <FlatList<(typeof rows)[number]> key={columns} numColumns={columns}
      columnWrapperStyle={columns > 1 ? { width: albumWidth, alignSelf: 'center', gap: mode === 'list' ? 12 : isPickingItems ? CHEKI_SQUARE_GRID_GAP : CHEKI_GRID_GAP } : undefined}
      contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: colors.screen }}
      contentContainerStyle={{ paddingVertical: 20, paddingBottom: 48 }} data={loading || loadError ? [] : rows} keyExtractor={(row) => row.id}
      ListHeaderComponent={<ReadingContainer style={{ gap: 12, marginBottom: 16 }}>
        {busy ? <ActivityIndicator color={colors.accent} /> : null}
        {error ? <Text selectable accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
        {loadError ? <><Text selectable accessibilityRole="alert" style={{ color: colors.danger }}>{loadError}</Text><BottomSheetAction label="重试" variant="secondary" disabled={busy} onPress={() => void load()} /></> : null}
        {!loading && !loadError && mode === 'list' ? (
          <SearchCreateField key={searchReset} preserveComposition searchValue={query} onSearchChange={setQuery} placeholder="搜索标签" entityLabel="标签" createIcon="add"
            disabled={busy} creating={busy} onCreate={query.trim() && !tags.some((tag) => tag.name.toLocaleLowerCase() === query.trim().toLocaleLowerCase()) ? () => saveName(query) : undefined} />
        ) : null}
        {!loading && !loadError && mode === 'detail' ? <>
          <Text style={{ color: colors.textSecondary }}>{adding ? '选择要添加的拍立得' : `收录 ${members.size} 张`}</Text>

        </> : null}
        {!loading && !loadError && mode === 'batch' ? <>
          <ChekiTagPicker key={action} tags={removing ? tags.filter((tag) => removableIds.has(tag.id)) : tags} selectedIds={batchTagIds} onChange={setTagIds} onCreated={removing ? undefined : (tag) => setTags((current) => [...current, tag])} disabled={busy} />
          <SettingsChoiceCard options={['add', 'remove'] as const} value={action} pending={busy ? action : null}
            labelOf={(value) => value === 'add' ? '添加标签' : '移除标签'} onSelect={setAction} />
        </> : null}
        {!loading && !loadError && (mode === 'batch' || adding || selecting) ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: colors.textSecondary }}>已选择 {selected.length} 张</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="全选当前列表" disabled={busy || !rows.length}
            onPress={() => select(rows.flatMap((row) => row.ids))} style={{ minHeight: 44, justifyContent: 'center', opacity: busy || !rows.length ? 0.5 : 1 }}>
            <Text style={{ color: colors.accent }}>{rows.length > 0 && rows.every((row) => row.ids.every((key) => selected.includes(key))) ? '取消全选' : '全选当前列表'}</Text>
          </TouchableOpacity>
        </View> : null}
      </ReadingContainer>}
      ListEmptyComponent={loadError || (!loading && mode === 'list' && Boolean(query.trim())) ? undefined : (
        <ReadingContainer style={{ gap: 12 }}>
          {loading ? <ActivityIndicator color={colors.accent} /> : <>
            <Text style={{ color: colors.textSecondary }}>
              {mode === 'list' ? '点击右上角 +，创建第一个拍立得标签' : adding ? '没有可添加的拍立得'
                : mode === 'detail' ? '这个标签还没有收录拍立得' : '暂无拍立得'}
            </Text>
            {mode === 'detail' && !adding && !selecting ? (
              <BottomSheetAction label="添加拍立得" disabled={busy} onPress={startAdding} />
            ) : null}
          </>}
        </ReadingContainer>
      )}
      renderItem={({ item: row }) => mode === 'list' ? (
        <View style={{ marginBottom: 18 }}>
          <TagCard kind="cheki" name={row.title} count={row.ids.length}
            previews={row.previews} width={tagCardWidth} disabled={busy} onPress={() => open(row)} />
        </View>
      ) : mode === 'detail' || isPickingItems ? (
        <TouchableOpacity
          accessibilityRole={isPickingItems ? 'checkbox' : 'button'}
          accessibilityLabel={`${row.title}，${row.subtitle}`}
          accessibilityState={{ checked: isPickingItems ? selected.includes(row.id) : undefined, disabled: busy }}
          disabled={busy}
          onPress={() => open(row)}
          onLongPress={() => {
            if (isPickingItems) return;
            hapticToggle(true); setSelecting(true); select(row.ids);
          }}
          activeOpacity={0.7}
          style={{ width: grid.itemWidth, marginBottom: isPickingItems ? CHEKI_SQUARE_GRID_GAP : 14, gap: 4, opacity: busy ? 0.5 : 1 }}
        >
          <ChekiSelectionFrame selected={isPickingItems && selected.includes(row.id)} radius={isPickingItems ? CHEKI_SQUARE_CARD_RADIUS : undefined}>
            {row.previews.length ? (
              <ChekiGridThumbnail uri={row.previews[0]} transitionRef={imageTransition.sourceRef(row.id, row.previews[0])} width={grid.itemWidth} height={grid.itemHeight} colors={colors} variant={isPickingItems ? 'original' : 'portrait'} spec={row.item!.spec} />
            ) : (
              <View style={{ width: grid.itemWidth, height: grid.itemHeight, borderRadius: isPickingItems ? CHEKI_SQUARE_CARD_RADIUS : 10, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center', gap: isPickingItems ? 2 : 8 }}>
                <AppIcon name="camera" size={isPickingItems ? 20 : 28} color={colors.textMuted} />
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>未添加图片</Text>
                {isPickingItems ? <>
                  <Text numberOfLines={1} style={{ maxWidth: '100%', color: colors.text, fontSize: 11 }}>{row.title}</Text>
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 10 }}>{row.item!.record.date ?? '日期未填写'}</Text>
                </> : null}
              </View>
            )}
          </ChekiSelectionFrame>
          {!isPickingItems ? <>
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>{row.title}</Text>
            <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 11 }}>{row.item!.record.date ?? '日期未填写'}</Text>
          </> : null}
        </TouchableOpacity>
      ) : <ReadingContainer><TouchableOpacity accessibilityRole={mode === 'batch' || adding || selecting ? 'checkbox' : 'button'}
        accessibilityState={{ checked: mode === 'batch' || adding || selecting ? row.ids.length > 0 && row.ids.every((key) => selected.includes(key)) : undefined, disabled: busy }} disabled={busy}
        onPress={() => open(row)}
        activeOpacity={0.7} style={{ opacity: busy ? 0.5 : 1, padding: 14, backgroundColor: colors.card, borderRadius: 14, marginBottom: 10, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {row.previews.length ? row.previews.map((uri, index) => <Image key={index} source={{ uri }} resizeMode="contain" style={{ width: 54, height: 86, backgroundColor: colors.cardAlt, borderRadius: 6 }} />) : <AppIcon name="camera" size={32} color={colors.textMuted} />}
        </View>
        <Text style={{ color: colors.text, fontWeight: '600' }}>{row.title}</Text>
        <Text style={{ color: colors.textSecondary }}>{row.subtitle}</Text>
        {mode === 'batch' || adding || selecting ? <AppIcon name="checkbox" variant={row.ids.every((key) => selected.includes(key)) ? 'selected' : 'unselected'} size={22} color={colors.accent} /> : <AppIcon name="disclosure" variant="forward" size={18} color={colors.chevron} />}

      </TouchableOpacity></ReadingContainer>} />
    {!loading && !loadError && (mode === 'batch' || adding || selecting) ? <ReadingContainer style={{ paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: colors.screen }}>
      <BottomSheetAction label={mode === 'batch' ? `保存（${selected.length} 张）` : adding ? `添加所选 ${selected.length} 张` : `移出所选 ${selected.length} 张`}
        loading={busy} disabled={!selected.length || (mode === 'batch' && !batchTagIds.length)}
        onPress={() => void run(async () => {
          await db.chekiTags.changeItems(selected, mode === 'batch' ? batchTagIds : [id], mode === 'batch' ? action : adding ? 'add' : 'remove');
          if (mode === 'detail') { setAdding(false); setSelecting(false); }
        })} />
    </ReadingContainer> : null}
    <BottomSheetDialog visible={actionsVisible} title="标签操作" onClose={() => setActionsVisible(false)}>
      <MenuCard>
        <MenuItem icon="add" label="添加拍立得" accessibilityLabel="添加拍立得" disabled={busy} onPress={startAdding} />
        <MenuItem icon="checkbox" label="多选移出" accessibilityLabel="多选移出" disabled={busy || !members.size} onPress={() => { setActionsVisible(false); setSelecting(true); }} />
        <MenuItem icon="edit" label="编辑标签" accessibilityLabel="编辑标签" disabled={busy} onPress={() => { setActionsVisible(false); openNameEditor(tags.find((tag) => tag.id === id)!.name); }} />
        <MenuItem icon="trash" label="删除标签" accessibilityLabel="删除标签" tint={colors.danger} disabled={busy} isLast onPress={() => { setActionsVisible(false); removeTag(); }} />
      </MenuCard>
    </BottomSheetDialog>
    <BottomSheetDialog visible={editing} title={mode === 'list' ? '新建标签' : '编辑标签'} dismissible={!busy} onClose={() => setEditing(false)}
      footer={<BottomSheetAction label={mode === 'list' ? '创建标签' : '保存名称'} disabled={!name.trim()} loading={busy} onPress={() => saveName(name)} />}>
      {editing ? <View style={{ gap: 16 }}>
        <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>标签名称 *</Text>
        <BottomSheetTextInput accessibilityLabel="标签名称" autoFocus={editing} placeholder="输入标签名称" placeholderTextColor={colors.placeholder} defaultValue={initialName} onChangeText={setName} editable={!busy}
          style={{ minHeight: 44, padding: 12, borderRadius: 12, backgroundColor: colors.input, color: colors.text }} />
        {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
      </View> : null}
    </BottomSheetDialog>
    <ChekiViewerModal oshiArtistId={oshiArtistId} initialTransitionOrigin={imageTransition.initialOrigin} getTransitionOrigin={imageTransition.getOrigin} visible={viewer !== null} items={viewerItems} selectedId={viewer?.id ?? null} onClose={() => setViewer(null)}
      onEdit={(item) => router.push(`/cheki/items/${item.id}/edit`)} onToggleFavorite={(item) => void run(async () => { await db.chekiRecords.setItemFavorite(item.id, !item.isFavorite); setViewer({ ...item, isFavorite: !item.isFavorite }); })} />
  </>;
}
