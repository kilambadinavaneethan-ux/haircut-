import { useCachedVisits } from '../../hooks/useVisitHistory';
import { visitDiscovery } from '../../utils/visitDiscovery';
import { TrimlyAnimatedLogo, useTrimlyAnimationsOptional } from '../../components/animations';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  evaluateShopBookingAvailability,
  QueueEntryWithDetails,
  type SalonFilterCategory
} from '@quickcut/shared';
import {
  useTabBarHeight,
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  usePreferences,
  useTheme
} from '@quickcut/ui';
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
import { MapDiscovery } from '../../components/map/MapDiscovery';
import type { ShopViewMode } from '../../constants/customer';
import { ActiveQueueHomeCard } from '../../components/home/ActiveQueueHomeCard';
import { HomeChrome } from '../../components/home/HomeChrome';
import { HomeSurface, type HomeSurfaceHandle } from '../../components/home/HomeSurface';
import { homeShelves, liveQueueSalons, type Shelf } from '../../utils/homeShelves';
import { HomeSalonHorizontalCard } from '../../components/home/HomeSalonHorizontalCard';
import { PromoBannerCarousel } from '../../components/home/PromoBannerCarousel';
import { Lookbook } from '../../components/Lookbook';
import { HOME_SERVICE_CATEGORIES } from '../../constants/homeRedesign';
import { matchesCategory, ServiceCategoryGrid } from '../../components/home/ServiceCategoryGrid';
import {
  getFastestAvailableSalons,
  type SavedDiscoveryLocation
} from '../../services/customerDiscoveryLocationService';
import {
  DEFAULT_DISCOVERY_FILTERS,
  type DiscoveryFiltersState,
  resolveSalonPrimaryAction
} from '../../utils/discoveryFilters';
import { Coordinates, openShopDirections, ShopWithQueueInfo } from '../../utils/geo';

interface DiscoverScreenProps {
  onOpenWallet: () => void;
  onOpenHistory: () => void;
  onBack?: () => void;
  isMenuOpen?: boolean;
  menuAnimationsActive?: boolean;
  menuHapticsEnabled?: boolean;
  onPressMenu?: () => void;
  customerId: string;
  customerName?: string;
  profilePhotoUri?: string | null;
  onProfilePhotoError?: () => void;
  shops: ShopWithQueueInfo[];
  filteredShops: ShopWithQueueInfo[];
  loadingShops: boolean;
  refreshing: boolean;
  errorMessage: string | null;
  mapNavigationHeight: number;
  onMapNavigationOffset: (offset: number | undefined) => void;
  mapActive: boolean;
  mapPoll: boolean;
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
  userLocation: Coordinates | null;
  displayLocation?: SavedDiscoveryLocation | null;
  recentLocations?: readonly SavedDiscoveryLocation[];
  onSelectManualLocation?: (loc: SavedDiscoveryLocation) => void;
  onClearRecentLocations?: () => void;
  locatingLocation?: boolean;
  distancesMap: Record<string, number>;
  distanceUnit?: 'km' | 'mi';
  activeQueueEntry: QueueEntryWithDetails | null;
  upcomingAppointment?: {
    id: string;
    shop_id?: string;
    appointment_start: string;
    shop?: { name?: string | null } | null;
  } | null;
  onLocateMe: () => void;
  onRefresh: () => void;
  onOpenShopDetail: (shop: ShopWithQueueInfo, mode?: 'live_queue' | 'appointment') => void;
  onNavigateToLiveQueue: () => void;
  onNavigateToProfile: () => void;
  unreadNotificationCount?: number;
  newNotificationTick?: number;
  onOpenNotifications?: () => void;
}

function extractInitials(name?: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function DiscoverScreen({
  onBack,
  onOpenWallet,
  onOpenHistory,
  isMenuOpen = false,
  menuAnimationsActive = true,
  menuHapticsEnabled = true,
  onPressMenu,
  customerId,
  customerName,
  profilePhotoUri,
  onProfilePhotoError,
  shops,
  filteredShops,
  loadingShops,
  refreshing,
  errorMessage,
  mapNavigationHeight,
  onMapNavigationOffset,
  mapActive,
  mapPoll,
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
  userLocation,
  displayLocation = null,
  recentLocations = [],
  onSelectManualLocation,
  onClearRecentLocations,
  locatingLocation = false,
  distancesMap,
  distanceUnit = 'km',
  activeQueueEntry,
  upcomingAppointment = null,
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
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [locationSheetVisible, setLocationSheetVisible] = useState(false);
  const [bookingChoiceShop, setBookingChoiceShop] = useState<ShopWithQueueInfo | null>(null);
  const [selectedServiceCategory, setSelectedServiceCategory] =
    useState<HomeServiceCategoryItem | null>(null);
  const [showAllMode, setShowAllMode] = useState<'none' | 'nearby' | 'fastest' | 'stylists'>(
    'none'
  );

  const [offscreen, setOffscreen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [identity, setIdentity] = useState(104);
  const [searchHeight, setSearchHeight] = useState(64);
  const headerHeight = insets.top + identity + searchHeight;
  const [surfaceHeight, setSurfaceHeight] = useState(headerHeight + 356);
  const surface = useRef<HomeSurfaceHandle>(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const onBanner = React.useCallback(
    (action: PromoBannerAction) => surface.current?.activate(action),
    []
  );
  const pauseAt = Math.max(identity, surfaceHeight - insets.top - searchHeight - 24);
  const wasOffscreen = useRef(false);
  const trackScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
          const y = event.nativeEvent.contentOffset.y;
          const next = y > pauseAt - (wasOffscreen.current ? 24 : 0);
          if (next !== wasOffscreen.current) {
            wasOffscreen.current = next;
            setOffscreen(next);
          }
          smartNav.reportScrollY(y, 'home');
        }
      }),
    [scrollY, pauseAt, smartNav]
  );

  const resultsRef = useRef<FlatList<ShopWithQueueInfo>>(null);
  const handlePrimaryActionPress = (shop: ShopWithQueueInfo) => {
    const openEval = evaluateShopBookingAvailability(shop, { queueLength: shop.queueLength });
    const action = resolveSalonPrimaryAction({
      shop,
      openEval,
      hasActiveTicket: Boolean(activeQueueEntry),
      preferAppointment: filters.appointmentsOnly,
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

  const visits = useCachedVisits(customerId);
  const { recent, recommended } = useMemo(
    () => visitDiscovery(visits ?? [], filteredShops),
    [visits, filteredShops]
  );
  const refreshMotion = useTrimlyAnimationsOptional()?.animationsActive;
  const favouriteSalons = useMemo(
    () => filteredShops.filter(s => favourites.includes(s.id)),
    [filteredShops, favourites]
  );

  const liveShops = useMemo(() => liveQueueSalons(fastestSalons.map(x => x.shop)), [fastestSalons]);
  const shelves = useMemo(
    () => homeShelves(nearbySalons, liveShops, favouriteSalons, recent, Boolean(userLocation)),
    [nearbySalons, liveShops, favouriteSalons, recent, userLocation]
  );

  const categoryMatchedSalons = useMemo(() => {
    if (!selectedServiceCategory || selectedServiceCategory.id === 'more') return [];
    return filteredShops.filter(shop => matchesCategory(shop, selectedServiceCategory));
  }, [filteredShops, selectedServiceCategory]);

  const handleSelectServiceCategory = (category: HomeServiceCategoryItem) => {
    if (category.id === 'for-you') {
      clearExpandedState();
      return;
    }
    setShowAllMode('none');
    if (category.id === 'more' || selectedServiceCategory?.id === category.id) {
      setSelectedServiceCategory(null);
      return;
    }
    setSelectedServiceCategory(category);
  };

  const beauty = HOME_SERVICE_CATEGORIES.find(c => c.id === 'facial')!;
  const offers = useMemo(() => filteredShops.filter(s => s.offer_label?.trim()), [filteredShops]);
  const enabled = useMemo(() => {
    const actions: PromoBannerAction[] = [];
    if (filteredShops.length) actions.push('nearby');
    if (liveShops.length) actions.push('fastest');
    if (filteredShops.some(s => matchesCategory(s, beauty))) actions.push('beauty');
    if (filteredShops.some(s => s.supports_appointments)) actions.push('appointments');
    if (filteredShops.some(s => s.barberNames?.length)) actions.push('stylists');
    actions.push('wallet');
    return actions;
  }, [filteredShops, liveShops, beauty]);
  const handleBannerAction = (action: PromoBannerAction) => {
    if (action === 'wallet') {
      onOpenWallet();
      return;
    }
    if (action === 'beauty') {
      handleSelectServiceCategory(beauty);
      return;
    }
    if (action === 'appointments') {
      clearExpandedState();
      onChangeFilters({ ...DEFAULT_DISCOVERY_FILTERS, appointmentsOnly: true });
      return;
    }
    setShowAllMode(action);
  };
  const isExpandedResults =
    searchQuery.trim().length > 0 ||
    activeFilterCount > 0 ||
    salonCategory !== 'all' ||
    selectedServiceCategory !== null ||
    showAllMode !== 'none';

  const expandedList = useMemo(() => {
    if (filters.appointmentsOnly) return nearbySalons;
    if (selectedServiceCategory) return categoryMatchedSalons;
    if (showAllMode === 'fastest') return liveShops;
    if (showAllMode === 'stylists') return nearbySalons.filter(s => s.barberNames?.length);
    return nearbySalons;
  }, [
    filters.appointmentsOnly,
    categoryMatchedSalons,
    liveShops,
    nearbySalons,
    selectedServiceCategory,
    showAllMode
  ]);

  useEffect(() => {
    resultsRef.current?.scrollToOffset({ offset: 0, animated: false });
    scrollY.setValue(0);
    wasOffscreen.current = false;
    setOffscreen(false);
    if (isExpandedResults) onBanner('nearby');
  }, [
    isExpandedResults,
    selectedServiceCategory?.id,
    showAllMode,
    shopViewMode,
    scrollY,
    onBanner
  ]);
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
  // The Map and its List share a catalogue and one mounted camera.
  if (shopViewMode === 'map') {
    return (
      <MapDiscovery
        key={customerId}
        navigationHeight={mapNavigationHeight}
        onNavigationOffset={onMapNavigationOffset}
        active={mapActive}
        poll={mapPoll}
        motion={menuAnimationsActive}
        shops={shops}
        initialLocation={userLocation}
        displayLocation={displayLocation}
        recent={recentLocations}
        onLocation={onSelectManualLocation}
        category={salonCategory}
        filters={filters}
        query={searchQuery}
        name={customerName}
        photo={profilePhotoUri}
        onPhotoError={onProfilePhotoError}
        onProfile={onNavigateToProfile}
        activeShopId={activeQueueEntry?.shop_id}
        appointmentShopId={upcomingAppointment?.shop_id}
        favourites={favourites}
        onFavourite={onToggleFavourite}
        onDetail={onOpenShopDetail}
        onQueue={onNavigateToLiveQueue}
        onExit={() => onChangeViewMode('list')}
        unit={distanceUnit}
      />
    );
  }

  const ta = language === 'ta';
  function renderShelf(group: Shelf) {
    const mode = group.id === 'nearby' || group.id === 'fastest' ? group.id : null;
    return (
      <View key={group.id} style={styles.section}>
        <View style={styles.sectionHeader}>
          <AppText
            variant="subheading"
            weight="700"
            style={{ color: theme.colors.text, flexShrink: 1 }}
          >
            {ta ? group.ta : group.en}
          </AppText>
          {mode && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setShowAllMode(mode)}
              style={{ minHeight: 48, minWidth: 48, justifyContent: 'center' }}
            >
              <AppText variant="caption" weight="700" style={{ color: theme.colors.link }}>
                {customerHomeT('see_all', language)}
              </AppText>
            </TouchableOpacity>
          )}
        </View>
        <FlatList
          horizontal
          initialNumToRender={3}
          windowSize={5}
          data={mode ? group.shops.slice(0, 10) : group.shops}
          keyExtractor={item => item.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalList}
          ItemSeparatorComponent={ShelfGap}
          renderItem={({ item }) => (
            <HomeSalonHorizontalCard
              shop={item}
              distanceKm={distancesMap[item.id] ?? null}
              distanceUnit={distanceUnit}
              isFavourite={favourites.includes(item.id)}
              language={language}
              onPress={() => onOpenShopDetail(item, 'live_queue')}
              onToggleFavourite={onToggleFavourite ? () => onToggleFavourite(item.id) : undefined}
            />
          )}
        />
      </View>
    );
  }
  const loading = loadingShops && shops.length === 0;
  const pausePromos =
    !menuAnimationsActive ||
    pickerOpen ||
    offscreen ||
    isMenuOpen ||
    locationSheetVisible ||
    filterSheetVisible ||
    Boolean(bookingChoiceShop);
  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <HomeSurface
        ref={surface}
        height={surfaceHeight}
        headerHeight={headerHeight}
        offset={scrollY}
        motion={Boolean(refreshMotion)}
      />
      <Animated.FlatList<ShopWithQueueInfo>
        ref={resultsRef}
        data={isExpandedResults ? expandedList : []}
        keyExtractor={item => item.id}
        initialNumToRender={4}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <View style={styles.sectionPad}>
            <ShopCard
              shop={item}
              distanceKm={distancesMap[item.id] ?? null}
              distanceUnit={distanceUnit}
              hasActiveTicket={Boolean(activeQueueEntry)}
              activeTicketShopId={activeQueueEntry?.shop_id ?? null}
              preferAppointment={filters.appointmentsOnly}
              isFavourite={favourites.includes(item.id)}
              onToggleFavourite={onToggleFavourite ? () => onToggleFavourite(item.id) : undefined}
              showMissingCoordsTag
              showStylists={showAllMode === 'stylists'}
              onPressCard={shop =>
                onOpenShopDetail(shop, filters.appointmentsOnly ? 'appointment' : 'live_queue')
              }
              onPressDirections={openShopDirections}
              onPressJoinQueue={handlePrimaryActionPress}
            />
          </View>
        )}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={trackScroll}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          <RefreshControl
            progressViewOffset={headerHeight}
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown}
          />
        }
        contentContainerStyle={[
          styles.homeScrollContent,
          { paddingBottom: Math.max(insets.bottom, 8) + tabHeight + 44 }
        ]}
        ListHeaderComponent={
          <View style={{ gap: 20 }}>
            <View
              style={{ paddingTop: headerHeight + 8, gap: 14 }}
              onLayout={e => {
                const h = Math.ceil(e.nativeEvent.layout.height);
                if (h > 0) setSurfaceHeight(h);
              }}
            >
              <ServiceCategoryGrid
                shops={shops}
                selectedCategoryId={selectedServiceCategory?.id ?? null}
                language={language}
                motionActive={menuAnimationsActive}
                onPickerVisibilityChange={setPickerOpen}
                onSelectCategory={handleSelectServiceCategory}
              />
              {!isExpandedResults && (
                <>
                  <View style={styles.sectionPad}>
                    <Button
                      label={ta ? 'நேரம் முன்பதிவு செய்' : 'Book an Appointment'}
                      icon="calendar-outline"
                      fullWidth
                      onPress={() => handleBannerAction('appointments')}
                    />
                  </View>
                  <ActiveQueueHomeCard
                    activeQueueEntry={activeQueueEntry}
                    upcomingAppointment={upcomingAppointment}
                    shops={shops}
                    language={language}
                    onPressViewQueue={onNavigateToLiveQueue}
                    onPressAppointment={activeQueueEntry ? onOpenHistory : onNavigateToLiveQueue}
                  />
                  <PromoBannerCarousel
                    language={language}
                    enabled={enabled}
                    paused={pausePromos}
                    onActiveChange={onBanner}
                    onPressBanner={handleBannerAction}
                  />
                </>
              )}
            </View>
            {refreshing && refreshMotion ? (
              <TrimlyAnimatedLogo size={34} style={{ alignSelf: 'center' }} />
            ) : null}
            {errorMessage ? (
              <View style={styles.sectionPad}>
                <ErrorBanner message={errorMessage} onRetry={onRefresh} />
              </View>
            ) : null}
            {!isExpandedResults ? (
              <>
                {loading ? <HomeSkeletonLoader /> : null}
                {shelves.filter(s => s.id !== 'saved' && s.id !== 'recent').map(renderShelf)}
                {recommended.length > 0 && (
                  <View style={styles.section}>
                    <AppText variant="subheading" weight="700" style={styles.sectionPad}>
                      {language === 'ta' ? 'நீங்கள் தேர்ந்தெடுத்த சேவைகள்' : 'Based on your past services'}
                    </AppText>
                    <ScrollView
                      horizontal
                      contentContainerStyle={[styles.horizontalList, { gap: 10 }]}
                      showsHorizontalScrollIndicator={false}
                    >
                      {recommended.map(({ shop, service }) => (
                        <TouchableOpacity
                          key={shop.id}
                          accessibilityRole="button"
                          style={{
                            padding: 16,
                            width: 204,
                            minHeight: 72,
                            borderRadius: 18,
                            gap: 6,
                            backgroundColor: theme.colors.surfaceMuted
                          }}
                          onPress={() => onOpenShopDetail(shop, 'live_queue')}
                        >
                          <AppText variant="caption" color="secondary">
                            {service}
                          </AppText>
                          <AppText weight="700">{shop.name} →</AppText>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
                <Lookbook
                  customerId={customerId}
                  shops={shops}
                  onSelectSalon={shop => onOpenShopDetail(shop, 'live_queue')}
                />
                {shelves.filter(s => s.id === 'saved' || s.id === 'recent').map(renderShelf)}
                {offers.length ? (
                  <View style={styles.section}>
                    <AppText variant="subheading" weight="700" style={styles.sectionPad}>
                      {language === 'ta' ? 'சலுகைகள்' : 'Salon offers'}
                    </AppText>
                    <FlatList
                      horizontal
                      data={offers}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.horizontalList}
                      ItemSeparatorComponent={() => <View style={styles.hGap} />}
                      keyExtractor={item => item.id}
                      renderItem={({ item }) => (
                        <TouchableOpacity
                          onPress={() => onOpenShopDetail(item, 'live_queue')}
                          style={{
                            width: 240,
                            padding: 16,
                            gap: 6,
                            backgroundColor: theme.colors.accentSoft,
                            borderRadius: 18
                          }}
                        >
                          <AppText weight="700">{item.offer_label}</AppText>
                          <AppText variant="caption">{item.name} →</AppText>
                        </TouchableOpacity>
                      )}
                    />
                  </View>
                ) : null}
                {!loading && nearbySalons.length === 0 && !errorMessage ? (
                  <View style={styles.sectionPad}>
                    <EmptyState
                      icon="storefront-outline"
                      title={ta ? 'சலூன்கள் கிடைக்கவில்லை' : 'No Salons Found'}
                      subtitle={
                        ta
                          ? 'இடம் அல்லது வடிகட்டிகளை மாற்றிப் பாருங்கள்.'
                          : 'Try changing your location or filters to discover nearby salons.'
                      }
                      actionLabel={customerHomeT('choose_your_location', language)}
                      onAction={() => setLocationSheetVisible(true)}
                    />
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <AppText
                      variant="subheading"
                      weight="800"
                      style={{ color: theme.colors.text, flexShrink: 1 }}
                    >
                      {filters.appointmentsOnly
                        ? `${ta ? 'முன்பதிவு செய்யும் சலூன்கள்' : 'Salons taking appointments'} (${expandedList.length})`
                        : selectedServiceCategory
                          ? `${language === 'ta' ? selectedServiceCategory.labelTa : selectedServiceCategory.labelEn} (${expandedList.length})`
                          : showAllMode === 'stylists'
                            ? language === 'ta'
                              ? 'ஸ்டைலிஸ்ட்கள்'
                              : 'Salons with stylists'
                            : showAllMode === 'fastest'
                              ? `${ta ? 'குறைந்த காத்திருப்பு நேரம்' : 'Shortest waiting time'} (${expandedList.length})`
                              : `${customerHomeT('nearby_salons', language)} (${expandedList.length})`}
                    </AppText>
                    <TouchableOpacity
                      onPress={clearExpandedState}
                      accessibilityRole="button"
                      style={{ minHeight: 48, justifyContent: 'center' }}
                    >
                      <AppText variant="caption" weight="700" style={{ color: theme.colors.link }}>
                        {language === 'ta' ? 'முகப்பு' : 'Back to Overview'}
                      </AppText>
                    </TouchableOpacity>
                  </View>

                  {expandedList.length === 0 ? (
                    <View style={styles.sectionPad}>
                      <EmptyState
                        icon="storefront-outline"
                        title={ta ? 'சலூன்கள் கிடைக்கவில்லை' : 'No Salons Found'}
                        subtitle={
                          ta
                            ? 'வகை, தேடல் அல்லது வடிகட்டிகளை மாற்றிப் பாருங்கள்.'
                            : 'Try adjusting your category, search or filter selection.'
                        }
                        actionLabel={ta ? 'வடிகட்டிகளை நீக்கு' : 'Reset Filters'}
                        onAction={clearExpandedState}
                      />
                    </View>
                  ) : null}
                </View>
              </>
            )}
          </View>
        }
      />
      <HomeChrome
        inset={insets.top}
        identityHeight={identity}
        offset={scrollY}
        onMeasureIdentity={setIdentity}
        onMeasureSearch={setSearchHeight}
        motion={Boolean(refreshMotion)}
        header={{
          area:
            displayLocation?.area ||
            (userLocation
              ? ta
                ? 'தற்போதைய இடம்'
                : 'Current Location'
              : ta
                ? 'இடத்தைத் தேர்ந்தெடுக்கவும்'
                : 'Choose Location'),
          cityDistrict:
            displayLocation?.cityDistrict ||
            (userLocation
              ? ta
                ? 'அருகிலுள்ள சலூன்கள்'
                : 'Nearby salons'
              : ta
                ? 'பகுதியைத் தேர்ந்தெடுக்கவும்'
                : 'Tap to set your area'),
          initials: extractInitials(customerName),
          customerName: customerName,
          photoUri: profilePhotoUri,
          hasActiveNotification: Boolean(activeQueueEntry || upcomingAppointment),
          unreadNotificationCount: unreadNotificationCount,
          newNotificationTick: newNotificationTick,
          searchQuery: searchQuery,
          activeFilterCount: activeFilterCount,
          language: language,
          onBack: onBack,
          isMenuOpen: isMenuOpen,
          menuAnimationsActive: menuAnimationsActive,
          menuHapticsEnabled: menuHapticsEnabled,
          onPressMenu: onPressMenu,
          onPressLocation: () => setLocationSheetVisible(true),
          onPressNotifications: onOpenNotifications ?? onNavigateToLiveQueue,
          onPressProfile: onNavigateToProfile,
          onChangeSearchQuery: onChangeSearchQuery,
          onOpenFilters: () => setFilterSheetVisible(true),
          onOpenMapView: () => onChangeViewMode('map')
        }}
      />

      {renderModals()}
    </View>
  );
}

function ShelfGap() {
  return <View style={styles.hGap} />;
}
const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  homeScrollContent: {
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
  }
});
