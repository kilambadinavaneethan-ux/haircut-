import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import MapView from 'react-native-maps';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Profile,
  QueueEntryWithDetails,
  Shop,
  getSupabaseClient,
  RADIUS,
  SHADOWS,
  SPACING,
  TYPOGRAPHY
} from '@quickcut/shared';
import { theme } from './src/theme';
import {
  Coordinates,
  ShopWithQueueInfo,
  hasValidCoordinates,
  haversineDistanceKm,
  isShopOpenNow,
  openShopDirections
} from './src/utils/geo';
import { FilterChips, ShopFilterKey } from './src/components/FilterChips';
import { ShopCard } from './src/components/ShopCard';
import { ShopsMap } from './src/components/ShopsMap';
import { CustomerTabKey, FloatingTabBar } from './src/components/FloatingTabBar';
import { AuthScreen } from './src/screens/AuthScreen';
import { ShopDetailModal } from './src/screens/ShopDetailModal';
import { LiveQueueScreen } from './src/screens/LiveQueueScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { requestNotificationPermissions } from './src/services/notifications';

interface CustomerAppProps {
  onBack?: () => void;
}

interface QueueSummaryRow {
  shop_id: string;
  waiting_count: number | string | null;
  estimated_wait_minutes: number | string | null;
}

type LocationStatus = 'idle' | 'granted' | 'denied' | 'unavailable';

const NEARBY_RADIUS_KM = 15;

function CustomerAppContent({ onBack }: CustomerAppProps) {
  const insets = useSafeAreaInsets();
  const supabase = getSupabaseClient();
  const mapRef = useRef<MapView | null>(null);
  const spinAnim = useRef(new Animated.Value(0)).current;
  const hasRequestedLocationRef = useRef(false);
  const hasAppliedInitialCameraRef = useRef(false);
  const hasFittedLoadedShopsRef = useRef(false);
  const mapReadyRef = useRef(false);

  const [sessionUser, setSessionUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [currentTab, setCurrentTab] = useState<CustomerTabKey>('shops');
  const [shopViewMode, setShopViewMode] = useState<'map' | 'list'>('map');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<ShopFilterKey>('all');

  const [shops, setShops] = useState<ShopWithQueueInfo[]>([]);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [activeQueueEntry, setActiveQueueEntry] = useState<QueueEntryWithDetails | null>(null);
  const [detailShop, setDetailShop] = useState<ShopWithQueueInfo | null>(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);

  const [loadingShops, setLoadingShops] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [userLocation, setUserLocation] = useState<Coordinates | null>(null);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');

  const loadUserProfile = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
      if (!error && data) setProfile(data as Profile);
    } catch (err) {
      console.warn('Could not load profile:', err);
    }
  }, [supabase]);

  useEffect(() => {
    requestNotificationPermissions();
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setSessionUser({ id: session.user.id, email: session.user.email || '' });
          await loadUserProfile(session.user.id);
        } else {
          setSessionUser(null);
          setProfile(null);
        }
      } catch (err) {
        console.warn('Session check error:', err);
      } finally {
        setAuthLoading(false);
      }
    };
    checkSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        setSessionUser({ id: session.user.id, email: session.user.email || '' });
        await loadUserProfile(session.user.id);
      } else {
        setSessionUser(null);
        setProfile(null);
      }
      setAuthLoading(false);
    });
    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [loadUserProfile, supabase]);

  const loadShopsAndQueues = useCallback(async () => {
    setLoadingShops(true);
    setErrorMessage(null);
    try {
      const { data: shopsData, error: shopsError } = await supabase
        .from('shops')
        .select('*')
        .eq('status', 'approved')
        .order('name');
      if (shopsError) throw shopsError;

      const rpcClient = supabase as unknown as {
        rpc: (fn: string) => Promise<{ data: QueueSummaryRow[] | null; error: unknown }>;
      };
      const { data: queueSummary, error: queueError } = await rpcClient.rpc('get_shops_queue_summary');

      const shopInfoMap: Record<string, { count: number; totalWait: number }> = {};
      if (!queueError && Array.isArray(queueSummary)) {
        queueSummary.forEach((row) => {
          shopInfoMap[row.shop_id] = {
            count: Number(row.waiting_count) || 0,
            totalWait: Number(row.estimated_wait_minutes) || 0
          };
        });
      }

      const formatted: ShopWithQueueInfo[] = ((shopsData as unknown as Shop[]) || []).map((s) => ({
        ...s,
        queueLength: shopInfoMap[s.id]?.count || 0,
        estimatedWaitMinutes: shopInfoMap[s.id]?.totalWait || 0
      }));
      setShops(formatted);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not fetch shops');
    } finally {
      setLoadingShops(false);
      setRefreshing(false);
    }
  }, [supabase]);

  const loadActiveQueueEntry = useCallback(async () => {
    if (!sessionUser) return;
    try {
      const { data, error } = await supabase
        .from('queue_entries')
        .select('*, shop:shops(*), service:services(*)')
        .eq('customer_id', sessionUser.id)
        .in('status', ['waiting', 'in_service'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      setActiveQueueEntry((data as unknown as QueueEntryWithDetails) || null);
    } catch (err) {
      console.warn('Error loading active ticket:', err);
    }
  }, [sessionUser, supabase]);

  useEffect(() => {
    if (sessionUser) {
      loadShopsAndQueues();
      loadActiveQueueEntry();
    }
  }, [sessionUser, loadShopsAndQueues, loadActiveQueueEntry]);

  // Spin refresh button while loading
  useEffect(() => {
    if (loadingShops || refreshing) {
      const loop = Animated.loop(
        Animated.timing(spinAnim, {
          toValue: 1,
          duration: 850,
          easing: Easing.linear,
          useNativeDriver: true
        })
      );
      loop.start();
      return () => {
        loop.stop();
        spinAnim.setValue(0);
      };
    }
    spinAnim.setValue(0);
  }, [loadingShops, refreshing, spinAnim]);

  const refreshRotation = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });

  const centerMapOnUser = useCallback((coords: Coordinates) => {
    mapRef.current?.animateToRegion(
      {
        latitude: coords.latitude,
        longitude: coords.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03
      },
      450
    );
  }, []);

  const fitMapToShops = useCallback((list: ShopWithQueueInfo[]) => {
    const coords = list.filter(hasValidCoordinates).map((s) => ({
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

  const requestAndFetchLocation = useCallback(async (animateOnSuccess: boolean) => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationStatus('denied');
        return;
      }

      let coords: Coordinates | null = null;
      try {
        const current = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced
        });
        coords = {
          latitude: current.coords.latitude,
          longitude: current.coords.longitude
        };
      } catch {
        const lastKnown = await Location.getLastKnownPositionAsync();
        if (lastKnown) {
          coords = {
            latitude: lastKnown.coords.latitude,
            longitude: lastKnown.coords.longitude
          };
        }
      }

      if (!coords) {
        setLocationStatus('unavailable');
        return;
      }

      setUserLocation(coords);
      setLocationStatus('granted');
      if (animateOnSuccess) {
        centerMapOnUser(coords);
      }
    } catch {
      setLocationStatus('unavailable');
    }
  }, [centerMapOnUser]);

  // Ask foreground location once when Shops tab first opens
  useEffect(() => {
    if (sessionUser && currentTab === 'shops' && !hasRequestedLocationRef.current) {
      hasRequestedLocationRef.current = true;
      requestAndFetchLocation(false);
    }
  }, [sessionUser, currentTab, requestAndFetchLocation]);

  const distancesMap = useMemo<Record<string, number>>(() => {
    if (!userLocation) return {};
    const map: Record<string, number> = {};
    shops.forEach((shop) => {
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
      (s) => hasValidCoordinates(s) && (distancesMap[s.id] ?? Infinity) <= NEARBY_RADIUS_KM
    );
  }, [shops, userLocation, distancesMap]);

  const applyCameraPolicy = useCallback(() => {
    if (!mapReadyRef.current || locationStatus === 'idle') return;
    if (locationStatus === 'granted' && userLocation) {
      if (shops.length > 0 && !hasNearbyShop) {
        fitMapToShops(shops);
      } else {
        centerMapOnUser(userLocation);
      }
      return;
    }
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
        fitMapToShops(shops);
      }
    }
  }, [locationStatus, shops, hasNearbyShop, applyCameraPolicy, fitMapToShops]);

  const filteredShops = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    const list = shops.filter((shop) => {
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
    if (!selectedShopId || !filteredShops.some((s) => s.id === selectedShopId)) {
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

  const handleRefreshPress = async () => {
    setRefreshing(true);
    await Promise.all([loadShopsAndQueues(), loadActiveQueueEntry()]);
    setRefreshing(false);
  };

  const handleLocateMe = () => {
    requestAndFetchLocation(true);
  };

  const handleOpenShopDetail = (shop: ShopWithQueueInfo) => {
    setDetailShop(shop);
    setDetailModalVisible(true);
  };

  const handleQueueJoined = async () => {
    await loadActiveQueueEntry();
    setCurrentTab('live_queue');
  };

  if (authLoading) {
    return (
      <View style={styles.loadingScreen}>
        <View style={styles.loadingLogoCircle}>
          <Text style={styles.loadingLogoText}>QC</Text>
        </View>
        <ActivityIndicator size="small" color={theme.accent} style={{ marginTop: SPACING.md }} />
        <Text style={styles.loadingScreenText}>Opening QuickCut...</Text>
      </View>
    );
  }

  if (!sessionUser) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <StatusBar style="light" />
        <AuthScreen
          onBack={onBack}
          onAuthSuccess={async (authenticatedUser) => {
            if (authenticatedUser) {
              setSessionUser(authenticatedUser);
              await loadUserProfile(authenticatedUser.id);
              return;
            }
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
              setSessionUser({ id: session.user.id, email: session.user.email || '' });
              await loadUserProfile(session.user.id);
            }
          }}
        />
      </SafeAreaView>
    );
  }

  const topOverlayOffset = insets.top + (onBack ? 42 : 8);
  const topMapPadding = topOverlayOffset + (activeQueueEntry || locationBannerText ? 144 : 112);
  const carouselTopClearance = Math.max(insets.bottom, 10) + 290;

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {currentTab === 'shops' && (
        <View style={styles.shopsContainer}>
          {shopViewMode === 'map' ? (
            <ShopsMap
              mapRef={mapRef}
              shops={filteredShops}
              selectedShopId={selectedShopId}
              userLocation={userLocation}
              distancesMap={distancesMap}
              topPadding={topMapPadding}
              bottomInset={insets.bottom}
              onMapReady={() => {
                mapReadyRef.current = true;
                if (!hasAppliedInitialCameraRef.current && locationStatus !== 'idle') {
                  hasAppliedInitialCameraRef.current = true;
                  applyCameraPolicy();
                }
              }}
              onSelectShop={setSelectedShopId}
              onPressDirections={openShopDirections}
              onPressJoinQueue={handleOpenShopDetail}
            />
          ) : (
            <FlatList
              data={filteredShops}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[
                styles.listContent,
                { paddingTop: topMapPadding + 8, paddingBottom: Math.max(insets.bottom, 10) + 104 }
              ]}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={handleRefreshPress}
                  tintColor={theme.accent}
                />
              }
              ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
              renderItem={({ item }) => (
                <ShopCard
                  shop={item}
                  distanceKm={distancesMap[item.id] ?? null}
                  showMissingCoordsTag
                  onPressDirections={openShopDirections}
                  onPressJoinQueue={handleOpenShopDetail}
                />
              )}
              ListEmptyComponent={
                loadingShops ? (
                  <View style={styles.emptyBox}>
                    <ActivityIndicator size="large" color={theme.accent} />
                    <Text style={styles.emptySubtitle}>Locating verified barbershops...</Text>
                  </View>
                ) : (
                  <View style={styles.emptyBox}>
                    <Ionicons name="storefront-outline" size={44} color={theme.textMuted} />
                    <Text style={styles.emptyTitle}>No Barbershops Found</Text>
                    <Text style={styles.emptySubtitle}>
                      Try adjusting your search or filter selection.
                    </Text>
                  </View>
                )
              }
            />
          )}

          {/* Floating Top Bar: Search Pill + Circular Refresh + Filter Chips + Ticket/Banner */}
          <View pointerEvents="box-none" style={[styles.topOverlay, { top: topOverlayOffset }]}>
            <View style={styles.searchRow}>
              {onBack && (
                <TouchableOpacity style={styles.circleBtn} onPress={onBack} activeOpacity={0.85}>
                  <Ionicons name="arrow-back" size={18} color={theme.accent} />
                </TouchableOpacity>
              )}

              <View style={styles.searchPill}>
                <Ionicons name="search-outline" size={17} color={theme.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search barbershops..."
                  placeholderTextColor={theme.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  returnKeyType="search"
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={17} color={theme.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                style={styles.circleBtn}
                onPress={handleRefreshPress}
                activeOpacity={0.85}
                accessibilityLabel="Refresh barbershops"
              >
                <Animated.View style={{ transform: [{ rotate: refreshRotation }] }}>
                  <Ionicons name="refresh" size={18} color={theme.textPrimary} />
                </Animated.View>
              </TouchableOpacity>
            </View>

            <FilterChips activeFilter={activeFilter} onSelectFilter={setActiveFilter} />

            {(activeQueueEntry || locationBannerText || errorMessage) && (
              <View style={styles.subPillsRow}>
                {activeQueueEntry && (
                  <TouchableOpacity
                    style={styles.ticketPill}
                    onPress={() => setCurrentTab('live_queue')}
                    activeOpacity={0.85}
                  >
                    <View style={styles.liveDot} />
                    <Text style={styles.ticketPillText}>Ticket #{activeQueueEntry.queue_number}</Text>
                    <Ionicons name="chevron-forward" size={12} color={theme.accent} />
                  </TouchableOpacity>
                )}

                {locationBannerText && (
                  <View style={styles.infoBannerPill}>
                    <Ionicons name="location-outline" size={12} color={theme.textSecondary} />
                    <Text style={styles.infoBannerText} numberOfLines={1}>
                      {locationBannerText}
                    </Text>
                  </View>
                )}

                {errorMessage && (
                  <View style={styles.errorBannerPill}>
                    <Ionicons name="alert-circle-outline" size={12} color={theme.danger} />
                    <Text style={styles.errorBannerText} numberOfLines={1}>
                      {errorMessage}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Right-edge Stacked Circular Buttons */}
          <View
            pointerEvents="box-none"
            style={[
              styles.rightControls,
              {
                bottom:
                  shopViewMode === 'map'
                    ? carouselTopClearance
                    : Math.max(insets.bottom, 10) + 86
              }
            ]}
          >
            <TouchableOpacity
              style={styles.circleBtn}
              onPress={() => setShopViewMode((prev) => (prev === 'map' ? 'list' : 'map'))}
              activeOpacity={0.85}
              accessibilityLabel={shopViewMode === 'map' ? 'Switch to list view' : 'Switch to map view'}
            >
              <Ionicons
                name={shopViewMode === 'map' ? 'list-outline' : 'map-outline'}
                size={20}
                color={theme.textPrimary}
              />
            </TouchableOpacity>

            {shopViewMode === 'map' && (
              <TouchableOpacity
                style={styles.circleBtn}
                onPress={handleLocateMe}
                activeOpacity={0.85}
                accessibilityLabel="Center on my location"
              >
                <Ionicons
                  name="locate"
                  size={20}
                  color={userLocation ? theme.accent : theme.textPrimary}
                />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {currentTab !== 'shops' && (
        <SafeAreaView style={styles.otherTabContainer} edges={['top', 'left', 'right']}>
          <View style={styles.brandHeader}>
            <View style={styles.brandLogoRow}>
              <Text style={styles.brandLogoName}>QuickCut</Text>
              <View style={styles.brandDot} />
            </View>
            <Text style={styles.brandGreeting}>
              {profile?.full_name?.split(' ')[0] || 'Sir'}
            </Text>
          </View>

          {currentTab === 'live_queue' && (
            <LiveQueueScreen
              activeEntry={activeQueueEntry}
              customerId={sessionUser.id}
              onRefresh={loadActiveQueueEntry}
              onNavigateToShops={() => setCurrentTab('shops')}
            />
          )}

          {currentTab === 'history' && (
            <HistoryScreen
              customerId={sessionUser.id}
              onBrowseShops={() => setCurrentTab('shops')}
            />
          )}

          {currentTab === 'profile' && (
            <ProfileScreen
              profile={profile}
              email={sessionUser.email}
              onProfileUpdated={(updated) => setProfile(updated)}
              onBack={() => setCurrentTab('shops')}
              onSignOut={() => {
                setSessionUser(null);
                setProfile(null);
                setActiveQueueEntry(null);
              }}
            />
          )}
        </SafeAreaView>
      )}

      <FloatingTabBar
        currentTab={currentTab}
        hasActiveTicket={!!activeQueueEntry}
        bottomInset={insets.bottom}
        onSelectTab={setCurrentTab}
      />

      <ShopDetailModal
        visible={detailModalVisible}
        shop={detailShop}
        queueLength={detailShop?.queueLength || 0}
        estimatedWaitMinutes={detailShop?.estimatedWaitMinutes || 0}
        customerId={sessionUser.id}
        hasActiveTicket={!!activeQueueEntry}
        activeTicketNumber={activeQueueEntry?.queue_number}
        activeShopName={activeQueueEntry?.shop?.name}
        onClose={() => setDetailModalVisible(false)}
        onJoinedQueueSuccess={handleQueueJoined}
      />
    </View>
  );
}

export default function CustomerApp({ onBack }: CustomerAppProps) {
  return (
    <SafeAreaProvider>
      <CustomerAppContent onBack={onBack} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  otherTabContainer: { flex: 1, backgroundColor: theme.background },
  shopsContainer: { flex: 1, backgroundColor: theme.background },
  loadingScreen: {
    flex: 1,
    backgroundColor: theme.background,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loadingLogoCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.accentText,
    borderWidth: 2,
    borderColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.md
  },
  loadingLogoText: { fontSize: 22, fontWeight: '800', color: theme.accent },
  loadingScreenText: { color: theme.textSecondary, marginTop: SPACING.sm, fontSize: TYPOGRAPHY.body.fontSize },
  topOverlay: { position: 'absolute', left: 16, right: 16, zIndex: 20 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderRadius: theme.radii.pill,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    height: 44,
    gap: 8,
    ...theme.shadow.md
  },
  searchInput: {
    flex: 1,
    color: theme.textPrimary,
    fontSize: 14,
    paddingVertical: Platform.OS === 'ios' ? 8 : 0
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.md
  },
  subPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 8
  },
  ticketPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.accent,
    borderRadius: theme.radii.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
    gap: 6,
    ...theme.shadow.sm
  },
  liveDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: theme.success },
  ticketPillText: { fontSize: 12, fontWeight: '700', color: theme.accent },
  infoBannerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radii.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
    gap: 5,
    maxWidth: '100%',
    ...theme.shadow.sm
  },
  infoBannerText: { fontSize: 11, fontWeight: '600', color: theme.textSecondary, flexShrink: 1 },
  errorBannerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.dangerBg,
    borderWidth: 1,
    borderColor: theme.danger,
    borderRadius: theme.radii.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
    gap: 5,
    maxWidth: '100%'
  },
  errorBannerText: { fontSize: 11, fontWeight: '600', color: theme.danger, flexShrink: 1 },
  rightControls: { position: 'absolute', right: 16, gap: 10, zIndex: 20 },
  listContent: { paddingHorizontal: 16 },
  emptyBox: { alignItems: 'center', paddingVertical: 64, paddingHorizontal: 24, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: theme.textPrimary, marginTop: 4 },
  emptySubtitle: { fontSize: 13, color: theme.textMuted, textAlign: 'center' },
  brandHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    backgroundColor: theme.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderSubtle
  },
  brandLogoRow: { flexDirection: 'row', alignItems: 'baseline' },
  brandLogoName: { fontSize: TYPOGRAPHY.title.fontSize, fontWeight: '800', color: theme.accent },
  brandDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: theme.accent, marginLeft: 3 },
  brandGreeting: { fontSize: TYPOGRAPHY.caption.fontSize, color: theme.textMuted, fontWeight: '600' }
});
