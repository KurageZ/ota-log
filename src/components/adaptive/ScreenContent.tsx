import { type ReactNode } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ContentWidthContext } from '../../utils/contentWidth';

/** Inset screen content, never the navigator: native bars keep their system placement. */
export function ScreenContent({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'ios') return <>{children}</>;

  return (
    <SafeAreaProvider>
      <HorizontalSafeContent>{children}</HorizontalSafeContent>
    </SafeAreaProvider>
  );
}

function HorizontalSafeContent({ children }: { children: ReactNode }) {
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1 }}>
      <ContentWidthContext.Provider value={frame.width - insets.left - insets.right}>
        {children}
      </ContentWidthContext.Provider>
    </SafeAreaView>
  );
}
