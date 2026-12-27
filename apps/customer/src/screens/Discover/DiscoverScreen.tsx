import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  evaluateShopBookingAvailability,
  MAP_LOCATE_COLORS,
  QueueEntryWithDetails,
  type SalonFilterCategory,
  SHADOWS
} from '@quickcut/shared';
import {
  useTabBarHeight,
  useResponsiveLayout,
  AppText,
  EmptyState,
  ErrorBanner,
  FilterChips,
  SearchBar,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import { SALON_CATEGORY_OPTIONS, ShopViewMode } from '../../constants/customer';
import {
  customerHomeT,
  type HomeServiceCategoryItem,
  type PromoBannerAction,
  TRIMLY_COLORS
} from '../../constants/homeRedesign';
import { BookingSelectionSheet } from '../../components/BookingSelectionSheet';
import { FilterSortSheet } from '../../components/FilterSortSheet';
import { HomeSkeletonLoader } from '../../components/HomeSkeletonLoader';
import { LocationPickerSheet } from '../../components/LocationPickerSheet';
import { useSmartNavigation } from '../../components/navigation';
import { ShopCard } from '../../components/ShopCard';
import { ShopsMap, type ShopsMapHandle } from '../../components/ShopsMap';
import { ActiveQueueHomeCard } from '../../components/home/ActiveQueueHomeCard';
import { CustomerAvatar } from '../../components/CustomerAvatar';
import { CustomerHomeHeader } from '../../components/home/CustomerHomeHeader';
import { HomeSalonHorizontalCard } from '../../components/home/HomeSalonHorizontalCard';
import { PromoBannerCarousel } from '../../components/home/PromoBannerCarousel';
import { ServiceCategoryGrid } from '../../components/home/ServiceCategoryGrid';
import {
  getFastestAvailableSalons,
  type SavedDiscoveryLocation
} from '../../services/customerDiscoveryLocationService';
import {
  type DiscoveryFiltersState,
  resolveSalonPrimaryAction
} from '../../utils/discoveryFilters';
import {
  Coordinates,
  hasValidCoordinates,
  openShopDirections,
  ShopWithQueueInfo
} from '../../utils/geo';

interface DiscoverScreenProps {
  onBack?: () => void;
  isMenuOpen?: boolean;
  menuAnimationsActive?: boolean;
  menuHapticsEnabled?: boolean;
  onPressMenu?: () => void;
  customerName?: string;
  profilePhotoUri?: string | null;
  onProfilePhotoError?: () => void;
  shops: ShopWithQueueInfo[];
  filteredShops: ShopWithQueueInfo[];
  loadingShops: boolean;
  refreshing: boolean;
  errorMessage: string | null;
  shopViewMode: ShopViewMode;
  onChangeViewMode: (next: ShopViewMode) => void;
  searchQuery: string;
  onChangeSearchQuery: (val: string) => void;
  salonCategory: SalonFilterCategory;
  onChangeSalonCategory: (next: SalonFilterCategory) => void;
  filters: DiscoveryFiltersState;
  onChangeFilters: (next: DiscoveryFiltersState) => void;
  onResetFilters: () => void;
  activeFilterCount: number;
  priceCapOptions: readonly number[];
  favourites: readonly string[];
  onToggleFavourite?: (shopId: string) => void;
  selectedShopId: string | null;
  onSelectShop: (shopId: string) => void;
  userLocation: Coordinates | null;
  displayLocation?: SavedDiscoveryLocation | null;
  recentLocations?: readonly SavedDiscoveryLocation[];
  onSelectManualLocation?: (loc: SavedDiscoveryLocation) => void;
  onClearRecentLocations?: () => void;
  locatingLocation?: boolean;
  isCenteredOnUser?: boolean;
  distancesMap: Record<string, number>;
  distanceUnit?: 'km' | 'mi';
  activeQueueEntry: QueueEntryWithDetails | null;
  upcomingAppointment?: {
    id: string;
    appointment_start: string;
    shop?: { name?: string | null } | null;
  } | null;
  mapRef: React.RefObject<ShopsMapHandle | null>;
  onMapReady: () => void;
  onMapUserPan?: () => void;
  onLocateMe: () => void;
  onRefresh: () => void;
  onOpenShopDetail: (shop: ShopWithQueueInfo, mode?: 'live_queue' | 'appointment') => void;
  onNavigateToLiveQueue: () => void;
  onNavigateToProfile: () => void;
  unreadNotificationCount?: number;
  newNotificationTick?: number;
  onOpenNotifications?: () => void;
}

const COMPACT_CARD_HEIGHT_ALLOWANCE = 166;

function extractInitials(name?: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function DiscoverScreen({
  onBack,
  isMenuOpen = false,
  menuAnimationsActive = true,
  menuHapticsEnabled = true,
  onPressMenu,
  customerName,
  profilePhotoUri,
  onProfilePhotoError,
  shops,
  filteredShops,
  loadingShops,
  refreshing,
  errorMessage,
  shopViewMode,
  onChangeViewMode,
  searchQuery,
  onChangeSearchQuery,
  salonCategory,
  onChangeSalonCategory,
  filters,
  onChangeFilters,
  onResetFilters,
  activeFilterCount,
  priceCapOptions,
  favourites,
  onToggleFavourite,
  selectedShopId,
  onSelectShop,
  userLocation,
  displayLocation = null,
  recentLocations = [],
  onSelectManualLocation,
  onClearRecentLocations,
  locatingLocation = false,
  isCenteredOnUser = false,
  distancesMap,
  distanceUnit = 'km',
  activeQueueEntry,
  upcomingAppointment = null,
  mapRef,
  onMapReady,
  onMapUserPan,
  onLocateMe,
  onRefresh,
  onOpenShopDetail,
  onNavigateToLiveQueue,
  onNavigateToProfile,
  unreadNotificationCount = 0,
  newNotificationTick = 0,
  onOpenNotifications
}: DiscoverScreenProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const language = display.language;
  const insets = useSafeAreaInsets();
  const tabHeight = useTabBarHeight();
  const smartNav = useSmartNavigation();
  const { height, stack, short } = useResponsiveLayout();
  const [overlayHeight, setOverlayHeight] = useState(0);
  const [carouselHeight, setCarouselHeight] = useState(COMPACT_CARD_HEIGHT_ALLOWANCE);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [locationSheetVisible, setLocationSheetVisible] = useState(false);
  const [bookingChoiceShop, setBookingChoiceShop] = useState<ShopWithQueueInfo | null>(null);
  const [selectedServiceCategory, setSelectedServiceCategory] =
    useState<HomeServiceCategoryItem | null>(null);
  const [showAllMode, setShowAllMode] = useState<'none' | 'nearby' | 'fastest'>('none');

  const locatePulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!locatingLocation) {
      locatePulseAnim.stopAnimation();
      locatePulseAnim.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.timing(locatePulseAnim, {
        toValue: 1,
        duration: 1300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      })
    );
    loop.start();
    return () => loop.stop();
  }, [locatingLocation, locatePulseAnim]);

  const locateRingScale = locatePulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 2.2]
  });

  const locateRingOpacity = locatePulseAnim.interpolate({
    inputRange: [0, 0.3, 1],
    outputRange: [0.65, 0.45, 0]
  });

  const locateIconScale = locatePulseAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 1.18, 1]
  });

  const topOverlayOffset = insets.top + (onBack ? 38 : 8);
  const topMapPadding =
    topOverlayOffset +
    (overlayHeight || (errorMessage && (shopViewMode === 'map' || shops.length > 0) ? 168 : 114));
  const hasMappableShops = filteredShops.some(hasValidCoordinates);
  const rightControlsBottom =
    Math.max(insets.bottom, 8) +
    tabHeight +
    (shopViewMode === 'map' && hasMappableShops ? carouselHeight + 16 : 16);

  const handlePrimaryActionPress = (shop: ShopWithQueueInfo) => {
    const openEval = evaluateShopBookingAvailability(shop, { queueLength: shop.queueLength });
    const action = resolveSalonPrimaryAction({
      shop,
      openEval,
      hasActiveTicket: Boolean(activeQueueEntry),
      activeTicketShopId: activeQueueEntry?.shop_id ?? null
    });

    if (action.kind === 'view_queue') {
      onNavigateToLiveQueue();
      return;
    }
    if (action.kind === 'book_now') {
      setBookingChoiceShop(shop);
      return;
    }
    onOpenShopDetail(shop, action.targetMode ?? 'live_queue');
  };

  const nearbySalons = useMemo(() => {
    const list = [...filteredShops];
    if (userLocation) {
      list.sort((a, b) => (distancesMap[a.id] ?? Infinity) - (distancesMap[b.id] ?? Infinity));
    }
    return list;
  }, [filteredShops, userLocation, distancesMap]);

  const fastestSalons = useMemo(
    () => getFastestAvailableSalons(filteredShops, userLocation, distancesMap),
    [filteredShops, userLocation, distancesMap]
  );

  const favouriteSalons = useMemo(
    () => filteredShops.filter(s => favourites.includes(s.id)),
    [filteredShops, favourites]
  );

  const categoryMatchedSalons = useMemo(() => {
    if (!selectedServiceCategory || selectedServiceCategory.id === 'more') return [];
    return filteredShops.filter(shop => {
      const names = (shop.serviceNames ?? []).map(n => n.toLowerCase());
      return selectedServiceCategory.keywords.some(kw => names.some(svc => svc.includes(kw)));
    });
  }, [filteredShops, selectedServiceCategory]);

  const handleSelectServiceCategory = (category: HomeServiceCategoryItem) => {
    if (category.id === 'more' || selectedServiceCategory?.id === category.id) {
      setSelectedServiceCategory(null);
      return;
    }
    setSelectedServiceCategory(category);
  };

  const handleBannerAction = (action: PromoBannerAction) => {
    if (action === 'live_queue') {
      onNavigateToLiveQueue();
      return;
    }
    if (action === 'fastest') {
      setShowAllMode('fastest');
      return;
    }
    if (action === 'appointments') {
      onChangeFilters({ ...filters, appointmentsOnly: true });
      setShowAllMode('nearby');
      return;
    }
    setShowAllMode('nearby');
  };

  const isExpandedResults =
    searchQuery.trim().length > 0 ||
    activeFilterCount > 0 ||
    salonCategory !== 'all' ||
    selectedServiceCategory !== null ||
    showAllMode !== 'none';

  const expandedList = useMemo(() => {
    if (selectedServiceCategory) return categoryMatchedSalons;
    if (showAllMode === 'fastest') return fastestSalons.map(item => item.shop);
    return nearbySalons;
  }, [categoryMatchedSalons, fastestSalons, nearbySalons, selectedServiceCategory, showAllMode]);

  const clearExpandedState = () => {
    setSelectedServiceCategory(null);
    setShowAllMode('none');
    onChangeSearchQuery('');
    onChangeSalonCategory('all');
    onResetFilters();
  };

  const renderModals = () => (
    <>
      <LocationPickerSheet
        visible={locationSheetVisible}
        language={language}
        currentLocation={displayLocation}
        recentLocations={recentLocations}
        shops={shops}
        locatingCurrent={locatingLocation}
        onClose={() => setLocationSheetVisible(false)}
        onUseCurrentLocation={() => {
          onLocateMe();
          setLocationSheetVisible(false);
        }}
        onSelectLocation={loc => {
          onSelectManualLocation?.(loc);
          setLocationSheetVisible(false);
        }}
        onSelectOnMap={() => {
          setLocationSheetVisible(false);
          onChangeViewMode('map');
        }}
        onClearRecent={() => onClearRecentLocations?.()}
      />

      <FilterSortSheet
        visible={filterSheetVisible}
        initialFilters={filters}
        shops={shops}
        salonCategory={salonCategory}
        searchQuery={searchQuery}
        favourites={favourites}
        distancesMap={distancesMap}
        hasLocation={Boolean(userLocation)}
        priceCapOptions={priceCapOptions}
        onClose={() => setFilterSheetVisible(false)}
        onApply={onChangeFilters}
      />

      <BookingSelectionSheet
        visible={Boolean(bookingChoiceShop)}
        shop={bookingChoiceShop}
        distanceKm={bookingChoiceShop ? (distancesMap[bookingChoiceShop.id] ?? null) : null}
        distanceUnit={distanceUnit}
        onClose={() => setBookingChoiceShop(null)}
        onSelectMode={(shop, mode) => {
          setBookingChoiceShop(null);
          onOpenShopDetail(shop, mode);
        }}
      />
    </>
  );

  // =========================================================================
  // MAP VIEW (Preserved interactive map experience)
  // =========================================================================
  if (shopViewMode === 'map') {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <ShopsMap
          mapRef={mapRef}
          shops={filteredShops}
          selectedShopId={selectedShopId}
          userLocation={userLocation}
          distancesMap={distancesMap}
          distanceUnit={distanceUnit}
          hasActiveTicket={Boolean(activeQueueEntry)}
          activeTicketShopId={activeQueueEntry?.shop_id ?? null}
          onCarouselHeight={setCarouselHeight}
          topPadding={topMapPadding}
          bottomInset={insets.bottom}
          onMapReady={onMapReady}
          onUserPan={onMapUserPan}
          onSelectShop={onSelectShop}
          onPressCard={shop => onOpenShopDetail(shop, 'live_queue')}
          onPressDirections={openShopDirections}
          onPressJoinQueue={handlePrimaryActionPress}
          onSwitchToList={() => onChangeViewMode('list')}
        />

        <View
          pointerEvents="box-none"
          onLayout={e => setOverlayHeight(Math.ceil(e.nativeEvent.layout.height))}
          style={[
            styles.topOverlay,
            { top: topOverlayOffset, left: 16 + insets.left, right: 16 + insets.right }
          ]}
        >
          <View style={styles.searchRow}>
            <SearchBar
              value={searchQuery}
              onChangeText={onChangeSearchQuery}
              placeholder="Search salons, services or stylists"
              accessibilityLabel="Search salons, services or stylists"
              style={[styles.searchBar, theme.shadows.md]}
            />

            <TouchableOpacity
              onPress={onNavigateToProfile}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Open profile and settings"
              style={theme.shadows.md}
            >
              <CustomerAvatar
                name={customerName}
                photoUri={profilePhotoUri}
                size="md"
                onImageError={onProfilePhotoError}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.categoryRow}>
            <View style={styles.categoryChipsWrap}>
              <FilterChips
                options={SALON_CATEGORY_OPTIONS}
                value={salonCategory}
                onChange={onChangeSalonCategory}
                scrollable
                style={styles.categoryChipsContent}
                chipStyle={[theme.shadows.sm, styles.compactCategoryChip]}
              />
            </View>

            <TouchableOpacity
              onPress={() => setFilterSheetVisible(true)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={
                activeFilterCount > 0
                  ? `Filters and sort (${activeFilterCount} active)`
                  : 'Filters and sort'
              }
              style={[
                styles.filterIconBtn,
                {
                  backgroundColor:
                    activeFilterCount > 0 ? theme.colors.accent : theme.colors.mapControls,
                  borderColor:
                    activeFilterCount > 0 ? theme.colors.accent : theme.colors.border
                },
                theme.shadows.sm
              ]}
            >
              <Ionicons
                name="options-outline"
                size={19}
                color={
                  activeFilterCount > 0
                    ? theme.colors.accentForeground
                    : theme.mode === 'dark'
                      ? theme.colors.text
                      : theme.colors.ink
                }
              />
              {activeFilterCount > 0 ? (
                <View style={[styles.filterBadge, { backgroundColor: theme.colors.accent }]}>
                  <AppText
                    variant="micro"
                    weight="800"
                    style={{ color: theme.colors.onAccent, fontSize: 10, lineHeight: 12 }}
                  >
                    {activeFilterCount}
                  </AppText>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>

          {errorMessage ? <ErrorBanner message={errorMessage} onRetry={onRefresh} /> : null}
        </View>

        <View
          pointerEvents="box-none"
          style={[
            styles.rightControls,
            (short || stack) && { flexDirection: 'row' },
            {
              right: 16 + insets.right,
              bottom: Math.min(
                rightControlsBottom,
                Math.max(0, height - topMapPadding - (short || stack ? 52 : 110))
              )
            }
          ]}
        >
          <TouchableOpacity
            onPress={() => onChangeViewMode('list')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Switch to list view"
            style={[
              styles.circleControlBtn,
              {
                backgroundColor: theme.colors.mapControls,
                borderColor: theme.colors.border
              },
              theme.shadows.md
            ]}
          >
            <Ionicons
              name="list-outline"
              size={21}
              color={theme.mode === 'dark' ? theme.colors.accent : theme.colors.ink}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onLocateMe}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Current location"
            accessibilityState={{ busy: locatingLocation, selected: isCenteredOnUser }}
            style={[
              styles.locateButton,
              {
                backgroundColor: theme.colors.mapControls,
                borderColor: theme.colors.border
              }
            ]}
          >
            {locatingLocation ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.locatePulseRing,
                  {
                    opacity: locateRingOpacity,
                    transform: [{ scale: locateRingScale }]
                  }
                ]}
              />
            ) : null}
            <Animated.View
              style={locatingLocation ? { transform: [{ scale: locateIconScale }] } : undefined}
            >
              <MaterialIcons
                name={locatingLocation ? 'location-searching' : 'my-location'}
                size={21}
                color={
                  locatingLocation || isCenteredOnUser
                    ? theme.colors.accent
                    : theme.mode === 'dark'
                      ? theme.colors.textSecondary
                      : MAP_LOCATE_COLORS.inactive
                }
              />
            </Animated.View>
          </TouchableOpacity>
        </View>

        {renderModals()}
      </View>
    );
  }

  // =========================================================================
  // HOME DISCOVERY VIEW (Default redesigned Trimly Customer Home)
  // =========================================================================
  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <CustomerHomeHeader
        area={displayLocation?.area || (userLocation ? 'Current Location' : 'Choose Location')}
        cityDistrict={
          displayLocation?.cityDistrict ||
          (userLocation ? 'Nearby salons ready' : 'Tap to set your area')
        }
        initials={extractInitials(customerName)}
        customerName={customerName}
        photoUri={profilePhotoUri}
        hasActiveNotification={Boolean(activeQueueEntry || upcomingAppointment)}
        unreadNotificationCount={unreadNotificationCount}
        newNotificationTick={newNotificationTick}
        searchQuery={searchQuery}
        activeFilterCount={activeFilterCount}
        language={language}
        onBack={onBack}
        isMenuOpen={isMenuOpen}
        menuAnimationsActive={menuAnimationsActive}
        menuHapticsEnabled={menuHapticsEnabled}
        onPressMenu={onPressMenu}
        onPressLocation={() => setLocationSheetVisible(true)}
        onPressNotifications={onOpenNotifications ?? onNavigateToLiveQueue}
        onPressProfile={onNavigateToProfile}
        onChangeSearchQuery={onChangeSearchQuery}
        onOpenFilters={() => setFilterSheetVisible(true)}
        onOpenMapView={() => onChangeViewMode('map')}
      />

      {loadingShops && shops.length === 0 ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 8) + tabHeight + 36
          }}
        >
          <HomeSkeletonLoader />
        </ScrollView>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={e => {
            smartNav.reportScrollY(e.nativeEvent.contentOffset.y, 'home');
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown}
            />
          }
          contentContainerStyle={[
            styles.homeScrollContent,
            { paddingBottom: Math.max(insets.bottom, 8) + tabHeight + 44 }
          ]}
        >
          {errorMessage ? (
            <View style={styles.sectionPad}>
              <ErrorBanner message={errorMessage} onRetry={onRefresh} />
            </View>
          ) : null}

          {!isExpandedResults ? (
            <>
              {/* 3. Promotional Banner Carousel */}
              <PromoBannerCarousel language={language} onPressBanner={handleBannerAction} />

              {/* 4. Active Booking or Live Queue Card */}
              <ActiveQueueHomeCard
                activeQueueEntry={activeQueueEntry}
                upcomingAppointment={upcomingAppointment}
                language={language}
                onPressViewQueue={onNavigateToLiveQueue}
              />

              {/* 5. Service Categories */}
              <ServiceCategoryGrid
                shops={shops}
                selectedCategoryId={null}
                language={language}
                onSelectCategory={handleSelectServiceCategory}
              />

              {/* 6. Nearby Salons */}
              {nearbySalons.length > 0 ? (
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <AppText
                      variant="subheading"
                      weight="800"
                      style={{ color: theme.colors.text }}
                    >
                      {customerHomeT('nearby_salons', language)}
                    </AppText>
                    <TouchableOpacity onPress={() => setShowAllMode('nearby')} hitSlop={8}>
                      <AppText
                        variant="caption"
                        weight="700"
                        style={{ color: theme.colors.link }}
                      >
                        {customerHomeT('see_all', language)}
                      </AppText>
                    </TouchableOpacity>
                  </View>

                  <FlatList
                    horizontal
                    data={nearbySalons.slice(0, 10)}
                    keyExtractor={item => `nearby-${item.id}`}
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalList}
                    ItemSeparatorComponent={() => <View style={styles.hGap} />}
                    renderItem={({ item }) => (
                      <HomeSalonHorizontalCard
                        shop={item}
                        distanceKm={distancesMap[item.id] ?? null}
                        distanceUnit={distanceUnit}
                        isFavourite={favourites.includes(item.id)}
                        language={language}
                        onPress={() => onOpenShopDetail(item, 'live_queue')}
                        onToggleFavourite={
                          onToggleFavourite ? () => onToggleFavourite(item.id) : undefined
                        }
                      />
                    )}
                  />
                </View>
              ) : null}

              {/* 7. Fastest Available Salons (Travel + Wait) */}
              {fastestSalons.length > 0 ? (
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <AppText
                      variant="subheading"
                      weight="800"
                      style={{ color: theme.colors.text }}
                    >
                      {customerHomeT('fastest_available_salons', language)}
                    </AppText>
                    <TouchableOpacity onPress={() => setShowAllMode('fastest')} hitSlop={8}>
                      <AppText
                        variant="caption"
                        weight="700"
                        style={{ color: theme.colors.link }}
                      >
                        {customerHomeT('see_all', language)}
                      </AppText>
                    </TouchableOpacity>
                  </View>

                  <FlatList
                    horizontal
                    data={fastestSalons.slice(0, 10)}
                    keyExtractor={item => `fastest-${item.shop.id}`}
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalList}
                    ItemSeparatorComponent={() => <View style={styles.hGap} />}
                    renderItem={({ item }) => (
                      <HomeSalonHorizontalCard
                        shop={item.shop}
                        distanceKm={distancesMap[item.shop.id] ?? null}
                        distanceUnit={distanceUnit}
                        isFavourite={favourites.includes(item.shop.id)}
                        travelMinutes={item.travelMinutes}
                        totalMinutes={item.totalMinutes}
                        language={language}
                        onPress={() => onOpenShopDetail(item.shop, 'live_queue')}
                        onToggleFavourite={
                          onToggleFavourite ? () => onToggleFavourite(item.shop.id) : undefined
                        }
                      />
                    )}
                  />
                </View>
              ) : null}

              {/* 8. Favourite Salons */}
              {favouriteSalons.length > 0 ? (
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <AppText
                      variant="subheading"
                      weight="800"
                      style={{ color: theme.colors.text }}
                    >
                      {customerHomeT('favourite_salons', language)}
                    </AppText>
                  </View>

                  <FlatList
                    horizontal
                    data={favouriteSalons}
                    keyExtractor={item => `fav-${item.id}`}
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalList}
                    ItemSeparatorComponent={() => <View style={styles.hGap} />}
                    renderItem={({ item }) => (
                      <HomeSalonHorizontalCard
                        shop={item}
                        distanceKm={distancesMap[item.id] ?? null}
                        distanceUnit={distanceUnit}
                        isFavourite
                        language={language}
                        onPress={() => onOpenShopDetail(item, 'live_queue')}
                        onToggleFavourite={
                          onToggleFavourite ? () => onToggleFavourite(item.id) : undefined
                        }
                      />
                    )}
                  />
                </View>
              ) : null}

              {nearbySalons.length === 0 && !errorMessage ? (
                <View style={styles.sectionPad}>
                  <EmptyState
                    icon="storefront-outline"
                    title="No Salons Found"
                    subtitle="Try changing your location or filters to discover nearby salons."
                    actionLabel={customerHomeT('choose_your_location', language)}
                    onAction={() => setLocationSheetVisible(true)}
                  />
                </View>
              ) : null}
            </>
          ) : (
            <>
              {/* Keep service category grid accessible when browsing category results */}
              {selectedServiceCategory ? (
                <ServiceCategoryGrid
                  shops={shops}
                  selectedCategoryId={selectedServiceCategory.id}
                  language={language}
                  onSelectCategory={handleSelectServiceCategory}
                />
              ) : null}

              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <AppText
                    variant="subheading"
                    weight="800"
                    style={{ color: theme.colors.text }}
                  >
                    {selectedServiceCategory
                      ? `${language === 'ta' ? selectedServiceCategory.labelTa : selectedServiceCategory.labelEn} (${expandedList.length})`
                      : showAllMode === 'fastest'
                        ? `${customerHomeT('fastest_available_salons', language)} (${expandedList.length})`
                        : `${customerHomeT('nearby_salons', language)} (${expandedList.length})`}
                  </AppText>
                  <TouchableOpacity onPress={clearExpandedState} hitSlop={8}>
                    <AppText
                      variant="caption"
                      weight="700"
                      style={{ color: theme.colors.link }}
                    >
                      {language === 'ta' ? 'முகப்பு' : 'Back to Overview'}
                    </AppText>
                  </TouchableOpacity>
                </View>

                {expandedList.length === 0 ? (
                  <View style={styles.sectionPad}>
                    <EmptyState
                      icon="storefront-outline"
                      title="No Salons Found"
                      subtitle="Try adjusting your category, search or filter selection."
                      actionLabel="Reset Filters"
                      onAction={clearExpandedState}
                    />
                  </View>
                ) : (
                  <View style={styles.verticalResultsList}>
                    {expandedList.map(item => (
                      <ShopCard
                        key={item.id}
                        shop={item}
                        distanceKm={distancesMap[item.id] ?? null}
                        distanceUnit={distanceUnit}
                        hasActiveTicket={Boolean(activeQueueEntry)}
                        activeTicketShopId={activeQueueEntry?.shop_id ?? null}
                        showMissingCoordsTag
                        onPressCard={shop => onOpenShopDetail(shop, 'live_queue')}
                        onPressDirections={openShopDirections}
                        onPressJoinQueue={handlePrimaryActionPress}
                      />
                    ))}
                  </View>
                )}
              </View>
            </>
          )}
        </ScrollView>
      )}

      {renderModals()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  homeScrollContent: {
    paddingTop: 14,
    gap: 18
  },
  section: {
    gap: 10
  },
  sectionPad: {
    paddingHorizontal: 16
  },
  sectionHeader: {
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  horizontalList: {
    paddingHorizontal: 16
  },
  hGap: {
    width: 12
  },
  verticalResultsList: {
    paddingHorizontal: 16,
    gap: 10
  },
  topOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 8
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  searchBar: {
    flex: 1,
    minHeight: 50,
    borderRadius: 16
  },
  profileAvatarBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  categoryChipsWrap: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden'
  },
  categoryChipsContent: {
    paddingRight: 10,
    gap: 6
  },
  compactCategoryChip: {
    paddingHorizontal: 11
  },
  filterIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  rightControls: {
    position: 'absolute',
    right: 16,
    alignItems: 'center',
    gap: 10
  },
  circleControlBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  locateButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    ...SHADOWS.md
  },
  locatePulseRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: MAP_LOCATE_COLORS.active
  }
});
