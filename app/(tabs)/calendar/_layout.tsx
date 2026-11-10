import { Stack } from 'expo-router';
import { ScreenContent } from '../../../src/components/adaptive/ScreenContent';
import { Platform } from 'react-native';
import { useAppTheme } from '../../../src/theme/appTheme';

export default function CalendarLayout() {
  const { colors, isDark } = useAppTheme();
  const isIOS = Platform.OS === 'ios';

  return (
    <Stack
      screenLayout={({ children }) => <ScreenContent>{children}</ScreenContent>}
      screenOptions={{
        contentStyle: { backgroundColor: colors.screen },
        headerTintColor: colors.heading,
        headerTitleStyle: { color: colors.heading },
        statusBarStyle: isDark ? 'light' : 'dark',
        statusBarAnimation: 'fade',
      }}
    >
      <Stack.Screen
        name="index"
        options={
          isIOS
            ? {
                title: '日历',
                headerTransparent: true,
                scrollEdgeEffects: { top: 'soft' },
                headerShadowVisible: false,
              }
            : {
                title: '日历',
                headerShown: false,
              }
        }
      />
    </Stack>
  );
}
