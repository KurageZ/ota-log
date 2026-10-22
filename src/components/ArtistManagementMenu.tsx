import { Stack } from 'expo-router';
import { TouchableOpacity, View } from 'react-native';
import { MenuView } from '@expo/ui/community/menu';
import { AppIcon, getAppIconSFSymbol } from './AppIcon';
import { useAppTheme } from '../theme/appTheme';

const views = [
  { id: 'all', title: '全部艺人' },
  { id: 'collections', title: '标签' },
] as const;

type ArtistView = typeof views[number]['id'];

export function ArtistManagementMenu({ value, onChange, onCreate, nativeToolbar = false }: {
  nativeToolbar?: boolean;
  value: ArtistView;
  onChange: (value: ArtistView) => void;
  onCreate: () => void;
}) {
  const { colors, isDark } = useAppTheme();
  if (nativeToolbar) {
    return (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu accessibilityLabel="艺人视图" icon={getAppIconSFSymbol('viewSettings')}>
          {views.map((view) => (
            <Stack.Toolbar.MenuAction key={view.id} isOn={value === view.id} onPress={() => onChange(view.id)}>
              {view.title}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Spacer width={8} />
        <Stack.Toolbar.Button
          accessibilityLabel={value === 'collections' ? '新建标签' : '新建艺人'}
          icon={getAppIconSFSymbol('add')}
          onPress={onCreate}
          separateBackground
        />
      </Stack.Toolbar>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <MenuView
        colorScheme={isDark ? 'dark' : 'light'}
        actions={[
          ...views.map((view) => ({ ...view, state: value === view.id ? 'on' as const : 'off' as const })),
        ]}
        onPressAction={({ nativeEvent: { event } }) => {
          onChange(event as ArtistView);
        }}
      >
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel="艺人视图"
          accessibilityValue={{ text: views.find((view) => view.id === value)!.title }}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <AppIcon name="viewSettings" size={24} color={colors.accent} />
        </View>
      </MenuView>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={value === 'collections' ? '新建标签' : '新建艺人'}
        onPress={onCreate}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <AppIcon name="add" size={24} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );
}
