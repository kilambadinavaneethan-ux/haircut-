import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  RefreshControl,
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
  AppText,
  EmptyState,
  ErrorBanner,
  FilterChips,
  LoadingState,
  SearchBar,
  useTheme
} from '@quickcut/ui';
import { SALON_CATEGORY_OPTIONS, ShopViewMode } from '../../constants/customer';
import { BookingSelectionSheet } from '../../components/BookingSelectionSheet';
import { FilterSortSheet } from '../../components/FilterSortSheet';
import { ShopCard } from '../../components/ShopCard';
import { ShopsMap, type ShopsMapHandle } from '../../components/ShopsMap';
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
  customerName?: string;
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
  selectedShopId: string | null;
  onSelectShop: (shopId: string) => void;
  userLocation: Coordinates | null;
  locatingLocation?: boolean;
  isCenteredOnUser?: boolean;
  distancesMap: Record<string, number>;
  distanceUnit?: 'km' | 'mi';
  activeQueueEntry: QueueEntryWithDetails | null;
  mapRef: React.RefObject<ShopsMapHandle | null>;
  onMapReady: () => void;
  onMapUserPan?: () => void;
  onLocateMe: () => void;
  onRefresh: () => void;
  onOpenShopDetail: (shop: ShopWithQueueInfo, mode?: 'live_queue' | 'appointment') => void;
  onNavigateToLiveQueue: () => void;
  onNavigateToProfile: () => void;
}

const COMPACT_TAB_BAR_HEIGHT = 58;
const COMPACT_CARD_HEIGHT_ALLOWANCE = 166;

function extractInitials(name?: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function DiscoverScreen({
  onBack,
  customerName,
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
  selectedShopId,
  onSelectShop,
  userLocation,
  locatingLocation = false,
  isCenteredOnUser = false,
  distancesMap,
  distanceUnit = 'km',
  activeQueueEntry,
  mapRef,
  onMapReady,
  onMapUserPan,
  onLocateMe,
  onRefresh,
  onOpenShopDetail,
  onNavigateToLiveQueue,
  onNavigateToProfile
}: DiscoverScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const locatePulseAnim = useRef(new Animated.Value(0)).current;
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [bookingChoiceShop, setBookingChoiceShop] = useState<ShopWithQueueInfo | null>(null);

  useEffect(() => {
    if (locatingLocation) {
      const loop = Animated.loop(
        Animated.timing(locatePulseAnim, {
          toValue: 1,
          duration: 950,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true
        })
      );
      loop.start();
      return () => {
        loop.stop();
        locatePulseAnim.setValue(0);
      };
    }
    locatePulseAnim.setValue(0);
  }, [locatingLocation, locatePulseAnim]);

  const locateRingScale = locatePulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.45]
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
    topOverlayOffset + (errorMessage && (shopViewMode === 'map' || shops.length > 0) ? 168 : 114);
  const hasMappableShops = filteredShops.some(hasValidCoordinates);
  const rightControlsBottom =
    Math.max(insets.bottom, 8) +
    COMPACT_TAB_BAR_HEIGHT +
    (shopViewMode === 'map' && hasMappableShops ? COMPACT_CARD_HEIGHT_ALLOWANCE + 16 : 16);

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

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {shopViewMode === 'map' ? (
        <ShopsMap
          mapRef={mapRef}
          shops={filteredShops}
          selectedShopId={selectedShopId}
          userLocation={userLocation}
          distancesMap={distancesMap}
          distanceUnit={distanceUnit}
          hasActiveTicket={Boolean(activeQueueEntry)}
          activeTicketShopId={activeQueueEntry?.shop_id ?? null}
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
      ) : (
        <FlatList
          data={filteredShops}
          keyExtractor={item => item.id}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingTop: topMapPadding + 8,
              paddingBottom: Math.max(insets.bottom, 8) + COMPACT_TAB_BAR_HEIGHT + 72
            }
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
            />
          }
          ItemSeparatorComponent={() => <View style={styles.listGap} />}
          renderItem={({ item }) => (
            <ShopCard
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
          )}
          ListEmptyComponent={
            loadingShops && shops.length === 0 ? (
              <View style={styles.listFeedbackBox}>
                <LoadingState message="Locating verified salons..." />
              </View>
            ) : errorMessage ? (
              <View style={styles.listFeedbackBox}>
                <ErrorBanner message={errorMessage} onRetry={onRefresh} />
              </View>
            ) : (
              <View style={styles.listFeedbackBox}>
                <EmptyState
                  icon="storefront-outline"
                  title="No Salons Found"
                  subtitle="Try adjusting your category, search or filter selection."
                  actionLabel={
                    searchQuery || activeFilterCount > 0 || salonCategory !== 'all'
                      ? 'Reset Filters'
                      : undefined
                  }
                  onAction={
                    searchQuery || activeFilterCount > 0 || salonCategory !== 'all'
                      ? () => {
                          onChangeSearchQuery('');
                          onChangeSalonCategory('all');
                          onResetFilters();
                        }
                      : undefined
                  }
                />
              </View>
            )
          }
        />
      )}

      {/* Minimal Floating Top Search + Single Category Row */}
      <View pointerEvents="box-none" style={[styles.topOverlay, { top: topOverlayOffset }]}>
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
            style={[
              styles.profileAvatarBtn,
              {
                backgroundColor: theme.colors.ink,
                borderColor: theme.colors.accent
              },
              theme.shadows.md
            ]}
          >
            <AppText variant="body" weight="800" color="onInk">
              {extractInitials(customerName)}
            </AppText>
          </TouchableOpacity>
        </View>

        <View style={styles.categoryRow}>
          <View style={styles.categoryChipsWrap}>
            <FilterChips
              options={SALON_CATEGORY_OPTIONS}
              value={salonCategory}
              onChange={onChangeSalonCategory}
              scrollable
              chipStyle={theme.shadows.sm}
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
                backgroundColor: activeFilterCount > 0 ? theme.colors.ink : theme.colors.surface,
                borderColor: activeFilterCount > 0 ? theme.colors.ink : theme.colors.borderStrong
              },
              theme.shadows.sm
            ]}
          >
            <Ionicons
              name="options-outline"
              size={19}
              color={activeFilterCount > 0 ? theme.colors.onInk : theme.colors.text}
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

        {errorMessage && (shopViewMode === 'map' || shops.length > 0) ? (
          <ErrorBanner message={errorMessage} onRetry={onRefresh} />
        ) : null}
      </View>

      {/* Two Primary Floating Controls on the Right: List/Map Toggle + Current Location */}
      <View
        pointerEvents="box-none"
        style={[styles.rightControls, { bottom: rightControlsBottom }]}
      >
        <TouchableOpacity
          onPress={() => onChangeViewMode(shopViewMode === 'map' ? 'list' : 'map')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={shopViewMode === 'map' ? 'Switch to list view' : 'Switch to map view'}
          style={[
            styles.circleControlBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderStrong
            },
            theme.shadows.md
          ]}
        >
          <Ionicons
            name={shopViewMode === 'map' ? 'list-outline' : 'map-outline'}
            size={21}
            color={theme.colors.ink}
          />
        </TouchableOpacity>

        {shopViewMode === 'map' ? (
          <TouchableOpacity
            onPress={onLocateMe}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Current location"
            accessibilityState={{ busy: locatingLocation, selected: isCenteredOnUser }}
            style={styles.locateButton}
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
                    ? MAP_LOCATE_COLORS.active
                    : MAP_LOCATE_COLORS.inactive
                }
              />
            </Animated.View>
          </TouchableOpacity>
        ) : null}
      </View>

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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  listContent: {
    paddingHorizontal: 16
  },
  listGap: {
    height: 10
  },
  listFeedbackBox: {
    paddingTop: 40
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
    minWidth: 0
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
    backgroundColor: MAP_LOCATE_COLORS.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MAP_LOCATE_COLORS.border,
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
