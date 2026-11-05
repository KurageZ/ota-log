import { Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../theme/appTheme';
import { AppIcon } from './AppIcon';
import { OshiAvatar } from './Oshi';
import { resolveAvatarSource } from '../utils/avatarSource';
import { ChekiGridThumbnail } from './ChekiAlbumThumbnail';
import type { Artist } from '../types/models';

type TagCardProps = {
  name: string;
  count: number;
  width: number;
  disabled?: boolean;
  onPress: () => void;
} & ({ kind: 'artist'; artists: Artist[] } | { kind: 'cheki'; previews: string[] });

export function TagCard(props: TagCardProps) {
  const { name, count, width, disabled = false, onPress } = props;
  const { colors } = useAppTheme();
  const artists = props.kind === 'artist' ? props.artists : [];
  const previews = props.kind === 'cheki' ? props.previews : [];
  const subtitle = `收录 ${count} ${props.kind === 'artist' ? '位艺人' : '张'}`;
  return <TouchableOpacity accessibilityRole="button"
    accessibilityLabel={props.kind === 'artist' ? `查看标签${name}，${subtitle}` : `${name}，${subtitle}`}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} activeOpacity={0.7}
    style={{ width, gap: 6, opacity: disabled ? 0.5 : 1 }}>
    {props.kind === 'artist' ? <>
          <View accessible={false} importantForAccessibility="no-hide-descendants"
            style={{ width, aspectRatio: 1, borderRadius: 14, backgroundColor: colors.card,
              borderWidth: 1, borderColor: colors.divider, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <View style={{ width: width * 0.8, flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {artists.length ? artists.slice(0, 4).map((artist) => <OshiAvatar key={artist.id}
                source={resolveAvatarSource(artist.avatar_uri)} name={artist.name}
                size={artists.length === 1 ? width * 0.6 : (width * 0.8 - 8) / 2} isOshi={false} />
              ) : <AppIcon name="artists" size={32} color={colors.textMuted} />}
            </View>
          </View>
    </> : <>
          <View style={{ width, aspectRatio: 1, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.divider, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {previews.length ? (
              <View style={{ width: width * 0.76, height: width * 0.8, alignItems: 'center', justifyContent: 'center' }}>
                {previews.map((uri, index) => (
                  <View key={index} style={{
                    position: 'absolute',
                    zIndex: previews.length - index,
                    // 以整组叠放的中心定位，避免首图居中后其余图片把重心推向右侧。
                    transform: [{ translateX: (index - (previews.length - 1) / 2) * 5 }, { translateY: -(index - (previews.length - 1) / 2) * 3 }, { rotate: `${(index - (previews.length - 1) / 2) * 3}deg` }],
                    borderRadius: 4,
                    backgroundColor: colors.card,
                    shadowColor: colors.shadow,
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.16,
                    shadowRadius: 4,
                    elevation: 2,
                  }}>
                    <ChekiGridThumbnail uri={uri} width={width * 0.8 * 54 / 86} height={width * 0.8} colors={colors} variant="portrait" />
                  </View>
                ))}
              </View>
            ) : <AppIcon name="camera" size={32} color={colors.textMuted} />}
          </View>
    </>}
    <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{name}</Text>
    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{subtitle}</Text>
  </TouchableOpacity>;
}
