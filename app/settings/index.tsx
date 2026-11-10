import { useCallback, useMemo, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useDB } from '../../src/context/DBContext';
import { Artist, UserConfig } from '../../src/types/models';
import { getArtistDisplayText, getArtistPrimaryName } from '../../src/utils/artistDisplay';
import { DataManagementSection } from '../../src/components/DataManagementSection';
import { MenuCard, MenuItem, SectionLabel } from '../../src/components/SettingsMenu';
import { DashboardContainer, ReadingContainer } from '../../src/components/adaptive/AppContainers';
import { useAppTheme } from '../../src/theme/appTheme';
import { SCROLL_SCREEN_SAFE_AREA_EDGES } from '../../src/utils/safeArea';
import { useWindowMode } from '../../src/utils/windowMode';

export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const { isWide } = useWindowMode();
  const db = useDB();

  const [userConfig, setUserConfig] = useState<UserConfig | null>(null);
  const [allArtists, setAllArtists] = useState<Artist[]>([]);

  const reloadSettingsContext = useCallback(async () => {
    const [config, artists] = await Promise.all([
      db.userConfig.getConfig(),
      db.artists.findAll(),
    ]);
    setUserConfig(config);
    setAllArtists(artists);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reloadSettingsContext();
    }, [reloadSettingsContext]),
  );

  const artistNameMap = useMemo(
    () => Object.fromEntries(allArtists.map((artist) => [artist.id, getArtistPrimaryName(artist)])),
    [allArtists],
  );
  const oshiArtist = allArtists.find((artist) => artist.id === userConfig?.oshi_artist_id) ?? null;
  const oshiDisplay = oshiArtist ? getArtistDisplayText({
    artist: oshiArtist,
    parentName: oshiArtist.parent_id ? artistNameMap[oshiArtist.parent_id] : null,
  }) : null;
  const settingsTints = colors.settingsMenu;
  const identityTint = settingsTints.profile;
  const oshiTint = settingsTints.oshi;
  const appearanceTint = settingsTints.appearance;
  const preferenceTint = settingsTints.stats;

  const personalSection = (
    <View>
      <SectionLabel label="个人" />
      <MenuCard>
        <MenuItem
          icon="profile"
          label="个人资料"
          subtitle={userConfig ? `昵称：${userConfig.name}` : '管理昵称和头像'}
          tint={identityTint}
          onPress={() => router.push('/settings/profile')}
        />
        <MenuItem
          icon="oshi"
          label="单推设置"
          subtitle={oshiDisplay ? oshiDisplay.title : '还没有设置单推，设置后会自动加入收藏'}
          tint={oshiTint}
          isLast
          onPress={() => router.push('/settings/oshi')}
        />
      </MenuCard>
    </View>
  );

  const appearanceSection = (
    <View>
      <SectionLabel label="外观与显示" />
      <MenuCard>
        <MenuItem
          icon="appearance"
          label="外观"
          subtitle="显示模式与主题色"
          tint={appearanceTint}
          onPress={() => router.push('/settings/appearance')}
        />
        <MenuItem
          icon="image"
          label="拍立得展示方式"
          subtitle="艺人、活动、记录详情与切册的图片展示方式"
          tint={preferenceTint}
          isLast
          onPress={() => router.push('/settings/cheki-display')}
        />
      </MenuCard>
    </View>
  );

  const preferenceSection = (
    <View>
      <SectionLabel label="偏好" />
      <MenuCard>
        <MenuItem
          icon="viewSettings"
          label="功能"
          subtitle="默认视图与出演者确认方式"
          tint={preferenceTint}
          onPress={() => router.push('/settings/features')}
        />
        <MenuItem
          icon="calendar"
          label="日历"
          subtitle="周起始日与月视图展示"
          tint={preferenceTint}
          isLast
          onPress={() => router.push('/settings/calendar')}
        />
      </MenuCard>
    </View>
  );

  const widgetSection = Platform.OS !== 'web' ? (
    <View>
      <SectionLabel label="小组件" />
      <MenuCard>
        <MenuItem
          icon="widget"
          label="拍立得回忆"
          subtitle="管理小组件分组与展示内容"
          tint={settingsTints.widget}
          isLast
          onPress={() => router.push('/settings/widget')}
        />
      </MenuCard>
    </View>
  ) : null;

  const singleColumnContent = (
    <View style={{ gap: 16 }}>
      {personalSection}
      {appearanceSection}
      {preferenceSection}
      {widgetSection}
      <DataManagementSection />
    </View>
  );

  const wideContent = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 20 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
        {personalSection}
        {appearanceSection}
        {widgetSection}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
        {preferenceSection}
        <DataManagementSection />
      </View>
    </View>
  );

  return (
    <SafeAreaView edges={SCROLL_SCREEN_SAFE_AREA_EDGES} style={{ flex: 1, backgroundColor: colors.screen }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 40 }}
      >
        {isWide ? (
          <DashboardContainer>{wideContent}</DashboardContainer>
        ) : (
          <ReadingContainer>{singleColumnContent}</ReadingContainer>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
