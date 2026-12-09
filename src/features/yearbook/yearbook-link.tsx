import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppIcon } from '../../components/AppIcon';
import { useAppTheme } from '../../theme/appTheme';
import { showOperationFailedAlert } from '../../utils/failureAlert';

const DISMISSED_YEAR_KEY = '@ota_log:home_yearbook_dismissed_year';

export function YearbookLink({ year }: { year: number }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [dismissedYear, setDismissedYear] = useState<string | null>();

  useEffect(() => {
    AsyncStorage.getItem(DISMISSED_YEAR_KEY).then(setDismissedYear, error => {
      setDismissedYear(null);
      showOperationFailedAlert('无法读取年度总结入口的关闭状态。', '仍可查看或关闭本年度提示。', error);
    });
  }, []);

  if (dismissedYear === undefined || dismissedYear === String(year)) return null;

  async function dismiss() {
    try {
      await AsyncStorage.setItem(DISMISSED_YEAR_KEY, String(year));
      setDismissedYear(String(year));
    } catch (error) {
      showOperationFailedAlert('年度总结入口关闭失败。', '请重试。', error);
    }
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.accentSofter,
      borderRadius: 14, marginBottom: 10 }}>
      <TouchableOpacity accessibilityRole="button"
        onPress={() => router.push({ pathname: '/yearbook', params: { year: String(year) } })}
        style={{ flex: 1, minHeight: 52, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <AppIcon name="stats" size={19} color={colors.accentText} />
        <Text style={{ flex: 1, color: colors.text, fontWeight: '800' }}>{year} 年度总结</Text>
        <Text style={{ color: colors.accentText, fontWeight: '700' }}>查看 ›</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="关闭本年度总结提示" onPress={dismiss}
        style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
        <AppIcon name="close" size={18} color={colors.accentText} />
      </TouchableOpacity>
    </View>
  );
}
