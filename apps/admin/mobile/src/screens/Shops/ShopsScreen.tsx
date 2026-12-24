import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  Platform,
  RefreshControl,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Location from 'expo-location';
import {
  type DeviceLatLng,
  resolveDeviceCoordinates,
  type SalonType,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingSkeleton,
  openDeviceLocationSettings,
  useTabBarHeight,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { OwnerSummary, ShopDetailStats, ShopFilterKey } from '../../constants/admin';
import { AdminShopsMap, type AdminShopsMapHandle } from './AdminShopsMap';
import { LogoApprovalsModal } from './LogoApprovalsModal';
import { ShopActionConfirmModal } from './ShopActionConfirmModal';
import { ShopListRow } from './ShopCard';
import { ShopDetailModal } from './ShopDetailModal';
import { ShopFilterSheet } from './ShopFilterSheet';
import {
  type ShopConfirmActionType,
  type ShopDetailSectionKey,
  ShopManageSheet
} from './ShopManageSheet';
import {
  computeShopSummaryCounts,
  countActiveShopFilters,
  DEFAULT_SHOP_FILTERS,
  filterAndSortAdminShops,
  hasValidShopCoordinates,
  type ShopFilterState,
  tShops
} from './shopFilters';

export interface ShopsScreenProps {
  shops: Shop[];
  ownerMap?: Record<string, OwnerSummary>;
  filter: ShopFilterKey;
  initialSalonTypeFilter?: 'all' | SalonType | 'unclassified';
  onChangeFilter: (next: ShopFilterKey) => void;
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onLoadShopDetail: (shop: Shop, ownedSalonsCount?: number) => Promise<ShopDetailStats>;
  onApproveShop: (shop: Shop) => Promise<boolean>;
  onSuspendShop: (
    shop: Shop,
    options?: { reason?: string; isReject?: boolean }
  ) => Promise<boolean>;
  onToggleEmergencyPause: (shop: Shop) => Promise<boolean>;
}

export function ShopsScreen({
  shops,
  ownerMap,
  filter,
  initialSalonTypeFilter = 'all',
  onChangeFilter,
  loading,
  refreshing,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onLoadShopDetail,
  onApproveShop,
  onSuspendShop,
  onToggleEmergencyPause
}: ShopsScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;

  const mapRef = useRef<AdminShopsMapHandle | null>(null);
  const [viewMode, setViewMode] = useState<'map' | 'list'>(Platform.OS !== 'web' ? 'map' : 'list');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filters, setFilters] = useState<ShopFilterState>({
    ...DEFAULT_SHOP_FILTERS,
    approval: filter,
    salonType: initialSalonTypeFilter
  });
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);

  const [focusedShopId, setFocusedShopId] = useState<string | null>(null);
  const [detailShop, setDetailShop] = useState<Shop | null>(null);
  const [detailSection, setDetailSection] = useState<ShopDetailSectionKey>('salon');
  const [detailStats, setDetailStats] = useState<ShopDetailStats | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [manageShop, setManageShop] = useState<Shop | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    shop: Shop;
    action: ShopConfirmActionType;
  } | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [logoApprovalsVisible, setLogoApprovalsVisible] = useState(false);

  const pendingLogoCount = useMemo(
    () =>
      shops.filter(
        s =>
          s.logo_status === 'pending' ||
          Boolean(s.pending_logo_path) ||
          s.cover_photo_status === 'pending' ||
          Boolean(s.pending_cover_photo_path)
      ).length,
    [shops]
  );

  const [userLocation, setUserLocation] = useState<DeviceLatLng | null>(null);
  const [locatingLocation, setLocatingLocation] = useState(false);
  const [isCenteredOnUser, setIsCenteredOnUser] = useState(false);
  const locatingRef = useRef(false);
  const pendingLocationResumeRef = useRef(false);
  const userLocationRef = useRef<DeviceLatLng | null>(null);
  userLocationRef.current = userLocation;

  // Sync external dashboard quick-filters
  useEffect(() => {
    setFilters(prev => {
      if (prev.approval === filter && prev.salonType === initialSalonTypeFilter) return prev;
      return {
        ...prev,
        approval: filter,
        salonType: initialSalonTypeFilter
      };
    });
  }, [filter, initialSalonTypeFilter]);

  // Debounced search (250ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const activeFilterCount = useMemo(() => countActiveShopFilters(filters), [filters]);
  const hasSearchOrFilter = activeFilterCount > 0 || debouncedSearch.trim().length > 0;

  const filteredShops = useMemo(
    () =>
      filterAndSortAdminShops({
        shops,
        search: debouncedSearch,
        filters,
        ownerMap,
        userLocation
      }),
    [debouncedSearch, filters, ownerMap, shops, userLocation]
  );

  const summary = useMemo(() => computeShopSummaryCounts(filteredShops), [filteredShops]);
  const mappableFilteredCount = summary.mapped;

  useEffect(() => {
    const mappable = filteredShops.filter(hasValidShopCoordinates);
    if (mappable.length === 0) {
      setFocusedShopId(null);
      return;
    }
    if (!focusedShopId || !mappable.some(s => s.id === focusedShopId)) {
      setFocusedShopId(mappable[0].id);
    }
  }, [filteredShops, focusedShopId]);

  const handleApplyFilters = useCallback(
    (next: ShopFilterState) => {
      setFilters(next);
      if (
        next.approval === 'all' ||
        next.approval === 'pending' ||
        next.approval === 'approved' ||
        next.approval === 'suspended'
      ) {
        onChangeFilter(next.approval);
      } else {
        onChangeFilter('all');
      }
    },
    [onChangeFilter]
  );

  const handleClearAllFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    handleApplyFilters(DEFAULT_SHOP_FILTERS);
  }, [handleApplyFilters]);

  const requestUserLocation = useCallback(
    async (animateOnSuccess: boolean, openSettingsIfOff = animateOnSuccess) => {
      if (animateOnSuccess) {
        if (locatingRef.current) return;
        locatingRef.current = true;
        setLocatingLocation(true);
      }

      try {
        const outcome = await resolveDeviceCoordinates(Location, {
          isWeb: Platform.OS === 'web'
        });

        if (!outcome.ok) {
          if (!animateOnSuccess) return;

          if (outcome.reason === 'permission_denied') {
            trimlyAlert(
              'Location Permission Needed',
              outcome.canAskAgain
                ? 'Allow location access to find your current position on the map.'
                : 'Location access is turned off. Enable it in Settings to find your current position.',
              outcome.canAskAgain
                ? [{ text: 'OK' }]
                : [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Open Settings',
                      onPress: () => {
                        Linking.openSettings().catch(() => undefined);
                      }
                    }
                  ]
            );
            return;
          }

          if (outcome.reason === 'services_disabled') {
            if (openSettingsIfOff) {
              const opened = await openDeviceLocationSettings();
              if (opened) {
                pendingLocationResumeRef.current = true;
              }
            }
            return;
          }

          if (userLocationRef.current) {
            const cached = userLocationRef.current;
            mapRef.current?.animateToRegion(
              {
                latitude: cached.latitude,
                longitude: cached.longitude,
                latitudeDelta: 0.03,
                longitudeDelta: 0.03
              },
              450
            );
            setIsCenteredOnUser(true);
            mapRef.current?.pulseUserLocation();
            return;
          }

          trimlyAlert(
            'Location Unavailable',
            'Could not detect your GPS location right now. Make sure GPS or Wi-Fi location is enabled and try again.'
          );
          return;
        }

        const coords = outcome.coords;
        setUserLocation(coords);
        if (animateOnSuccess) {
          mapRef.current?.animateToRegion(
            {
              latitude: coords.latitude,
              longitude: coords.longitude,
              latitudeDelta: 0.03,
              longitudeDelta: 0.03
            },
            450
          );
          setIsCenteredOnUser(true);
          mapRef.current?.pulseUserLocation();
        }
      } finally {
        if (animateOnSuccess) {
          locatingRef.current = false;
          setLocatingLocation(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let wasActive = AppState.currentState === 'active';
    const sub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !wasActive;
      wasActive = nextState === 'active';
      if (becameActive && pendingLocationResumeRef.current) {
        pendingLocationResumeRef.current = false;
        void requestUserLocation(true, false);
      }
    });
    return () => sub.remove();
  }, [requestUserLocation]);

  const handleOpenDetail = useCallback(
    async (shop: Shop, section: ShopDetailSectionKey = 'salon') => {
      if (hasValidShopCoordinates(shop)) {
        setFocusedShopId(shop.id);
      }
      setDetailSection(section);
      setDetailShop(shop);
      setDetailStats(null);
      setLoadingDetail(true);
      const ownedCount = shops.filter(s => s.owner_id === shop.owner_id).length || 1;
      try {
        const stats = await onLoadShopDetail(shop, ownedCount);
        setDetailStats(stats);
      } finally {
        setLoadingDetail(false);
      }
    },
    [onLoadShopDetail, shops]
  );

  const handleViewLocationOnMap = useCallback((shop: Shop) => {
    if (!hasValidShopCoordinates(shop)) return;
    setFocusedShopId(shop.id);
    setViewMode('map');
    setTimeout(() => {
      mapRef.current?.animateToShop(shop);
    }, 150);
  }, []);

  const handleConfirmAction = useCallback(
    async (shop: Shop, action: ShopConfirmActionType, reason?: string) => {
      if (submittingAction) return;
      setSubmittingAction(true);
      try {
        let ok = false;
        if (action === 'approve' || action === 'reinstate') {
          ok = await onApproveShop(shop);
        } else if (action === 'suspend') {
          ok = await onSuspendShop(shop, { reason, isReject: false });
        } else if (action === 'reject') {
          ok = await onSuspendShop(shop, { reason, isReject: true });
        } else if (action === 'pause_queue' || action === 'resume_queue') {
          ok = await onToggleEmergencyPause(shop);
        }
        if (ok) {
          setConfirmTarget(null);
        }
      } finally {
        setSubmittingAction(false);
      }
    },
    [onApproveShop, onSuspendShop, onToggleEmergencyPause, submittingAction]
  );

  const activeDetailShop = detailShop
    ? shops.find(s => s.id === detailShop.id) || detailShop
    : null;

  const topOverlayHeight = dataError ? 156 : 108;
  const bottomBarOffset = Math.max(bottomInset, 10) + tabBarHeight + 12;
  const mapControlsBottom =
    mappableFilteredCount > 0 ? bottomBarOffset + 158 : bottomBarOffset + 16;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {viewMode === 'map' ? (
        <AdminShopsMap
          mapRef={mapRef}
          shops={filteredShops}
          selectedShopId={focusedShopId}
          userLocation={userLocation}
          topPadding={topOverlayHeight}
          bottomInset={bottomInset}
          hasActiveFilters={hasSearchOrFilter}
          totalShopsCount={shops.length}
          lang={lang}
          onUserPan={() => setIsCenteredOnUser(false)}
          onSelectShop={setFocusedShopId}
          onInspectShop={shop => void handleOpenDetail(shop)}
          onManageShop={setManageShop}
          onClearFilters={handleClearAllFilters}
          onSwitchToList={() => setViewMode('list')}
        />
      ) : (
        <FlatList
          data={filteredShops}
          keyExtractor={item => item.id}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingTop: topOverlayHeight + 6,
              paddingBottom: bottomBarOffset + 64
            }
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
            />
          }
          ListHeaderComponent={
            loading && shops.length === 0 ? (
              <View style={styles.skeletonWrap}>
                <LoadingSkeleton lines={3} height={76} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            loading && shops.length === 0 ? undefined : dataError && shops.length === 0 ? (
              <EmptyState
                icon="cloud-offline-outline"
                title={tShops('network_error', lang)}
                subtitle={dataError}
                actionLabel={tShops('retry', lang)}
                onAction={onRetry}
              />
            ) : shops.length === 0 ? (
              <EmptyState
                icon="storefront-outline"
                title={tShops('no_salons', lang)}
                subtitle="Salons will appear here once owners register."
              />
            ) : (
              <View style={styles.emptyFilterWrap}>
                <EmptyState
                  icon="search-outline"
                  title={tShops('no_filter_results', lang)}
                  subtitle="Adjust your search or clear active filters."
                />
                {hasSearchOrFilter ? (
                  <Button
                    label={tShops('clear_filters', lang)}
                    variant="outline"
                    size="sm"
                    onPress={handleClearAllFilters}
                    style={styles.clearFilterBtn}
                  />
                ) : null}
              </View>
            )
          }
          renderItem={({ item }) => (
            <ShopListRow
              shop={item}
              ownerName={ownerMap?.[item.owner_id]?.full_name}
              lang={lang}
              onPress={() => void handleOpenDetail(item)}
              onManage={setManageShop}
            />
          )}
        />
      )}

      {/* Floating Search Bar & Compact Summary Row */}
      <View pointerEvents="box-none" style={styles.topOverlay}>
        {dataError ? (
          <ErrorBanner message={dataError} onRetry={onRetry} style={styles.errorBanner} />
        ) : null}

        <View style={styles.searchRow}>
          <View
            style={[
              styles.searchBox,
              theme.shadows.md,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            <Ionicons name="search-outline" size={18} color={theme.colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: theme.colors.text }]}
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder={tShops('search_placeholder', lang)}
              placeholderTextColor={theme.colors.textMuted}
              accessibilityLabel={tShops('search_placeholder', lang)}
              autoCorrect={false}
              returnKeyType="search"
            />
            {searchInput.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                style={styles.inlineIconBtn}
              >
                <Ionicons name="close-circle" size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => setFilterSheetVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={tShops('filter_salons', lang)}
              style={styles.inlineIconBtn}
            >
              <Ionicons
                name="options-outline"
                size={20}
                color={activeFilterCount > 0 ? theme.colors.accent : theme.colors.text}
              />
              {activeFilterCount > 0 ? (
                <View style={[styles.filterBadge, { backgroundColor: theme.colors.accent }]}>
                  <AppText variant="micro" weight="800" color="onAccent" style={styles.badgeText}>
                    {activeFilterCount}
                  </AppText>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => setLogoApprovalsVisible(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Logo Approvals (${pendingLogoCount} pending)`}
            style={[
              styles.circleControl,
              theme.shadows.md,
              {
                backgroundColor: pendingLogoCount > 0 ? '#381B15' : theme.colors.surface,
                borderColor: pendingLogoCount > 0 ? '#C9A968' : theme.colors.borderStrong
              }
            ]}
          >
            <Ionicons
              name="images-outline"
              size={19}
              color={pendingLogoCount > 0 ? '#C9A968' : theme.colors.text}
            />
            {pendingLogoCount > 0 ? (
              <View style={[styles.filterBadge, { backgroundColor: '#C9A968' }]}>
                <AppText variant="micro" weight="800" style={{ color: '#381B15', fontSize: 10 }}>
                  {pendingLogoCount}
                </AppText>
              </View>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onRefresh}
            disabled={refreshing || loading}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Refresh salons"
            style={[
              styles.circleControl,
              theme.shadows.md,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            {refreshing || loading ? (
              <ActivityIndicator size="small" color={theme.colors.accent} />
            ) : (
              <Ionicons name="refresh" size={20} color={theme.colors.text} />
            )}
          </TouchableOpacity>
        </View>

        {/* Compact Summary Row (never show fake zeros when network failed with no cached shops) */}
        {!(dataError && shops.length === 0) ? (
          <View
            style={[
              styles.summaryPill,
              theme.shadows.sm,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border
              }
            ]}
          >
            <AppText variant="micro" weight="700" color="primary" numberOfLines={1}>
              {summary.total} {hasSearchOrFilter ? tShops('results', lang) : tShops('salons', lang)}
            </AppText>
            <AppText variant="micro" color="muted">
              ·
            </AppText>
            <AppText variant="micro" weight="600" color="secondary" numberOfLines={1}>
              {summary.mapped} {tShops('mapped', lang)}
            </AppText>
            <AppText variant="micro" color="muted">
              ·
            </AppText>
            <TouchableOpacity
              disabled={summary.missingGps === 0}
              onPress={() => {
                setFilters(prev => ({ ...prev, locationStatus: 'missing' }));
                setViewMode('list');
              }}
              accessibilityRole="button"
              accessibilityLabel={`${summary.missingGps} Missing GPS`}
              hitSlop={6}
            >
              <AppText
                variant="micro"
                weight="700"
                color={summary.missingGps > 0 ? 'warning' : 'muted'}
                numberOfLines={1}
              >
                {summary.missingGps} {tShops('missing_gps_short', lang)}
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {/* Right-Edge Minimal Floating Map / List Controls (48dp touch targets) */}
      <View
        pointerEvents="box-none"
        style={[
          styles.rightControls,
          {
            bottom: viewMode === 'map' ? mapControlsBottom : bottomBarOffset + 16
          }
        ]}
      >
        <TouchableOpacity
          onPress={() => setViewMode(prev => (prev === 'map' ? 'list' : 'map'))}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={viewMode === 'map' ? 'Switch to list view' : 'Switch to map view'}
          style={[
            styles.circleControl,
            theme.shadows.md,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderStrong
            }
          ]}
        >
          <Ionicons
            name={viewMode === 'map' ? 'list-outline' : 'map-outline'}
            size={22}
            color={theme.colors.text}
          />
        </TouchableOpacity>

        {viewMode === 'map' ? (
          <>
            <TouchableOpacity
              onPress={() => void requestUserLocation(true)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="My Location"
              accessibilityState={{ busy: locatingLocation, selected: isCenteredOnUser }}
              style={[
                styles.circleControl,
                theme.shadows.md,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderStrong
                }
              ]}
            >
              <MaterialIcons
                name={locatingLocation ? 'location-searching' : 'my-location'}
                size={22}
                color={
                  locatingLocation || isCenteredOnUser ? theme.colors.accent : theme.colors.text
                }
              />
            </TouchableOpacity>

            {mappableFilteredCount > 0 ? (
              <IconButton
                icon="scan-outline"
                variant="surface"
                accessibilityLabel="Fit all filtered salons on map"
                onPress={() => mapRef.current?.fitToShops()}
                style={[styles.circleControl, theme.shadows.md]}
              />
            ) : null}
          </>
        ) : null}
      </View>

      <ShopFilterSheet
        visible={filterSheetVisible}
        filters={filters}
        shops={shops}
        hasUserLocation={!!userLocation}
        lang={lang}
        onClose={() => setFilterSheetVisible(false)}
        onApply={handleApplyFilters}
      />

      <LogoApprovalsModal
        visible={logoApprovalsVisible}
        shops={shops}
        ownerMap={ownerMap}
        onClose={() => setLogoApprovalsVisible(false)}
        onRefresh={onRefresh}
      />

      <ShopDetailModal
        shop={activeDetailShop}
        detailStats={detailStats}
        loadingDetail={loadingDetail}
        initialSection={detailSection}
        lang={lang}
        onClose={() => setDetailShop(null)}
        onManage={setManageShop}
      />

      <ShopManageSheet
        shop={manageShop ? shops.find(s => s.id === manageShop.id) || manageShop : null}
        lang={lang}
        onClose={() => setManageShop(null)}
        onViewDetails={(shop, section) => void handleOpenDetail(shop, section)}
        onViewLocation={handleViewLocationOnMap}
        onTriggerAction={(shop, action) => setConfirmTarget({ shop, action })}
      />

      <ShopActionConfirmModal
        shop={confirmTarget?.shop ?? null}
        action={confirmTarget?.action ?? null}
        submitting={submittingAction}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmAction}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  topOverlay: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    gap: 8
  },
  errorBanner: {
    marginBottom: 2
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  searchBox: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 4,
    gap: 8
  },
  searchInput: {
    flex: 1,
    minHeight: 46,
    fontSize: 14,
    paddingVertical: 8
  },
  inlineIconBtn: {
    minWidth: 40,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  filterBadge: {
    position: 'absolute',
    top: 5,
    right: 3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12
  },
  circleControl: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  },
  summaryPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1
  },
  rightControls: {
    position: 'absolute',
    right: 16,
    gap: 10,
    alignItems: 'center'
  },
  listContent: {
    paddingHorizontal: 16
  },
  skeletonWrap: {
    marginBottom: 12
  },
  emptyFilterWrap: {
    alignItems: 'center',
    gap: 10
  },
  clearFilterBtn: {
    minWidth: 140
  }
});
