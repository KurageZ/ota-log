import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../theme/appTheme';
import { withAlpha } from '../utils/color';
import { AppIcon, type AppIconName } from './AppIcon';

/** 艺人和标签共用的搜索框与无匹配时快捷新建入口。 */
export function SearchCreateField({
  searchValue, onSearchChange, placeholder, onCreate, creating = false, disabled = false,
  entityLabel = '艺人', createIcon = 'artist', inputVariant = 'plain', maxLength,
}: {
  searchValue: string; onSearchChange: (value: string) => void; placeholder: string;
  onCreate?: () => void; creating?: boolean; disabled?: boolean;
  entityLabel?: string; createIcon?: AppIconName; inputVariant?: 'plain' | 'bottomSheet'; maxLength?: number;
}) {
  const { colors, isDark } = useAppTheme();
  const SearchInput = inputVariant === 'bottomSheet' ? BottomSheetTextInput : TextInput;
  const trimmedSearch = searchValue.trim();
  return <>
      <View style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: isDark ? colors.input : colors.cardMuted,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.inputBorder,
        paddingHorizontal: 10,
        height: 44,
        marginBottom: 8,
      }}>
        <AppIcon name="search" size={14} color={colors.placeholder} />
        <SearchInput
          style={{ flex: 1, fontSize: 13, color: colors.text }}
          accessibilityLabel={placeholder}
          editable={!disabled && !creating}
          maxLength={maxLength}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          value={searchValue}
          onChangeText={onSearchChange}
          clearButtonMode="while-editing"
          returnKeyType="search"
          autoCorrect={false}
        />
      </View>

      {onCreate ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`新建${entityLabel}${trimmedSearch}`}
          accessibilityState={{ disabled: disabled || creating, busy: creating }}
          onPress={onCreate}
          activeOpacity={0.7}
          disabled={disabled || creating}
          style={{
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 12,
            paddingVertical: 10,
            marginBottom: 8,
            borderRadius: 10,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.accent,
            backgroundColor: isDark ? colors.accentSoft : withAlpha(colors.accent, 0.05),
            opacity: disabled || creating ? 0.55 : 1,
          }}
        >
          <View style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: withAlpha(colors.accent, 0.14),
          }}>
            {creating
              ? <ActivityIndicator size="small" color={colors.accent} />
              : <AppIcon name={createIcon} size={15} color={colors.accent} />}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.accent }}>
              {creating ?  `正在新建${entityLabel}…` : `新建${entityLabel}「${trimmedSearch}」`}
            </Text>
            <Text style={{ marginTop: 2, fontSize: 11, lineHeight: 16, color: colors.textSecondary }}>
              当前列表中没有同名的{entityLabel}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}

  </>;
}
