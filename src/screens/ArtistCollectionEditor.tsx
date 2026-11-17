import { AppSwitch } from '../components/AppSwitch';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useDB } from '../context/DBContext';
import { useAppTheme } from '../theme/appTheme';
import { ReadingContainer } from '../components/adaptive/AppContainers';
import { ArtistSearchPicker } from '../components/ArtistSearchPicker';
import { NativeTextToolbar } from '../components/native-text-toolbar';
import type { Artist } from '../types/models';
import { showOperationFailedAlert } from '../utils/failureAlert';

export default function ArtistCollectionEditor({ id, initialArtistId }: { id?: string; initialArtistId?: string }) {
  const db = useDB();
  const { colors, isDark } = useAppTheme();
  const [name, setName] = useState('');
  const [initialName, setInitialName] = useState('');
  const [autoIncludeMembers, setAutoIncludeMembers] = useState(true);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [oshiId, setOshiId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    (async () => {
      const [all, config, collection, resolved] = await Promise.all([
        db.artists.findAll(), db.userConfig.getConfig(),
        id ? db.artistCollections.get(id) : null,
        id ? db.artistCollections.resolveArtists(id) : [],
      ]);
      if (id && !collection) throw new Error('标签已不存在');
      if (!active) return;
      setArtists(all); setOshiId(config.oshi_artist_id);
      const currentName = collection?.name ?? '';
      setName(currentName); setInitialName(currentName);
      setAutoIncludeMembers(collection ? Boolean(collection.auto_include_members) : true);
      setSelectedIds(id ? resolved.filter((artist) => artist.manual).map((artist) => artist.id) : all.filter((artist) => artist.id === initialArtistId).map((artist) => artist.id));
    })().catch((err: unknown) => { if (active) setError(String(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, id, initialArtistId, reload]);

  const save = async () => {
    if (busy.current) return;
    if (name.trim().length > 40) {
      showOperationFailedAlert('标签名称过长', '请将名称缩短至 40 个字符以内。');
      return;
    }
    busy.current = true; setSaving(true);
    try {
      const savedId = await db.artistCollections.save(id ?? null, name, selectedIds, autoIncludeMembers);
      if (id || Platform.OS === 'android') router.back();
      else router.replace(`/artist-collections/${savedId}`);
    } catch (err) {
      busy.current = false; setSaving(false);
      showOperationFailedAlert('保存标签失败', '请检查名称并重试。', err);
    }
  };
  const remove = () => Alert.alert('删除标签？', '艺人、活动和拍立得记录都会保留。', [
    { text: '取消', style: 'cancel' },
    { text: '删除', style: 'destructive', onPress: async () => {
      if (!id || busy.current) return;
      busy.current = true; setSaving(true);
      try { await db.artistCollections.delete(id); router.dismissTo('/tag-management'); }
      catch (err) { showOperationFailedAlert('删除标签失败', '请重试。', err); }
      finally { busy.current = false; setSaving(false); }
    } },
  ]);
  return <>
    <Stack.Screen options={{ title: id ? '编辑标签' : '新建标签', headerRight: Platform.OS === 'ios' ? undefined : () => <TouchableOpacity accessibilityRole="button" disabled={loading || !!error || saving || !name.trim()} onPress={save} style={{ padding: 10 }}><Text style={{ color: loading || error || saving || !name.trim() ? colors.textMuted : colors.accent, fontWeight: '700' }}>{saving ? '保存中…' : '保存'}</Text></TouchableOpacity> }} />
    <NativeTextToolbar right={{ label: saving ? '保存中…' : '保存', onPress: save, disabled: loading || !!error || saving || !name.trim(), variant: 'done' }} />
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ flex: 1, backgroundColor: colors.screen }} contentContainerStyle={{ paddingVertical: 20, paddingBottom: 48 }}>
      <ReadingContainer style={{ gap: 20 }}>
        {loading ? <ActivityIndicator color={colors.accent} /> : error ? <><Text selectable style={{ color: colors.danger }}>{error}</Text><TouchableOpacity onPress={() => setReload((value) => value + 1)}><Text style={{ color: colors.accent }}>重试</Text></TouchableOpacity></> : <>
          <View style={{ gap: 8 }}><Text style={{ color: colors.text, fontWeight: '600' }}>标签名称</Text><TextInput accessibilityLabel="标签名称" defaultValue={initialName} onChangeText={setName} editable={!saving} placeholder="例如：事务所 A、喜欢的主唱" placeholderTextColor={colors.textMuted} style={{ color: colors.text, backgroundColor: colors.input, borderColor: colors.inputBorder, borderWidth: 1, borderRadius: 12, padding: 14 }} /></View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ flex: 1, color: colors.text }}>自动包含所属艺人</Text>
            <AppSwitch accessibilityLabel="自动包含所属艺人" value={autoIncludeMembers} onValueChange={setAutoIncludeMembers} disabled={saving} />
          </View>
          <View pointerEvents={saving ? 'none' : 'auto'}><ArtistSearchPicker artists={artists} lookup={artists} selectedIds={selectedIds} oshiArtistId={oshiId} isDark={isDark} searchValue={search} onSearchChange={setSearch} selectedLabel="手动收录" onSelectArtist={(artist) => setSelectedIds((ids) => [...new Set([...ids, artist.id])])} onRemoveArtist={(artist) => setSelectedIds((ids) => ids.filter((value) => value !== artist.id))} /></View>
          {id ? <TouchableOpacity disabled={saving} onPress={remove} style={{ paddingVertical: 16 }}><Text style={{ color: colors.danger, textAlign: 'center' }}>删除标签</Text></TouchableOpacity> : null}
        </>}
      </ReadingContainer>
    </ScrollView>
  </>;
}
