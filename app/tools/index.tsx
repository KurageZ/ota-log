import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { MenuCard, MenuItem, SectionLabel } from '../../src/components/SettingsMenu';
import { useAppTheme } from '../../src/theme/appTheme';
import { SCROLL_SCREEN_SAFE_AREA_EDGES } from '../../src/utils/safeArea';

import { StatsPeriodPicker } from '../../src/components/StatsPeriodPicker';
import { createStatsRangeForDate } from '../../src/utils/statsDateRange';

const MIX_AND_CALL_URL = 'https://dzyxdd.github.io/MixAndCall/';
const IEVENT_URL = 'https://ievent.life/';

export default function ToolboxScreen() {
  const [choosingYear, setChoosingYear] = useState(false);
  const { colors } = useAppTheme();
  const toolTints = colors.toolsMenu;
  const showChekiCropDemo = __DEV__ && process.env.EXPO_OS === 'ios';

  return (
    <SafeAreaView edges={SCROLL_SCREEN_SAFE_AREA_EDGES} style={{ flex: 1, backgroundColor: colors.screen }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        {process.env.EXPO_OS !== 'web' ? (
          <View style={{ marginBottom: 16 }}>
            <SectionLabel label="分享" />
            <MenuCard>
              <MenuItem
                icon="stats"
                label="年度总结"
                subtitle="选择年份，回顾活动和拍立得记录"
                tint={toolTints.planner}
                onPress={() => setChoosingYear(true)}
              />
              <MenuItem
                icon="images"
                label="拍切姿势"
                subtitle="收藏姿势参考图，随机抽选拍切灵感"
                tint={toolTints.planner}
                onPress={() => router.push('/tools/cheki-poses')}
              />
              <MenuItem
                icon="camera"
                label="拍立得贴纸相机"
                subtitle="选择拍立得作贴纸，拍摄合成后保存分享"
                tint={toolTints.planner}
                isLast={!showChekiCropDemo}
                onPress={() => router.push('/tools/cheki-sticker-camera')}
              />
              {showChekiCropDemo ? (
                <MenuItem
                  icon="cheki"
                  label="拍立得自动裁切"
                  subtitle="系统扫描裁切，白边取样校正色偏"
                  badge="Dev"
                  tint={toolTints.planner}
                  isLast
                  onPress={() => router.push('/tools/cheki-crop')}
                />
              ) : null}
            </MenuCard>
          </View>
        ) : null}

        <View>
          <SectionLabel label="外部网站" />
          <MenuCard>
            <MenuItem
              icon="weibo"
              label="MixAndCall"
              subtitle="查 call 本 · 找 mix · 对公演 / EP / 单曲"
              tint={toolTints.external}
              onPress={() => Linking.openURL(MIX_AND_CALL_URL)}
            />
            <MenuItem
              icon="externalLink"
              label="推活日记"
              subtitle="查看 Live、见面会和演出情报"
              tint={toolTints.external}
              isLast
              onPress={() => Linking.openURL(IEVENT_URL)}
            />
          </MenuCard>
        </View>
      </ScrollView>
      {choosingYear && (
        <StatsPeriodPicker
          visible
          preset="year"
          period={createStatsRangeForDate('year', new Date())}
          onClose={() => setChoosingYear(false)}
          onSelect={({ startDate }) => {
            setChoosingYear(false);
            router.push({ pathname: '/yearbook', params: { year: startDate!.slice(0, 4) } });
          }}
        />
      )}
    </SafeAreaView>
  );
}
