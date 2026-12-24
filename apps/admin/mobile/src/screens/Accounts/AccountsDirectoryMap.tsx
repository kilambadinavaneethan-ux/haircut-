import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  buildFreeMapCommandScript,
  buildFreeMapHtml,
  type FreeMapDiscoveryState,
  type FreeMapRegion,
  type FreeMapShopPin,
  type Language,
  type Profile,
  type Shop,
  UserRole
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingSkeleton,
  ModalSheet,
  SearchBar,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { type AdminBarberItem, type AdminShopStaffItem } from '../../constants/admin';
import {
  type AccountGenderCounts,
  type AdminMapAccountItem,
  type AdminMapRoleFilterStats,
  getAccountMarkerVisual,
  getRolePinVisual
} from '../../utils/accountMapUtils';
import { type AccountGenderFilter } from '../../services/adminAccountsService';
import { AccountMapPreviewCard } from './AccountMapPreviewCard';
import { AccountOverviewDetailModal } from './AccountOverviewDetailModal';
import { tAccounts } from './accountFilters';

interface AccountsDirectoryMapProps {
  mappableAccounts: AdminMapAccountItem[];
  missingLocationCount: number;
  roleStats: AdminMapRoleFilterStats;
  genderCounts: AccountGenderCounts;
  activeExtraFiltersCount: number;
  loading: boolean;
  dataError: string | null;
  roleFilter: 'all' | UserRole;
  genderFilter: AccountGenderFilter;
  searchQuery: string;
  bottomInset: number;
  lang?: Language;
  profiles?: Profile[];
  currentAdminId?: string;
  shops?: Shop[];
  barbers?: AdminBarberItem[];
  shopStaff?: AdminShopStaffItem[];
  referralCounts?: Record<string, number>;
  onChangeRoleFilter: (next: 'all' | UserRole) => void;
  onChangeGenderFilter: (next: AccountGenderFilter) => void;
  onChangeSearchQuery: (next: string) => void;
  onOpenFilters: () => void;
  onSwitchToList: (opts?: { onlyMissingLocation?: boolean }) => void;
  onOpenProvision: () => void;
  onRefresh: () => void;
  onEditRole?: (profile: Profile) => void;
  onManageAccess?: (profile: Profile) => void;
}

const DEFAULT_FALLBACK_REGION: FreeMapRegion = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 18,
  longitudeDelta: 18
};

const CARD_GAP = 12;

function CardGapSeparator() {
  return <View style={styles.cardGap} />;
}

export function AccountsDirectoryMap({
  mappableAccounts,
  missingLocationCount,
  roleStats,
  genderCounts,
  activeExtraFiltersCount,
  loading,
  dataError,
  roleFilter,
  genderFilter,
  searchQuery,
  bottomInset,
  lang = 'en',
  profiles = [],
  currentAdminId,
  shops = [],
  barbers = [],
  shopStaff = [],
  referralCounts = {},
  onChangeRoleFilter,
  onChangeGenderFilter,
  onChangeSearchQuery,
  onOpenFilters,
  onSwitchToList,
  onOpenProvision,
  onRefresh,
  onEditRole,
  onManageAccess
}: AccountsDirectoryMapProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { usableWidth } = useResponsiveLayout();
  const mapSupported = Platform.OS !== 'web';

  const [fullScreen, setFullScreen] = useState(false);
  const [selectedMarkerKey, setSelectedMarkerKey] = useState<string | null>(null);
  const [clusterPickerKeys, setClusterPickerKeys] = useState<string[] | null>(null);
  const [showPreviewStrip, setShowPreviewStrip] = useState(true);
  const [detailAccount, setDetailAccount] = useState<AdminMapAccountItem | null>(null);
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const [genderDropdownOpen, setGenderDropdownOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const webViewRef = useRef<WebView<unknown> | null>(null);
  const webReadyRef = useRef(false);
  const pendingScriptsRef = useRef<string[]>([]);
  const flatListRef = useRef<FlatList<AdminMapAccountItem> | null>(null);
  const lastSwipedKeyRef = useRef<string | null>(null);
  const lastFittedFilterRef = useRef<string>('');
  const hadZeroMarkersForFilterRef = useRef(true);
  const lastSignatureRef = useRef('');

  const cardWidth = Math.round(Math.min(440, usableWidth - 32));
  const snapInterval = cardWidth + CARD_GAP;

  const mapPins = useMemo<FreeMapShopPin[]>(
    () =>
      mappableAccounts.map(acc => {
        const visual = getAccountMarkerVisual(acc.role, acc.gender);
        return {
          id: acc.markerKey,
          latitude: acc.latitude!,
          longitude: acc.longitude!,
          isSelected: acc.markerKey === selectedMarkerKey,
          isDimmed: acc.accountState !== 'active',
          icon: visual.icon,
          color: visual.color,
          genderBadge: visual.genderBadge
        };
      }),
    [mappableAccounts, selectedMarkerKey]
  );

  useEffect(() => {
    if (mappableAccounts.length === 0) {
      setSelectedMarkerKey(null);
      return;
    }
    if (
      !selectedMarkerKey ||
      !mappableAccounts.some(item => item.markerKey === selectedMarkerKey)
    ) {
      setSelectedMarkerKey(mappableAccounts[0].markerKey);
    }
  }, [mappableAccounts, selectedMarkerKey]);

  const tabClearance = Math.max(bottomInset, 10) + tabBarHeight + 12;
  const activeBottomBase = fullScreen ? Math.max(insets.bottom, 12) + 8 : tabClearance;
  const topOverlayHeight = (fullScreen ? Math.max(insets.top, 8) : 0) + (dataError ? 198 : 154);
  const mapBottomPadding =
    showPreviewStrip && mappableAccounts.length > 0
      ? activeBottomBase + 160
      : activeBottomBase + 24;
  const rightControlsBottom =
    showPreviewStrip && mappableAccounts.length > 0
      ? activeBottomBase + 162
      : activeBottomBase + 16;

  const discoveryState = useMemo<FreeMapDiscoveryState>(
    () => ({
      shops: mapPins,
      userLocation: null,
      enableClustering: true,
      padding: {
        top: topOverlayHeight,
        right: 16,
        bottom: mapBottomPadding,
        left: 16
      },
      attributionBottomOffset:
        showPreviewStrip && mappableAccounts.length > 0
          ? activeBottomBase + 158
          : activeBottomBase + 80
    }),
    [
      activeBottomBase,
      mappableAccounts.length,
      mapBottomPadding,
      mapPins,
      showPreviewStrip,
      topOverlayHeight
    ]
  );

  const latestDiscoveryStateRef = useRef(discoveryState);
  latestDiscoveryStateRef.current = discoveryState;

  const buildInitialHtml = () => {
    const first = mappableAccounts[0];
    const initialRegion: FreeMapRegion =
      first && first.latitude != null && first.longitude != null
        ? {
            latitude: first.latitude,
            longitude: first.longitude,
            latitudeDelta: 0.12,
            longitudeDelta: 0.12
          }
        : DEFAULT_FALLBACK_REGION;

    return buildFreeMapHtml({
      mode: 'discovery',
      initialRegion,
      initialDiscoveryState: latestDiscoveryStateRef.current,
      theme: {
        background: theme.colors.background,
        surface: theme.colors.surface,
        ink: theme.colors.ink,
        onInk: theme.colors.onInk,
        accent: theme.colors.accent,
        borderStrong: theme.colors.borderStrong,
        textMuted: theme.colors.textMuted,
        overlay: theme.colors.overlay
      }
    });
  };

  const [webHtml, setWebHtml] = useState<string>(buildInitialHtml);

  const runOrQueueScript = useCallback((script: string) => {
    if (webReadyRef.current && webViewRef.current) {
      webViewRef.current.injectJavaScript(script);
    } else {
      pendingScriptsRef.current.push(script);
    }
  }, []);

  const animateToAccount = useCallback(
    (account: AdminMapAccountItem) => {
      if (!account.hasLocation || account.latitude == null || account.longitude == null) return;
      runOrQueueScript(
        buildFreeMapCommandScript('animateToRegion', {
          region: {
            latitude: account.latitude,
            longitude: account.longitude,
            latitudeDelta: 0.025,
            longitudeDelta: 0.025
          },
          durationMs: 350
        })
      );
    },
    [runOrQueueScript]
  );

  const fitAllMappableAccounts = useCallback(() => {
    if (mappableAccounts.length === 0) return;
    if (mappableAccounts.length === 1) {
      animateToAccount(mappableAccounts[0]);
      return;
    }
    runOrQueueScript(
      buildFreeMapCommandScript('fitToCoordinates', {
        coordinates: mappableAccounts.map(acc => ({
          latitude: acc.latitude!,
          longitude: acc.longitude!
        })),
        options: {
          edgePadding: {
            top: topOverlayHeight + 16,
            right: 28,
            bottom: mapBottomPadding + 16,
            left: 28
          },
          animated: true
        }
      })
    );
  }, [mappableAccounts, animateToAccount, runOrQueueScript, topOverlayHeight, mapBottomPadding]);

  const mappableSignature = useMemo(
    () =>
      mappableAccounts
        .map(
          a =>
            `${a.markerKey}:${a.gender || ''}:${a.latitude?.toFixed(4)}:${a.longitude?.toFixed(4)}`
        )
        .join('|'),
    [mappableAccounts]
  );

  const discoverySignature = `${mappableSignature}|sel:${selectedMarkerKey}|prev:${showPreviewStrip}|fs:${fullScreen}`;
  const latestSignatureRef = useRef(discoverySignature);
  latestSignatureRef.current = discoverySignature;

  useEffect(() => {
    if (!webReadyRef.current || !webViewRef.current) return;
    if (lastSignatureRef.current === discoverySignature) return;
    lastSignatureRef.current = discoverySignature;
    webViewRef.current.injectJavaScript(buildFreeMapCommandScript('syncDiscovery', discoveryState));
  }, [discoverySignature, discoveryState]);

  const fitAllMappableAccountsRef = useRef(fitAllMappableAccounts);
  fitAllMappableAccountsRef.current = fitAllMappableAccounts;

  const filterKey = `${roleFilter}::${genderFilter}::${searchQuery.trim().toLowerCase()}`;
  useEffect(() => {
    if (loading) return;
    if (mappableAccounts.length === 0) {
      hadZeroMarkersForFilterRef.current = true;
      return;
    }
    if (lastFittedFilterRef.current !== filterKey || hadZeroMarkersForFilterRef.current) {
      lastFittedFilterRef.current = filterKey;
      hadZeroMarkersForFilterRef.current = false;
      fitAllMappableAccountsRef.current();
    }
  }, [filterKey, loading, mappableAccounts.length]);

  const handleSelectMarkerFromMap = useCallback(
    (markerKey: string, clusterMemberIds?: string[]) => {
      if (Array.isArray(clusterMemberIds) && clusterMemberIds.length > 1) {
        setClusterPickerKeys(clusterMemberIds);
        return;
      }
      const targetIdx = mappableAccounts.findIndex(item => item.markerKey === markerKey);
      if (targetIdx >= 0) {
        const target = mappableAccounts[targetIdx];
        lastSwipedKeyRef.current = target.markerKey;
        setSelectedMarkerKey(target.markerKey);
        setShowPreviewStrip(true);
        animateToAccount(target);
        flatListRef.current?.scrollToIndex({
          index: targetIdx,
          animated: true,
          viewPosition: 0
        });
      }
    },
    [animateToAccount, mappableAccounts]
  );

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (mappableAccounts.length === 0) return;
    const rawIdx = Math.round(e.nativeEvent.contentOffset.x / snapInterval);
    const clampedIdx = Math.max(0, Math.min(mappableAccounts.length - 1, rawIdx));
    const target = mappableAccounts[clampedIdx];
    if (target) {
      lastSwipedKeyRef.current = target.markerKey;
      setSelectedMarkerKey(target.markerKey);
      animateToAccount(target);
    }
  };

  const handleWebMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        shopId?: string;
        clusterMemberIds?: string[];
        message?: string;
      };
      if (msg.type === 'ready') {
        webReadyRef.current = true;
        setMapError(null);
        lastSignatureRef.current = latestSignatureRef.current;
        webViewRef.current?.injectJavaScript(
          buildFreeMapCommandScript('syncDiscovery', latestDiscoveryStateRef.current)
        );
        if (pendingScriptsRef.current.length > 0) {
          const queued = pendingScriptsRef.current.splice(0);
          queued.forEach(script => {
            webViewRef.current?.injectJavaScript(script);
          });
        }
        return;
      }
      if (msg.type === 'markerPress' && msg.shopId) {
        handleSelectMarkerFromMap(msg.shopId, msg.clusterMemberIds);
        return;
      }
      if (msg.type === 'mapPress') {
        setShowPreviewStrip(false);
        return;
      }
      if (msg.type === 'error' && msg.message) {
        setMapError(msg.message);
      }
    } catch {
      // Ignore malformed payloads
    }
  };

  const handleRetryMap = () => {
    webReadyRef.current = false;
    pendingScriptsRef.current = [];
    lastFittedFilterRef.current = '';
    setMapError(null);
    setWebHtml(buildInitialHtml());
  };

  const roleOptions: Array<{ key: 'all' | UserRole; label: string; count: number }> = [
    { key: 'all', label: tAccounts('all_accounts', lang), count: roleStats.all.total },
    { key: 'customer', label: tAccounts('customers', lang), count: roleStats.customer.total },
    { key: 'owner', label: tAccounts('salon_owners', lang), count: roleStats.owner.total },
    { key: 'staff', label: tAccounts('staff', lang), count: roleStats.staff.total },
    { key: 'admin', label: tAccounts('administrators', lang), count: roleStats.admin.total }
  ];

  const activeRoleLabel =
    roleOptions.find(r => r.key === roleFilter)?.label ?? tAccounts('all_accounts', lang);

  const genderOptions: Array<{ key: AccountGenderFilter; label: string; count: number }> = [
    { key: 'all', label: tAccounts('all_genders', lang), count: genderCounts.all },
    { key: 'male', label: tAccounts('male', lang), count: genderCounts.male },
    { key: 'female', label: tAccounts('female', lang), count: genderCounts.female },
    { key: 'unspecified', label: tAccounts('unspecified', lang), count: genderCounts.unspecified }
  ];

  const activeGenderLabel =
    genderOptions.find(g => g.key === genderFilter)?.label ?? tAccounts('all_genders', lang);

  const clusterAccounts = useMemo(() => {
    if (!clusterPickerKeys) return [];
    const set = new Set(clusterPickerKeys);
    return mappableAccounts.filter(a => set.has(a.markerKey));
  }, [clusterPickerKeys, mappableAccounts]);

  const detailProfile = detailAccount
    ? (profiles.find(p => p.id === detailAccount.id) ?? null)
    : null;

  const renderMapLayer = (isExpanded: boolean) => (
    <View style={styles.flex}>
      {!mapSupported ? (
        <View
          style={[
            styles.unsupportedWrap,
            {
              paddingTop: topOverlayHeight + 16,
              paddingBottom: activeBottomBase + 16,
              backgroundColor: theme.colors.background
            }
          ]}
        >
          <EmptyState
            icon="map-outline"
            title="Map View Unavailable"
            subtitle="Interactive mobile map uses native WebView. Switch to List view or use Android/iOS."
            actionLabel={tAccounts('list_view', lang)}
            onAction={() => {
              setFullScreen(false);
              onSwitchToList();
            }}
          />
        </View>
      ) : loading && mappableAccounts.length === 0 ? (
        <View
          style={[
            styles.unsupportedWrap,
            {
              paddingTop: topOverlayHeight + 16,
              paddingBottom: activeBottomBase + 16,
              backgroundColor: theme.colors.background
            }
          ]}
        >
          <LoadingSkeleton lines={5} height={22} />
        </View>
      ) : mapError ? (
        <View
          style={[
            styles.unsupportedWrap,
            {
              paddingTop: topOverlayHeight + 16,
              paddingBottom: activeBottomBase + 16,
              backgroundColor: theme.colors.background
            }
          ]}
        >
          <EmptyState
            icon="cloud-offline-outline"
            title="Map Couldn't Load"
            subtitle={mapError}
            actionLabel="Retry Map"
            onAction={handleRetryMap}
          />
        </View>
      ) : (
        <WebView<unknown>
          ref={webViewRef}
          source={{ html: webHtml }}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="compatibility"
          androidLayerType="hardware"
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          setSupportMultipleWindows={false}
          onMessage={handleWebMessage}
          onError={() => setMapError('Unable to load map tiles. Check your internet connection.')}
        />
      )}

      {/* Floating Compact Header, Single Search Bar, 3 Compact Controls & Missing Location Pill */}
      <View
        pointerEvents="box-none"
        style={[styles.topOverlay, { top: isExpanded ? Math.max(insets.top, 8) + 8 : 10 }]}
      >
        {dataError ? (
          <ErrorBanner message={dataError} onRetry={onRefresh} style={styles.errorBanner} />
        ) : null}

        <View style={styles.compactHeaderRow}>
          <View style={styles.headerTitlePill}>
            <AppText variant="subheading" weight="800" color="primary" numberOfLines={1}>
              {tAccounts('accounts', lang)} ({roleStats.all.total})
            </AppText>
            {loading ? <ActivityIndicator size="small" color={theme.colors.accent} /> : null}
          </View>

          <View style={styles.headerIconsRow}>
            <IconButton
              icon="list-outline"
              variant="surface"
              accessibilityLabel={tAccounts('list_view', lang)}
              onPress={() => {
                setFullScreen(false);
                onSwitchToList();
              }}
              style={[styles.smallRoundBtn, theme.shadows.sm]}
            />
            <IconButton
              icon="information-circle-outline"
              variant="surface"
              accessibilityLabel={tAccounts('map_legend', lang)}
              onPress={() => setLegendOpen(true)}
              style={[styles.smallRoundBtn, theme.shadows.sm]}
            />
            <IconButton
              icon="person-add-outline"
              variant="surface"
              accessibilityLabel="Add Account"
              onPress={onOpenProvision}
              style={[styles.smallRoundBtn, theme.shadows.sm]}
            />
          </View>
        </View>

        <SearchBar
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          placeholder={tAccounts('search_placeholder', lang)}
          accessibilityLabel={tAccounts('search_placeholder', lang)}
          style={[styles.noMargin, theme.shadows.md]}
        />

        {/* 3 Compact Controls: [All Accounts ▼] [All Genders ▼] [Filters] */}
        <View style={styles.controlsRow}>
          <TouchableOpacity
            onPress={() => setRoleDropdownOpen(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Select role filter"
            style={[
              styles.controlChip,
              theme.shadows.sm,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            <AppText
              variant="caption"
              weight="700"
              color="primary"
              numberOfLines={1}
              style={styles.flexShrink}
            >
              {activeRoleLabel}
            </AppText>
            <Ionicons name="chevron-down" size={14} color={theme.colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setGenderDropdownOpen(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Select gender filter"
            style={[
              styles.controlChip,
              theme.shadows.sm,
              {
                backgroundColor: genderFilter !== 'all' ? theme.colors.ink : theme.colors.surface,
                borderColor: genderFilter !== 'all' ? theme.colors.ink : theme.colors.borderStrong
              }
            ]}
          >
            <AppText
              variant="caption"
              weight="700"
              color={genderFilter !== 'all' ? 'onInk' : 'primary'}
              numberOfLines={1}
              style={styles.flexShrink}
            >
              {activeGenderLabel}
            </AppText>
            <Ionicons
              name="chevron-down"
              size={14}
              color={genderFilter !== 'all' ? theme.colors.onInk : theme.colors.textSecondary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onOpenFilters}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={tAccounts('filters', lang)}
            style={[
              styles.controlChip,
              styles.filtersChip,
              theme.shadows.sm,
              {
                backgroundColor:
                  activeExtraFiltersCount > 0 ? theme.colors.ink : theme.colors.surface,
                borderColor:
                  activeExtraFiltersCount > 0 ? theme.colors.ink : theme.colors.borderStrong
              }
            ]}
          >
            <Ionicons
              name="options-outline"
              size={14}
              color={activeExtraFiltersCount > 0 ? theme.colors.onInk : theme.colors.text}
            />
            <AppText
              variant="caption"
              weight="700"
              color={activeExtraFiltersCount > 0 ? 'onInk' : 'primary'}
              numberOfLines={1}
            >
              {activeExtraFiltersCount > 0
                ? `${tAccounts('filters', lang)} (${activeExtraFiltersCount})`
                : tAccounts('filters', lang)}
            </AppText>
          </TouchableOpacity>
        </View>

        {!loading && !dataError && missingLocationCount > 0 ? (
          <TouchableOpacity
            onPress={() => {
              setFullScreen(false);
              onSwitchToList({ onlyMissingLocation: true });
            }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`${missingLocationCount} ${tAccounts('without_location', lang)}`}
            style={[
              styles.missingPill,
              theme.shadows.sm,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            <Ionicons name="location-outline" size={13} color={theme.colors.status.warning.solid} />
            <AppText variant="micro" weight="700" color="primary">
              {missingLocationCount} {tAccounts('without_location', lang)}
            </AppText>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Right-edge Floating Map Controls */}
      {mapSupported && !mapError ? (
        <View
          pointerEvents="box-none"
          style={[styles.rightControls, { bottom: rightControlsBottom }]}
        >
          <IconButton
            icon="refresh-outline"
            variant="surface"
            accessibilityLabel="Refresh map accounts"
            onPress={onRefresh}
            style={theme.shadows.md}
          />
          <IconButton
            icon="scan-outline"
            variant="surface"
            accessibilityLabel="Fit all visible account markers"
            onPress={fitAllMappableAccounts}
            style={theme.shadows.md}
          />
          <IconButton
            icon={isExpanded ? 'contract-outline' : 'expand-outline'}
            variant="surface"
            accessibilityLabel={isExpanded ? 'Exit full-screen map' : 'Open full-screen map'}
            onPress={() => {
              webReadyRef.current = false;
              lastFittedFilterRef.current = '';
              setFullScreen(!isExpanded);
            }}
            style={theme.shadows.md}
          />
        </View>
      ) : null}

      {/* Bottom Compact Preview Card Carousel */}
      {loading && mappableAccounts.length === 0 ? null : dataError &&
        mappableAccounts.length === 0 ? (
        <View pointerEvents="box-none" style={[styles.emptyOverlay, { bottom: activeBottomBase }]}>
          <Card padding={14} style={styles.emptyCard}>
            <Ionicons
              name="cloud-offline-outline"
              size={20}
              color={theme.colors.status.danger.solid}
            />
            <AppText variant="body" weight="700" align="center">
              Unable to load account locations
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              {dataError}
            </AppText>
            <Button label="Retry" variant="outline" size="sm" onPress={onRefresh} />
          </Card>
        </View>
      ) : !loading && mappableAccounts.length === 0 ? (
        <View pointerEvents="box-none" style={[styles.emptyOverlay, { bottom: activeBottomBase }]}>
          <Card padding={14} style={styles.emptyCard}>
            <Ionicons name="people-outline" size={20} color={theme.colors.accent} />
            <AppText variant="body" weight="700" align="center">
              {tAccounts('no_accounts_found', lang)}
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              {missingLocationCount > 0
                ? `${missingLocationCount} ${tAccounts('without_location', lang)} · open List View to inspect.`
                : 'Try adjusting your search or active filters.'}
            </AppText>
            {missingLocationCount > 0 ? (
              <Button
                label={`${missingLocationCount} ${tAccounts('without_location', lang)}`}
                variant="outline"
                size="sm"
                onPress={() => {
                  setFullScreen(false);
                  onSwitchToList({ onlyMissingLocation: true });
                }}
              />
            ) : null}
          </Card>
        </View>
      ) : showPreviewStrip && mappableAccounts.length > 0 ? (
        <View pointerEvents="box-none" style={[styles.carouselWrap, { bottom: activeBottomBase }]}>
          <FlatList
            key={cardWidth}
            initialScrollIndex={Math.max(
              0,
              mappableAccounts.findIndex(item => item.markerKey === selectedMarkerKey)
            )}
            ref={flatListRef}
            horizontal
            data={mappableAccounts}
            keyExtractor={item => item.markerKey}
            showsHorizontalScrollIndicator={false}
            snapToInterval={snapInterval}
            snapToAlignment="start"
            decelerationRate="fast"
            contentContainerStyle={[
              styles.carouselContent,
              { paddingRight: Math.max(16, usableWidth - cardWidth - 16) }
            ]}
            ItemSeparatorComponent={CardGapSeparator}
            getItemLayout={(_data, index) => ({
              length: snapInterval,
              offset: snapInterval * index,
              index
            })}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            onScrollToIndexFailed={() => undefined}
            renderItem={({ item }) => (
              <AccountMapPreviewCard
                account={item}
                isSelected={item.markerKey === selectedMarkerKey}
                cardWidth={cardWidth}
                lang={lang}
                onPress={() => {
                  setSelectedMarkerKey(item.markerKey);
                  animateToAccount(item);
                  setDetailAccount(item);
                }}
                onViewDetails={() => setDetailAccount(item)}
                onClose={() => setShowPreviewStrip(false)}
              />
            )}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.flex}>
      {!fullScreen ? renderMapLayer(false) : null}

      <Modal
        visible={fullScreen}
        animationType="slide"
        onRequestClose={() => {
          webReadyRef.current = false;
          lastFittedFilterRef.current = '';
          setFullScreen(false);
        }}
      >
        <SafeAreaView
          style={[styles.flex, { backgroundColor: theme.colors.background }]}
          edges={['left', 'right']}
        >
          {renderMapLayer(true)}
        </SafeAreaView>
      </Modal>

      {/* Role Dropdown Modal */}
      <ModalSheet
        visible={roleDropdownOpen}
        onClose={() => setRoleDropdownOpen(false)}
        title="Select Account Role"
      >
        <View style={styles.sheetList}>
          {roleOptions.map((opt, idx) => {
            const active = opt.key === roleFilter;
            return (
              <TouchableOpacity
                key={opt.key}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  onChangeRoleFilter(opt.key);
                  setRoleDropdownOpen(false);
                }}
                style={[
                  styles.sheetRow,
                  {
                    borderBottomColor: theme.colors.borderSubtle,
                    borderBottomWidth: idx === roleOptions.length - 1 ? 0 : StyleSheet.hairlineWidth
                  }
                ]}
              >
                <AppText
                  variant="body"
                  weight={active ? '800' : '600'}
                  color={active ? 'accent' : 'primary'}
                  style={styles.flex}
                >
                  {opt.label} ({opt.count})
                </AppText>
                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>

      {/* Gender Dropdown Modal */}
      <ModalSheet
        visible={genderDropdownOpen}
        onClose={() => setGenderDropdownOpen(false)}
        title={tAccounts('gender', lang)}
      >
        <View style={styles.sheetList}>
          {genderOptions.map((opt, idx) => {
            const active = opt.key === genderFilter;
            return (
              <TouchableOpacity
                key={opt.key}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  onChangeGenderFilter(opt.key);
                  setGenderDropdownOpen(false);
                }}
                style={[
                  styles.sheetRow,
                  {
                    borderBottomColor: theme.colors.borderSubtle,
                    borderBottomWidth:
                      idx === genderOptions.length - 1 ? 0 : StyleSheet.hairlineWidth
                  }
                ]}
              >
                <AppText
                  variant="body"
                  weight={active ? '800' : '600'}
                  color={active ? 'accent' : 'primary'}
                  style={styles.flex}
                >
                  {opt.label} ({opt.count})
                </AppText>
                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>

      {/* Map Legend Sheet */}
      <ModalSheet
        visible={legendOpen}
        onClose={() => setLegendOpen(false)}
        title={tAccounts('map_legend', lang)}
      >
        <View style={styles.sheetList}>
          {(
            [
              {
                key: 'male_customer',
                label: 'Male Customer',
                color: '#2563EB',
                icon: 'male' as const
              },
              {
                key: 'female_customer',
                label: 'Female Customer',
                color: '#DB2777',
                icon: 'female' as const
              },
              {
                key: 'unspec_customer',
                label: 'Unspecified Customer',
                color: '#6B7280',
                icon: 'person' as const
              },
              { key: 'owner', label: 'Salon Owner', color: '#D97706', icon: 'storefront' as const },
              { key: 'staff', label: 'Staff', color: '#7C3AED', icon: 'cut' as const },
              { key: 'admin', label: 'Administrator', color: '#DC2626', icon: 'shield' as const }
            ] as const
          ).map((entry, idx, arr) => (
            <View
              key={entry.key}
              style={[
                styles.legendRow,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth: idx === arr.length - 1 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <View style={[styles.legendIconCircle, { backgroundColor: entry.color }]}>
                <Ionicons name={entry.icon} size={16} color="#FFFFFF" />
              </View>
              <AppText variant="body" weight="600" color="primary" style={styles.flex}>
                {entry.label}
              </AppText>
            </View>
          ))}
        </View>
      </ModalSheet>

      {/* Identical Coordinate Cluster Picker */}
      <ModalSheet
        visible={clusterAccounts.length > 0}
        onClose={() => setClusterPickerKeys(null)}
        title={tAccounts('select_account', lang)}
        subtitle={`${clusterAccounts.length} accounts at this location`}
      >
        <View style={styles.sheetList}>
          {clusterAccounts.map((acc, idx) => {
            const visual = getRolePinVisual(acc.role);
            return (
              <TouchableOpacity
                key={acc.markerKey}
                activeOpacity={0.75}
                onPress={() => {
                  setClusterPickerKeys(null);
                  const mapIdx = mappableAccounts.findIndex(a => a.markerKey === acc.markerKey);
                  if (mapIdx >= 0) {
                    handleSelectMarkerFromMap(acc.markerKey);
                  }
                }}
                style={[
                  styles.sheetRow,
                  {
                    borderBottomColor: theme.colors.borderSubtle,
                    borderBottomWidth:
                      idx === clusterAccounts.length - 1 ? 0 : StyleSheet.hairlineWidth
                  }
                ]}
              >
                <View style={[styles.legendIconCircle, { backgroundColor: visual.color }]}>
                  <AppText variant="micro" weight="800" style={{ color: '#FFFFFF' }}>
                    {acc.fullName.charAt(0).toUpperCase()}
                  </AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="body" weight="700" color="primary" numberOfLines={1}>
                    {acc.fullName}
                  </AppText>
                  <AppText variant="micro" color="secondary" numberOfLines={1}>
                    {visual.label} · {acc.accountCode}
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>

      <AccountOverviewDetailModal
        account={detailAccount}
        profile={detailProfile}
        currentAdminId={currentAdminId}
        shops={shops}
        barbers={barbers}
        shopStaff={shopStaff}
        referralCounts={referralCounts}
        onClose={() => setDetailAccount(null)}
        onViewOnMap={acc => {
          setSelectedMarkerKey(acc.markerKey);
          setShowPreviewStrip(true);
          animateToAccount(acc);
        }}
        onEditRole={onEditRole}
        onManageAccess={onManageAccess}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1
  },
  flexShrink: {
    flexShrink: 1
  },
  noMargin: {
    marginBottom: 0
  },
  topOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 8
  },
  errorBanner: {
    marginBottom: 2
  },
  compactHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  headerTitlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999
  },
  headerIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  smallRoundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  controlChip: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  filtersChip: {
    flex: 0.85
  },
  missingPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  rightControls: {
    position: 'absolute',
    right: 16,
    gap: 10,
    alignItems: 'center'
  },
  carouselWrap: {
    position: 'absolute',
    left: 0,
    right: 0
  },
  carouselContent: {
    paddingHorizontal: 16
  },
  cardGap: {
    width: CARD_GAP
  },
  emptyOverlay: {
    position: 'absolute',
    left: 16,
    right: 16
  },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    borderRadius: 16
  },
  unsupportedWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20
  },
  sheetList: {
    paddingVertical: 4
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    minHeight: 48
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10
  },
  legendIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
