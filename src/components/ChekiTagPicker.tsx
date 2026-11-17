import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useDB } from '../context/DBContext';
import { useAppTheme } from '../theme/appTheme';
import type { ChekiTag } from '../repositories/ChekiTagRepository';
import { SearchCreateField } from './SearchCreateField';
import { ChekiTagOptionList } from './ChekiTagOptionList';

export function ChekiTagPicker({ tags, selectedIds, onChange, onCreated, disabled = false, inputVariant = 'plain', onCreatePendingChange }: {
  tags: ChekiTag[]; selectedIds: string[]; onChange: (ids: string[]) => void;
  onCreated?: (tag: ChekiTag) => void; disabled?: boolean;
  inputVariant?: 'plain' | 'bottomSheet';
  onCreatePendingChange?: (pending: boolean) => void;
}) {
  const db = useDB();
  const { colors } = useAppTheme();
  const [name, setName] = useState('');
  const [searchReset, setSearchReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creatingRef = useRef(false);
  const query = name.trim().toLocaleLowerCase();
  const options = tags.map((tag) => ({ value: tag.id, label: tag.name }));
  const selected = new Set(selectedIds);
  const candidates = options.filter(({ value, label }) => !selected.has(value) && label.toLocaleLowerCase().includes(query));
  const canCreate = onCreated && query && !tags.some((tag) => tag.name.toLocaleLowerCase() === query);
  const create = async () => {
    if (!onCreated || creatingRef.current) return;
    creatingRef.current = true;
    setBusy(true); setError(null); onCreatePendingChange?.(true);
    try {
      const id = await db.chekiTags.save(null, name);
      const now = new Date().toISOString();
      onCreated({ id, name: name.trim(), created_at: now, updated_at: now });
      onChange([...selectedIds, id]);
      setName('');
      setSearchReset((value) => value + 1);
    } catch (err) { setError(String(err)); }
    finally { creatingRef.current = false; setBusy(false); onCreatePendingChange?.(false); }
  };
  return <View style={{ gap: 12 }}>
    {selectedIds.length ? <View style={{ gap: 8 }}>
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>已选中</Text>
      <ChekiTagOptionList options={options.filter(({ value }) => selected.has(value))} selected disabled={disabled || busy}
        onPress={(value) => onChange(selectedIds.filter((id) => id !== value))} />
    </View> : null}
    {tags.length || onCreated ? <SearchCreateField key={searchReset} preserveComposition inputVariant={inputVariant} searchValue={name} onSearchChange={setName}
      placeholder={onCreated ? '搜索或新建标签…' : '搜索标签…'} entityLabel="标签" createIcon="add"
      disabled={disabled} creating={busy} onCreate={canCreate ? () => void create() : undefined} /> : null}
    {candidates.length ? <ChekiTagOptionList options={candidates} disabled={disabled || busy}
      onPress={(value) => onChange([...selectedIds, value])} /> : null}
    {!tags.length && !onCreated ? <Text style={{ color: colors.textSecondary }}>所选拍立得没有可移除的标签</Text>
      : !tags.length && !query ? <Text style={{ color: colors.textSecondary }}>输入名称以新建拍立得标签</Text>
      : !candidates.length && query && !onCreated ? <Text style={{ color: colors.textSecondary }}>没有其他匹配的标签</Text> : null}
    {error ? <Text selectable accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
  </View>;
}
