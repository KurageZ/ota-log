import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, FlatList, Image, Platform, Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { usePreventRemove } from 'expo-router/react-navigation';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { AppIcon } from '../../src/components/AppIcon';
import { BottomSheetAction, BottomSheetDialog } from '../../src/components/BottomSheetDialog';
import { FullscreenImageViewer } from '../../src/components/FullscreenImageViewer';
import { MenuCard, MenuItem } from '../../src/components/SettingsMenu';
import { NativeTextToolbar } from '../../src/components/native-text-toolbar';
import { DashboardContainer, getAdaptiveContentWidth } from '../../src/components/adaptive/AppContainers';
import { useAppTheme } from '../../src/theme/appTheme';
import { addChekiPoses, loadChekiPoses, saveChekiPoses, type ChekiPose } from '../../src/utils/chekiPoses';
import { withAlpha } from '../../src/utils/color';
import { useReducedMotionEnabled } from '../../src/utils/useReducedMotionEnabled';
import { toggleBatchSelection } from '../../src/utils/filterSelection';
import { chunkJustifiedRows } from '../../src/utils/justifiedRows';
import { SCROLL_SCREEN_SAFE_AREA_EDGES } from '../../src/utils/safeArea';
import { useWindowMode } from '../../src/utils/windowMode';

const GAP = 8;
const TARGET_HEIGHT = 160;

export default function ChekiPosesScreen() {
  const { colors } = useAppTheme();
  const reducedMotion = useReducedMotionEnabled();
  const { width, mode } = useWindowMode();
  const contentWidth = getAdaptiveContentWidth(width, mode, 'dashboard');
  const [poses, setPoses] = useState<ChekiPose[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [batchActionsVisible, setBatchActionsVisible] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [viewer, setViewer] = useState<{ id: string; random: boolean; draw: number } | null>(null);

  usePreventRemove(busy, () => {
    Alert.alert('正在处理图片', '请等待处理完成后再返回。');
  });

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setPoses(await loadChekiPoses());
      setLoaded(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (selectedIds === null || confirmDelete || batchActionsVisible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) setSelectedIds(null);
      return true;
    });
    return () => subscription.remove();
  }, [selectedIds, confirmDelete, batchActionsVisible, busy]);

  const rows = useMemo(() => chunkJustifiedRows(
    poses, contentWidth, TARGET_HEIGHT, GAP, (pose) => pose.width / pose.height,
  ), [poses, contentWidth]);

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1,
      });
      if (!result.canceled) setPoses(await addChekiPoses(poses, result.assets));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = poses.filter((pose) => !selectedIds!.includes(pose.id));
      await saveChekiPoses(next);
      setPoses(next);
      setSelectedIds(null);
      setConfirmDelete(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const draw = () => {
    const id = poses[Math.floor(Math.random() * poses.length)].id;
    setViewer((previous) => ({ id, random: true, draw: (previous?.draw ?? 0) + 1 }));
  };

  const selectionAction = {
    label: selectedIds === null ? '选择' : '取消',
    disabled: busy || !loaded || poses.length === 0,
    accessibilityLabel: selectedIds === null ? '选择' : '取消多选',
    separateBackground: true,
    onPress: () => setSelectedIds(selectedIds === null ? [] : null),
  };

  const batchAction = {
    label: '多选操作',
    icon: 'more' as const,
    disabled: busy,
    onPress: () => setBatchActionsVisible(true),
  };

  return (
    <SafeAreaView edges={SCROLL_SCREEN_SAFE_AREA_EDGES} style={{ flex: 1, backgroundColor: colors.screen }}>
      <Stack.Screen options={{ headerRight: Platform.OS === 'ios' ? undefined : () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {selectedIds !== null ? (
          <Pressable accessibilityRole="button" accessibilityLabel="多选操作" disabled={busy}
            onPress={batchAction.onPress} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <AppIcon name="more" size={24} color={colors.accent} />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel={selectionAction.accessibilityLabel}
          disabled={selectionAction.disabled} onPress={selectionAction.onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: selectionAction.disabled ? colors.textMuted : colors.accent, fontSize: 17 }}>{selectionAction.label}</Text>
        </Pressable>
        </View>
      ) }} />
      <NativeTextToolbar right={selectedIds === null ? selectionAction : [batchAction, selectionAction]} />
      <FlatList
        data={rows}
        keyExtractor={(row) => row[0].id}
        extraData={selectedIds}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, gap: GAP }}
        ListHeaderComponent={(
          <DashboardContainer style={{ gap: 12, paddingBottom: 8 }}>
            {selectedIds !== null ? (
              <Text style={{ color: colors.text, fontSize: 16 }}>已选择 {selectedIds.length} 张</Text>
            ) : (
              <MenuCard>
                <MenuItem icon="add" label="添加图片" subtitle="从相册选择，可一次添加多张" disabled={busy || !loaded} onPress={() => void add()} />
                <MenuItem icon="sparkles" label="随机抽选" subtitle="从图库抽一张姿势参考" disabled={busy || poses.length === 0} isLast onPress={draw} />
              </MenuCard>
            )}
            <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 20 }}>
              仅保存在本机，不参与 App 数据备份。点击右上角「选择」或长按图片可多选删除。
            </Text>
            {busy ? <ActivityIndicator accessibilityLabel="正在处理图片" color={colors.accent} /> : null}
            {error && !confirmDelete ? <Text selectable accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
            {!loaded && !busy ? <BottomSheetAction label="重新加载" onPress={() => void load()} /> : null}
          </DashboardContainer>
        )}
        ListEmptyComponent={loaded ? (
          <DashboardContainer style={{ paddingVertical: 48, alignItems: 'center', gap: 12 }}>
            <AppIcon name="images" size={40} color={colors.textMuted} />
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>收集你的拍切灵感</Text>
            <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>点击「添加图片」，保存喜欢的姿势作为参考。</Text>
          </DashboardContainer>
        ) : undefined}
        renderItem={({ item: row, index }) => {
          const fittedHeight = (contentWidth - (row.length - 1) * GAP) / row.reduce((sum, pose) => sum + pose.width / pose.height, 0);
          const height = index === rows.length - 1 ? Math.min(TARGET_HEIGHT, fittedHeight) : fittedHeight;
          return (
            <DashboardContainer>
              <View style={{ flexDirection: 'row', gap: GAP }}>
                {row.map((pose) => {
                  const selected = selectedIds?.includes(pose.id) ?? false;
                  return (
                    <Pressable key={pose.id} accessibilityRole={selectedIds !== null ? 'checkbox' : 'button'}
                      accessibilityLabel="姿势参考图" accessibilityState={{ checked: selected, disabled: busy }} disabled={busy}
                      onLongPress={() => setSelectedIds((ids) => ids === null ? [pose.id] : toggleBatchSelection(ids, [pose.id]))}
                      onPress={() => selectedIds !== null
                        ? setSelectedIds(toggleBatchSelection(selectedIds, [pose.id]))
                        : setViewer({ id: pose.id, random: false, draw: 0 })}
                      style={{ width: height * pose.width / pose.height, height, borderRadius: 10 }}>
                      <Animated.View style={{ flex: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.card,
                        transform: [{ scale: selected ? 0.92 : 1 }], transitionProperty: 'transform',
                        transitionDuration: reducedMotion ? 0 : 120, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
                      <Image source={{ uri: pose.photoUri }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
                      <Animated.View pointerEvents="none" style={{
                        position: 'absolute', inset: 0, borderWidth: 3, borderRadius: 10,
                        borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.12),
                        opacity: selected ? 1 : 0, transitionProperty: 'opacity',
                        transitionDuration: reducedMotion ? 0 : 120, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
                      }} />
                      </Animated.View>
                    </Pressable>
                  );
                })}
              </View>
            </DashboardContainer>
          );
        }}
      />
      <FullscreenImageViewer key={viewer?.draw ?? 0} visible={viewer !== null} items={poses} selectedId={viewer?.id ?? null} onClose={() => setViewer(null)}
        footerAction={viewer?.random ? { label: '再抽一张', onPress: draw } : undefined} />
      <BottomSheetDialog visible={batchActionsVisible && selectedIds !== null} title={`已选择 ${selectedIds?.length ?? 0} 张`}
        onClose={() => setBatchActionsVisible(false)}>
        <MenuCard>
          <MenuItem icon="checkbox" label={selectedIds?.length === poses.length ? '取消全选' : '全选当前结果'} disabled={busy}
            onPress={() => setSelectedIds(toggleBatchSelection(selectedIds!, poses.map((pose) => pose.id)))} />
          <MenuItem icon="trash" label="删除所选图片" tint={colors.danger} disabled={busy || !selectedIds?.length}
            onPress={() => { setBatchActionsVisible(false); setError(null); setConfirmDelete(true); }} />
          <MenuItem icon="close" label="取消多选" disabled={busy} isLast
            onPress={() => { setBatchActionsVisible(false); setSelectedIds(null); }} />
        </MenuCard>
      </BottomSheetDialog>
      <BottomSheetDialog visible={confirmDelete} title="删除姿势参考图" dismissible={!busy} onClose={() => setConfirmDelete(false)}>
        <View style={{ gap: 16 }}>
          <Text style={{ color: colors.text, fontSize: 15 }}>确定从图库删除所选的 {selectedIds?.length ?? 0} 张图片？此操作不可撤销。</Text>
          {error ? <Text selectable accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
          <BottomSheetAction label="确认删除" loading={busy} style={{ backgroundColor: colors.danger }} onPress={() => void remove()} />
          <BottomSheetAction label="取消" variant="secondary" disabled={busy} onPress={() => setConfirmDelete(false)} />
        </View>
      </BottomSheetDialog>
    </SafeAreaView>
  );
}
