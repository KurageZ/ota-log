import { OshiAvatar } from './Oshi';
import { resolveAvatarSource } from '../utils/avatarSource';
import { ChekiItemTagLinks } from './ChekiItemTagLinks';
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { AppIcon } from './AppIcon';
import { formatDate } from '../utils/date';
import { withAlpha } from '../utils/color';
import { useAppTheme } from '../theme/appTheme';
import { ChekiViewerItem } from '../types/chekiViewer';
import { FullscreenImageViewer, type FullscreenImageTransitionOrigin } from './FullscreenImageViewer';
import { getChekiSpecLabel } from '../domain/chekiSpec';
import { ReadingContainer } from './adaptive/AppContainers';

interface ChekiViewerModalProps {
  visible: boolean;
  items: ChekiViewerItem[];
  selectedId: string | null;
  onClose: () => void;
  onEdit: (item: ChekiViewerItem) => void;
  onDelete?: (item: ChekiViewerItem) => void;
  onToggleFavorite: (item: ChekiViewerItem) => void;
  showPrice?: boolean;
  oshiArtistId?: string | null;
  initialTransitionOrigin?: FullscreenImageTransitionOrigin | null;
  getTransitionOrigin?: (item: ChekiViewerItem, done: (origin: FullscreenImageTransitionOrigin | null) => void) => void;
}

function formatPrice(price: number | null): string {
  if (price == null) return '未记录价格';
  if (Number.isInteger(price)) return `¥${price}`;
  return `¥${price.toFixed(2)}`;
}

function DetailField({
  label,
  value,
  textColor,
  weight = 1,
}: {
  label: string;
  value: string;
  textColor: string;
  weight?: number;
}) {
  return (
    <View style={{ flex: weight, gap: 5 }}>
      <Text style={{ color: textColor, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: textColor, fontSize: 14, lineHeight: 19, fontWeight: '600' }}>{value}</Text>
    </View>
  );
}

function ChekiDetails({ item, showPrice, onNavigate, onSummaryHeightChange, oshiArtistId }: {
  item: ChekiViewerItem;
  showPrice: boolean;
  onNavigate: () => void;
  onSummaryHeightChange: (height: number) => void;
  oshiArtistId?: string | null;
}) {
  const { colors, isDark } = useAppTheme();
  const textColor = isDark ? colors.white : colors.text;
  const dateText = item.date ? formatDate(item.date) : '日期未填写';
  const artistId = item.artistId;
  const artistName = item.artistName ?? '未关联艺人';
  const notesText = item.notes?.trim();

  return (
    <ReadingContainer style={{ gap: 20 }}>
      <View
        testID="cheki-details-summary"
        onLayout={({ nativeEvent }) => onSummaryHeightChange(nativeEvent.layout.height)}
        style={{ gap: 16 }}
      >
        <TouchableOpacity
          disabled={artistId == null}
          accessibilityRole={artistId != null ? 'link' : undefined}
          accessibilityLabel={artistId != null ? `查看艺人 ${artistName}` : undefined}
          onPress={artistId != null ? () => {
            onNavigate();
            router.navigate(`/artists/${artistId}`);
          } : undefined}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <OshiAvatar source={resolveAvatarSource(item.artistAvatarUri ?? null)} size={44}
            isOshi={artistId != null && artistId === oshiArtistId} name={item.artistName} />
          <Text style={{ flex: 1, color: textColor, fontSize: 18, lineHeight: 24, fontWeight: '700' }}>{artistName}</Text>
          {artistId != null ? <AppIcon name="disclosure" variant="forward" size={16} color={textColor} /> : null}
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <DetailField label="日期" value={dateText} textColor={textColor} weight={1.4} />
          <DetailField label="规格" value={item.spec ? getChekiSpecLabel(item.spec) : '未记录'} textColor={textColor} />
          {showPrice ? <DetailField label="单价" value={formatPrice(item.price)} textColor={textColor} /> : null}
        </View>
        {item.eventTitle ? (
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <Text style={{ color: textColor, fontSize: 12 }}>活动</Text>
            <Text style={{ flex: 1, color: textColor, fontSize: 14, lineHeight: 20 }}>{item.eventTitle}</Text>
          </View>
        ) : null}
        <ChekiItemTagLinks itemId={item.itemId ?? item.id} onNavigate={onNavigate} />
        <TouchableOpacity
          accessibilityRole="link"
          accessibilityLabel="查看所属记录"
          onPress={() => { onNavigate(); router.navigate(`/cheki/records/${item.recordId}`); }}
          style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(textColor, 0.3), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
        >
          <Text style={{ flexShrink: 1, color: textColor, fontSize: 14, fontWeight: '700' }}>查看所属记录</Text>
          <AppIcon name="disclosure" variant="forward" size={16} color={textColor} />
        </TouchableOpacity>
      </View>
      {notesText ? (
        <View testID="cheki-details-notes" style={{ borderTopWidth: 1, borderTopColor: withAlpha(textColor, 0.2), paddingTop: 12, gap: 8 }}>
          <Text accessibilityRole="header" style={{ color: textColor, fontSize: 13, fontWeight: '700' }}>备注</Text>
          <Text style={{ color: textColor, fontSize: 14, lineHeight: 21 }}>{notesText}</Text>
        </View>
      ) : null}
    </ReadingContainer>
  );
}

export function ChekiViewerModal({
  visible,
  items,
  selectedId,
  onClose,
  onEdit,
  onDelete,
  onToggleFavorite,
  showPrice = true,
  oshiArtistId,
  initialTransitionOrigin,
  getTransitionOrigin,
}: ChekiViewerModalProps) {
  return (
    <FullscreenImageViewer
      visible={visible}
      items={items}
      selectedId={selectedId}
      onClose={onClose}
      onEdit={(item) => {
        onClose();
        onEdit(item);
      }}
      onDelete={onDelete
        ? (item) => {
          onClose();
          onDelete(item);
        }
        : undefined}
      isFavorite={(item) => item.isFavorite === true}
      onToggleFavorite={onToggleFavorite}
      getAlternateItem={(item) => {
        if (item.side === 'front' && item.backPhotoUri) {
          return { ...item, photoUri: item.backPhotoUri, side: 'back' as const };
        }
        if (item.side === 'back' && item.frontPhotoUri) {
          return { ...item, photoUri: item.frontPhotoUri, side: 'front' as const };
        }
        return null;
      }}
      getSideLabel={(item) => item.side === 'back' ? '背面' : '正面'}
      getAlternateActionLabel={(item) => item.side === 'back' ? '查看正面' : '查看背面'}
      getDetailSummary={(item) => item.date ? formatDate(item.date) : '日期未填写'}
      hasAdditionalDetails={(item) => Boolean(item.notes?.trim())}
      renderDetails={(item, onSummaryHeightChange) => (
        <ChekiDetails oshiArtistId={oshiArtistId} item={item} showPrice={showPrice}
          onNavigate={onClose} onSummaryHeightChange={onSummaryHeightChange} />
      )}
      initialTransitionOrigin={initialTransitionOrigin}
      getTransitionOrigin={getTransitionOrigin}
    />
  );
}
