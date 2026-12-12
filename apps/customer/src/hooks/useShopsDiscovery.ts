import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { mergeShopQueueSummaries, resolveDeviceCoordinates } from '@quickcut/shared';
import { openDeviceLocationSettings } from '@quickcut/ui';
import type { ShopsMapHandle } from '../components/ShopsMap';
import {
  LIVE_QUEUE_POLL_INTERVAL_MS,
  NEARBY_RADIUS_KM,
  ShopFilterKey,
  ShopViewMode
} from '../constants/customer';
import { fetchApprovedShopsWithQueue, fetchShopsQueueSummary } from '../services/shopsService';
import {
  Coordinates,
  hasValidCoordinates,
  haversineDistanceKm,
  isMapViewSupported,
  isShopOpenNow,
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

  const [shopViewMode, setShopViewMode] = useState<ShopViewMode>(() =>
    isMapViewSupported() ? 'map' : 'list'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<ShopFilterKey>('all');
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  const [userLocation, setUserLocation] = useState<Coordinates | null>(null);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const [locatingLocation, setLocatingLocation] = useState(false);
  const [isCenteredOnUser, setIsCenteredOnUser] = useState(false);

  const mapRef = useRef<ShopsMapHandle | null>(null);
  const mapReadyRef = useRef(false);
  const locatingRef = useRef(false);
  const pendingLocationResumeRef = useRef(false);
  const queueSyncInFlightRef = useRef(false);
  const userLocationRef = useRef<Coordinates | null>(null);
  userLocationRef.current = userLocation;
  const hasRequestedLocationRef = useRef(false);
  const hasAppliedInitialCameraRef = useRef(false);
  const hasFittedLoadedShopsRef = useRef(false);
  const prevShopsTabActiveRef = useRef(isShopsTabActive);

  const loadShops = useCallback(async () => {
    setLoadingShops(true);
    setErrorMessage(null);
    try {
      const formatted = await fetchApprovedShopsWithQueue();
      setShops(formatted);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not fetch shops');
    } finally {
      setLoadingShops(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (userId) {
      setShops([]);
      setSelectedShopId(null);
      loadShops();
    } else {
      setShops([]);
      setSelectedShopId(null);
    }
  }, [userId, loadShops]);

  useEffect(() => {
    const wasActive = prevShopsTabActiveRef.current;
    prevShopsTabActiveRef.current = isShopsTabActive;
    if (userId && !wasActive && isShopsTabActive) {
      loadShops();
    }
  }, [userId, isShopsTabActive, loadShops]);

  const refreshQueueSummariesOnly = useCallback(async () => {
    if (!userId || queueSyncInFlightRef.current) return;
    queueSyncInFlightRef.current = true;
    try {
      const summary = await fetchShopsQueueSummary();
      setShops(prev => mergeShopQueueSummaries(prev, summary));
    } catch {
      // Ignore silent 5s poll failure to preserve current list and avoid spinner jitter
    } finally {
      queueSyncInFlightRef.current = false;
    }
  }, [userId]);

  useEffect(() => {
    if (!userId || !autoRefreshQueue || (!isShopsTabActive && !isDetailModalVisible)) {
      return;
    }

    let appActive = AppState.currentState === 'active';
    const appStateSub = AppState.addEventListener('change', nextState => {
      const becameActive = nextState === 'active' && !appActive;
      appActive = nextState === 'active';
      if (becameActive) {
        void refreshQueueSummariesOnly();
      }
    });

    const pollInterval = setInterval(() => {
      if (!appActive) return;
      void refreshQueueSummariesOnly();
    }, LIVE_QUEUE_POLL_INTERVAL_MS);

    return () => {
      appStateSub.remove();
      clearInterval(pollInterval);
    };
  }, [userId, autoRefreshQueue, isShopsTabActive, isDetailModalVisible, refreshQueueSummariesOnly]);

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

  const requestAndFetchLocation = useCallback(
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
          if (outcome.reason === 'permission_denied') {
            setLocationStatus('denied');
            if (animateOnSuccess) {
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
            centerMapOnUser(fallback, true);
            setIsCenteredOnUser(true);
            mapRef.current?.pulseUserLocation();
            return;
          }

          setLocationStatus('unavailable');
          if (animateOnSuccess) {
            Alert.alert(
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
          centerMapOnUser(coords, true);
          setIsCenteredOnUser(true);
          mapRef.current?.pulseUserLocation();
        }
      } catch {
        setLocationStatus('unavailable');
        if (animateOnSuccess) {
          Alert.alert(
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
    [centerMapOnUser]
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
    if (!userLocation) return {};
    const map: Record<string, number> = {};
    shops.forEach(shop => {
      if (hasValidCoordinates(shop)) {
        map[shop.id] = haversineDistanceKm(userLocation, {
          latitude: shop.latitude,
          longitude: shop.longitude
        });
      }
    });
    return map;
  }, [shops, userLocation]);

  const hasNearbyShop = useMemo(() => {
    if (!userLocation) return false;
    return shops.some(
      s => hasValidCoordinates(s) && (distancesMap[s.id] ?? Infinity) <= nearbyRadiusKm
    );
  }, [shops, userLocation, distancesMap, nearbyRadiusKm]);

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

  const filteredShops = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    const list = shops.filter(shop => {
      if (query) {
        const nameMatch = shop.name.toLowerCase().includes(query);
        const addrMatch = shop.address?.toLowerCase().includes(query) ?? false;
        if (!nameMatch && !addrMatch) return false;
      }
      if (activeFilter === 'open') return isShopOpenNow(shop);
      if (activeFilter === 'short_wait') {
        return shop.estimatedWaitMinutes >= 0 && shop.estimatedWaitMinutes <= 15;
      }
      if (activeFilter === 'no_wait') return shop.queueLength === 0;
      return true;
    });

    return [...list].sort((a, b) => {
      if (userLocation) {
        const distA = distancesMap[a.id] ?? Infinity;
        const distB = distancesMap[b.id] ?? Infinity;
        if (distA !== distB) return distA - distB;
      }
      return a.name.localeCompare(b.name);
    });
  }, [shops, searchQuery, activeFilter, userLocation, distancesMap]);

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
    if (locationStatus === 'denied' || locationStatus === 'unavailable') {
      return 'Location off - showing all shops';
    }
    if (locationStatus === 'granted' && shops.length > 0 && !hasNearbyShop) {
      return 'No shops near you yet - showing all shops';
    }
    return null;
  }, [locationStatus, shops.length, hasNearbyShop]);

  const handleMapReady = useCallback(() => {
    mapReadyRef.current = true;
    if (!hasAppliedInitialCameraRef.current && locationStatus !== 'idle') {
      hasAppliedInitialCameraRef.current = true;
      applyCameraPolicy();
    }
  }, [applyCameraPolicy, locationStatus]);

  const handleLocateMe = useCallback(() => {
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
    filteredShops,
    loadingShops,
    refreshing,
    errorMessage,
    shopViewMode,
    setShopViewMode,
    searchQuery,
    setSearchQuery,
    activeFilter,
    setActiveFilter,
    selectedShopId,
    setSelectedShopId,
    userLocation,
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
