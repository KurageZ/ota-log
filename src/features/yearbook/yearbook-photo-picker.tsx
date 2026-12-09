import { useState } from 'react';
import { Image, TouchableOpacity } from 'react-native';
import { BottomSheetFlatList } from '@gorhom/bottom-sheet';
import { BottomSheetAction, BottomSheetDialog } from '../../components/BottomSheetDialog';
import { ChekiSelectionFrame } from '../../components/ChekiSelectionFrame';
import type { Yearbook } from './yearbook';

export const MAX_YEARBOOK_PHOTOS = 10;
type Cut = Yearbook['cuts'][number];

export function YearbookPhotoPicker({ candidates, initialSelection, onConfirm, onClose }: {
  candidates: Cut[];
  initialSelection: Cut[];
  onConfirm: (cuts: Cut[]) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(initialSelection);
  return (
    <BottomSheetDialog visible title="选择拍立得" onClose={onClose} scrollable="child" snapPoints={['80%']}>
      <BottomSheetFlatList<Cut> data={candidates} numColumns={3} keyExtractor={cut => cut.id}
        extraData={selected} style={{ flex: 1 }} renderItem={({ item, index }) => {
          const order = selected.findIndex(cut => cut.id === item.id);
          const checked = order >= 0;
          const disabled = !checked && selected.length >= MAX_YEARBOOK_PHOTOS;
          return (
            <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel={`${item.title} 拍立得 ${index + 1}`}
              accessibilityState={{ checked, disabled }} disabled={disabled}
              style={{ width: '33.3333%', padding: 3, opacity: disabled ? 0.55 : 1 }}
              onPress={() => setSelected(current => {
                if (current.some(cut => cut.id === item.id)) return current.filter(cut => cut.id !== item.id);
                return current.length < MAX_YEARBOOK_PHOTOS ? [...current, item] : current;
              })}>
              <ChekiSelectionFrame selected={checked} order={order + 1}>
                <Image source={{ uri: item.uri! }} resizeMode="contain" style={{ width: '100%', aspectRatio: 1 }} />
              </ChekiSelectionFrame>
            </TouchableOpacity>
          );
        }} />
      <BottomSheetAction label={`确定（${selected.length}/${MAX_YEARBOOK_PHOTOS}）`} disabled={!selected.length}
        onPress={() => onConfirm(selected)} />
    </BottomSheetDialog>
  );
}
