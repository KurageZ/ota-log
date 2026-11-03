import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Keyboard,
  Linking,
  Platform,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { NativeTextToolbar } from '../../src/components/native-text-toolbar';
import { MenuCard, MenuRowSeparator } from '../../src/components/SettingsMenu';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppSwitch } from '../../src/components/AppSwitch';
import { ReadingContainer } from '../../src/components/adaptive/AppContainers';
import Clipboard from '@react-native-clipboard/clipboard';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../src/components/AppIcon';
import { useDB } from '../../src/context/DBContext';
import type { Artist } from '../../src/types/models';
import { useAppTheme } from '../../src/theme/appTheme';
import { loadWeiboCookie } from '../../src/utils/weibo/cookieStore';
import {
  fetchWeiboFollowingPage,
  fetchLoggedInWeiboUrl,
  type WeiboFollowingUser,
} from '../../src/utils/weibo/fetchFollowing';
import { cleanOfficialSuffix, fetchWeiboUser } from '../../src/utils/weibo/fetchUser';
import { findExistingWeiboUserIds } from '../../src/utils/weibo/importFollowing';
import { showFailureAlert } from '../../src/utils/failureAlert';

type AccountSource = 'account' | 'last' | 'other';

const LAST_URL_KEY = 'weiboFollowing.lastUrl';

export default function WeiboFollowingScreen() {
  const db = useDB();
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [initialized, setInitialized] = useState(false);
  const [url, setUrl] = useState('');
  const [lastUrl, setLastUrl] = useState('');
  const [source, setSource] = useState<AccountSource | null>(null);
  const [showingResults, setShowingResults] = useState(false);
  const [filterMutual, setFilterMutual] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState('');
  const requestInFlight = useRef(false);
  const [cookie, setCookie] = useState('');
  const [queriedCookie, setQueriedCookie] = useState<string | null>(null);
  const [users, setUsers] = useState<WeiboFollowingUser[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [favoriteUserIds, setFavoriteUserIds] = useState<Set<string>>(new Set());
  const [ownerName, setOwnerName] = useState('');
  const [searchedUrl, setSearchedUrl] = useState('');
  const [containerId, setContainerId] = useState('');
  const [page, setPage] = useState(0);
  const [followingCount, setFollowingCount] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [importing, setImporting] = useState(false);
  const canLoadMoreRef = useRef(false);

  const activeSource = source ?? (cookie ? 'account' : lastUrl ? 'last' : 'other');

  const canFilterMutual = queriedCookie === cookie;
  const filteringMutual = filterMutual && canFilterMutual;
  const visibleUsers = useMemo(
    () => filteringMutual ? users.filter((user) => !user.isMutual) : users,
    [filteringMutual, users],
  );
  const visibleIds = useMemo(() => new Set(visibleUsers.map((user) => user.id)), [visibleUsers]);

  const existingUserIds = useMemo(
    () => findExistingWeiboUserIds(users, artists),
    [artists, users],
  );
  const selectedCount = useMemo(
    () => [...selectedUserIds].filter((id) => !existingUserIds.has(id) && visibleIds.has(id)).length,
    [existingUserIds, selectedUserIds, visibleIds],
  );
  const favoriteCount = useMemo(
    () => [...favoriteUserIds].filter((id) => selectedUserIds.has(id) && visibleIds.has(id) && !existingUserIds.has(id)).length,
    [favoriteUserIds, selectedUserIds, visibleIds, existingUserIds],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void Promise.all([loadWeiboCookie(), db.artists.findAll(), AsyncStorage.getItem(LAST_URL_KEY)])
        .then(([nextCookie, nextArtists, savedUrl]) => {
          if (!active) return;
          setCookie(nextCookie);
          setArtists(nextArtists);
          setLastUrl(savedUrl ?? '');
        })
        .catch((error) => {
          if (!active) return;
          showFailureAlert({ title: '读取账号状态失败', reason: String(error), nextStep: '可重新进入页面，或输入其他账号的链接。' });
        })
        .finally(() => {
          if (active) setInitialized(true);
        });
      return () => {
        active = false;
      };
    }, [db.artists]),
  );

  const showQueryFailure = useCallback((kind: 'captcha' | 'error', message?: string) => {
    if (kind === 'captcha') {
      showFailureAlert({
        title: '需要微博登录',
        reason: '微博要求登录或安全验证，也可能暂时限制了访问。',
        nextStep: '请稍后重试；也可打开微博登录页完成验证，再返回继续。',
        buttons: [
          { text: '取消', style: 'cancel' },
          { text: '去登录', onPress: () => router.push('/weibo') },
        ],
      });
      return;
    }

    showFailureAlert({
      title: '查询失败',
      reason: message || '未能读取该用户的关注列表。',
      nextStep: '请确认链接是带数字 UID 的微博用户主页，并稍后重试。',
    });
  }, []);

  const handlePaste = useCallback(async () => {
    const value = (await Clipboard.getString()).trim();
    if (value) setUrl(value);
  }, []);

  const handleSearch = useCallback(async () => {
    let trimmed = activeSource === 'last' ? lastUrl : url.trim();
    if ((activeSource !== 'account' && !trimmed) || requestInFlight.current || importing) return;
    requestInFlight.current = true;

    Keyboard.dismiss();
    setLoading(true);
    try {
      if (activeSource === 'account') {
        const account = await fetchLoggedInWeiboUrl(cookie);
        if (!account.ok) {
          showQueryFailure(account.kind, account.message);
          return;
        }
        trimmed = account.url;
      }
      const [profile, following] = await Promise.all([
        fetchWeiboUser(trimmed, cookie),
        fetchWeiboFollowingPage({ userUrl: trimmed, cookie, page: 1 }),
      ]);

      if (!following.ok) {
        showQueryFailure(following.kind, following.message);
        return;
      }

      setUsers(following.users);
      setQueriedCookie(cookie);
      setSelectedUserIds(new Set());
      setFavoriteUserIds(new Set());
      setLoadMoreError('');
      canLoadMoreRef.current = false;
      setLastUrl(trimmed);
      try {
        await AsyncStorage.setItem(LAST_URL_KEY, trimmed);
      } catch (error) {
        showFailureAlert({ title: '保存上次链接失败', reason: String(error), nextStep: '本次查询不受影响，下次可手动输入链接。' });
      }
      setOwnerName(profile.ok ? profile.screen_name : '该用户');
      setSearchedUrl(trimmed);
      setContainerId(following.containerId);
      setPage(1);
      const nextFollowingCount = profile.ok ? profile.following_count : null;
      setFollowingCount(nextFollowingCount);
      setHasMore(following.hasMore);
      setShowingResults(true);
    } catch (error) {
      showQueryFailure('error', String(error));
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  }, [activeSource, cookie, importing, lastUrl, showQueryFailure, url]);

  const toggleUser = useCallback((id: string) => {
    if (existingUserIds.has(id) || importing) return;
    const nextSelected = new Set(selectedUserIds);
    if (nextSelected.has(id)) {
      nextSelected.delete(id);
      const nextFavorites = new Set(favoriteUserIds);
      nextFavorites.delete(id);
      setFavoriteUserIds(nextFavorites);
    } else {
      nextSelected.add(id);
    }
    setSelectedUserIds(nextSelected);
  }, [existingUserIds, favoriteUserIds, importing, selectedUserIds]);

  const toggleFavorite = useCallback((id: string) => {
    if (existingUserIds.has(id) || importing) return;
    const nextFavorites = new Set(favoriteUserIds);
    if (nextFavorites.has(id)) {
      nextFavorites.delete(id);
    } else {
      nextFavorites.add(id);
      setSelectedUserIds(new Set(selectedUserIds).add(id));
    }
    setFavoriteUserIds(nextFavorites);
  }, [existingUserIds, favoriteUserIds, importing, selectedUserIds]);

  const handleImport = useCallback(async () => {
    if (selectedCount === 0 || importing || requestInFlight.current) return;

    const selectedUsers = visibleUsers.filter(
      (user) => selectedUserIds.has(user.id) && !existingUserIds.has(user.id),
    );
    if (selectedUsers.length === 0) return;

    setImporting(true);
    const succeeded: WeiboFollowingUser[] = [];
    const succeededArtists: Artist[] = [];
    const failed: Array<{ user: WeiboFollowingUser; message: string }> = [];
    try {
      for (const user of selectedUsers) {
        try {
          const artist = await db.artists.create({
            name: cleanOfficialSuffix(user.screenName) || user.screenName,
            avatar_uri: user.avatarUrl,
            url: user.profileUrl,
            is_favorite: favoriteUserIds.has(user.id) ? 1 : 0,
          });
          succeeded.push(user);
          succeededArtists.push(artist);
        } catch (error) {
          failed.push({
            user,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }

      const nextArtists = await db.artists.findAll();
      setArtists(nextArtists);

      const importedFavoriteCount = succeeded.filter((user) => favoriteUserIds.has(user.id)).length;
      if (failed.length === 0) {
        Alert.alert(
          '加入完成',
          importedFavoriteCount > 0
            ? `已加入 ${succeeded.length} 个艺人，其中 ${importedFavoriteCount} 个已收藏。`
            : `已将 ${succeeded.length} 个微博账号加入艺人数据库。`,
        );
      } else {
        const failedNames = failed.slice(0, 10).map(({ user }) => user.screenName).join('、');
        const remainingCount = failed.length - 10;
        Alert.alert(
          '部分加入失败',
          `成功加入 ${succeeded.length} 个艺人，${failed.length} 个未能写入：\n\n${failedNames}${remainingCount > 0 ? ` 等 ${failed.length} 个` : ''}\n\n失败项仍保持勾选，可直接重试。`,
        );
      }
    } catch (error) {
      setArtists((current) => {
        const nextById = new Map(current.map((artist) => [artist.id, artist]));
        for (const artist of succeededArtists) nextById.set(artist.id, artist);
        return [...nextById.values()];
      });
      showFailureAlert({
        title: '刷新失败',
        reason: '导入已完成，但艺人列表刷新失败。',
        nextStep: '请返回后重新进入此页面查看最新数据。',
        details: error,
      });
    } finally {
      const succeededIds = new Set(succeeded.map((user) => user.id));
      setSelectedUserIds((current) => {
        const next = new Set(current);
        for (const id of succeededIds) next.delete(id);
        return next;
      });
      setFavoriteUserIds((current) => {
        const next = new Set(current);
        for (const id of succeededIds) next.delete(id);
        return next;
      });
      setImporting(false);
    }
  }, [
    db.artists,
    existingUserIds,
    favoriteUserIds,
    importing,
    selectedCount,
    selectedUserIds,
    visibleUsers,
  ]);

  const handleLoadMore = useCallback(async () => {
    if (!showingResults || !searchedUrl || !containerId || !hasMore || requestInFlight.current || importing) return;
    requestInFlight.current = true;
    setLoadMoreError('');
    setLoadingMore(true);

    try {
      // Keep consecutive page requests apart instead of hammering the endpoint.
      await new Promise((resolve) => setTimeout(resolve, 800));
      const result = await fetchWeiboFollowingPage({
        userUrl: searchedUrl,
        cookie,
        page: page + 1,
        containerId,
      });
      if (!result.ok) {
        setLoadMoreError(result.kind === 'captcha'
          ? '微博要求登录或验证，请稍后重试，或重新登录后继续。'
          : result.message || '加载失败，请重试');
        return;
      }

      const existingIds = new Set(users.map((user) => user.id));
      const additions = result.users.filter((user) => !existingIds.has(user.id));
      setUsers((current) => [...current, ...additions]);
      setPage((current) => current + 1);
      setHasMore(result.hasMore && additions.length > 0);
    } catch (error) {
      setLoadMoreError(String(error));
    } finally {
      requestInFlight.current = false;
      setLoadingMore(false);
    }
  }, [
    containerId,
    cookie,
    hasMore,
    importing,
    page,
    searchedUrl,
    showingResults,
    users,
  ]);

  const handleEndReached = useCallback(() => {
    if (!showingResults || !canLoadMoreRef.current || loadMoreError) return;
    canLoadMoreRef.current = false;
    void handleLoadMore();
  }, [handleLoadMore, loadMoreError, showingResults]);

  const renderUser = useCallback(({ item }: { item: WeiboFollowingUser }) => {
    const alreadyExists = existingUserIds.has(item.id);
    const selected = alreadyExists || selectedUserIds.has(item.id);
    const favorite = favoriteUserIds.has(item.id);

    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 13,
          borderBottomWidth: 1,
          borderBottomColor: colors.divider,
          backgroundColor: selected ? colors.accentSofter : colors.card,
        }}
      >
        <TouchableOpacity
          activeOpacity={0.65}
          disabled={alreadyExists || importing}
          onPress={() => toggleUser(item.id)}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            opacity: alreadyExists ? 0.72 : 1,
          }}
        >
          <AppIcon
            name="checkbox"
            variant={selected ? 'selected' : 'unselected'}
            size={22}
            color={selected ? colors.accent : colors.chevron}
            style={{ marginRight: 12 }}
          />

          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.accentSoft,
              marginRight: 12,
            }}
          >
            {item.avatarUrl ? (
              <Image source={{ uri: item.avatarUrl }} style={{ width: 44, height: 44 }} />
            ) : (
              <AppIcon name="artist" size={21} color={colors.accent} />
            )}
          </View>

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 15, fontWeight: '700', color: colors.text }}
            >
              {item.screenName}
            </Text>
            {alreadyExists ? (
              <Text style={{ marginTop: 3, fontSize: 12, fontWeight: '700', color: colors.accent }}>
                已在艺人数据库中
              </Text>
            ) : item.description ? (
              <Text
                numberOfLines={2}
                style={{ marginTop: 3, fontSize: 12, lineHeight: 17, color: colors.textSecondary }}
              >
                {item.description}
              </Text>
            ) : null}
          </View>
        </TouchableOpacity>

        {!alreadyExists ? (
          <TouchableOpacity
            activeOpacity={0.6}
            disabled={importing}
            onPress={() => toggleFavorite(item.id)}
            accessibilityLabel={`${favorite ? '取消收藏' : '加入收藏'} ${item.screenName}`}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={{ marginLeft: 10, padding: 4, opacity: importing ? 0.45 : 1 }}
          >
            <AppIcon
              name="favorite"
              variant={favorite ? 'active' : 'inactive'}
              size={19}
              color={favorite ? colors.oshiBadgeBg : colors.chevron}
            />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          activeOpacity={0.6}
          onPress={() => Linking.openURL(item.profileUrl)}
          accessibilityLabel={`打开 ${item.screenName} 的微博主页`}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={{ marginLeft: 12, padding: 4 }}
        >
          <AppIcon name="externalLink" size={17} color={colors.chevron} />
        </TouchableOpacity>
      </View>
    );
  }, [
    colors,
    existingUserIds,
    favoriteUserIds,
    importing,
    selectedUserIds,
    toggleFavorite,
    toggleUser,
  ]);

  const controlsDisabled = !initialized || loading || loadingMore || importing;
  const canRead = activeSource === 'account' ? Boolean(cookie) : activeSource === 'last' ? Boolean(lastUrl) : Boolean(url.trim());
  const headerAction = showingResults
    ? {
        label: importing ? '正在加入' : selectedCount > 0 ? `加入（${selectedCount}）` : '加入',
        accessibilityLabel: `加入艺人数据库（${selectedCount}，收藏 ${favoriteCount}）`,
        disabled: selectedCount === 0 || controlsDisabled,
        onPress: handleImport,
        tintColor: colors.accent,
      }
    : {
        label: loading ? '读取中' : '读取',
        accessibilityLabel: '读取关注',
        disabled: !canRead || controlsDisabled,
        onPress: handleSearch,
        tintColor: colors.accent,
      };

  const listHeader = !initialized ? (
    <ReadingContainer style={{ paddingVertical: 40 }}>
      <ActivityIndicator accessibilityLabel="正在读取账号状态" color={colors.accent} />
    </ReadingContainer>
  ) : showingResults ? (
    <ReadingContainer style={{ paddingTop: 20, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: colors.heading }}>
          {ownerName} 的关注
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="更换账号"
          disabled={controlsDisabled}
          onPress={() => setShowingResults(false)}
          style={{ minHeight: 44, justifyContent: 'center', opacity: controlsDisabled ? 0.45 : 1 }}
        >
          <Text style={{ fontSize: 13, color: colors.accent }}>更换账号</Text>
        </TouchableOpacity>
      </View>
      <Text style={{ fontSize: 12, lineHeight: 18, color: colors.textSecondary }}>
        已读取 {users.length} 个{filteringMutual ? ` · 已过滤 ${users.length - visibleUsers.length} 个互关` : ''}
        {followingCount === null ? '' : ` · 微博显示关注 ${followingCount} 个`}
        {' · '}已存在 {existingUserIds.size} 个
      </Text>
      <Text style={{ marginTop: 6, fontSize: 12, lineHeight: 18, color: colors.textSecondary }}>
        勾选要加入的艺人，点心形可同时收藏。
      </Text>
      <View style={{ marginTop: 12, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, fontSize: 14, color: colors.text }}>过滤互相关注</Text>
        <AppSwitch
          accessibilityLabel="过滤互相关注"
          value={filteringMutual}
          onValueChange={setFilterMutual}
          disabled={importing || !canFilterMutual}
          trackColor={{ false: colors.inputBorder, true: colors.accent }}
        />
      </View>
      <Text style={{ fontSize: 12, lineHeight: 18, color: colors.textSecondary }}>
        {canFilterMutual
          ? '仅隐藏与登录账号明确互关的人。微博可能限制可读取的关注范围。'
          : '登录状态已变化，请更换账号并重新读取后使用互关过滤。'}
      </Text>
      {loadMoreError ? (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={controlsDisabled}
          onPress={() => router.push('/weibo')}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 13, color: colors.accent }}>登录微博 / 完成验证</Text>
        </TouchableOpacity>
      ) : null}
    </ReadingContainer>
  ) : (
    <ReadingContainer style={{ paddingTop: 28, paddingBottom: 20 }}>
      <Text style={{ fontSize: 21, fontWeight: '600', color: colors.heading }}>读取谁的关注？</Text>
      <Text style={{ marginTop: 8, marginBottom: 24, fontSize: 13, lineHeight: 20, color: colors.textSecondary }}>
        选好账号，再勾选想加入的艺人。
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="选择微博账号">
        <MenuCard>
          {([
            { id: 'account', label: '我的微博', description: cookie ? '使用已保存的登录状态' : '请先登录微博', icon: 'profile', disabled: !cookie },
            { id: 'last', label: '上次使用的账号', description: lastUrl || '尚无查询记录', icon: 'weibo', disabled: !lastUrl },
            { id: 'other', label: '其他账号', description: '输入微博主页链接', icon: 'link', disabled: false },
          ] as const).map((option, index) => (
            <View key={option.id}>
              <TouchableOpacity
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ checked: activeSource === option.id, disabled: option.disabled || controlsDisabled }}
                disabled={option.disabled || controlsDisabled}
                onPress={() => setSource(option.id)}
                activeOpacity={0.6}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, opacity: option.disabled || controlsDisabled ? 0.45 : 1 }}
              >
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                  <AppIcon name={option.icon} size={18} color={colors.textSecondary} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 15, fontWeight: '500', color: colors.text }}>{option.label}</Text>
                  <Text numberOfLines={2} style={{ marginTop: 3, fontSize: 12, lineHeight: 17, color: colors.textSecondary }}>{option.description}</Text>
                </View>
                <AppIcon name="radio" variant={activeSource === option.id ? 'selected' : 'unselected'} size={20} color={activeSource === option.id ? colors.accent : colors.chevron} secondaryColor={colors.onAccent} />
              </TouchableOpacity>
              {index < 2 ? <MenuRowSeparator leadingInset={64} /> : null}
            </View>
          ))}
        </MenuCard>
      </View>
      {activeSource === 'other' ? (
        <View style={{ marginTop: 20 }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>微博主页</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.inputBorder }}>
            <TextInput
              editable={!controlsDisabled}
              value={url}
              onChangeText={setUrl}
              accessibilityLabel="微博主页链接"
              placeholder="https://weibo.com/u/…"
              placeholderTextColor={colors.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="search"
              onSubmitEditing={handleSearch}
              style={{ flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 14, paddingRight: 12, fontSize: 16, color: colors.text }}
            />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="粘贴链接" disabled={controlsDisabled} onPress={handlePaste} style={{ minWidth: 44, minHeight: 48, justifyContent: 'center', alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 13, color: colors.accent }}>粘贴</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="管理微博登录"
        disabled={controlsDisabled}
        onPress={() => router.push('/weibo')}
        style={{ marginTop: 16, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: controlsDisabled ? 0.45 : 1 }}
      >
        <Text style={{ flex: 1, fontSize: 13, color: colors.textSecondary }}>{cookie ? '管理微博登录' : '登录微博'}</Text>
        <AppIcon name="disclosure" variant="forward" size={14} color={colors.chevron} />
      </TouchableOpacity>
      {searchedUrl ? (
        <TouchableOpacity accessibilityRole="button" disabled={controlsDisabled} onPress={() => setShowingResults(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontSize: 13, color: colors.accent }}>返回上次结果</Text>
        </TouchableOpacity>
      ) : null}
      {loading ? (
        <View accessibilityRole="progressbar" style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={{ fontSize: 13, color: colors.textSecondary }}>正在读取关注列表…</Text>
        </View>
      ) : null}
    </ReadingContainer>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.screen }}>
      <Stack.Screen options={{
        title: '微博关注导入',
        ...(Platform.OS !== 'ios' ? {
          headerRight: () => (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={headerAction.accessibilityLabel}
              disabled={headerAction.disabled}
              onPress={headerAction.onPress}
              style={{ minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', opacity: headerAction.disabled ? 0.45 : 1 }}
            >
              <Text style={{ fontSize: 15, fontWeight: '600', color: colors.accent }}>{headerAction.label}</Text>
            </TouchableOpacity>
          ),
        } : {}),
      }} />
      <NativeTextToolbar right={headerAction} />
      <FlatList
        data={showingResults ? visibleUsers : []}
        keyExtractor={(item) => item.id}
        renderItem={renderUser}
        extraData={{ selectedUserIds, favoriteUserIds, existingUserIds, importing }}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          showingResults && !loading ? (
            <View style={{ alignItems: 'center', paddingHorizontal: 32, paddingVertical: 42 }}>
              <AppIcon name="artists" size={34} color={colors.textMuted} />
              <Text style={{ marginTop: 12, fontSize: 14, fontWeight: '700', color: colors.text }}>
                {users.length > 0 ? '当前账号均已被过滤' : '没有读取到关注账号'}
              </Text>
              <Text style={{ marginTop: 6, fontSize: 12.5, lineHeight: 19, textAlign: 'center', color: colors.textSecondary }}>
                {users.length > 0 ? '可以关闭互关过滤，或继续加载更多账号。' : '该用户可能没有公开关注列表，或微博限制了可查询范围。'}
              </Text>
            </View>
          ) : undefined
        }
        ListFooterComponent={
          showingResults && users.length > 0 ? (
            <TouchableOpacity
              onPress={handleLoadMore}
              disabled={loading || loadingMore || !hasMore || importing}
              style={{
                alignSelf: 'center',
                maxWidth: '100%',
                marginTop: 16,
                marginBottom: 12,
                paddingHorizontal: 18,
                paddingVertical: 11,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
              }}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <AppIcon
                  name={hasMore ? 'disclosure' : 'statusCompleted'}
                  variant={hasMore ? 'down' : undefined}
                  size={17}
                  color={hasMore ? colors.textMuted : colors.success}
                />
              )}
              <Text
                style={{
                  flexShrink: 1,
                  fontSize: 13,
                  fontWeight: '700',
                  color: loadingMore
                    ? colors.accent
                    : hasMore
                      ? colors.textMuted
                      : colors.success,
                }}
              >
                {loadingMore ? '正在加载更多' : loadMoreError ? `${loadMoreError} 点击重试` : hasMore ? '点击或继续下滑加载更多' : '加载完成'}
              </Text>
            </TouchableOpacity>
          ) : undefined
        }
        onScrollBeginDrag={() => {
          if (showingResults) canLoadMoreRef.current = true;
        }}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.02}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 24,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}
