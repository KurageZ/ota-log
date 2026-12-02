import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Platform, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { WebView, WebViewNavigation } from 'react-native-webview';
import { AppIcon } from '../src/components/AppIcon';
import {
  clearWeiboCookieFile,
  loadWeiboCookie,
  saveWeiboCookie,
} from '../src/utils/weibo/cookieStore';
import { clearWeiboCookies, mirrorWebViewToFetch, readFetchCookies } from '../src/utils/weibo/cookieBridge';
import { fetchLoggedInWeiboUrl } from '../src/utils/weibo/fetchFollowing';
import { useAppTheme } from '../src/theme/appTheme';

export default function WeiboScreen() {
  const { colors } = useAppTheme();
  const [cookie, setCookie] = useState('');
  const [webViewUrl, setWebViewUrl] = useState('');
  const [webViewNav, setWebViewNav] = useState('');
  const [saving, setSaving] = useState(false);
  const hasCookie = cookie.trim().length > 0;

  useEffect(() => {
    loadWeiboCookie().then((storedCookie) => {
      if (storedCookie) {
        setCookie(storedCookie);
      }
    }).catch((error: unknown) => {
      console.error('读取微博登录状态失败', error);
      Alert.alert('读取登录状态失败，请重试');
    });
  }, []);

  const handleLogin = useCallback(async () => {
    setWebViewUrl('https://m.weibo.cn');
    setWebViewNav('');
  }, []);

  const handleLoginDone = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      const freshCookie = await mirrorWebViewToFetch();
      if (!freshCookie) {
        Alert.alert('请先完成微博登录或验证');
        return;
      }

      const account = await fetchLoggedInWeiboUrl(freshCookie, false);
      if (!account.ok) {
        Alert.alert(account.kind === 'captcha'
          ? '请先完成微博登录或验证'
          : '暂时无法检查登录状态，请重试');
        return;
      }
      const verifiedCookie = await readFetchCookies();
      await saveWeiboCookie(verifiedCookie);
      setCookie(verifiedCookie);
      setWebViewUrl('');
      setWebViewNav('');
    } catch {
      Alert.alert('保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }, [saving]);

  const handleLoginCancel = useCallback(() => {
    if (saving) return;
    setWebViewUrl('');
    setWebViewNav('');
  }, [saving]);

  const handleClearCookie = useCallback(() => {
    Alert.alert('清除登录状态？', '下次使用时需重新登录。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清除',
        style: 'destructive',
        onPress: async () => {
          try {
            await clearWeiboCookies();
            await clearWeiboCookieFile();
            setCookie('');
          } catch {
            Alert.alert('清除失败，请重试');
          }
        },
      },
    ]);
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.screen }} edges={['bottom']}>
      <Stack.Screen options={{ title: '微博登录', headerTitleAlign: 'center' }} />
      <View style={{ flex: 1, padding: 16 }}>
        <View
          style={{
            backgroundColor: colors.card,
            borderRadius: 16,
            padding: 16,
            shadowColor: colors.shadow,
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.07,
            shadowRadius: 6,
            elevation: 2,
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 }}>
            微博登录
          </Text>
          <Text style={{ fontSize: 13, lineHeight: 20, color: colors.textSecondary }}>
            用于解析微博内容和导入关注。登录信息仅保存在本机。
          </Text>

          <View
            style={{
              marginTop: 16,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: hasCookie ? colors.success : colors.inputBorder,
              backgroundColor: hasCookie ? colors.successSoft : colors.cardAlt,
              padding: 14,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: hasCookie ? colors.success : colors.input,
                  marginRight: 10,
                }}
              >
                <AppIcon
                  name={hasCookie ? 'statusCompleted' : 'info'}
                  size={16}
                  color={hasCookie ? colors.white : colors.textSecondary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: hasCookie ? colors.success : colors.text,
                  }}
                >
                  {hasCookie ? '已保存登录状态' : '未保存登录状态'}
                </Text>
              </View>
            </View>
          </View>

          <TouchableOpacity
            onPress={handleLogin}
            activeOpacity={0.72}
            style={{
              marginTop: 12,
              minHeight: 48,
              borderRadius: 14,
              backgroundColor: colors.accent,
              paddingHorizontal: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <AppIcon name={hasCookie ? 'refresh' : 'login'} size={18} color={colors.onAccent} />
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.onAccent }}>
              {hasCookie ? '打开微博' : '去登录微博'}
            </Text>
          </TouchableOpacity>

          {hasCookie ? (
            <TouchableOpacity
              onPress={handleClearCookie}
              activeOpacity={0.6}
              style={{
                marginTop: 8,
                minHeight: 36,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <AppIcon name="trash" size={15} color={colors.danger} />
              <Text style={{ fontSize: 14, fontWeight: '600', color: colors.danger }}>
                清除登录状态
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <Modal
        visible={!!webViewUrl}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={handleLoginCancel}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.screen }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.inputBorder,
              backgroundColor: colors.card,
            }}
          >
            <TouchableOpacity onPress={handleLoginCancel} activeOpacity={0.6} disabled={saving}>
              <Text style={{ color: colors.textSecondary, fontSize: 15 }}>取消</Text>
            </TouchableOpacity>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>微博登录</Text>
              <Text
                numberOfLines={1}
                style={{ color: colors.textMuted, fontSize: 11, marginTop: 2, maxWidth: 220 }}
              >
                {webViewNav || webViewUrl}
              </Text>
            </View>
            <TouchableOpacity onPress={handleLoginDone} activeOpacity={0.6} disabled={saving}>
              <Text style={{ color: colors.accent, fontSize: 15, fontWeight: '700' }}>
                {saving ? '保存中…' : '保存'}
              </Text>
            </TouchableOpacity>
          </View>

          {webViewUrl ? (
            <WebView
              source={{ uri: webViewUrl }}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              // iOS: 保留默认持久化 WKWebsiteDataStore，CookieManager.get(url, true)
              // 才能读到 WebView 登录后写入的 Cookie（cacheEnabled={false} 会让
              // react-native-webview 切换到非持久 store，导致 iOS 读不到 Cookie）。
              // Android 继续沿用原来的关闭缓存行为。
              cacheEnabled={Platform.OS === 'android' ? false : undefined}
              onNavigationStateChange={(nav: WebViewNavigation) => setWebViewNav(nav.url)}
              userAgent={
                'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1'
              }
            />
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
