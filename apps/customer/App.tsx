import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Platform
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Shop,
  Profile,
  QueueEntryWithDetails,
  formatEstimatedWaitDisplay,
  getSupabaseClient,
  COLORS,
  TYPOGRAPHY,
  SPACING,
  RADIUS,
  SHADOWS
} from '@quickcut/shared';
import { AuthScreen } from './src/screens/AuthScreen';
import { GoogleMapView, ShopWithQueueInfo } from './src/components/GoogleMapView';
import { ShopDetailModal } from './src/screens/ShopDetailModal';
import { LiveQueueScreen } from './src/screens/LiveQueueScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { requestNotificationPermissions } from './src/services/notifications';

type TabKey = 'shops' | 'live_queue' | 'history' | 'profile';

function CustomerAppContent() {
  const insets = useSafeAreaInsets();

  // Auth state
  const [sessionUser, setSessionUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // App navigation tabs
  const [currentTab, setCurrentTab] = useState<TabKey>('shops');
  const [shopViewMode, setShopViewMode] = useState<'list' | 'map'>('list');
  const [searchQuery, setSearchQuery] = useState('');

  // Shops & Queue state
  const [shops, setShops] = useState<ShopWithQueueInfo[]>([]);
  const [activeQueueEntry, setActiveQueueEntry] = useState<QueueEntryWithDetails | null>(null);
  const [selectedShop, setSelectedShop] = useState<ShopWithQueueInfo | null>(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);

  // Loading & error states
  const [loadingShops, setLoadingShops] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const supabase = getSupabaseClient();

  // 1. Initialize Auth and Notification Permissions
  useEffect(() => {
    requestNotificationPermissions();

    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setSessionUser({
            id: session.user.id,
            email: session.user.email || ''
          });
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

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (session?.user) {
          setSessionUser({
            id: session.user.id,
            email: session.user.email || ''
          });
          await loadUserProfile(session.user.id);
        } else {
          setSessionUser(null);
          setProfile(null);
        }
        setAuthLoading(false);
      }
    );

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // 2. Load User Profile from Supabase
  const loadUserProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (!error && data) {
        setProfile(data as Profile);
      }
    } catch (err) {
      console.warn('Could not load profile:', err);
    }
  };

  // 3. Load Approved Shops and Queue Metrics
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

      const { data: queueSummary, error: queueError } = await (supabase.rpc as any)('get_shops_queue_summary');

      const shopInfoMap: Record<string, { count: number; totalWait: number }> = {};

      if (!queueError && queueSummary) {
        queueSummary.forEach((row: any) => {
          shopInfoMap[row.shop_id] = {
            count: Number(row.waiting_count) || 0,
            totalWait: Number(row.estimated_wait_minutes) || 0
          };
        });
      }

      const formattedShops: ShopWithQueueInfo[] = ((shopsData as unknown as Shop[]) || []).map((s: Shop) => ({
        ...s,
        queueLength: shopInfoMap[s.id]?.count || 0,
        estimatedWaitMinutes: shopInfoMap[s.id]?.totalWait || 0
      }));

      setShops(formattedShops);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not fetch shops';
      setErrorMessage(message);
    } finally {
      setLoadingShops(false);
      setRefreshing(false);
    }
  }, []);

  // 4. Load Customer's Current Active Queue Ticket
  const loadActiveQueueEntry = useCallback(async () => {
    if (!sessionUser) return;

    try {
      const { data, error } = await supabase
        .from('queue_entries')
        .select(`
          *,
          shop:shops(*),
          service:services(*)
        `)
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
  }, [sessionUser]);

  useEffect(() => {
    if (sessionUser) {
      loadShopsAndQueues();
      loadActiveQueueEntry();
    }
  }, [sessionUser, loadShopsAndQueues, loadActiveQueueEntry]);

  const onPullRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadShopsAndQueues(), loadActiveQueueEntry()]);
    setRefreshing(false);
  };

  const handleOpenShopDetail = (shop: ShopWithQueueInfo) => {
    setSelectedShop(shop);
    setDetailModalVisible(true);
  };

  const handleQueueJoined = async () => {
    await loadActiveQueueEntry();
    setCurrentTab('live_queue');
  };

  // Filtered shops based on search query
  const filteredShops = useMemo(() => {
    if (!searchQuery.trim()) return shops;
    const query = searchQuery.toLowerCase().trim();
    return shops.filter(
      (s) =>
        s.name.toLowerCase().includes(query) ||
        (s.address && s.address.toLowerCase().includes(query))
    );
  }, [shops, searchQuery]);

  // Loading Splash
  if (authLoading) {
    return (
      <View style={styles.loadingScreen}>
        <View style={styles.loadingLogoCircle}>
          <Text style={styles.loadingLogoText}>QC</Text>
        </View>
        <ActivityIndicator size="small" color={COLORS.brand.gold} style={{ marginTop: SPACING.md }} />
        <Text style={styles.loadingScreenText}>Opening QuickCut...</Text>
      </View>
    );
  }

  // Auth Gate
  if (!sessionUser) {
    return (
      <SafeAreaView style={styles.container as any} edges={['top', 'left', 'right']}>
        <StatusBar style="light" />
        <AuthScreen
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

  const userFirstName = profile?.full_name?.split(' ')[0] || 'Sir';

  // Render individual Shop card in FlatList
  const renderShopItem = ({ item: shop }: { item: ShopWithQueueInfo }) => (
    <TouchableOpacity
      style={styles.shopCard}
      activeOpacity={0.88}
      onPress={() => handleOpenShopDetail(shop)}
    >
      <View style={styles.shopCardTop}>
        <View style={styles.shopCardMainInfo}>
          <Text style={styles.shopCardTitle} numberOfLines={1}>{shop.name}</Text>
          <View style={styles.shopCardLocationRow}>
            <Ionicons name="location-outline" size={13} color={COLORS.dark.text.muted} />
            <Text style={styles.shopCardAddress} numberOfLines={1}>{shop.address}</Text>
          </View>
        </View>

        {shop.is_queue_paused ? (
          <View style={styles.shopStatusBadgePaused}>
            <Ionicons name="pause" size={10} color="#FACC15" />
            <Text style={styles.shopStatusTextPaused}>Paused</Text>
          </View>
        ) : (
          <View style={styles.shopStatusBadgeOpen}>
            <View style={styles.shopStatusDot} />
            <Text style={styles.shopStatusTextOpen}>Open</Text>
          </View>
        )}
      </View>

      {/* Metrics Row */}
      <View style={styles.shopMetricsRow}>
        <View style={styles.shopMetricItem}>
          <Ionicons name="people-outline" size={14} color={COLORS.brand.gold} />
          <Text style={styles.shopMetricValue}>{shop.queueLength}</Text>
          <Text style={styles.shopMetricLabel}>in line</Text>
        </View>

        <View style={styles.shopMetricDivider} />

        <View style={styles.shopMetricItem}>
          <Ionicons name="time-outline" size={14} color={COLORS.brand.gold} />
          <Text style={styles.shopMetricValue}>
            {formatEstimatedWaitDisplay(shop.estimatedWaitMinutes)}
          </Text>
          <Text style={styles.shopMetricLabel}>est. wait</Text>
        </View>

        <View style={styles.shopMetricDivider} />

        <View style={styles.shopMetricItem}>
          <Ionicons name="business-outline" size={14} color={COLORS.dark.text.muted} />
          <Text style={styles.shopHoursText}>
            {shop.opening_time.slice(0, 5)} - {shop.closing_time.slice(0, 5)}
          </Text>
        </View>
      </View>

      {/* Action Footer */}
      <View style={styles.shopCardFooter}>
        <TouchableOpacity
          style={[
            styles.viewServicesBtn,
            shop.is_queue_paused && styles.viewServicesBtnPaused
          ]}
          onPress={() => handleOpenShopDetail(shop)}
          activeOpacity={0.8}
        >
          <Text style={styles.viewServicesBtnText}>
            {shop.is_queue_paused ? 'Queue Paused — View Details' : 'View Services & Join Queue'}
          </Text>
          <Ionicons
            name="arrow-forward"
            size={14}
            color={shop.is_queue_paused ? COLORS.dark.text.muted : COLORS.brand.espresso}
          />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container as any} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />

      {/* Brand Header */}
      <View style={styles.brandHeader}>
        <View>
          <View style={styles.brandLogoRow}>
            <Text style={styles.brandLogoName}>QuickCut</Text>
            <View style={styles.brandDot} />
          </View>
          <Text style={styles.brandGreeting}>Welcome, {userFirstName}</Text>
        </View>

        {/* Live Active Ticket Indicator Pill */}
        {activeQueueEntry ? (
          <TouchableOpacity
            style={styles.activeTicketHeaderPill}
            onPress={() => setCurrentTab('live_queue')}
            activeOpacity={0.8}
          >
            <View style={styles.livePulseDot} />
            <Text style={styles.activeTicketText}>
              Ticket #{activeQueueEntry.queue_number}
            </Text>
            <Ionicons name="chevron-forward" size={12} color={COLORS.brand.gold} />
          </TouchableOpacity>
        ) : (
          <View style={styles.brandInsigniaBadge}>
            <Ionicons name="cut-outline" size={18} color={COLORS.brand.gold} />
          </View>
        )}
      </View>

      {/* Tab Screen Content */}
      <View style={styles.mainContent}>
        {/* TAB 1: SHOPS BROWSER */}
        {currentTab === 'shops' && (
          <View style={styles.tabContentArea}>
            {/* View Mode & Search Filter Bar */}
            <View style={styles.filterBar}>
              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={16} color={COLORS.dark.text.muted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search barbershops..."
                  placeholderTextColor={COLORS.dark.text.muted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Ionicons name="close-circle" size={16} color={COLORS.dark.text.muted} />
                  </TouchableOpacity>
                )}
              </View>

              {/* List / Map Switcher */}
              <View style={styles.modeToggleGroup}>
                <TouchableOpacity
                  style={[styles.modeToggleBtn, shopViewMode === 'list' && styles.modeToggleBtnActive]}
                  onPress={() => setShopViewMode('list')}
                >
                  <Ionicons
                    name="list-outline"
                    size={16}
                    color={shopViewMode === 'list' ? COLORS.brand.espresso : COLORS.dark.text.muted}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modeToggleBtn, shopViewMode === 'map' && styles.modeToggleBtnActive]}
                  onPress={() => setShopViewMode('map')}
                >
                  <Ionicons
                    name="map-outline"
                    size={16}
                    color={shopViewMode === 'map' ? COLORS.brand.espresso : COLORS.dark.text.muted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {errorMessage && (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={16} color="#EF4444" />
                <Text style={styles.errorBannerText}>{errorMessage}</Text>
              </View>
            )}

            {loadingShops && shops.length === 0 ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color={COLORS.brand.gold} />
                <Text style={styles.loadingShopsText}>Locating verified barbershops...</Text>
              </View>
            ) : shopViewMode === 'map' ? (
              <FlatList
                data={[]}
                renderItem={() => null}
                ListHeaderComponent={
                  <View style={{ padding: SPACING.md }}>
                    <GoogleMapView
                      shops={filteredShops}
                      onSelectShop={handleOpenShopDetail}
                    />
                  </View>
                }
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onPullRefresh}
                    tintColor={COLORS.brand.gold}
                  />
                }
              />
            ) : (
              <FlatList
                data={filteredShops}
                keyExtractor={(item: ShopWithQueueInfo) => item.id}
                renderItem={renderShopItem}
                contentContainerStyle={styles.shopListContent}
                showsVerticalScrollIndicator={false}
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onPullRefresh}
                    tintColor={COLORS.brand.gold}
                  />
                }
                ListEmptyComponent={
                  <View style={styles.emptyShopsContainer}>
                    <Ionicons name="storefront-outline" size={48} color={COLORS.dark.text.muted} />
                    <Text style={styles.emptyShopsTitle}>No Barbershops Found</Text>
                    <Text style={styles.emptyShopsSubtitle}>
                      {searchQuery
                        ? 'Try adjusting your search criteria.'
                        : 'Approved barbershops will appear once online.'}
                    </Text>
                  </View>
                }
              />
            )}
          </View>
        )}

        {/* TAB 2: LIVE QUEUE */}
        {currentTab === 'live_queue' && (
          <LiveQueueScreen
            activeEntry={activeQueueEntry}
            customerId={sessionUser.id}
            onRefresh={loadActiveQueueEntry}
            onNavigateToShops={() => setCurrentTab('shops')}
          />
        )}

        {/* TAB 3: HISTORY */}
        {currentTab === 'history' && (
          <HistoryScreen
            customerId={sessionUser.id}
            onBrowseShops={() => setCurrentTab('shops')}
          />
        )}

        {/* TAB 4: PROFILE */}
        {currentTab === 'profile' && (
          <ProfileScreen
            profile={profile}
            email={sessionUser.email}
            onProfileUpdated={(updated) => setProfile(updated)}
            onSignOut={() => {
              setSessionUser(null);
              setProfile(null);
              setActiveQueueEntry(null);
            }}
          />
        )}
      </View>

      {/* PROPER BOTTOM TAB BAR (Docked at bottom of screen with Safe Area Insets) */}
      <View style={[styles.bottomTabBar, { paddingBottom: Math.max(insets.bottom, SPACING.xs) }]}>
        {/* Shops Tab */}
        <TouchableOpacity
          style={styles.tabBarItem}
          onPress={() => setCurrentTab('shops')}
          activeOpacity={0.8}
        >
          <Ionicons
            name={currentTab === 'shops' ? 'home' : 'home-outline'}
            size={22}
            color={currentTab === 'shops' ? COLORS.brand.gold : COLORS.dark.text.muted}
          />
          <Text
            style={[
              styles.tabBarLabel,
              currentTab === 'shops' && styles.tabBarLabelActive
            ]}
          >
            Shops
          </Text>
        </TouchableOpacity>

        {/* Live Queue Tab */}
        <TouchableOpacity
          style={styles.tabBarItem}
          onPress={() => setCurrentTab('live_queue')}
          activeOpacity={0.8}
        >
          <View style={styles.tabIconBadgeContainer}>
            <Ionicons
              name={currentTab === 'live_queue' ? 'time' : 'time-outline'}
              size={22}
              color={currentTab === 'live_queue' ? COLORS.brand.gold : COLORS.dark.text.muted}
            />
            {activeQueueEntry && <View style={styles.tabActiveBadgeDot} />}
          </View>
          <Text
            style={[
              styles.tabBarLabel,
              currentTab === 'live_queue' && styles.tabBarLabelActive
            ]}
          >
            Queue
          </Text>
        </TouchableOpacity>

        {/* History Tab */}
        <TouchableOpacity
          style={styles.tabBarItem}
          onPress={() => setCurrentTab('history')}
          activeOpacity={0.8}
        >
          <Ionicons
            name={currentTab === 'history' ? 'receipt' : 'receipt-outline'}
            size={22}
            color={currentTab === 'history' ? COLORS.brand.gold : COLORS.dark.text.muted}
          />
          <Text
            style={[
              styles.tabBarLabel,
              currentTab === 'history' && styles.tabBarLabelActive
            ]}
          >
            History
          </Text>
        </TouchableOpacity>

        {/* Profile Tab */}
        <TouchableOpacity
          style={styles.tabBarItem}
          onPress={() => setCurrentTab('profile')}
          activeOpacity={0.8}
        >
          <Ionicons
            name={currentTab === 'profile' ? 'person' : 'person-outline'}
            size={22}
            color={currentTab === 'profile' ? COLORS.brand.gold : COLORS.dark.text.muted}
          />
          <Text
            style={[
              styles.tabBarLabel,
              currentTab === 'profile' && styles.tabBarLabelActive
            ]}
          >
            Profile
          </Text>
        </TouchableOpacity>
      </View>

      {/* Shop Detail & Queue Join Modal */}
      <ShopDetailModal
        visible={detailModalVisible}
        shop={selectedShop}
        queueLength={selectedShop?.queueLength || 0}
        estimatedWaitMinutes={selectedShop?.estimatedWaitMinutes || 0}
        customerId={sessionUser.id}
        hasActiveTicket={!!activeQueueEntry}
        activeTicketNumber={activeQueueEntry?.queue_number}
        activeShopName={activeQueueEntry?.shop?.name}
        onClose={() => setDetailModalVisible(false)}
        onJoinedQueueSuccess={handleQueueJoined}
      />
    </SafeAreaView>
  );
}

export default function CustomerApp() {
  return (
    <SafeAreaProvider>
      <CustomerAppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.dark.bg.primary
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.dark.bg.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loadingLogoCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.brand.espresso,
    borderWidth: 2,
    borderColor: COLORS.brand.gold,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.md
  },
  loadingLogoText: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.brand.gold
  },
  loadingScreenText: {
    color: COLORS.dark.text.secondary,
    marginTop: SPACING.sm,
    fontSize: TYPOGRAPHY.body.fontSize
  },
  brandHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.dark.bg.primary,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.dark.border.subtle
  },
  brandLogoRow: {
    flexDirection: 'row',
    alignItems: 'baseline'
  },
  brandLogoName: {
    fontSize: TYPOGRAPHY.title.fontSize,
    fontWeight: '800',
    color: COLORS.brand.gold,
    letterSpacing: 0.5
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COLORS.brand.gold,
    marginLeft: 3
  },
  brandGreeting: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 2
  },
  activeTicketHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.secondary,
    borderWidth: 1,
    borderColor: COLORS.brand.gold,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    gap: 6,
    ...SHADOWS.sm
  },
  livePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E'
  },
  activeTicketText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold
  },
  brandInsigniaBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.dark.bg.secondary,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    alignItems: 'center',
    justifyContent: 'center'
  },
  mainContent: {
    flex: 1
  },
  tabContentArea: {
    flex: 1
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    backgroundColor: COLORS.dark.bg.primary
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    paddingHorizontal: SPACING.md,
    paddingVertical: Platform.OS === 'ios' ? SPACING.sm : 4,
    gap: SPACING.xs
  },
  searchInput: {
    flex: 1,
    color: COLORS.dark.text.primary,
    fontSize: TYPOGRAPHY.body.fontSize,
    padding: 0
  },
  modeToggleGroup: {
    flexDirection: 'row',
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    padding: 2
  },
  modeToggleBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.sm
  },
  modeToggleBtnActive: {
    backgroundColor: COLORS.brand.gold
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2D1212',
    marginHorizontal: SPACING.lg,
    marginVertical: SPACING.xs,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    gap: SPACING.xs
  },
  errorBannerText: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: '#EF4444',
    flex: 1
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl
  },
  loadingShopsText: {
    color: COLORS.dark.text.muted,
    marginTop: SPACING.md,
    fontSize: TYPOGRAPHY.body.fontSize
  },
  shopListContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING['3xl']
  },
  shopCard: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    marginBottom: SPACING.md,
    ...SHADOWS.sm
  },
  shopCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md
  },
  shopCardMainInfo: {
    flex: 1,
    marginRight: SPACING.md
  },
  shopCardTitle: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginBottom: 3
  },
  shopCardLocationRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  shopCardAddress: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginLeft: 3,
    flex: 1
  },
  shopStatusBadgeOpen: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#12261B',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#22C55E'
  },
  shopStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22C55E',
    marginRight: 4
  },
  shopStatusTextOpen: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '700',
    color: '#22C55E',
    textTransform: 'uppercase'
  },
  shopStatusBadgePaused: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2D1F0E',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#FACC15',
    gap: 3
  },
  shopStatusTextPaused: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '700',
    color: '#FACC15'
  },
  shopMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.dark.border.subtle,
    marginBottom: SPACING.md
  },
  shopMetricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  shopMetricValue: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary
  },
  shopMetricLabel: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted
  },
  shopMetricDivider: {
    width: 1,
    height: 14,
    backgroundColor: COLORS.dark.border.strong,
    marginHorizontal: SPACING.sm
  },
  shopHoursText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted
  },
  shopCardFooter: {
    marginTop: 2
  },
  viewServicesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.brand.gold,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs
  },
  viewServicesBtnPaused: {
    backgroundColor: COLORS.dark.bg.tertiary,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default
  },
  viewServicesBtnText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.espresso
  },
  emptyShopsContainer: {
    alignItems: 'center',
    paddingVertical: SPACING['3xl'],
    paddingHorizontal: SPACING.xl
  },
  emptyShopsTitle: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs
  },
  emptyShopsSubtitle: {
    fontSize: TYPOGRAPHY.body.fontSize,
    color: COLORS.dark.text.muted,
    textAlign: 'center'
  },
  bottomTabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.dark.bg.secondary,
    borderTopWidth: 1,
    borderTopColor: COLORS.dark.border.default,
    paddingTop: SPACING.xs,
    ...SHADOWS.md
  },
  tabBarItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4
  },
  tabIconBadgeContainer: {
    position: 'relative'
  },
  tabActiveBadgeDot: {
    position: 'absolute',
    top: 0,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.brand.gold,
    borderWidth: 1.5,
    borderColor: COLORS.dark.bg.secondary
  },
  tabBarLabel: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    marginTop: 2,
    fontWeight: '500'
  },
  tabBarLabelActive: {
    color: COLORS.brand.gold,
    fontWeight: '700'
  }
});