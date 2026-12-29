import { customerSupabaseStorage } from '../services/supabaseStorage';
import { queueSnapshot, retryDelay } from '../utils/queueState';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { resolveDeviceCoordinates, type SalonFilterCategory } from '@quickcut/shared';
import { openDeviceLocationSettings, trimlyAlert } from '@quickcut/ui';
import type { ShopsMapHandle } from '../components/ShopsMap';
import {
  DISCOVERY_REFRESH_MS,
  type ManualLocationPreset,
  NEARBY_RADIUS_KM,
  ShopViewMode
} from '../constants/customer';
import {
  countActiveDiscoveryFilters,
  DEFAULT_DISCOVERY_FILTERS,
  deriveRealPriceCapOptions,
  type DiscoveryFiltersState,
  filterAndSortDiscoveryShops
} from '../utils/discoveryFilters';
import {
  fetchApprovedShops,
  fetchCustomerFavourites,
  fetchCustomerSalonPreference,
  fetchShopsQueueSummary,
  saveCustomerSalonPreference,
  syncCustomerFavourite
} from '../services/shopsService';
import {
  Coordinates,
  hasValidCoordinates,
  haversineDistanceKm,
  ShopWithQueueInfo
} from '../utils/geo';

export type LocationStatus = 'idle' | 'granted' | 'denied' | 'unavailable';

export function useShopsDiscovery(
  userId: string | undefined,
  isShopsTabActive: boolean,
  options?: {
    nearbyRadiusKm?: number;
    autoRefreshQueue?: boolean;
    isDetailModalVisible?: boolean;
  }
) {
  const nearbyRadiusKm = options?.nearbyRadiusKm ?? NEARBY_RADIUS_KM;
  const autoRefreshQueue = options?.autoRefreshQueue ?? true;
  const isDetailModalVisible = options?.isDetailModalVisible ?? false;
  const isSignedIn = !!userId;
  const [shops, setShops] = useState<ShopWithQueueInfo[]>([]);
  const [loadingShops, setLoadingShops] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [shopViewMode, setShopViewMode] = useState<ShopViewMode>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [queryText, setQueryText] = useState('');
  useEffect(() => {
    const timeout = setTimeout(() => setQueryText(searchQuery), 220);
    return () => clearTimeout(timeout);
  }, [searchQuery]);
  const [favourites, setFavourites] = useState<string[]>([]);
  const favouritesKey = userId ? 'favourites-' + userId : null;
  useEffect(() => {
    let alive = true;
    setFavourites([]);
    if (favouritesKey && userId)
      void (async () => {
        try {
          const [raw, remote] = await Promise.all([
            customerSupabaseStorage.getItem(favouritesKey),
            fetchCustomerFavourites(userId)
          ]);
          const local = raw ? JSON.parse(raw) : [];
          const merged = Array.isArray(remote)
            ? remote
            : Array.isArray(local)
              ? local.filter((id): id is string => typeof id === 'string')
              : [];
          if (alive) setFavourites(merged);
        } catch {
          if (alive) trimlyAlert('Could not load favourites');
        }
      })();
    return () => {
      alive = false;
    };
  }, [favouritesKey, userId]);
  const toggleFavourite = async (shopId: string) => {
    if (!favouritesKey || !userId) return;
    const added = !favourites.includes(shopId);
    const next = added ? [...favourites, shopId] : favourites.filter(id => id !== shopId);
    try {
      await customerSupabaseStorage.setItem(favouritesKey, JSON.stringify(next));
      setFavourites(next);
      void syncCustomerFavourite(userId, shopId, added).catch(() => undefined);
    } catch {
      trimlyAlert('Could not save favourites on this device');
    }
  };
  const [salonCategory, setSalonCategory] = useState<SalonFilterCategory>('all');
  const [filters, setFilters] = useState<DiscoveryFiltersState>(DEFAULT_DISCOVERY_FILTERS);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const prefKey = userId ? `salon-cat-${userId}` : 'salon-cat-guest';
    void (async () => {
      try {
        const [localVal, remoteVal] = await Promise.all([
          customerSupabaseStorage.getItem(prefKey),
          userId ? fetchCustomerSalonPreference(userId) : Promise.resolve(null)
        ]);
        const chosen =
          remoteVal ||
          (localVal === 'all' || localVal === 'men' || localVal === 'women' || localVal === 'unisex'
            ? localVal
            : null);
        if (alive && chosen) setSalonCategory(chosen);
      } catch {
        // Use default 'all'
      }
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  const handleChangeSalonCategory = useCallback(
    (next: SalonFilterCategory) => {
      setSalonCategory(next);
      const prefKey = userId ? `salon-cat-${userId}` : 'salon-cat-guest';
      void Promise.resolve(customerSupabaseStorage.setItem(prefKey, next)).catch(() => undefined);
      if (userId) {
        void saveCustomerSalonPreference(userId, next);
      }
    },
    [userId]
  );

  const [userLocation, setUserLocation] = useState<Coordinates | null>(null);
  const [manualLocation, setManualLocation] = useState<ManualLocationPreset | null>(null);
  const effectiveLocation = useMemo<Coordinates | null>(
    () =>
      manualLocation
        ? { latitude: manualLocation.latitude, longitude: manualLocation.longitude }
        : userLocation,
    [manualLocation, userLocation]
  );
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const [locatingLocation, setLocatingLocation] = useState(false);
  const [isCenteredOnUser, setIsCenteredOnUser] = useState(false);

  const mapRef = useRef<ShopsMapHandle | null>(null);
  const mapReadyRef = useRef(false);
  const locatingRef = useRef(false);
  const pendingLocationResumeRef = useRef(false);
  const generation = useRef(0);
  const needsShops = useRef(true);
  const [failures, setFailures] = useState(0);
  const userLocationRef = useRef<Coordinates | null>(null);
  userLocationRef.current = userLocation;
  const shopsRef = useRef<ShopWithQueueInfo[]>([]);
  shopsRef.current = shops;
  const hasRequestedLocationRef = useRef(false);
  const hasAppliedInitialCameraRef = useRef(false);
  const hasFittedLoadedShopsRef = useRef(false);
  const prevShopsTabActiveRef = useRef(isShopsTabActive);

  const shopIds = useRef<string[]>([]);
  const browsingMap = shopViewMode === 'map';
  const scoped = filters.sortBy === 'nearest' ? effectiveLocation : null;
  const sync = useCallback(
    async (full: boolean) => {
      const id = ++generation.current;
      if (full) setLoadingShops(true);
      try {
        const list = full ? await fetchApprovedShops(scoped, nearbyRadiusKm) : null;
        if (id !== generation.current) return;
        needsShops.current = false;
        if (list) shopIds.current = list.map(shop => shop.id);
        const summary = await fetchShopsQueueSummary(shopIds.current).catch(() => null);
        if (id !== generation.current) return;
        const now = Date.now();
        setShops(prev => {
          const cache = new Map(prev.map(s => [s.id, s]));
          return (list ?? prev).map(shop => ({
            ...shop,
            ...queueSnapshot(summary?.[shop.id], cache.get(shop.id), now)
          }));
        });
        setErrorMessage(
          summary ? null : 'Queue offline. Showing last known counts where available.'
        );
        setFailures(n => (summary ? 0 : n + 1));
      } catch {
        if (id !== generation.current) return;
        needsShops.current = true;
        setShops(prev => prev.map(shop => ({ ...shop, stale: true })));
        setErrorMessage('Shops offline. Check your connection.');
        setFailures(n => n + 1);
      } finally {
        if (id === generation.current) {
          setLoadingShops(false);
          setRefreshing(false);
        }
      }
    },
    [scoped, nearbyRadiusKm]
  );
  const loadShops = useCallback(() => sync(true), [sync]);
  useEffect(() => {
    if (browsingMap) return;
    const gen = generation;
    setShops([]);
    setSelectedShopId(null);
    needsShops.current = true;
    if (userId) void loadShops();
    return () => {
      gen.current++;
    };
  }, [userId, loadShops, browsingMap]);
  useEffect(() => {
    const wasActive = prevShopsTabActiveRef.current;
    prevShopsTabActiveRef.current = isShopsTabActive;
    if (!browsingMap && userId && !wasActive && isShopsTabActive) void loadShops();
  }, [userId, isShopsTabActive, loadShops, browsingMap]);
  useEffect(() => {
    if (
      !userId ||
      loadingShops ||
      !autoRefreshQueue ||
      (shopViewMode === 'map' && !isDetailModalVisible) ||
      (!isShopsTabActive && !isDetailModalVisible)
    )
      return;
    let pending = false;
    const refresh = async () => {
      if (pending || AppState.currentState !== 'active') return;
      pending = true;
      try {
        await sync(needsShops.current);
      } finally {
        pending = false;
      }
    };
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    const timer = setInterval(refresh, failures ? retryDelay(failures - 1) : DISCOVERY_REFRESH_MS);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [
    autoRefreshQueue,
    shopViewMode,
    failures,
    isDetailModalVisible,
    isShopsTabActive,
    loadingShops,
    sync,
    userId
  ]);
  const centerMapOnUser = useCallback((coords: Coordinates, zoomIn = false) => {
    const delta = zoomIn ? 0.012 : 0.03;
    const duration = zoomIn ? 650 : 450;
    mapRef.current?.animateToRegion(
      {
        latitude: coords.latitude,
        longitude: coords.longitude,
        latitudeDelta: delta,
        longitudeDelta: delta
      },
      duration
    );
  }, []);

  const fitMapToShops = useCallback((list: ShopWithQueueInfo[]) => {
    const coords = list.filter(hasValidCoordinates).map(s => ({
      latitude: s.latitude,
      longitude: s.longitude
    }));
    if (coords.length === 0) return;
    if (coords.length === 1) {
      mapRef.current?.animateToRegion(
        { ...coords[0], latitudeDelta: 0.04, longitudeDelta: 0.04 },
        450
      );
      return;
    }
    mapRef.current?.fitToCoordinates(coords, {
      edgePadding: { top: 150, right: 56, bottom: 290, left: 56 },
      animated: true
    });
  }, []);

  const focusLiveLocationAndNearestShop = useCallback(
    (coords: Coordinates) => {
      let nearestShop: ShopWithQueueInfo | null = null;
      let minDist = Infinity;
      for (const shop of shopsRef.current) {
        if (!hasValidCoordinates(shop)) continue;
        const dist = haversineDistanceKm(coords, {
          latitude: shop.latitude,
          longitude: shop.longitude
        });
        if (dist < minDist) {
          minDist = dist;
          nearestShop = shop;
        }
      }

      if (nearestShop && hasValidCoordinates(nearestShop)) {
        setSelectedShopId(nearestShop.id);
        mapRef.current?.fitToCoordinates(
          [coords, { latitude: nearestShop.latitude, longitude: nearestShop.longitude }],
          {
            edgePadding: { top: 140, right: 60, bottom: 290, left: 60 },
            animated: true
          }
        );
      } else {
        centerMapOnUser(coords, true);
      }
      setIsCenteredOnUser(true);
      mapRef.current?.pulseUserLocation();
    },
    [centerMapOnUser]
  );

  const requestAndFetchLocation = useCallback(
    async (animateOnSuccess: boolean, openSettingsIfOff = animateOnSuccess) => {
      if (animateOnSuccess) {
        if (locatingRef.current) return;
        locatingRef.current = true;
        setLocatingLocation(true);
        hasAppliedInitialCameraRef.current = true;
        hasFittedLoadedShopsRef.current = true;
        if (userLocationRef.current) {
          focusLiveLocationAndNearestShop(userLocationRef.current);
        }
      }

      try {
        const outcome = await resolveDeviceCoordinates(Location, {
          isWeb: Platform.OS === 'web'
        });

        if (!outcome.ok) {
          if (outcome.reason === 'permission_denied') {
            setLocationStatus('denied');
            if (animateOnSuccess) {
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
            }
            return;
          }

          if (outcome.reason === 'services_disabled') {
            setLocationStatus('unavailable');
            if (animateOnSuccess && openSettingsIfOff) {
              const opened = await openDeviceLocationSettings();
              if (opened) {
                pendingLocationResumeRef.current = true;
              }
            }
            return;
          }

          if (animateOnSuccess && userLocationRef.current) {
            const fallback = userLocationRef.current;
            setLocationStatus('granted');
            focusLiveLocationAndNearestShop(fallback);
            return;
          }

          setLocationStatus('unavailable');
          if (animateOnSuccess) {
            trimlyAlert(
              'Location Unavailable',
              'Could not detect your GPS location right now. Make sure GPS or Wi-Fi location is enabled and try again.'
            );
          }
          return;
        }

        const coords = outcome.coords;
        setUserLocation(coords);
        setLocationStatus('granted');
        if (animateOnSuccess) {
          focusLiveLocationAndNearestShop(coords);
        }
      } catch {
        setLocationStatus('unavailable');
        if (animateOnSuccess) {
          trimlyAlert(
            'Location Unavailable',
            'Could not detect your current location right now. Please try again.'
          );
        }
      } finally {
        if (animateOnSuccess) {
          locatingRef.current = false;
          setLocatingLocation(false);
        }
      }
    },
    [focusLiveLocationAndNearestShop]
  );

  useEffect(() => {
    let wasActive = AppState.currentState === 'active';
    const sub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !wasActive;
      wasActive = nextState === 'active';
      if (becameActive && pendingLocationResumeRef.current) {
        pendingLocationResumeRef.current = false;
        void requestAndFetchLocation(true, false);
      }
    });
    return () => sub.remove();
  }, [requestAndFetchLocation]);

  useEffect(() => {
    if (isSignedIn && isShopsTabActive && !hasRequestedLocationRef.current) {
      hasRequestedLocationRef.current = true;
      requestAndFetchLocation(false);
    }
  }, [isSignedIn, isShopsTabActive, requestAndFetchLocation]);

  const distancesMap = useMemo<Record<string, number>>(() => {
    if (!effectiveLocation) return {};
    const map: Record<string, number> = {};
    shops.forEach(shop => {
      if (hasValidCoordinates(shop)) {
        map[shop.id] = haversineDistanceKm(effectiveLocation, {
          latitude: shop.latitude,
          longitude: shop.longitude
        });
      }
    });
    return map;
  }, [shops, effectiveLocation]);

  const hasNearbyShop = useMemo(() => {
    if (!effectiveLocation) return false;
    return shops.some(
      s => hasValidCoordinates(s) && (distancesMap[s.id] ?? Infinity) <= nearbyRadiusKm
    );
  }, [shops, effectiveLocation, distancesMap, nearbyRadiusKm]);

  const applyCameraPolicy = useCallback(() => {
    if (!mapReadyRef.current || locationStatus === 'idle') return;
    if (locationStatus === 'granted' && userLocation) {
      if (shops.length > 0 && !hasNearbyShop) {
        setIsCenteredOnUser(false);
        fitMapToShops(shops);
      } else {
        setIsCenteredOnUser(true);
        centerMapOnUser(userLocation);
      }
      return;
    }
    setIsCenteredOnUser(false);
    fitMapToShops(shops);
  }, [locationStatus, userLocation, shops, hasNearbyShop, fitMapToShops, centerMapOnUser]);

  useEffect(() => {
    if (locationStatus === 'idle' || !mapReadyRef.current) return;
    if (!hasAppliedInitialCameraRef.current) {
      hasAppliedInitialCameraRef.current = true;
      applyCameraPolicy();
    } else if (!hasFittedLoadedShopsRef.current && shops.length > 0) {
      hasFittedLoadedShopsRef.current = true;
      if (locationStatus !== 'granted' || !hasNearbyShop) {
        setIsCenteredOnUser(false);
        fitMapToShops(shops);
      }
    }
  }, [locationStatus, shops, hasNearbyShop, applyCameraPolicy, fitMapToShops]);

  const priceCapOptions = useMemo(() => deriveRealPriceCapOptions(shops), [shops]);
  const activeFilterCount = useMemo(() => countActiveDiscoveryFilters(filters), [filters]);

  const filteredShops = useMemo(
    () =>
      filterAndSortDiscoveryShops({
        shops,
        salonCategory,
        searchQuery: queryText,
        filters,
        favourites,
        distancesMap,
        hasLocation: Boolean(effectiveLocation)
      }),
    [shops, salonCategory, queryText, filters, favourites, distancesMap, effectiveLocation]
  );

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_DISCOVERY_FILTERS);
  }, []);

  useEffect(() => {
    if (filteredShops.length === 0) {
      setSelectedShopId(null);
      return;
    }
    if (!selectedShopId || !filteredShops.some(s => s.id === selectedShopId)) {
      const firstMappable = filteredShops.find(hasValidCoordinates);
      setSelectedShopId(firstMappable ? firstMappable.id : filteredShops[0].id);
    }
  }, [filteredShops, selectedShopId]);

  const locationBannerText = useMemo(() => {
    if (manualLocation) {
      return `Area: ${manualLocation.label}`;
    }
    if (locationStatus === 'denied' || locationStatus === 'unavailable') {
      return 'Location off - showing all shops';
    }
    if (locationStatus === 'granted' && shops.length > 0 && !hasNearbyShop) {
      return 'No shops near you yet - showing all shops';
    }
    return null;
  }, [manualLocation, locationStatus, shops.length, hasNearbyShop]);

  const handleMapReady = useCallback(() => {
    mapReadyRef.current = true;
    if (!hasAppliedInitialCameraRef.current && locationStatus !== 'idle') {
      hasAppliedInitialCameraRef.current = true;
      applyCameraPolicy();
    }
  }, [applyCameraPolicy, locationStatus]);

  const handleLocateMe = useCallback(() => {
    setManualLocation(null);
    requestAndFetchLocation(true);
  }, [requestAndFetchLocation]);

  const handleMapUserPan = useCallback(() => {
    setIsCenteredOnUser(false);
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadShops();
  }, [loadShops]);

  return {
    shops,
    favourites,
    toggleFavourite,
    filteredShops,
    loadingShops,
    refreshing,
    errorMessage,
    shopViewMode,
    setShopViewMode,
    searchQuery,
    setSearchQuery,
    salonCategory,
    setSalonCategory: handleChangeSalonCategory,
    filters,
    setFilters,
    resetFilters,
    activeFilterCount,
    priceCapOptions,
    selectedShopId,
    setSelectedShopId,
    userLocation: effectiveLocation,
    setUserLocation,
    manualLocation,
    setManualLocation,
    locationStatus,
    locatingLocation,
    isCenteredOnUser,
    distancesMap,
    locationBannerText,
    mapRef,
    handleMapReady,
    handleMapUserPan,
    handleLocateMe,
    loadShops,
    handleRefresh
  };
}
