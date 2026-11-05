import { ChekiTagPicker } from './ChekiTagPicker';
import type { ChekiTag } from '../repositories/ChekiTagRepository';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { BottomSheetAction, BottomSheetDialog } from './BottomSheetDialog';
import { FilterBatchChip } from './FilterBatchChip';
import { CHEKI_SPECS } from '../domain/chekiSpec';
import { planChekiBatchRecordUpdates, type ChekiBatchPatch, type ChekiRecordWithItems } from '../repositories/ChekiRecordRepository';
import type { Artist, Event } from '../types/models';
import { isValidISODate } from '../utils/date';
import { ArtistSearchPicker } from './ArtistSearchPicker';
import { EventSearchPicker } from './EventSearchPicker';
import { useAppTheme } from '../theme/appTheme';

export type { ChekiBatchPatch } from '../repositories/ChekiRecordRepository';

export function ChekiBatchEditSheet({ count, selectedIds, records, artists, events, tags, itemTagIds, onTagCreated, busy, error, onClose, onSave }: {
  count: number;
  selectedIds: string[];
  records: ChekiRecordWithItems[];
  artists: Artist[];
  events: Event[];
  tags: ChekiTag[];
  itemTagIds: ReadonlyMap<string, string[]>;
  onTagCreated: (tag: ChekiTag) => void;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (patch: ChekiBatchPatch) => void;
}) {
  const { colors, isDark } = useAppTheme();
  const [patch, setPatch] = useState<ChekiBatchPatch>({});
  const [price, setPrice] = useState('');
  const [creatingTag, setCreatingTag] = useState(false);
  const [artistSearch, setArtistSearch] = useState('');
  const [eventSearch, setEventSearch] = useState('');
  const [editingArtist, setEditingArtist] = useState(false);
  const [editingEvent, setEditingEvent] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  const [date, setDate] = useState('');
  const dateValid = !editingDate || date === '' || isValidISODate(date);
  const splitCount = planChekiBatchRecordUpdates(records, selectedIds, patch.record).filter((entry) => entry.split).length;
  const hasChanges = Object.keys(patch).some((key) => key !== 'record' && key !== 'tags') || Boolean(patch.tags?.ids.length) || Object.keys(patch.record ?? {}).length > 0;
  const removableIds = new Set(selectedIds.flatMap((id) => itemTagIds.get(id) ?? []));
  const save = () => {
    if (splitCount > 0) {
      Alert.alert('拆分记录并保存？', `本次修改将拆出 ${splitCount} 条新记录，未选中的拍立得（包括无图条目）保持不变。新记录继承原记录的批次备注。`, [
        { text: '继续编辑', style: 'cancel' },
        { text: '确认保存', onPress: () => onSave(patch) },
      ]);
    } else onSave(patch);
  };
  const priceValid = patch.unitPrice === undefined || (/^\d+$/.test(price) && Number.isSafeInteger(Number(price)));
  return (
    <BottomSheetDialog visible title={`修改 ${count} 张拍立得`} dismissible={!busy && !creatingTag} onClose={onClose}
      footer={<BottomSheetAction label="保存修改" loading={busy} disabled={creatingTag || (patch.tags !== undefined && !patch.tags.ids.length) || !count || !hasChanges || !priceValid || !dateValid || (editingArtist && patch.record?.artist_id === undefined) || (editingEvent && patch.record?.event_id === undefined)} onPress={save} />}>
      <View style={{ gap: 16 }} pointerEvents={busy ? 'none' : 'auto'}>
        <Text style={{ color: colors.textSecondary }}>只修改指定字段，其余内容保持各自原值。修改艺人、活动或日期时，仅影响所选拍立得；部分选中的记录会拆分，不合并不同来源的记录。</Text>
        <View style={{ gap: 8 }}>
          <FilterBatchChip disabled={busy} label="修改艺人" selected={editingArtist} onPress={() => {
            setEditingArtist(!editingArtist);
            setPatch((current) => { const { artist_id, ...record } = current.record ?? {}; return { ...current, record }; });
          }} />
          {editingArtist ? <>
            <FilterBatchChip disabled={busy} label="不关联艺人" selected={patch.record?.artist_id === null} onPress={() => setPatch((current) => ({ ...current, record: { ...current.record, artist_id: null } }))} />
            <ArtistSearchPicker artists={artists} isDark={isDark} inputVariant="bottomSheet" renderLimit={32}
              selectedIds={patch.record?.artist_id ? [patch.record.artist_id] : []} searchValue={artistSearch} onSearchChange={setArtistSearch}
              onSelectArtist={(artist) => setPatch((current) => ({ ...current, record: { ...current.record, artist_id: artist.id } }))}
              onRemoveArtist={() => setPatch((current) => { const { artist_id, ...record } = current.record ?? {}; return { ...current, record }; })} />
          </> : null}
        </View>
        <View style={{ gap: 8 }}>
          <FilterBatchChip disabled={busy} label="修改活动" selected={editingEvent} onPress={() => {
            setEditingEvent(!editingEvent);
            setPatch((current) => { const { event_id, ...record } = current.record ?? {}; return { ...current, record }; });
          }} />
          {editingEvent ? <>
            <FilterBatchChip disabled={busy} label="不关联活动" selected={patch.record?.event_id === null} onPress={() => setPatch((current) => ({ ...current, record: { ...current.record, event_id: null } }))} />
            <EventSearchPicker events={events} selectedIds={patch.record?.event_id ? [patch.record.event_id] : []}
              searchValue={eventSearch} onSearchChange={setEventSearch}
              onSelect={(event_id) => setPatch((current) => ({ ...current, record: { ...current.record, event_id } }))}
              onRemove={() => setPatch((current) => { const { event_id, ...record } = current.record ?? {}; return { ...current, record }; })} />
            <Text style={{ color: colors.textSecondary }}>选择活动不会自动修改日期。</Text>
          </> : null}
        </View>
        <View style={{ gap: 8 }}>
          <FilterBatchChip disabled={busy} label="修改日期" selected={editingDate} onPress={() => {
            setEditingDate(!editingDate);
            setPatch((current) => { const { date: previous, ...record } = current.record ?? {}; return { ...current, record: editingDate ? record : { ...record, date: date || null } }; });
          }} />
          {editingDate ? <>
            <BottomSheetTextInput accessibilityLabel="批量日期" value={date} placeholder="YYYY-MM-DD" placeholderTextColor={colors.placeholder} maxLength={10}
              onChangeText={(value) => { setDate(value); setPatch((current) => ({ ...current, record: { ...current.record, date: value || null } })); }}
              style={{ minHeight: 48, padding: 12, borderRadius: 10, color: colors.text, backgroundColor: colors.input }} />
            <Text style={{ color: dateValid ? colors.textSecondary : colors.danger }}>{dateValid ? '留空会清除所选拍立得的日期。' : '请输入有效日期，格式为 YYYY-MM-DD。'}</Text>
          </> : null}
        </View>
        {splitCount > 0 ? <Text style={{ color: colors.textSecondary }}>本次将拆出 {splitCount} 条新记录，保存前会再次确认。</Text> : null}
        <View style={{ gap: 8 }}>
          <FilterBatchChip disabled={busy} label="修改单价（每张）" selected={patch.unitPrice !== undefined} onPress={() => setPatch(({ unitPrice, ...rest }) => unitPrice === undefined ? { ...rest, unitPrice: Number(price) } : rest)} />
          {patch.unitPrice !== undefined ? <BottomSheetTextInput accessibilityLabel="批量单价" value={price} keyboardType="number-pad" placeholder="输入非负整数" placeholderTextColor={colors.placeholder}
            onChangeText={(value) => { setPrice(value); setPatch((current) => ({ ...current, unitPrice: Number(value) })); }}
            style={{ minHeight: 48, padding: 12, borderRadius: 10, color: colors.text, backgroundColor: colors.input }} /> : null}
          {!priceValid ? <Text style={{ color: colors.danger }}>请输入有效的非负整数单价。</Text> : null}
        </View>
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.text }}>标签</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <FilterBatchChip label="不修改标签" selected={!patch.tags} disabled={busy || creatingTag}
              onPress={() => setPatch(({ tags: previous, ...rest }) => rest)} />
            {(['add', 'remove'] as const).map((action) => (
              <FilterBatchChip key={action} label={action === 'add' ? '添加标签' : '移除标签'} selected={patch.tags?.action === action} disabled={busy || creatingTag}
                onPress={() => setPatch((current) => ({ ...current, tags: { ids: (current.tags?.ids ?? []).filter((id) => action === 'add' || removableIds.has(id)), action } }))} />
            ))}
          </View>
          {patch.tags ? <ChekiTagPicker key={patch.tags.action} tags={patch.tags.action === 'add' ? tags : tags.filter((tag) => removableIds.has(tag.id))} selectedIds={patch.tags.ids} disabled={busy} inputVariant="bottomSheet"
            onCreatePendingChange={setCreatingTag} onCreated={patch.tags.action === 'add' ? onTagCreated : undefined}
            onChange={(ids) => setPatch((current) => ({ ...current, tags: { ...current.tags!, ids } }))} /> : null}
        </View>
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.text }}>规格</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <FilterBatchChip disabled={busy} label="不修改" selected={patch.spec === undefined} onPress={() => setPatch(({ spec, ...rest }) => rest)} />
            {CHEKI_SPECS.map((option) => <FilterBatchChip disabled={busy} key={option.id} label={option.label} selected={patch.spec === option.id} onPress={() => setPatch((current) => ({ ...current, spec: option.id }))} />)}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.text }}>收藏</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <FilterBatchChip disabled={busy} label="不修改" selected={patch.isFavorite === undefined} onPress={() => setPatch(({ isFavorite, ...rest }) => rest)} />
            <FilterBatchChip disabled={busy} label="收藏" selected={patch.isFavorite === true} onPress={() => setPatch((current) => ({ ...current, isFavorite: true }))} />
            <FilterBatchChip disabled={busy} label="取消收藏" selected={patch.isFavorite === false} onPress={() => setPatch((current) => ({ ...current, isFavorite: false }))} />
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <FilterBatchChip disabled={busy} label="替换备注" selected={'notes' in patch} onPress={() => setPatch(({ notes, ...rest }) => notes === undefined ? { ...rest, notes: '' } : rest)} />
          {'notes' in patch ? <>
            <Text style={{ color: colors.textSecondary }}>留空会清除所选拍立得的备注。</Text>
            <BottomSheetTextInput accessibilityLabel="批量备注" multiline value={patch.notes ?? ''} onChangeText={(notes) => setPatch((current) => ({ ...current, notes }))}
              style={{ minHeight: 88, padding: 12, borderRadius: 10, color: colors.text, backgroundColor: colors.input, textAlignVertical: 'top' }} />
          </> : null}
        </View>
        {error ? <Text accessibilityRole="alert" selectable style={{ color: colors.danger }}>{error}</Text> : null}
        <BottomSheetAction label="取消" variant="secondary" disabled={busy || creatingTag} onPress={onClose} />
      </View>
    </BottomSheetDialog>
  );
}
