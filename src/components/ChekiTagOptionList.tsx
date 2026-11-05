import type { ReactNode } from 'react';
import { ScrollView, Text, TouchableOpacity } from 'react-native';
import { useAppTheme } from '../theme/appTheme';
import { AppIcon } from './AppIcon';

interface Props {
  options: readonly { value: string; label: string }[];
  selected?: boolean;
  disabled?: boolean;
  onPress: (value: string) => void;
  children?: ReactNode;
}

export function ChekiTagOptionList({ options, selected = false, disabled = false, onPress, children }: Props) {
  const { colors } = useAppTheme();
  return (
    <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled"
      style={{ maxHeight: 236, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: colors.inputBorder }}>
      {options.map(({ value, label }) => (
        <TouchableOpacity key={value} accessibilityRole="button"
          accessibilityLabel={`${selected ? '移除' : '选择'}标签 ${label}`}
          accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => onPress(value)}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10,
            backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.divider, opacity: disabled ? 0.5 : 1 }}>
          <Text style={{ flex: 1, minWidth: 0, fontSize: 14, color: colors.text }}>{label}</Text>
          {selected ? <AppIcon name="closeCircle" size={18} color={colors.accent} /> : null}
        </TouchableOpacity>
      ))}
      {children}
    </ScrollView>
  );
}
