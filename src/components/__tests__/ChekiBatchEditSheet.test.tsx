import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, TextInput } from 'react-native';
import { ChekiTagPicker } from '../ChekiTagPicker';
import { ChekiBatchEditSheet } from '../ChekiBatchEditSheet';
import { BottomSheetAction } from '../BottomSheetDialog';
import { FilterBatchChip } from '../FilterBatchChip';
import { ArtistSearchPicker } from '../ArtistSearchPicker';
import { EventSearchPicker } from '../EventSearchPicker';
import type { ChekiRecordWithItems } from '../../repositories/ChekiRecordRepository';

jest.mock('@gorhom/bottom-sheet', () => ({ BottomSheetTextInput: require('react-native').TextInput }));
jest.mock('../BottomSheetDialog', () => ({
  BottomSheetDialog: ({ children, footer }: any) => <>{children}{footer}</>,
  BottomSheetAction: () => null,
}));
jest.mock('../ChekiTagPicker', () => ({ ChekiTagPicker: () => null }));
jest.mock('../ArtistSearchPicker', () => ({ ArtistSearchPicker: () => null }));
jest.mock('../EventSearchPicker', () => ({ EventSearchPicker: () => null }));
jest.mock('../FilterBatchChip', () => ({ FilterBatchChip: () => null }));
jest.mock('../../theme/appTheme', () => ({ useAppTheme: () => ({ colors: {} }) }));

test('batch editor sends only explicit changes, can clear notes, and rejects invalid prices', () => {
  const onSave = jest.fn();
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ChekiBatchEditSheet count={3} selectedIds={[]} records={[]} artists={[]} events={[]} tags={[]} itemTagIds={new Map()} onTagCreated={jest.fn()} busy={false} error={null} onClose={jest.fn()} onSave={onSave} />); });
  const save = () => tree.root.findAllByType(BottomSheetAction).find((node) => node.props.label === '保存修改')!;
  const click = (label: string) => act(() => tree.root.findAllByType(FilterBatchChip).find((node) => node.props.label === label)!.props.onPress());
  expect(save().props.disabled).toBe(true);
  click('收藏');
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ isFavorite: true });
  click('替换备注');
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ isFavorite: true, notes: '' });
  click('修改单价（每张）');
  expect(save().props.disabled).toBe(true);
  const input = () => tree.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === '批量单价')!;
  act(() => input().props.onChangeText('-1'));
  expect(save().props.disabled).toBe(true);
  act(() => input().props.onChangeText('0'));
  expect(save().props.disabled).toBe(false);
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ isFavorite: true, notes: '', unitPrice: 0 });
  click('修改单价（每张）');
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ isFavorite: true, notes: '' });
  act(() => tree.unmount());
});

const record: ChekiRecordWithItems = {
  id: 'record', artist_id: null, event_id: null, date: '2026-01-01', quantity: 2,
  notes: 'batch', created_at: '2026-01-01', updated_at: '2026-01-01',
  items: ['one', 'two'].map((id, sort_order) => ({ id, record_id: 'record', sort_order,
    unit_price: 0, spec: 'square', is_favorite: 0, notes: null,
    created_at: '2026-01-01', updated_at: '2026-01-01', images: [] })),
};

test('previews and confirms partial record splits, preserves draft on cancel, and supports explicit clears', () => {
  const onSave = jest.fn();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ChekiBatchEditSheet count={1} selectedIds={['one']} records={[record]} artists={[]} events={[]} tags={[]} itemTagIds={new Map()} onTagCreated={jest.fn()} busy={false} error={null} onClose={jest.fn()} onSave={onSave} />); });
  const save = () => tree.root.findAllByType(BottomSheetAction).find((node) => node.props.label === '保存修改')!;
  const click = (label: string) => act(() => tree.root.findAllByType(FilterBatchChip).find((node) => node.props.label === label)!.props.onPress());
  click('修改艺人');
  expect(save().props.disabled).toBe(true);
  act(() => tree.root.findByType(ArtistSearchPicker).props.onSelectArtist({ id: 'artist' }));
  click('修改活动');
  expect(save().props.disabled).toBe(true);
  act(() => tree.root.findByType(EventSearchPicker).props.onSelect('event'));
  act(() => save().props.onPress());
  expect(onSave).not.toHaveBeenCalled();
  expect(alert.mock.calls[0][1]).toContain('1 条新记录');
  expect(alert.mock.calls[0][2]![0].style).toBe('cancel');
  // Cancelling the confirmation retains both choices for a later save.
  expect(tree.root.findByType(ArtistSearchPicker).props.selectedIds).toEqual(['artist']);
  act(() => alert.mock.calls[0][2]![1].onPress!());
  expect(onSave).toHaveBeenLastCalledWith({ record: { artist_id: 'artist', event_id: 'event' } });
  click('不关联艺人');
  click('不关联活动');
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ record: { artist_id: null, event_id: null } });
  expect(alert).toHaveBeenCalledTimes(1); // unchanged source values do not split
  click('修改艺人');
  click('修改活动');
  expect(save().props.disabled).toBe(true);
  act(() => tree.unmount());
  alert.mockRestore();
});

test('validates calendar dates, supports clearing, and updates a fully selected record without split confirmation', () => {
  const onSave = jest.fn();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ChekiBatchEditSheet count={2} selectedIds={['one', 'two']} records={[record]} artists={[]} events={[]} tags={[]} itemTagIds={new Map()} onTagCreated={jest.fn()} busy={false} error={null} onClose={jest.fn()} onSave={onSave} />); });
  const save = () => tree.root.findAllByType(BottomSheetAction).find((node) => node.props.label === '保存修改')!;
  act(() => tree.root.findAllByType(FilterBatchChip).find((node) => node.props.label === '修改日期')!.props.onPress());
  const dateInput = () => tree.root.findByProps({ accessibilityLabel: '批量日期' });
  act(() => dateInput().props.onChangeText('2026-02-30'));
  expect(save().props.disabled).toBe(true);
  act(() => dateInput().props.onChangeText('2026-10-19'));
  expect(save().props.disabled).toBe(false);
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ record: { date: '2026-10-19' } });
  act(() => dateInput().props.onChangeText(''));
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ record: { date: null } });
  expect(alert).not.toHaveBeenCalled();
  act(() => tree.unmount());
  alert.mockRestore();
});

test('batch tags share the save action, require a selection and can be left unchanged', () => {
  const onSave = jest.fn();
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ChekiBatchEditSheet count={1} selectedIds={['one']} records={[record]} artists={[]} events={[]} tags={['tag', 'unused'].map((id) => ({ id, name: id, created_at: '', updated_at: '' }))} itemTagIds={new Map([['one', ['tag']], ['two', ['unused']]])} onTagCreated={jest.fn()} busy={false} error={null} onClose={jest.fn()} onSave={onSave} />); });
  const save = () => tree.root.findAllByType(BottomSheetAction).find((node) => node.props.label === '保存修改')!;
  const click = (label: string) => act(() => tree.root.findAllByType(FilterBatchChip).find((node) => node.props.label === label)!.props.onPress());
  click('添加标签');
  expect(save().props.disabled).toBe(true);
  act(() => tree.root.findByType(ChekiTagPicker).props.onChange(['unused', 'tag']));
  expect(save().props.disabled).toBe(false);
  act(() => tree.root.findByType(ChekiTagPicker).props.onCreatePendingChange(true));
  expect(save().props.disabled).toBe(true);
  act(() => tree.root.findByType(ChekiTagPicker).props.onCreatePendingChange(false));
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ tags: { ids: ['unused', 'tag'], action: 'add' } });
  click('收藏');
  click('移除标签');
  const picker = tree.root.findByType(ChekiTagPicker);
  expect(picker.props.onCreated).toBeUndefined();
  expect(picker.props.tags.map((tag: { id: string }) => tag.id)).toEqual(['tag']);
  expect(picker.props.selectedIds).toEqual(['tag']);
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ isFavorite: true, tags: { ids: ['tag'], action: 'remove' } });
  click('不修改标签');
  act(() => save().props.onPress());
  expect(onSave).toHaveBeenLastCalledWith({ isFavorite: true });
  act(() => tree.unmount());
});
