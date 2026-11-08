import type { ReactNode } from 'react';
import { ScrollView, Text, TouchableOpacity } from 'react-native';
import { useAppTheme } from '../theme/appTheme';
import { AppIcon } from './AppIcon';

interface Props {
  options: readonly { value: string; label: string }[];
  selected?: boolean;
  selectedValues?: readonly string[];
  disabled?: boolean;
  onPress: (value: string) => void;
  children?: ReactNode;
}

export function ChekiTagOptionList({ options, selected = false, selectedValues, disabled = false, onPress, children }: Props) {
  const { colors } = useAppTheme();
  return (
    <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled"
      style={{ maxHeight: 236, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: colors.inputBorder }}>
      {options.map(({ value, label }) => {
        const isSelected = selectedValues ? selectedValues.includes(value) : selected;
        return (
        <TouchableOpacity key={value} accessibilityRole="button"
          accessibilityLabel={`${isSelected ? '移除' : '选择'}标签 ${label}`}
          accessibilityState={{ selected: isSelected, disabled }} disabled={disabled} onPress={() => onPress(value)}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10,
            backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.divider, opacity: disabled ? 0.5 : 1 }}>
          <Text style={{ flex: 1, minWidth: 0, fontSize: 14, color: colors.text }}>{label}</Text>
          {selectedValues ? <AppIcon name="checkbox" variant={isSelected ? 'selected' : 'unselected'} size={18} color={isSelected ? colors.accent : colors.textMuted} /> : isSelected ? <AppIcon name="closeCircle" size={18} color={colors.accent} /> : null}
        </TouchableOpacity>
      ); })}
      {children}
    </ScrollView>
  );
}
