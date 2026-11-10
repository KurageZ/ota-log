import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DataManagementSection } from '../../src/components/DataManagementSection';
import { ReadingContainer } from '../../src/components/adaptive/AppContainers';
import { useAppTheme } from '../../src/theme/appTheme';
import { SCROLL_SCREEN_SAFE_AREA_EDGES } from '../../src/utils/safeArea';

export default function DataManagementScreen() {
  const { colors } = useAppTheme();
  return (
    <SafeAreaView edges={SCROLL_SCREEN_SAFE_AREA_EDGES} style={{ flex: 1, backgroundColor: colors.screen }}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingTop: 16, paddingBottom: 40 }}>
        <ReadingContainer><DataManagementSection /></ReadingContainer>
      </ScrollView>
    </SafeAreaView>
  );
}
