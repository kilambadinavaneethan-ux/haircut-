import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Location from 'expo-location';
import {
  type DeviceLatLng,
  filterAdminShopsByTypeAndStatus,
  resolveDeviceCoordinates,
  type SalonType,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  EmptyState,
  ErrorBanner,
  FilterChips,
  IconButton,
  openDeviceLocationSettings,
  Screen,
  SearchBar,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { ShopDetailStats, ShopFilterKey } from '../../constants/admin';
import { AdminShopsMap, type AdminShopsMapHandle } from './AdminShopsMap';
import { ShopCard } from './ShopCard';
import { ShopDetailModal } from './ShopDetailModal';

export interface ShopsScreenProps {
  shops: Shop[];
  filter: ShopFilterKey;
  initialSalonTypeFilter?: 'all' | SalonType | 'unclassified';
  onChangeFilter: (next: ShopFilterKey) => void;
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onLoadShopDetail: (shop: Shop) => Promise<ShopDetailStats>;
  onApproveShop: (shop: Shop) => Promise<void>;
  onSuspendShop: (shop: Shop) => void;
  onToggleEmergencyPause: (shop: Shop) => Promise<void>;
}

export function ShopsScreen({
  shops,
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
  const theme = useTheme();
  const mapRef = useRef<AdminShopsMapHandle | null>(null);
  const [viewMode, setViewMode] = useState<'map' | 'list'>(Platform.OS !== 'web' ? 'map' : 'list');
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [salonTypeFilter, setSalonTypeFilter] = useState<'all' | SalonType | 'unclassified'>(
    initialSalonTypeFilter
  );

  useEffect(() => {
    setSalonTypeFilter(initialSalonTypeFilter);
  }, [initialSalonTypeFilter]);
  const [focusedShopId, setFocusedShopId] = useState<string | null>(null);
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  const [detailStats, setDetailStats] = useState<ShopDetailStats | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [userLocation, setUserLocation] = useState<DeviceLatLng | null>(null);
  const [locatingLocation, setLocatingLocation] = useState(false);
  const [isCenteredOnUser, setIsCenteredOnUser] = useState(false);
  const locatingRef = useRef(false);
  const pendingLocationResumeRef = useRef(false);
  const userLocationRef = useRef<DeviceLatLng | null>(null);
  const initialLocateAttemptedRef = useRef(false);

  userLocationRef.current = userLocation;

  const counts = useMemo(
    () => ({
      all: shops.length,
      pending: shops.filter(s => s.status === 'pending').length,
      approved: shops.filter(s => s.status === 'approved').length,
      suspended: shops.filter(s => s.status === 'suspended').length
    }),
    [shops]
  );

  const cities = useMemo(
    () => Array.from(new Set(shops.map(s => (s.city || '').trim()).filter(Boolean))).sort(),
    [shops]
  );

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    const typedAndStatus = filterAdminShopsByTypeAndStatus(shops, salonTypeFilter, filter);
    return typedAndStatus.filter(s => {
      if (cityFilter !== 'all' && (s.city || '').trim() !== cityFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q) ||
        (s.district || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [cityFilter, filter, salonTypeFilter, search, shops]);

  useEffect(() => {
    if (filteredShops.length === 0) {
      setFocusedShopId(null);
      return;
    }
    if (!focusedShopId || !filteredShops.some(s => s.id === focusedShopId)) {
      setFocusedShopId(filteredShops[0].id);
    }
  }, [filteredShops, focusedShopId]);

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
            Alert.alert(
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

          Alert.alert(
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

  useEffect(() => {
    if (viewMode === 'map' && !initialLocateAttemptedRef.current) {
      initialLocateAttemptedRef.current = true;
      void requestUserLocation(false);
    }
  }, [viewMode, requestUserLocation]);

  const handleOpenDetail = async (shop: Shop) => {
    setFocusedShopId(shop.id);
    setSelectedShop(shop);
    setDetailStats(null);
    setLoadingDetail(true);
    try {
      const stats = await onLoadShopDetail(shop);
      setDetailStats(stats);
    } finally {
      setLoadingDetail(false);
    }
  };

  const activeSelectedShop = selectedShop
    ? shops.find(s => s.id === selectedShop.id) || selectedShop
    : null;

  const filterOptions = [
    { key: 'all' as const, label: 'All', count: counts.all },
    { key: 'pending' as const, label: 'Pending', count: counts.pending },
    { key: 'approved' as const, label: 'Approved', count: counts.approved },
    { key: 'suspended' as const, label: 'Suspended', count: counts.suspended }
  ];

  const topOverlayHeight = dataError ? 196 : 154;
  const bottomBarOffset = Math.max(bottomInset, 10) + UI_FLOATING_TAB_BAR_HEIGHT + 12;
  const carouselTopClearance = filteredShops.length > 0 ? bottomBarOffset + 206 : bottomBarOffset;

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
          onUserPan={() => setIsCenteredOnUser(false)}
          onSelectShop={setFocusedShopId}
          onInspectShop={shop => void handleOpenDetail(shop)}
          onApproveShop={onApproveShop}
          onSuspendShop={onSuspendShop}
          onToggleEmergencyPause={onToggleEmergencyPause}
          onSwitchToList={() => setViewMode('list')}
        />
      ) : (
        <Screen
          scroll
          refreshing={refreshing}
          onRefresh={onRefresh}
          bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
          edges={['left', 'right']}
        >
          <View style={{ height: topOverlayHeight - 6 }} />

          <AppText variant="heading" weight="800" color="primary">
            Barbershops ({counts.all})
          </AppText>
          <AppText variant="caption" color="secondary" style={styles.pageSub}>
            Approve pending registrations, pause live queues, or suspend shops.
          </AppText>

          {loading ? (
            <ActivityIndicator size="small" color={theme.colors.accent} style={styles.loader} />
          ) : null}

          {filteredShops.length === 0 ? (
            <EmptyState
              icon="storefront-outline"
              title="No matching shops"
              subtitle="Try switching the status filter or clearing your search query."
            />
          ) : (
            filteredShops.map(shop => (
              <ShopCard
                key={shop.id}
                shop={shop}
                onPress={() => void handleOpenDetail(shop)}
                onApproveShop={onApproveShop}
                onSuspendShop={onSuspendShop}
                onToggleEmergencyPause={onToggleEmergencyPause}
              />
            ))
          )}
        </Screen>
      )}

      {/* Floating Search & Filter Bar (matches Customer Home discovery layout) */}
      <View pointerEvents="box-none" style={styles.topOverlay}>
        {dataError ? (
          <ErrorBanner message={dataError} onRetry={onRetry} style={styles.errorBanner} />
        ) : null}

        <View style={styles.searchRow}>
          <View style={styles.searchInputFlex}>
            <SearchBar
              value={search}
              onChangeText={setSearch}
              placeholder="Search shops by name, address, or phone..."
              style={[styles.searchShadow, theme.shadows.md]}
            />
          </View>
          <TouchableOpacity
            onPress={onRefresh}
            disabled={refreshing || loading}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Refresh shops"
            style={[
              styles.refreshCircle,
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
              <Ionicons name="refresh" size={18} color={theme.colors.text} />
            )}
          </TouchableOpacity>
        </View>

        <FilterChips
          options={filterOptions}
          value={filter}
          onChange={onChangeFilter}
          scrollable
          style={styles.filterRow}
        />
        <FilterChips
          options={[
            { key: 'all' as const, label: 'All Salons' },
            { key: 'men' as const, label: 'Men' },
            { key: 'women' as const, label: 'Women' },
            { key: 'unisex' as const, label: 'Unisex' },
            { key: 'unclassified' as const, label: 'Unclassified' }
          ]}
          value={salonTypeFilter}
          onChange={setSalonTypeFilter}
          scrollable
          style={styles.filterRow}
        />
        {cities.length > 0 ? (
          <FilterChips
            options={[
              { key: 'all', label: 'All Cities' },
              ...cities.map(c => ({ key: c, label: c }))
            ]}
            value={cityFilter}
            onChange={setCityFilter}
            scrollable
            style={styles.filterRow}
          />
        ) : null}

        <View pointerEvents="box-none" style={styles.upperSwitchRow}>
          <TouchableOpacity
            onPress={() => setViewMode(prev => (prev === 'map' ? 'list' : 'map'))}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={viewMode === 'map' ? 'Switch to list view' : 'Switch to map view'}
            style={[
              styles.viewSwitchPill,
              theme.shadows.md,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            <Ionicons
              name={viewMode === 'map' ? 'list-outline' : 'map-outline'}
              size={16}
              color={theme.colors.text}
            />
            <AppText variant="caption" weight="700" color="primary">
              {viewMode === 'map' ? 'List View' : 'Map View'}
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {/* Right-edge Floating Location & Fit-All Controls (Map View only) */}
      {viewMode === 'map' ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.rightControls,
            {
              bottom: carouselTopClearance
            }
          ]}
        >
          <TouchableOpacity
            onPress={() => void requestUserLocation(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="My Location"
            accessibilityState={{ busy: locatingLocation, selected: isCenteredOnUser }}
            style={[
              styles.locateButton,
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
              color={locatingLocation || isCenteredOnUser ? theme.colors.accent : theme.colors.text}
            />
          </TouchableOpacity>
          {filteredShops.length > 0 ? (
            <IconButton
              icon="scan-outline"
              variant="surface"
              accessibilityLabel="Fit all filtered shops on map"
              onPress={() => mapRef.current?.fitToShops()}
              style={theme.shadows.md}
            />
          ) : null}
        </View>
      ) : null}

      <ShopDetailModal
        shop={activeSelectedShop}
        detailStats={detailStats}
        loadingDetail={loadingDetail}
        onClose={() => setSelectedShop(null)}
        onApproveShop={onApproveShop}
        onSuspendShop={onSuspendShop}
        onToggleEmergencyPause={onToggleEmergencyPause}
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
    gap: 10
  },
  errorBanner: {
    marginBottom: 2
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  searchInputFlex: {
    flex: 1
  },
  searchShadow: {
    marginBottom: 0
  },
  refreshCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  filterRow: {
    marginBottom: 0
  },
  upperSwitchRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center'
  },
  viewSwitchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 34
  },
  rightControls: {
    position: 'absolute',
    right: 16,
    gap: 10,
    alignItems: 'center'
  },
  locateButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pageSub: {
    marginTop: 2,
    marginBottom: 12
  },
  loader: {
    marginBottom: 12
  }
});
