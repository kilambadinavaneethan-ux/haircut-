import { watchPush, requestNotificationPermissions } from '../services/notifications';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  type AppStateStatus,
  BackHandler,
  Easing,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { TAB_BAR_METRICS } from '../components/navigation/customerTabConfig';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  generateQueueQRPayload,
  getAvailableWalletBalancePaise,
  getSupabaseClient,
  resolveDeviceCoordinates
} from '@quickcut/shared';
import {
  AppText,
  openDeviceLocationSettings,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

import { LocationPickerSheet } from '../components/LocationPickerSheet';
import { LiveQueueTracker, useTrimlyAnimationsOptional } from '../components/animations';
import {
  AnimatedBottomTabBar,
  type FloatingMenuItemKey,
  FloatingSideMenu,
  type TabShortcutAction,
  useFloatingMenu,
  useSmartNavigation
} from '../components/navigation';
import { getCustomerAppVersionInfo, type SettingsRouteKey } from '../utils/settingsUi';
import {
  LocationDetectionScreen,
  type LocationDetectionPhase
} from '../components/startup/LocationDetectionScreen';
import { CUSTOMER_TABS, CustomerTabKey } from '../constants/customer';
import { useActiveTicket } from '../hooks/useActiveTicket';
import { useAuthSession } from '../hooks/useAuthSession';
import { useCustomerFavourites } from '../hooks/useCustomerFavourites';
import { useCustomerWallet } from '../hooks/useCustomerWallet';
import { useLocalProfilePhoto } from '../hooks/useLocalProfilePhoto';
import { useShopsDiscovery } from '../hooks/useShopsDiscovery';
import { clearVisitHistoryCache } from '../hooks/useVisitHistory';
import { clearNotificationCache } from '../services/notificationCenterService';
import { formatUnreadBadge } from '../utils/notificationCenter';
import { useCustomerNotifications } from '../hooks/useCustomerNotifications';
import { NotificationsScreen } from '../screens/Notifications/NotificationsScreen';
import { AuthScreen } from '../screens/Auth/AuthScreen';
import { CustomerOnboarding } from '../screens/Auth/CustomerOnboarding';
import {
  hasCompletedCustomerOnboarding,
  introAuthMode,
  startupRoute,
  markCustomerOnboardingCompleted
} from '../screens/Auth/onboardingStorage';
import { TrimlySplashScreen } from '../components/startup/TrimlySplashScreen';
import { DiscoverScreen } from '../screens/Discover/DiscoverScreen';
import { FavouritesScreen } from '../screens/Favourites/FavouritesScreen';
import { HistoryScreen } from '../screens/History/HistoryScreen';
import { LiveQueueScreen } from '../screens/LiveQueue/LiveQueueScreen';
import { ProfileScreen } from '../screens/Profile/ProfileScreen';
import { ShopDetailModal } from '../screens/ShopDetail/ShopDetailModal';
import { GiftCardsModal } from '../screens/Wallet/GiftCardsModal';
import { WalletScreen } from '../screens/Wallet/WalletScreen';
import { fetchBookAgainContext } from '../services/favouritesService';
import {
  addRecentLocation,
  clearRecentLocations,
  loadRecentLocations,
  loadSavedDiscoveryLocation,
  reverseGeocodeCoords,
  saveDiscoveryLocation,
  type SavedDiscoveryLocation
} from '../services/customerDiscoveryLocationService';
import { syncExactLocationIfEnabled } from '../services/customerLocationPreferenceService';
import { isMapViewSupported, type ShopWithQueueInfo } from '../utils/geo';
import { DEFAULT_DISCOVERY_FILTERS } from '../utils/discoveryFilters';
import {
  type CustomerSettings,
  DEFAULT_CUSTOMER_SETTINGS,
  loadCustomerSettings,
  resetCustomerSettings,
  saveCustomerSettings
} from '../services/customerSettingsService';

interface RootNavigatorProps {
  onHomeVisibilityChange?: (visible: boolean) => void;
  onBack?: () => void;
}

export function RootNavigator({ onBack, onHomeVisibilityChange }: RootNavigatorProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const language = display.language;
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [mapNavigationOffset, setMapNavigationOffset] = useState<number>();
  const [mapNavigationHeight, setMapNavigationHeight] = useState<number>(
    TAB_BAR_METRICS.barMinHeight
  );
  const [splashVisible, setSplashVisible] = useState(true);
  const finishSplash = useCallback(() => setSplashVisible(false), []);
  const [introCompleted, setIntroCompleted] = useState<boolean | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const finishedIntro = useRef(false);
  const [notificationPromptDone, setNotificationPromptDone] = useState(false);
  const [locationStartupDone, setLocationStartupDone] = useState(false);
  const [locationPhase, setLocationPhase] = useState<LocationDetectionPhase>('detecting');
  const [displayLocation, setDisplayLocation] = useState<SavedDiscoveryLocation | null>(null);
  const [recentLocations, setRecentLocations] = useState<SavedDiscoveryLocation[]>([]);
  const [startupManualSheetVisible, setStartupManualSheetVisible] = useState(false);
  const hasStartedLocationFlowRef = useRef(false);
  const awaitingLocationSettingsRef = useRef(false);
  const isResumingLocationCheckRef = useRef(false);
  const appStateRef = useRef<string>(AppState.currentState || 'active');
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [currentTab, setCurrentTab] = useState<CustomerTabKey>('home');
  const [previousTab, setPreviousTab] = useState<Exclude<CustomerTabKey, 'profile'>>('home');
  const [visitedTabs, setVisitedTabs] = useState<Record<CustomerTabKey, boolean>>({
    home: true,
    live_queue: false,
    history: false,
    profile: false
  });
  const smartNav = useSmartNavigation();
  const selectTab = useCallback(
    (next: CustomerTabKey) => {
      smartNav.expandBar();
      setCurrentTab(curr => {
        if (next === 'profile' && curr !== 'profile') {
          setPreviousTab(curr);
        }
        return next;
      });
      setVisitedTabs(prev => (prev[next] ? prev : { ...prev, [next]: true }));
    },
    [smartNav]
  );
  const [detailShop, setDetailShop] = useState<ShopWithQueueInfo | null>(null);
  const [detailBookingMode, setDetailBookingMode] = useState<'live_queue' | 'appointment'>(
    'live_queue'
  );
  const [detailInitialServices, setDetailInitialServices] = useState<string[] | undefined>(
    undefined
  );
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [walletScreenVisible, setWalletScreenVisible] = useState(false);
  const [giftCardsVisible, setGiftCardsVisible] = useState(false);
  const [favouritesScreenVisible, setFavouritesScreenVisible] = useState(false);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [profileSubRoute, setProfileSubRoute] = useState<SettingsRouteKey>('main');
  const [profileRouteNonce, setProfileRouteNonce] = useState(0);
  const [floatingActiveKey, setFloatingActiveKey] = useState<FloatingMenuItemKey | null>(null);
  const [preferencesLoaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState<CustomerSettings>(DEFAULT_CUSTOMER_SETTINGS);
  const tabTransitionAnim = useRef(new Animated.Value(1)).current;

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

  // Read the device flag in parallel with Supabase. A restored session always
  // wins, including on the first launch after updating from per-user onboarding.
  const hasSession = Boolean(sessionUser);
  const route = startupRoute(authLoading, hasSession, introCompleted);
  useEffect(() => {
    let active = true;
    void hasCompletedCustomerOnboarding().then(done => {
      if (active) setIntroCompleted(current => current ?? done);
    });
    return () => {
      active = false;
    };
  }, []);

  const completeIntro = useCallback((action: 'skip' | 'start' | 'signin') => {
    if (finishedIntro.current) return;
    finishedIntro.current = true;
    setAuthMode(introAuthMode(action));
    setIntroCompleted(true);
    void markCustomerOnboardingCompleted();
  }, []);

  useEffect(() => {
    if (!hasSession) return;
    setAuthMode('signin');
    if (!introCompleted) completeIntro('signin');
  }, [hasSession, introCompleted, completeIntro]);

  // Avoid covering the first story or splash with an OS permission dialog.
  useEffect(() => {
    if (!hasSession || splashVisible || !locationStartupDone || notificationPromptDone) return;
    let active = true;
    void requestNotificationPermissions().finally(() => {
      if (active) setNotificationPromptDone(true);
    });
    return () => {
      active = false;
    };
  }, [hasSession, splashVisible, locationStartupDone, notificationPromptDone]);

  const {
    ticketState,
    activeQueueEntry,
    recentTerminalEntry,
    upcomingAppointment,
    upcomingAppointments,
    customerSync,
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
    if (sessionUser && preferencesLoaded && notificationPromptDone)
      return watchPush(settings.queueTurnAlerts && !settings.silentHoursEnabled, screen => {
        setLocationStartupDone(true);
        selectTab(screen === 'history' ? 'history' : 'live_queue');
      });
  }, [
    sessionUser,
    preferencesLoaded,
    notificationPromptDone,
    settings.queueTurnAlerts,
    settings.silentHoursEnabled,
    selectTab
  ]);

  const customerWallet = useCustomerWallet(sessionUser?.id);
  const customerNotifications = useCustomerNotifications(sessionUser?.id);
  const anim = useTrimlyAnimationsOptional();

  useEffect(() => {
    smartNav.setActiveNavTab(currentTab);
    if (currentTab === 'home') return;
    if (anim && !anim.animationsActive) {
      tabTransitionAnim.setValue(1);
      return;
    }
    tabTransitionAnim.setValue(0.92);
    const transition = Animated.timing(tabTransitionAnim, {
      toValue: 1,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    });
    transition.start();
    return () => {
      transition.stop();
    };
  }, [currentTab, tabTransitionAnim, smartNav, anim]);

  const floatingMenu = useFloatingMenu({
    animationsActive: anim?.animationsActive ?? true
  });
  const appVersionInfo = React.useMemo(() => getCustomerAppVersionInfo(), []);
  const prevActiveIdRef = useRef<string | null>(null);

  const navigateToProfile = useCallback(
    (subRoute: SettingsRouteKey = 'main') => {
      selectTab('profile');
      setProfileSubRoute(subRoute);
      setProfileRouteNonce(n => n + 1);
    },
    [selectTab]
  );

  const openProfileAt = navigateToProfile;

  const handleFloatingMenuSelect = useCallback(
    (key: FloatingMenuItemKey) => {
      setFloatingActiveKey(key);
      floatingMenu.close(() => {
        switch (key) {
          case 'bookings':
            selectTab('history');
            break;
          case 'live_queue':
            selectTab('live_queue');
            break;
          case 'favourites':
            setFavouritesScreenVisible(true);
            break;
          case 'notifications':
            setNotificationsVisible(true);
            break;
          case 'wallet':
          case 'rewards':
          case 'transactions':
            setWalletScreenVisible(true);
            break;
          case 'refer':
            setGiftCardsVisible(true);
            break;
          case 'appearance':
            openProfileAt('preferences');
            break;
          case 'privacy':
            openProfileAt('privacy');
            break;
          case 'support':
            openProfileAt('support');
            break;
          case 'about':
            openProfileAt('about');
            break;
        }
      });
    },
    [floatingMenu, openProfileAt]
  );

  // Partition animation event deduplication & history cache by customer ID; clear on logout/switch
  const lastCacheUidRef = useRef<string | null>(null);
  useEffect(() => {
    const uid = sessionUser?.id ?? null;
    if (lastCacheUidRef.current && lastCacheUidRef.current !== uid) {
      clearVisitHistoryCache(lastCacheUidRef.current);
    }
    lastCacheUidRef.current = uid;
    anim?.setActiveCustomerId(uid);
  }, [anim, sessionUser?.id]);

  // Feature 1: Queue Ticket Dispenser Animation — ONLY on newly confirmed active queue entry
  useEffect(() => {
    const id = activeQueueEntry?.id ?? null;
    if (!id || !activeQueueEntry) {
      prevActiveIdRef.current = null;
      return;
    }
    if (prevActiveIdRef.current === id) return;
    prevActiveIdRef.current = id;

    if (!anim) return;
    const servicesLabel = activeQueueEntry.service?.name || 'Salon Service';
    const stylistName =
      activeQueueEntry.barber?.display_name ||
      activeQueueEntry.barber?.name ||
      'First Available Stylist';
    const createdMs = activeQueueEntry.created_at ? Date.parse(activeQueueEntry.created_at) : 0;
    const qrPayload = activeQueueEntry.qr_code_token
      ? generateQueueQRPayload(
          activeQueueEntry.id,
          activeQueueEntry.shop_id,
          activeQueueEntry.qr_code_token,
          Number.isFinite(createdMs) ? createdMs : 0
        )
      : undefined;

    void anim.enqueueQueueTicket(
      {
        eventId: activeQueueEntry.id,
        salonName: activeQueueEntry.shop?.name || 'Trimmly Salon',
        queueNumber: activeQueueEntry.queue_number,
        servicesLabel,
        stylistName,
        peopleAhead: Math.max(0, activeQueueEntry.people_ahead ?? 0),
        estimatedMinutes: Math.max(
          0,
          activeQueueEntry.estimated_minutes_ahead ?? activeQueueEntry.service?.avg_minutes ?? 15
        ),
        dateTimeLabel: new Date(activeQueueEntry.created_at || Date.now()).toLocaleString('en-IN'),
        qrPayload
      },
      {
        onTrack: () => selectTab('live_queue'),
        onDetails: () => selectTab('live_queue')
      }
    );
  }, [activeQueueEntry, anim]);

  // Feature 2: Signature Scissors Cut Animation — ONLY on backend-confirmed `completed` status
  const completionOwner = useRef<string | null>(null);
  useEffect(() => {
    if (!recentTerminalEntry || recentTerminalEntry.status !== 'completed' || !anim) return;
    if (completionOwner.current === recentTerminalEntry.id) return;
    completionOwner.current = recentTerminalEntry.id;
    // My Queue plays the cut in the ticket itself, using the same one-shot event key.
    if (currentTab === 'live_queue') return;
    void anim.enqueueScissorCut(
      {
        eventId: recentTerminalEntry.id,
        salonName: recentTerminalEntry.shop?.name || 'Trimmly Salon',
        queueNumber: recentTerminalEntry.queue_number,
        servicesLabel: recentTerminalEntry.service?.name || 'Service Complete'
      },
      {
        onRate: () => {
          dismissTerminalEntry();
          selectTab('history');
        },
        onReceipt: () => {
          dismissTerminalEntry();
          selectTab('history');
        }
      }
    );
  }, [anim, currentTab, dismissTerminalEntry, recentTerminalEntry]);
  const localProfilePhoto = useLocalProfilePhoto(sessionUser?.id, sessionUser?.googleAvatarUrl);

  const discovery = useShopsDiscovery(sessionUser?.id, currentTab === 'home', {
    nearbyRadiusKm: settings.nearbyRadiusKm,
    autoRefreshQueue: settings.autoRefreshLiveQueue,
    isDetailModalVisible: detailModalVisible
  });
  const customerFavourites = useCustomerFavourites(sessionUser?.id, discovery.shops);
  const floatingMenuBadges = React.useMemo<
    Partial<Record<FloatingMenuItemKey, string | null>>
  >(() => {
    const favCount = customerFavourites.favouriteSalonIds.length;
    return {
      live_queue: activeQueueEntry ? `#${activeQueueEntry.queue_number}` : null,
      favourites: favCount > 0 ? String(favCount) : null,
      notifications: formatUnreadBadge(customerNotifications.unreadCount)
    };
  }, [
    activeQueueEntry,
    customerFavourites.favouriteSalonIds.length,
    customerNotifications.unreadCount
  ]);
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

  const discoverySetUserLocation = discovery.setUserLocation;
  const discoverySetManualLocation = discovery.setManualLocation;
  const discoveryLoadShops = discovery.loadShops;

  const finishWithConfirmedLocation = useCallback(
    (loc: SavedDiscoveryLocation, isManual: boolean) => {
      setDisplayLocation(loc);
      if (isManual) {
        discoverySetManualLocation({
          id: 'manual',
          label: loc.area,
          latitude: loc.latitude,
          longitude: loc.longitude
        });
      } else {
        discoverySetManualLocation(null);
        discoverySetUserLocation({ latitude: loc.latitude, longitude: loc.longitude });
      }
      setLocationPhase('confirmed');
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        setLocationStartupDone(true);
      }, 720);
    },
    [discoverySetManualLocation, discoverySetUserLocation]
  );

  const runDetectionFlow = useCallback(
    async (requestPermissionIfNeeded: boolean) => {
      setLocationPhase('detecting');
      try {
        const [saved, recent, servicesEnabled, perm] = await Promise.all([
          loadSavedDiscoveryLocation(),
          loadRecentLocations(),
          Location.hasServicesEnabledAsync().catch(() => true),
          Location.getForegroundPermissionsAsync().catch(() => ({
            status: 'undetermined' as Location.PermissionStatus
          }))
        ]);
        setRecentLocations(recent);

        // Preserve manually chosen location across launches
        if (!requestPermissionIfNeeded && saved && saved.source === 'manual') {
          finishWithConfirmedLocation(saved, true);
          return;
        }

        if (!servicesEnabled) {
          if (saved && !requestPermissionIfNeeded) {
            finishWithConfirmedLocation(saved, saved.source === 'manual');
            return;
          }
          setLocationPhase('gps_off');
          return;
        }

        let status = perm.status;
        if (status !== 'granted') {
          if (requestPermissionIfNeeded) {
            const asked = await Location.requestForegroundPermissionsAsync();
            status = asked.status;
          } else if (status === 'undetermined') {
            setLocationPhase('prompt');
            return;
          } else {
            if (saved) {
              finishWithConfirmedLocation(saved, saved.source === 'manual');
              return;
            }
            setLocationPhase('denied');
            return;
          }
        }

        if (status !== 'granted') {
          setLocationPhase('denied');
          return;
        }

        const coordsPromise = resolveDeviceCoordinates(Location, {
          highAccuracyTimeoutMs: 4500,
          balancedTimeoutMs: 6500
        });
        const timeoutPromise = new Promise<null>(resolve => setTimeout(() => resolve(null), 7000));
        const outcome = await Promise.race([coordsPromise, timeoutPromise]);
        const coords = outcome && outcome.ok ? outcome.coords : null;

        if (!coords) {
          if (saved) {
            finishWithConfirmedLocation(saved, saved.source === 'manual');
            return;
          }
          setLocationPhase('timeout');
          return;
        }

        const place = await reverseGeocodeCoords(Location, coords);
        const detected: SavedDiscoveryLocation = {
          area: place.area,
          cityDistrict: place.cityDistrict,
          fullAddress: place.fullAddress,
          latitude: coords.latitude,
          longitude: coords.longitude,
          source: 'gps',
          updatedAt: Date.now()
        };
        await saveDiscoveryLocation(detected);
        const updatedRecent = await addRecentLocation(detected);
        setRecentLocations(updatedRecent);
        finishWithConfirmedLocation(detected, false);
      } catch {
        setLocationPhase('timeout');
      }
    },
    [finishWithConfirmedLocation]
  );

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setCurrentTab('home');
    setDetailShop(null);
    setDetailModalVisible(false);
    if (sessionUser?.id) {
      void syncExactLocationIfEnabled(sessionUser.id, Location);
      if (!hasStartedLocationFlowRef.current) {
        hasStartedLocationFlowRef.current = true;
        void runDetectionFlow(false);
      }
    } else {
      hasStartedLocationFlowRef.current = false;
      awaitingLocationSettingsRef.current = false;
      setLocationStartupDone(false);
    }
  }, [sessionUser?.id, runDetectionFlow]);

  // Automatically re-detect location when returning from device Location Settings
  // (or after pulling down Quick Settings to turn GPS on).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      const returnedToActive = prevState !== 'active' && nextState === 'active';
      if (!returnedToActive || !sessionUser?.id || locationStartupDone) return;

      const shouldRecheck =
        awaitingLocationSettingsRef.current ||
        locationPhase === 'gps_off' ||
        locationPhase === 'denied';
      if (!shouldRecheck || isResumingLocationCheckRef.current) return;

      const cameFromEnableButton = awaitingLocationSettingsRef.current;
      awaitingLocationSettingsRef.current = false;
      isResumingLocationCheckRef.current = true;

      void (async () => {
        try {
          const [servicesEnabled, perm] = await Promise.all([
            Location.hasServicesEnabledAsync().catch(() => false),
            Location.getForegroundPermissionsAsync().catch(() => ({
              status: 'undetermined' as Location.PermissionStatus
            }))
          ]);

          if (servicesEnabled && (cameFromEnableButton || locationPhase === 'gps_off')) {
            void syncExactLocationIfEnabled(sessionUser.id, Location);
            await runDetectionFlow(true);
            return;
          }

          if (servicesEnabled && locationPhase === 'denied' && perm.status === 'granted') {
            void syncExactLocationIfEnabled(sessionUser.id, Location);
            await runDetectionFlow(false);
          }
        } finally {
          isResumingLocationCheckRef.current = false;
        }
      })();
    });

    return () => {
      subscription.remove();
    };
  }, [sessionUser?.id, locationStartupDone, locationPhase, runDetectionFlow]);

  const handleSelectManualLocation = useCallback(
    async (loc: SavedDiscoveryLocation) => {
      const nextLoc: SavedDiscoveryLocation = {
        ...loc,
        source: 'manual',
        updatedAt: Date.now()
      };
      setDisplayLocation(nextLoc);
      discoverySetManualLocation({
        id: 'manual',
        label: nextLoc.area,
        latitude: nextLoc.latitude,
        longitude: nextLoc.longitude
      });
      await saveDiscoveryLocation(nextLoc);
      const updatedRecent = await addRecentLocation(nextLoc);
      setRecentLocations(updatedRecent);
      setStartupManualSheetVisible(false);
      setLocationStartupDone(true);
      if (discovery.shopViewMode !== 'map') void discoveryLoadShops();
    },
    [discoveryLoadShops, discoverySetManualLocation, discovery.shopViewMode]
  );

  const handleUseCurrentLocationFromHome = useCallback(() => {
    discoverySetManualLocation(null);
    discovery.handleLocateMe();
    void (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') return;
        const outcome = await resolveDeviceCoordinates(Location, {
          highAccuracyTimeoutMs: 4500,
          balancedTimeoutMs: 6500
        });
        const coords = outcome.ok ? outcome.coords : null;
        if (!coords) return;
        const place = await reverseGeocodeCoords(Location, coords);
        const detected: SavedDiscoveryLocation = {
          area: place.area,
          cityDistrict: place.cityDistrict,
          fullAddress: place.fullAddress,
          latitude: coords.latitude,
          longitude: coords.longitude,
          source: 'gps',
          updatedAt: Date.now()
        };
        setDisplayLocation(detected);
        await saveDiscoveryLocation(detected);
        const updatedRecent = await addRecentLocation(detected);
        setRecentLocations(updatedRecent);
      } catch {
        // Non-fatal
      }
    })();
  }, [discovery, discoverySetManualLocation]);

  const handleClearRecentLocations = useCallback(() => {
    setRecentLocations([]);
    void clearRecentLocations();
  }, []);

  // Android back: close modal/wallet first -> return to Home -> exit
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (floatingMenu.isOpen) {
        floatingMenu.close();
        return true;
      }
      if (walletScreenVisible) {
        setWalletScreenVisible(false);
        return true;
      }
      if (detailModalVisible) {
        setDetailModalVisible(false);
        return true;
      }
      if (currentTab === 'profile') {
        setCurrentTab(previousTab);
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
  }, [floatingMenu, walletScreenVisible, detailModalVisible, currentTab, previousTab, onBack]);

  // Horizontal swipe-between-tabs (Home <-> My Queue <-> History <-> Profile)
  // Placed before early returns to obey React Rules of Hooks strictly.
  const TAB_ORDER: readonly CustomerTabKey[] = ['home', 'live_queue', 'history', 'profile'];
  const swipeGuardRef = useRef({
    enabled: true,
    currentTab: 'home' as CustomerTabKey,
    windowWidth
  });
  swipeGuardRef.current = {
    enabled:
      smartNav.preferences.swipeBetweenTabs &&
      !detailModalVisible &&
      !floatingMenu.isOpen &&
      !walletScreenVisible &&
      !giftCardsVisible &&
      !favouritesScreenVisible &&
      !(currentTab === 'home' && discovery.shopViewMode === 'map'),
    currentTab,
    windowWidth
  };
  const selectTabRef = useRef(selectTab);
  selectTabRef.current = selectTab;
  const tabSwipePanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) =>
        swipeGuardRef.current.enabled &&
        // Home contains several independent horizontal rails. Reserve edge gestures for tab switches.
        (swipeGuardRef.current.currentTab !== 'home' ||
          g.x0 < 22 ||
          g.x0 >= swipeGuardRef.current.windowWidth - 22) &&
        Math.abs(g.dx) > 22 &&
        Math.abs(g.dx) > Math.abs(g.dy) * 2.4,
      onPanResponderRelease: (_evt, g) => {
        if (!swipeGuardRef.current.enabled) return;
        const idx = TAB_ORDER.indexOf(swipeGuardRef.current.currentTab);
        if (idx < 0) return;
        if ((g.dx < -64 || g.vx < -0.5) && idx < TAB_ORDER.length - 1) {
          selectTabRef.current(TAB_ORDER[idx + 1]);
        } else if ((g.dx > 64 || g.vx > 0.5) && idx > 0) {
          selectTabRef.current(TAB_ORDER[idx - 1]);
        }
      }
    })
  ).current;

  const { setShopViewMode, setSearchQuery, setSalonCategory, setFilters } = discovery;
  const browseAppointments = useCallback(() => {
    setShopViewMode('list');
    setSearchQuery('');
    setSalonCategory('all');
    setFilters({ ...DEFAULT_DISCOVERY_FILTERS, appointmentsOnly: true });
    selectTab('home');
  }, [setShopViewMode, setSearchQuery, setSalonCategory, setFilters, selectTab]);

  const shortcutsByTab = React.useMemo<
    Partial<Record<CustomerTabKey, readonly TabShortcutAction[]>>
  >(
    () => ({
      home: [
        {
          key: 'search',
          labelEn: 'Search Salons',
          labelTa: 'சலூன்களைத் தேடு',
          icon: 'search-outline',
          onPress: () => {
            discovery.setShopViewMode('list');
            selectTab('home');
          }
        },
        {
          key: 'nearby',
          labelEn: 'Nearby Salons',
          labelTa: 'அருகிலுள்ள சலூன்கள்',
          icon: 'navigate-outline',
          onPress: () => {
            discovery.setShopViewMode('list');
            selectTab('home');
          }
        },
        {
          key: 'map',
          labelEn: 'Open Map',
          labelTa: 'வரைபடத்தைத் திற',
          icon: 'map-outline',
          onPress: () => {
            if (isMapViewSupported()) discovery.setShopViewMode('map');
            selectTab('home');
          }
        },
        {
          key: 'favourites',
          labelEn: 'Favourite Salons',
          labelTa: 'விருப்பமான சலூன்கள்',
          icon: 'heart-outline',
          onPress: () => setFavouritesScreenVisible(true)
        },
        {
          key: 'book_again',
          labelEn: 'Book Again',
          labelTa: 'மீண்டும் முன்பதிவு',
          icon: 'repeat-outline',
          onPress: () => selectTab('history')
        }
      ],
      live_queue: activeQueueEntry
        ? [
            {
              key: 'track',
              labelEn: 'Track My Queue',
              labelTa: 'வரிசையைக் கண்காணி',
              icon: 'ticket-outline',
              onPress: () => selectTab('live_queue')
            },
            {
              key: 'details',
              labelEn: 'View Booking Details',
              labelTa: 'முன்பதிவு விவரம்',
              icon: 'information-circle-outline',
              onPress: () => selectTab('live_queue')
            },
            {
              key: 'upcoming',
              labelEn: 'Upcoming Appointments',
              labelTa: 'வரவிருக்கும் முன்பதிவுகள்',
              icon: 'calendar-outline',
              onPress: () => selectTab('history')
            }
          ]
        : [
            {
              key: 'find',
              labelEn: 'Find a Salon',
              labelTa: 'சலூனைக் கண்டறி',
              icon: 'search-outline',
              onPress: () => selectTab('home')
            },
            {
              key: 'join',
              labelEn: 'Join a Queue',
              labelTa: 'வரிசையில் சேர்',
              icon: 'flash-outline',
              onPress: () => selectTab('home')
            },
            {
              key: 'book_appt',
              labelEn: 'Book Appointment',
              labelTa: 'முன்பதிவு செய்',
              icon: 'calendar-outline',
              onPress: browseAppointments
            }
          ],
      history: [
        {
          key: 'bookings',
          labelEn: 'Booking History',
          labelTa: 'முன்பதிவு வரலாறு',
          icon: 'calendar-outline',
          onPress: () => selectTab('history')
        },
        {
          key: 'payments',
          labelEn: 'Payment History',
          labelTa: 'கட்டண வரலாறு',
          icon: 'card-outline',
          onPress: () => setWalletScreenVisible(true)
        },
        {
          key: 'completed',
          labelEn: 'Completed Services',
          labelTa: 'முடிந்த சேவைகள்',
          icon: 'checkmark-done-outline',
          onPress: () => selectTab('history')
        },
        {
          key: 'rebook',
          labelEn: 'Book Again',
          labelTa: 'மீண்டும் முன்பதிவு',
          icon: 'repeat-outline',
          onPress: () => selectTab('history')
        }
      ],
      profile: [
        {
          key: 'wallet',
          labelEn: 'My Wallet',
          labelTa: 'என் பணப்பை',
          icon: 'wallet-outline',
          onPress: () => setWalletScreenVisible(true)
        },
        {
          key: 'favs',
          labelEn: 'Favourite Salons',
          labelTa: 'விருப்பமான சலூன்கள்',
          icon: 'heart-outline',
          onPress: () => setFavouritesScreenVisible(true)
        },
        {
          key: 'theme',
          labelEn: 'Appearance & Theme',
          labelTa: 'தோற்றம் & தீம்',
          icon: 'color-palette-outline',
          onPress: () => openProfileAt('main')
        },
        {
          key: 'settings',
          labelEn: 'Settings',
          labelTa: 'அமைப்புகள்',
          icon: 'options-outline',
          onPress: () => openProfileAt('preferences')
        }
      ]
    }),
    [activeQueueEntry, discovery, openProfileAt, selectTab, browseAppointments]
  );

  // The developer launcher's separate toolbar would interrupt full-bleed startup.
  const fullScreen =
    splashVisible ||
    route === 'intro' ||
    Boolean(
      sessionUser &&
      locationStartupDone &&
      !walletScreenVisible &&
      currentTab === 'home' &&
      discovery.shopViewMode !== 'map'
    );
  React.useLayoutEffect(() => {
    if (!onHomeVisibilityChange || !fullScreen) return;
    onHomeVisibilityChange(true);
    return () => onHomeVisibilityChange(false);
  }, [fullScreen, onHomeVisibilityChange]);

  // Keep the same destination mounted as the splash fades away. Block touches
  // and accessibility focus on the underlying screen only during the reveal.
  const withStartup = (destination: React.ReactNode) => (
    <View style={styles.container}>
      <View
        style={styles.container}
        pointerEvents={splashVisible ? 'none' : 'auto'}
        importantForAccessibility={splashVisible ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={splashVisible}
      >
        {destination}
      </View>
      {splashVisible && (
        <TrimlySplashScreen
          ready={route !== 'pending'}
          returning={hasSession || introCompleted}
          onComplete={finishSplash}
        />
      )}
    </View>
  );

  if (route === 'pending') return withStartup(null);
  if (route === 'intro') {
    return withStartup(<CustomerOnboarding active={!splashVisible} onFinish={completeIntro} />);
  }
  if (!sessionUser) {
    return withStartup(
      <AuthScreen
        onBack={onBack}
        initialMode={authMode}
        animateEntry={!splashVisible && Boolean(anim?.animationsActive)}
        onAuthSuccess={completeAuthSession}
      />
    );
  }

  if (!locationStartupDone) {
    if (walletScreenVisible) {
      return withStartup(
        <WalletScreen
          customerId={sessionUser.id}
          wallet={customerWallet.wallet}
          settings={customerWallet.settings}
          activeGrants={customerWallet.activeGrants}
          transactions={customerWallet.transactions}
          loadingWallet={customerWallet.loadingWallet}
          loadingTransactions={customerWallet.loadingTransactions}
          walletError={customerWallet.walletError}
          hasMore={customerWallet.hasMore}
          onBack={() => setWalletScreenVisible(false)}
          onRefresh={customerWallet.refreshWallet}
          onLoadMore={customerWallet.loadMoreTransactions}
          onOpenSupportForTxn={() => {
            setWalletScreenVisible(false);
            navigateToProfile('support');
          }}
        />
      );
    }

    return withStartup(
      <View style={[styles.container, { backgroundColor: '#3B2115' }]}>
        <LocationDetectionScreen
          phase={locationPhase}
          language={language}
          detectedArea={displayLocation?.area}
          detectedCityDistrict={displayLocation?.cityDistrict}
          onUseCurrentLocation={() => void runDetectionFlow(true)}
          onChooseManually={() => setStartupManualSheetVisible(true)}
          onEnableLocation={() => {
            awaitingLocationSettingsRef.current = true;
            void openDeviceLocationSettings();
          }}
          onRetry={() => void runDetectionFlow(true)}
        />
        <LocationPickerSheet
          visible={startupManualSheetVisible}
          language={language}
          currentLocation={displayLocation}
          recentLocations={recentLocations}
          shops={discovery.shops}
          onClose={() => setStartupManualSheetVisible(false)}
          onUseCurrentLocation={() => {
            setStartupManualSheetVisible(false);
            void runDetectionFlow(true);
          }}
          onSelectLocation={loc => void handleSelectManualLocation(loc)}
          onClearRecent={handleClearRecentLocations}
        />
      </View>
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
        trimlyAlert('Salon Unavailable', 'This salon is currently not accepting new bookings.');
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
    selectTab('live_queue');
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

  if (walletScreenVisible) {
    return withStartup(
      <WalletScreen
        customerId={sessionUser.id}
        wallet={customerWallet.wallet}
        settings={customerWallet.settings}
        activeGrants={customerWallet.activeGrants}
        transactions={customerWallet.transactions}
        loadingWallet={customerWallet.loadingWallet}
        loadingTransactions={customerWallet.loadingTransactions}
        walletError={customerWallet.walletError}
        hasMore={customerWallet.hasMore}
        onBack={() => setWalletScreenVisible(false)}
        onRefresh={customerWallet.refreshWallet}
        onLoadMore={customerWallet.loadMoreTransactions}
        onOpenSupportForTxn={() => {
          setWalletScreenVisible(false);
          navigateToProfile('support');
        }}
      />
    );
  }

  const mapVisible = currentTab === 'home' && discovery.shopViewMode === 'map';
  const statusBarStyle: 'light' | 'dark' =
    currentTab === 'live_queue' ||
    theme.mode === 'dark' ||
    (currentTab === 'home' && discovery.shopViewMode !== 'map') ||
    (Boolean(onBack) && __DEV__)
      ? 'light'
      : 'dark';

  return withStartup(
    <View
      {...tabSwipePanResponder.panHandlers}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <StatusBar style={statusBarStyle} />

      {/* Home stays mounted so scroll position, map zoom, search & filters are preserved across tabs */}
      <View style={[styles.container, currentTab !== 'home' ? styles.hiddenTab : undefined]}>
        <DiscoverScreen
          customerId={sessionUser.id}
          onBack={onHomeVisibilityChange ? onBack : undefined}
          onOpenWallet={() => setWalletScreenVisible(true)}
          onOpenHistory={() => selectTab('history')}
          isMenuOpen={floatingMenu.isOpen}
          menuAnimationsActive={
            currentTab === 'home' &&
            !notificationsVisible &&
            !favouritesScreenVisible &&
            !detailModalVisible &&
            !giftCardsVisible &&
            (anim?.animationsActive ?? true)
          }
          menuHapticsEnabled={anim?.preferences.hapticsEnabled ?? settings.hapticsEnabled}
          onPressMenu={floatingMenu.open}
          customerName={profile?.full_name?.trim() || undefined}
          profilePhotoUri={localProfilePhoto.photoUri}
          onProfilePhotoError={localProfilePhoto.clearOnMissingOrCorrupt}
          shops={discovery.shops}
          filteredShops={discovery.filteredShops}
          loadingShops={discovery.loadingShops}
          refreshing={discovery.refreshing}
          errorMessage={discovery.errorMessage}
          mapNavigationHeight={mapNavigationHeight}
          onMapNavigationOffset={setMapNavigationOffset}
          mapActive={
            currentTab === 'home' &&
            !detailModalVisible &&
            !notificationsVisible &&
            !favouritesScreenVisible &&
            !giftCardsVisible &&
            !walletScreenVisible &&
            !floatingMenu.isOpen
          }
          mapPoll={settings.autoRefreshLiveQueue}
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
          favourites={customerFavourites.favouriteSalonIds}
          onToggleFavourite={shopId => {
            void customerFavourites.toggleFavouriteSalon(shopId);
          }}
          userLocation={discovery.userLocation}
          displayLocation={displayLocation}
          recentLocations={recentLocations}
          onSelectManualLocation={loc => void handleSelectManualLocation(loc)}
          onClearRecentLocations={handleClearRecentLocations}
          locatingLocation={discovery.locatingLocation}
          distancesMap={discovery.distancesMap}
          distanceUnit={settings.distanceUnit}
          activeQueueEntry={activeQueueEntry}
          upcomingAppointment={upcomingAppointment}
          onLocateMe={handleUseCurrentLocationFromHome}
          onRefresh={handleRefreshShopsAndTicket}
          onOpenShopDetail={handleOpenShopDetail}
          onNavigateToLiveQueue={() => selectTab('live_queue')}
          onNavigateToProfile={() => navigateToProfile('main')}
          unreadNotificationCount={customerNotifications.unreadCount}
          newNotificationTick={customerNotifications.newBellTick}
          onOpenNotifications={() => setNotificationsVisible(true)}
        />
      </View>

      {currentTab !== 'home' ? (
        <SafeAreaView
          style={[styles.container, { backgroundColor: theme.colors.background }]}
          edges={currentTab === 'live_queue' ? [] : ['top', 'left', 'right']}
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
                  Trimmly
                </AppText>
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
                      inputRange: [0.92, 1],
                      outputRange: [4, 0]
                    })
                  }
                ]
              }
            ]}
          >
            {visitedTabs.live_queue ? (
              <View
                style={[
                  styles.container,
                  currentTab !== 'live_queue' ? styles.hiddenTab : undefined
                ]}
              >
                <LiveQueueScreen
                  focused={
                    currentTab === 'live_queue' && !detailModalVisible && !notificationsVisible
                  }
                  customerSync={customerSync}
                  distanceKm={
                    activeQueueEntry ? discovery.distancesMap[activeQueueEntry.shop_id] : null
                  }
                  distanceUnit={settings.distanceUnit}
                  upcomingAppointments={upcomingAppointments}
                  onOpenSalon={id => void handleRebookShop(id)}
                  onBookAppointment={browseAppointments}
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
                  onNavigateToShops={() => selectTab('home')}
                  onNavigateToHistory={() => selectTab('history')}
                  onSignOut={signOut}
                />
              </View>
            ) : null}

            {visitedTabs.history ? (
              <View
                style={[styles.container, currentTab !== 'history' ? styles.hiddenTab : undefined]}
              >
                <HistoryScreen
                  customerId={sessionUser.id}
                  refreshKey={historyRefreshKey}
                  favouriteSalonIds={customerFavourites.favouriteSalonIds}
                  onToggleFavouriteSalon={shopId => {
                    void customerFavourites.toggleFavouriteSalon(shopId);
                  }}
                  onNavigateToLiveQueue={() => selectTab('live_queue')}
                  onRebookShop={handleRebookShop}
                />
              </View>
            ) : null}

            {visitedTabs.profile ? (
              <View
                style={[styles.container, currentTab !== 'profile' ? styles.hiddenTab : undefined]}
              >
                <ProfileScreen
                  active={currentTab === 'profile'}
                  profile={profile}
                  email={sessionUser.email}
                  googleAvatarUrl={sessionUser.googleAvatarUrl}
                  profileError={profileError}
                  wallet={customerWallet.wallet}
                  walletSettings={customerWallet.settings}
                  loadingWallet={customerWallet.loadingWallet}
                  walletError={customerWallet.walletError}
                  upcomingAppointmentsCount={upcomingAppointment ? 1 : 0}
                  availableGiftCardsCount={
                    customerWallet.giftCards.filter(
                      g => g.status === 'active' && g.amount_paise > 0
                    ).length
                  }
                  totalFavouritesCount={customerFavourites.totalFavouritesCount}
                  settings={settings}
                  onRetryProfile={refreshProfile}
                  onRetryWallet={() => void customerWallet.refreshWallet()}
                  onOpenWallet={() => setWalletScreenVisible(true)}
                  onOpenGiftCards={() => setGiftCardsVisible(true)}
                  onOpenFavourites={() => setFavouritesScreenVisible(true)}
                  onNavigateToHome={() => selectTab('home')}
                  onNavigateToLiveQueue={() => selectTab('live_queue')}
                  onNavigateToHistory={() => selectTab('history')}
                  onProfileUpdated={setProfile}
                  onUpdateSettings={handleUpdateSettings}
                  onResetSettings={handleResetSettings}
                  onSyncData={handleRefreshShopsAndTicket}
                  initialRoute={profileSubRoute}
                  initialRouteNonce={profileRouteNonce}
                  onSignOut={signOut}
                />
              </View>
            ) : null}
          </Animated.View>
        </SafeAreaView>
      ) : null}

      {/* Floating Capsule Bottom Navigation: 4 Tabs (Home, My Queue, History, Profile) */}
      <AnimatedBottomTabBar
        bottomOverride={mapVisible ? mapNavigationOffset : undefined}
        onBarHeight={mapVisible ? setMapNavigationHeight : undefined}
        activeTab={currentTab}
        onSelectTab={selectTab}
        shortcutsByTab={shortcutsByTab}
        hasActiveQueue={Boolean(activeQueueEntry)}
        queueStatusKey={
          activeQueueEntry
            ? `${activeQueueEntry.id}:${activeQueueEntry.status}:${activeQueueEntry.people_ahead ?? -1}`
            : null
        }
        queueApproaching={Boolean(
          activeQueueEntry &&
          (activeQueueEntry.status === 'called' ||
            (activeQueueEntry.status === 'waiting' && (activeQueueEntry.people_ahead ?? 99) <= 1))
        )}
        animationsEnabled={anim?.animationsActive ?? true}
        hapticsEnabled={anim?.preferences.hapticsEnabled ?? settings.hapticsEnabled}
      />

      <GiftCardsModal
        visible={giftCardsVisible}
        customerId={sessionUser.id}
        settings={customerWallet.settings}
        onClose={() => setGiftCardsVisible(false)}
        onRedeemed={() => void customerWallet.refreshWallet()}
      />

      <NotificationsScreen
        visible={notificationsVisible}
        items={customerNotifications.items}
        unreadCount={customerNotifications.unreadCount}
        loading={customerNotifications.loading}
        refreshing={customerNotifications.refreshing}
        loadingMore={customerNotifications.loadingMore}
        hasMore={customerNotifications.hasMore}
        error={customerNotifications.error}
        pendingUndo={customerNotifications.pendingUndo}
        animationsEnabled={anim?.animationsActive ?? true}
        onClose={() => setNotificationsVisible(false)}
        onRefresh={customerNotifications.refresh}
        onLoadMore={customerNotifications.loadMore}
        onMarkRead={customerNotifications.markRead}
        onMarkAllRead={customerNotifications.markAllRead}
        onDeleteWithUndo={customerNotifications.deleteWithUndo}
        onUndoDelete={customerNotifications.undoDelete}
        onClearAll={customerNotifications.clearAll}
        onOpenSettings={() => openProfileAt('notifications')}
        onNavigateTarget={target => {
          switch (target) {
            case 'live_queue':
              selectTab('live_queue');
              break;
            case 'history':
              selectTab('history');
              break;
            case 'wallet':
              setWalletScreenVisible(true);
              break;
            case 'favourites':
              setFavouritesScreenVisible(true);
              break;
            case 'support':
              openProfileAt('support');
              break;
            case 'home':
              selectTab('home');
              break;
            default:
              break;
          }
        }}
      />

      <FavouritesScreen
        visible={favouritesScreenVisible}
        shops={discovery.shops}
        favouriteSalonIds={customerFavourites.favouriteSalonIds}
        favouriteStylists={customerFavourites.favouriteStylists}
        alertsMap={customerFavourites.alertsMap}
        distancesMap={discovery.distancesMap}
        startingPriceMap={customerFavourites.startingPriceMap}
        serviceNamesMap={customerFavourites.serviceNamesMap}
        completedShopIds={customerFavourites.completedShopIds}
        distanceUnit={settings.distanceUnit}
        userLocation={discovery.userLocation}
        loading={customerFavourites.loading}
        error={customerFavourites.error}
        feedback={customerFavourites.feedback}
        onClose={() => setFavouritesScreenVisible(false)}
        onRefresh={async () => {
          await Promise.all([discovery.loadShops(), customerFavourites.refreshFavourites()]);
        }}
        onToggleFavouriteSalon={shopId => {
          void customerFavourites.toggleFavouriteSalon(shopId);
        }}
        onToggleFavouriteStylist={item => {
          void customerFavourites.toggleFavouriteStylist(item.barber, item.shop?.id);
        }}
        onToggleAlert={pref => {
          void customerFavourites.toggleAlertPreference(pref);
        }}
        onUndo={() => {
          void customerFavourites.handleUndo();
        }}
        onOpenShopDetail={(shop, mode) => {
          setFavouritesScreenVisible(false);
          handleOpenShopDetail(shop, mode);
        }}
        onBookAgain={async shop => {
          const ctx = await fetchBookAgainContext(sessionUser.id, shop.id);
          setFavouritesScreenVisible(false);
          if (ctx) {
            await handleRebookShop(ctx.shopId, ctx.serviceNames, ctx.mode);
          } else {
            handleOpenShopDetail(shop, 'live_queue');
          }
        }}
        onExploreSalons={() => {
          setFavouritesScreenVisible(false);
          selectTab('home');
        }}
      />

      <ShopDetailModal
        favourite={
          !!activeDetailShop && customerFavourites.favouriteSalonIds.includes(activeDetailShop.id)
        }
        onFavourite={shopId => {
          void customerFavourites.toggleFavouriteSalon(shopId);
        }}
        favouriteStylistIds={customerFavourites.favouriteStylistIds}
        onToggleFavouriteStylist={barber => {
          void customerFavourites.toggleFavouriteStylist(barber, activeDetailShop?.id);
        }}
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
        wallet={customerWallet.wallet}
        onOpenAddMoney={() => {
          setDetailModalVisible(false);
          setWalletScreenVisible(true);
        }}
        onClose={() => {
          setDetailModalVisible(false);
          setHistoryRefreshKey(k => k + 1);
        }}
        onJoinedQueueSuccess={handleQueueJoined}
        onNavigateToLiveQueue={() => selectTab('live_queue')}
        onNavigateToHistory={() => setCurrentTab('history')}
      />

      <LiveQueueTracker
        entry={activeQueueEntry}
        peopleAhead={activeQueueEntry?.people_ahead ?? -1}
        estimatedMinutes={activeQueueEntry?.estimated_minutes_ahead ?? -1}
        enabled={Boolean(anim?.preferences.liveQueueNotifications && settings.queueTurnAlerts)}
        isAuthenticated={Boolean(sessionUser)}
        silentHoursEnabled={settings.silentHoursEnabled}
      />

      <FloatingSideMenu
        visible={floatingMenu.rendered}
        isOpen={floatingMenu.isOpen}
        panelWidth={floatingMenu.panelWidth}
        translateX={floatingMenu.translateX}
        scale={floatingMenu.scale}
        backdropOpacity={floatingMenu.backdropOpacity}
        panHandlers={floatingMenu.panHandlers as Record<string, unknown>}
        activeKey={floatingActiveKey}
        customerName={profile?.full_name || sessionUser.email || 'Trimmly Customer'}
        customerCode={(profile as { customer_code?: string | null } | null)?.customer_code ?? null}
        photoUri={localProfilePhoto.photoUri}
        versionLabel={appVersionInfo.label}
        badges={floatingMenuBadges}
        walletSummary={{
          availablePaise: getAvailableWalletBalancePaise(customerWallet.wallet),
          cashPaise: customerWallet.wallet?.cash_paise ?? 0,
          creditsPaise: customerWallet.wallet?.credits_paise ?? 0,
          isTestMode: customerWallet.settings?.operating_mode === 'sandbox',
          loaded: Boolean(customerWallet.wallet)
        }}
        hasActiveQueue={Boolean(activeQueueEntry)}
        upcomingCount={upcomingAppointment ? 1 : 0}
        favouriteCount={customerFavourites.favouriteSalonIds.length}
        activeBooking={
          activeQueueEntry
            ? {
                kind: 'queue',
                headline: `Ticket #${activeQueueEntry.queue_number}`,
                subtitle: `${Math.max(0, activeQueueEntry.people_ahead ?? 0)} ahead · ${
                  activeQueueEntry.shop?.name || 'Trimmly Salon'
                }`
              }
            : upcomingAppointment
              ? {
                  kind: 'appointment',
                  headline: upcomingAppointment.shop?.name || 'Upcoming Appointment',
                  subtitle: new Date(upcomingAppointment.appointment_start).toLocaleString(
                    'en-IN',
                    {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit'
                    }
                  )
                }
              : null
        }
        language={language}
        animationsActive={anim?.animationsActive ?? true}
        hapticsEnabled={anim?.preferences.hapticsEnabled ?? settings.hapticsEnabled}
        onClose={() => floatingMenu.close()}
        onSelectItem={handleFloatingMenuSelect}
        onViewProfile={() => openProfileAt('main')}
        onLogout={async () => {
          clearVisitHistoryCache(sessionUser.id);
          clearNotificationCache(sessionUser.id);
          await signOut();
        }}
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
  tabBarWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0
  },
  hiddenTab: {
    display: 'none'
  }
});
