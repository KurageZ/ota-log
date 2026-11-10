import { findOrphanArtistIds, removeOrphanArtists } from '../db/maintenance';
import { resetAppForDevelopment } from '../utils/developerReset';
import { showOperationFailedAlert } from '../utils/failureAlert';
import { hapticDeleteSuccess } from '../utils/haptics';
import { useDB } from '../context/DBContext';
import { useCallback, useState } from 'react';
import { Alert, DevSettings, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MenuCard, MenuItem, SectionLabel } from './SettingsMenu';
import { useAppTheme } from '../theme/appTheme';
import { formatBytes, getStorageTotalBytes } from '../utils/storageUsage';

export function DataManagementSection() {
  const { colors } = useAppTheme();
  const db = useDB();
  const [isClearingAllData, setIsClearingAllData] = useState(false);
  const [isRemovingOrphanArtists, setIsRemovingOrphanArtists] = useState(false);
  const showDeveloperOptions = __DEV__;
  const settingsTints = colors.settingsMenu;
  const dataTint = settingsTints.backupExport;
  const [storageTotalBytes, setStorageTotalBytes] = useState<number | null>(null);
  useFocusEffect(useCallback(() => { setStorageTotalBytes(getStorageTotalBytes()); }, []));
  const handleClearAllData = async () => {
    if (isClearingAllData) return;

    Alert.alert(
      '清空所有数据',
      '这会删除所有活动、艺人、拍立得、设置和本地文件，让应用恢复初始状态。确认继续吗？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '清空',
          style: 'destructive',
          onPress: async () => {
            setIsClearingAllData(true);
            try {
              await resetAppForDevelopment(db.rawDb);
              Alert.alert('已清空', '应用将重新加载以恢复初始状态。', [
                { text: '重新加载', onPress: () => DevSettings.reload() },
              ], { cancelable: false });
            } catch (error) {
              showOperationFailedAlert(
                '清空数据失败。',
                '请稍后再试一次；如果问题持续出现，可以重启应用后重试。',
                error,
              );
            } finally {
              setIsClearingAllData(false);
            }
          },
        },
      ],
    );
  };

  const handleRemoveOrphanArtists = async () => {
    if (isRemovingOrphanArtists) return;

    setIsRemovingOrphanArtists(true);
    try {
      const orphanArtistIds = await findOrphanArtistIds(db.rawDb);
      if (orphanArtistIds.length === 0) {
        Alert.alert('没有孤立艺人', '当前没有需要清理的孤立艺人。');
        return;
      }

      Alert.alert(
        '移除孤立艺人',
        `发现 ${orphanArtistIds.length} 位没有活动或拍立得关联的艺人，确认移除？`,
        [
          { text: '取消', style: 'cancel' },
          {
            text: '移除',
            style: 'destructive',
            onPress: async () => {
              try {
                const removedCount = await removeOrphanArtists(db.rawDb);
                setStorageTotalBytes(getStorageTotalBytes());
                if (removedCount > 0) hapticDeleteSuccess();
                Alert.alert('清理完成', `已移除 ${removedCount} 位孤立艺人。`);
              } catch (error) {
                showOperationFailedAlert(
                  '移除孤立艺人失败。',
                  '请稍后再试一次。',
                  error,
                );
              }
            },
          },
        ],
      );
    } catch (error) {
      showOperationFailedAlert(
        '检查孤立艺人失败。',
        '请稍后再试一次。',
        error,
      );
    } finally {
      setIsRemovingOrphanArtists(false);
    }
  };

  const advancedSection = showDeveloperOptions ? (
    <View>
      <SectionLabel label="高级" />
      <MenuCard>
        <MenuItem
          icon="artists"
          label="移除孤立艺人"
          subtitle="移除没有活动或拍立得关联的艺人"
          badge={isRemovingOrphanArtists ? 'spinner' : 'Dev'}
          tint={settingsTints.cleanup}
          onPress={handleRemoveOrphanArtists}
        />
        <MenuItem
          icon="trash"
          label="清空所有数据"
          subtitle="删除全部数据并恢复初始状态"
          badge={isClearingAllData ? 'spinner' : 'Dev'}
          tint={colors.danger}
          isLast
          onPress={handleClearAllData}
        />
      </MenuCard>
    </View>
  ) : null;

  const maintenanceSection = (
    <View>
      <SectionLabel label="备份与维护" />
      <MenuCard>
        <MenuItem
          icon="document"
          label="存储空间"
          subtitle={storageTotalBytes != null ? `已用 ${formatBytes(storageTotalBytes)}` : '查看照片、切册与数据库占用'}
          tint={dataTint}
          onPress={() => router.push('/settings/storage')}
        />
        <MenuItem
          icon="backupDownload"
          label="备份和恢复"
          subtitle="生成、保存或恢复完整备份"
          tint={settingsTints.backupRestore}
          onPress={() => router.push('/settings/backup-restore')}
        />
        <MenuItem
          icon="artists"
          label="艺人类型转换"
          subtitle="批量设置个人或团体，并转换普通所属关系"
          tint={dataTint}
          isLast
          onPress={() => router.push('/settings/artist-type-conversion')}
        />
      </MenuCard>
    </View>
  );

  return (
        <View style={{ gap: 20 }}>
          <View>
            <SectionLabel label="导入" />
            <MenuCard>
              <MenuItem icon="backupRestore" label="外部数据导入" subtitle="预览兼容文件，增量添加记录" tint={dataTint} onPress={() => router.push('/tools/chekiroku-import')} />
              <MenuItem icon="weiboImport" label="微博关注导入" subtitle="从微博关注列表批量添加艺人" tint={dataTint} isLast onPress={() => router.push('/tools/weibo-following')} />
            </MenuCard>
          </View>
          {maintenanceSection}
          {advancedSection}
        </View>
  );
}
