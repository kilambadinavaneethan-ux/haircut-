import { watchPush } from '../services/notifications';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, BackHandler, Easing, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { getSupabaseClient } from '@quickcut/shared';
import { AppText, FloatingTabBar, LoadingState, useTheme } from '@quickcut/ui';
import { CUSTOMER_TABS, CustomerTabKey } from '../constants/customer';
import { useActiveTicket } from '../hooks/useActiveTicket';
import { useAuthSession } from '../hooks/useAuthSession';
import { useShopsDiscovery } from '../hooks/useShopsDiscovery';
import { AuthScreen } from '../screens/Auth/AuthScreen';
import { DiscoverScreen } from '../screens/Discover/DiscoverScreen';
import { HistoryScreen } from '../screens/History/HistoryScreen';
import { LiveQueueScreen } from '../screens/LiveQueue/LiveQueueScreen';
import { ProfileScreen } from '../screens/Profile/ProfileScreen';
import { ShopDetailModal } from '../screens/ShopDetail/ShopDetailModal';
import { syncExactLocationIfEnabled } from '../services/customerLocationPreferenceService';
import { isMapViewSupported, type ShopWithQueueInfo } from '../utils/geo';
import {
  type CustomerSettings,
  DEFAULT_CUSTOMER_SETTINGS,
  loadCustomerSettings,
  resetCustomerSettings,
  saveCustomerSettings
} from '../services/customerSettingsService';

interface RootNavigatorProps {
  onBack?: () => void;
}

export function RootNavigator({ onBack }: RootNavigatorProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [currentTab, setCurrentTab] = useState<CustomerTabKey>('home');
  const [detailShop, setDetailShop] = useState<ShopWithQueueInfo | null>(null);
  const [detailBookingMode, setDetailBookingMode] = useState<'live_queue' | 'appointment'>(
    'live_queue'
  );
  const [detailInitialServices, setDetailInitialServices] = useState<string[] | undefined>(
    undefined
  );
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [preferencesLoaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState<CustomerSettings>(DEFAULT_CUSTOMER_SETTINGS);
  const tabTransitionAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (currentTab === 'home') return;
    tabTransitionAnim.setValue(0);
    Animated.timing(tabTransitionAnim, {
      toValue: 1,
      duration: theme.animation.fast,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    }).start();
  }, [currentTab, tabTransitionAnim, theme.animation.fast]);

  const {
    sessionUser,
    profile,
    setProfile,
    authLoading,
    profileError,
    refreshProfile,
    completeAuthSession,
    signOut
  } = useAuthSession();

  const {
    ticketState,
    activeQueueEntry,
    recentTerminalEntry,
    upcomingAppointment,
    dismissTerminalEntry,
    pendingOrder,
    ticketError,
    errorMessage: ticketErrorMessage,
    paymentActionError,
    loadingTicket,
    checkingPayment,
    lastSyncedAt,
    loadActiveTicket,
    checkPendingPaymentStatus,
    cancelPendingOrderNow
  } = useActiveTicket(sessionUser?.id, settings.autoRefreshLiveQueue);

  useEffect(() => {
    if (sessionUser && preferencesLoaded)
      return watchPush(settings.queueTurnAlerts && !settings.silentHoursEnabled, screen =>
        setCurrentTab(screen === 'history' ? 'history' : 'live_queue')
      );
  }, [sessionUser, preferencesLoaded, settings.queueTurnAlerts, settings.silentHoursEnabled]);

  const discovery = useShopsDiscovery(sessionUser?.id, currentTab === 'home', {
    nearbyRadiusKm: settings.nearbyRadiusKm,
    autoRefreshQueue: settings.autoRefreshLiveQueue,
    isDetailModalVisible: detailModalVisible
  });
  const setDiscoveryViewMode = discovery.setShopViewMode;

  useEffect(() => {
    let active = true;
    loadCustomerSettings().then(loaded => {
      if (!active) return;
      setSettings(loaded);
      setLoaded(true);
      if (loaded.defaultDiscoverView === 'list' || isMapViewSupported()) {
        setDiscoveryViewMode(loaded.defaultDiscoverView);
      }
    });
    return () => {
      active = false;
    };
  }, [setDiscoveryViewMode]);

  useEffect(() => {
    setCurrentTab('home');
    setDetailShop(null);
    setDetailModalVisible(false);
    if (sessionUser?.id) {
      void syncExactLocationIfEnabled(sessionUser.id, Location);
    }
  }, [sessionUser?.id]);

  // Android back: close modal first -> return to Home -> exit
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (detailModalVisible) {
        setDetailModalVisible(false);
        return true;
      }
      if (currentTab !== 'home') {
        setCurrentTab('home');
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [detailModalVisible, currentTab, onBack]);

  if (authLoading) {
    return (
      <View style={[styles.loadingScreen, { backgroundColor: theme.colors.background }]}>
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <View
          style={[
            styles.loadingLogoCircle,
            { backgroundColor: theme.colors.ink, borderColor: theme.colors.accent }
          ]}
        >
          <AppText variant="heading" color="accent" weight="800">
            QC
          </AppText>
        </View>
        <LoadingState message="Opening QuickCut..." />
      </View>
    );
  }

  if (!sessionUser) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <AuthScreen onBack={onBack} onAuthSuccess={completeAuthSession} />
      </SafeAreaView>
    );
  }

  const tabsWithStatus = CUSTOMER_TABS.map(tab =>
    tab.key === 'live_queue' ? { ...tab, dot: !!activeQueueEntry } : tab
  );

  const handleOpenShopDetail = (
    shop: ShopWithQueueInfo,
    mode: 'live_queue' | 'appointment' = 'live_queue'
  ) => {
    setDetailShop(shop);
    setDetailBookingMode(mode);
    setDetailInitialServices(undefined);
    setDetailModalVisible(true);
  };

  const handleRebookShop = async (
    shopId: string,
    preferredServiceIds?: string[],
    mode: 'live_queue' | 'appointment' = 'live_queue'
  ) => {
    let targetShop: ShopWithQueueInfo | undefined = discovery.shops.find(s => s.id === shopId);
    if (!targetShop) {
      const { data, error } = await getSupabaseClient()
        .from('shops')
        .select('*')
        .eq('id', shopId)
        .eq('status', 'approved')
        .maybeSingle();
      if (error || !data) {
        Alert.alert('Salon Unavailable', 'This salon is currently not accepting new bookings.');
        return;
      }
      targetShop = {
        ...(data as unknown as ShopWithQueueInfo),
        queueLength: null,
        estimatedWaitMinutes: -1
      };
    }

    setDetailShop(targetShop);
    setDetailBookingMode(mode);
    setDetailInitialServices(preferredServiceIds);
    setDetailModalVisible(true);
  };

  const handleRefreshShopsAndTicket = async () => {
    await Promise.all([discovery.handleRefresh(), loadActiveTicket()]);
  };

  const handleQueueJoined = async () => {
    setHistoryRefreshKey(k => k + 1);
    await Promise.all([loadActiveTicket(), discovery.loadShops()]);
    setCurrentTab('live_queue');
  };

  const handleUpdateSettings = (patch: Partial<CustomerSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      void saveCustomerSettings(next);
      return next;
    });
    if (patch.defaultDiscoverView) {
      if (patch.defaultDiscoverView === 'list' || isMapViewSupported()) {
        discovery.setShopViewMode(patch.defaultDiscoverView);
      }
    }
  };

  const handleResetSettings = () => {
    void resetCustomerSettings().then(defaults => {
      setSettings(defaults);
      if (isMapViewSupported()) {
        discovery.setShopViewMode(defaults.defaultDiscoverView);
      }
    });
  };

  const activeDetailShop = detailShop
    ? (discovery.shops.find(s => s.id === detailShop.id) ?? detailShop)
    : null;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      {currentTab === 'home' ? (
        <DiscoverScreen
          onBack={onBack}
          customerName={profile?.full_name || sessionUser.email}
          shops={discovery.shops}
          filteredShops={discovery.filteredShops}
          loadingShops={discovery.loadingShops}
          refreshing={discovery.refreshing}
          errorMessage={discovery.errorMessage}
          shopViewMode={discovery.shopViewMode}
          onChangeViewMode={discovery.setShopViewMode}
          searchQuery={discovery.searchQuery}
          onChangeSearchQuery={discovery.setSearchQuery}
          salonCategory={discovery.salonCategory}
          onChangeSalonCategory={discovery.setSalonCategory}
          filters={discovery.filters}
          onChangeFilters={discovery.setFilters}
          onResetFilters={discovery.resetFilters}
          activeFilterCount={discovery.activeFilterCount}
          priceCapOptions={discovery.priceCapOptions}
          favourites={discovery.favourites}
          selectedShopId={discovery.selectedShopId}
          onSelectShop={discovery.setSelectedShopId}
          userLocation={discovery.userLocation}
          locatingLocation={discovery.locatingLocation}
          isCenteredOnUser={discovery.isCenteredOnUser}
          distancesMap={discovery.distancesMap}
          distanceUnit={settings.distanceUnit}
          activeQueueEntry={activeQueueEntry}
          mapRef={discovery.mapRef}
          onMapReady={discovery.handleMapReady}
          onMapUserPan={discovery.handleMapUserPan}
          onLocateMe={discovery.handleLocateMe}
          onRefresh={handleRefreshShopsAndTicket}
          onOpenShopDetail={handleOpenShopDetail}
          onNavigateToLiveQueue={() => setCurrentTab('live_queue')}
          onNavigateToProfile={() => setCurrentTab('profile')}
        />
      ) : (
        <SafeAreaView
          style={[styles.container, { backgroundColor: theme.colors.background }]}
          edges={
            currentTab === 'profile' ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']
          }
        >
          {currentTab !== 'profile' && currentTab !== 'live_queue' ? (
            <View
              style={[
                styles.brandHeader,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  backgroundColor: theme.colors.background
                }
              ]}
            >
              <View style={styles.brandLogoRow}>
                <AppText variant="heading" weight="800">
                  QuickCut
                </AppText>
                <View style={[styles.brandDot, { backgroundColor: theme.colors.accent }]} />
              </View>
              <AppText variant="caption" color="secondary" weight="600">
                {profile?.full_name?.split(' ')[0] || 'Sir'}
              </AppText>
            </View>
          ) : null}

          <Animated.View
            style={[
              styles.container,
              {
                opacity: tabTransitionAnim,
                transform: [
                  {
                    translateY: tabTransitionAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [8, 0]
                    })
                  }
                ]
              }
            ]}
          >
            {currentTab === 'live_queue' ? (
              <LiveQueueScreen
                ticketState={ticketState}
                activeEntry={activeQueueEntry}
                recentTerminalEntry={recentTerminalEntry}
                upcomingAppointment={upcomingAppointment}
                onDismissTerminalEntry={dismissTerminalEntry}
                pendingOrder={pendingOrder}
                loadingTicket={loadingTicket}
                checkingPayment={checkingPayment}
                ticketError={ticketError}
                errorMessage={ticketErrorMessage}
                paymentActionError={paymentActionError}
                lastSyncedAt={lastSyncedAt}
                autoRefreshEnabled={settings.autoRefreshLiveQueue}
                alertOptions={{
                  enabled: settings.queueTurnAlerts,
                  sound: settings.chairReadySound,
                  haptics: settings.hapticsEnabled,
                  silentHours: settings.silentHoursEnabled
                }}
                onRefresh={loadActiveTicket}
                onCheckPaymentStatus={checkPendingPaymentStatus}
                onCancelPendingOrder={cancelPendingOrderNow}
                onNavigateToShops={() => setCurrentTab('home')}
                onNavigateToHistory={() => setCurrentTab('history')}
                onSignOut={signOut}
              />
            ) : null}

            {currentTab === 'history' ? (
              <HistoryScreen
                customerId={sessionUser.id}
                refreshKey={historyRefreshKey}
                onNavigateToLiveQueue={() => setCurrentTab('live_queue')}
                onRebookShop={handleRebookShop}
              />
            ) : null}

            {currentTab === 'profile' ? (
              <ProfileScreen
                profile={profile}
                email={sessionUser.email}
                profileError={profileError}
                settings={settings}
                onRetryProfile={refreshProfile}
                onProfileUpdated={setProfile}
                onUpdateSettings={handleUpdateSettings}
                onResetSettings={handleResetSettings}
                onSyncData={handleRefreshShopsAndTicket}
                onBack={() => setCurrentTab('home')}
                onSignOut={signOut}
              />
            ) : null}
          </Animated.View>
        </SafeAreaView>
      )}

      {currentTab !== 'profile' ? (
        <View
          pointerEvents="box-none"
          style={[styles.tabBarWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}
        >
          <FloatingTabBar
            tabs={tabsWithStatus}
            activeTab={currentTab}
            onSelectTab={setCurrentTab}
            embedded
            compact
          />
        </View>
      ) : null}

      <ShopDetailModal
        favourite={!!activeDetailShop && discovery.favourites.includes(activeDetailShop.id)}
        onFavourite={discovery.toggleFavourite}
        visible={detailModalVisible}
        shop={activeDetailShop}
        queueLength={activeDetailShop?.queueLength ?? null}
        estimatedWaitMinutes={activeDetailShop?.estimatedWaitMinutes ?? -1}
        distanceKm={activeDetailShop ? (discovery.distancesMap[activeDetailShop.id] ?? null) : null}
        distanceUnit={settings.distanceUnit}
        initialBookingMode={detailBookingMode}
        initialSelectedServiceIds={detailInitialServices}
        hasActiveTicket={!!activeQueueEntry}
        activeTicketNumber={activeQueueEntry?.queue_number}
        activeShopName={activeQueueEntry?.shop?.name}
        onClose={() => {
          setDetailModalVisible(false);
          setHistoryRefreshKey(k => k + 1);
        }}
        onJoinedQueueSuccess={handleQueueJoined}
        onNavigateToLiveQueue={() => setCurrentTab('live_queue')}
        onNavigateToHistory={() => setCurrentTab('history')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  loadingLogoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  brandLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  brandDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },
  tabBarWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0
  }
});
