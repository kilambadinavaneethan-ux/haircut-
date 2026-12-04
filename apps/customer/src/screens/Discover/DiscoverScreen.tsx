import React, { useEffect, useRef } from 'react';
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
import { MAP_LOCATE_COLORS, QueueEntryWithDetails, SHADOWS } from '@quickcut/shared';
import {
  AppText,
  EmptyState,
  ErrorBanner,
  FilterChips,
  IconButton,
  LoadingState,
  SearchBar,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { SHOP_FILTER_OPTIONS, ShopFilterKey, ShopViewMode } from '../../constants/customer';
import { ShopCard } from '../../components/ShopCard';
import { ShopsMap, type ShopsMapHandle } from '../../components/ShopsMap';
import { Coordinates, openShopDirections, ShopWithQueueInfo } from '../../utils/geo';

interface DiscoverScreenProps {
  onBack?: () => void;
  shops: ShopWithQueueInfo[];
  filteredShops: ShopWithQueueInfo[];
  loadingShops: boolean;
  refreshing: boolean;
  errorMessage: string | null;
  shopViewMode: ShopViewMode;
  onChangeViewMode: (next: ShopViewMode) => void;
  searchQuery: string;
  onChangeSearchQuery: (val: string) => void;
  activeFilter: ShopFilterKey;
  onChangeFilter: (next: ShopFilterKey) => void;
  selectedShopId: string | null;
  onSelectShop: (shopId: string) => void;
  userLocation: Coordinates | null;
  locatingLocation?: boolean;
  isCenteredOnUser?: boolean;
  distancesMap: Record<string, number>;
  locationBannerText: string | null;
  activeQueueEntry: QueueEntryWithDetails | null;
  mapRef: React.RefObject<ShopsMapHandle | null>;
  onMapReady: () => void;
  onMapUserPan?: () => void;
  onLocateMe: () => void;
  onRefresh: () => void;
  onOpenShopDetail: (shop: ShopWithQueueInfo) => void;
  onNavigateToLiveQueue: () => void;
}

export function DiscoverScreen({
  onBack,
  shops,
  filteredShops,
  loadingShops,
  refreshing,
  errorMessage,
  shopViewMode,
  onChangeViewMode,
  searchQuery,
  onChangeSearchQuery,
  activeFilter,
  onChangeFilter,
  selectedShopId,
  onSelectShop,
  userLocation,
  locatingLocation = false,
  isCenteredOnUser = false,
  distancesMap,
  locationBannerText,
  activeQueueEntry,
  mapRef,
  onMapReady,
  onMapUserPan,
  onLocateMe,
  onRefresh,
  onOpenShopDetail,
  onNavigateToLiveQueue
}: DiscoverScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const spinAnim = useRef(new Animated.Value(0)).current;
  const locatePulseAnim = useRef(new Animated.Value(0)).current;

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

  const refreshRotation = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });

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

  const topOverlayOffset = insets.top + (onBack ? 42 : 8);
  const topMapPadding =
    topOverlayOffset + (activeQueueEntry || locationBannerText || errorMessage ? 156 : 116);
  const carouselTopClearance = Math.max(insets.bottom, 10) + UI_FLOATING_TAB_BAR_HEIGHT + 225;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {shopViewMode === 'map' ? (
        <ShopsMap
          mapRef={mapRef}
          shops={filteredShops}
          selectedShopId={selectedShopId}
          userLocation={userLocation}
          distancesMap={distancesMap}
          topPadding={topMapPadding}
          bottomInset={insets.bottom}
          onMapReady={onMapReady}
          onUserPan={onMapUserPan}
          onSelectShop={onSelectShop}
          onPressDirections={openShopDirections}
          onPressJoinQueue={onOpenShopDetail}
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
              paddingBottom: Math.max(insets.bottom, 10) + UI_FLOATING_TAB_BAR_HEIGHT + 28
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
              showMissingCoordsTag
              onPressDirections={openShopDirections}
              onPressJoinQueue={onOpenShopDetail}
            />
          )}
          ListEmptyComponent={
            loadingShops && shops.length === 0 ? (
              <View style={styles.listFeedbackBox}>
                <LoadingState message="Locating verified barbershops..." />
              </View>
            ) : errorMessage ? (
              <View style={styles.listFeedbackBox}>
                <ErrorBanner message={errorMessage} onRetry={onRefresh} />
              </View>
            ) : (
              <View style={styles.listFeedbackBox}>
                <EmptyState
                  icon="storefront-outline"
                  title="No Barbershops Found"
                  subtitle="Try adjusting your search or filter selection."
                  actionLabel={searchQuery || activeFilter !== 'all' ? 'Reset Filters' : undefined}
                  onAction={
                    searchQuery || activeFilter !== 'all'
                      ? () => {
                          onChangeSearchQuery('');
                          onChangeFilter('all');
                        }
                      : undefined
                  }
                />
              </View>
            )
          }
        />
      )}

      {/* Floating Top Search, Filter & Context Pills */}
      <View pointerEvents="box-none" style={[styles.topOverlay, { top: topOverlayOffset }]}>
        <View style={styles.searchRow}>
          {onBack ? (
            <IconButton
              icon="arrow-back"
              variant="surface"
              accessibilityLabel="Back to All Apps"
              onPress={onBack}
              style={theme.shadows.md}
            />
          ) : null}

          <SearchBar
            value={searchQuery}
            onChangeText={onChangeSearchQuery}
            placeholder="Search barbershops..."
            accessibilityLabel="Search barbershops"
            style={[styles.searchInputFlex, theme.shadows.md]}
          />

          <TouchableOpacity
            onPress={onRefresh}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Refresh barbershops"
            style={[
              styles.refreshCircle,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border
              },
              theme.shadows.md
            ]}
          >
            <Animated.View style={{ transform: [{ rotate: refreshRotation }] }}>
              <Ionicons name="refresh" size={18} color={theme.colors.text} />
            </Animated.View>
          </TouchableOpacity>
        </View>

        <FilterChips
          options={SHOP_FILTER_OPTIONS}
          value={activeFilter}
          onChange={onChangeFilter}
          scrollable
          chipStyle={theme.shadows.sm}
        />

        {errorMessage && shopViewMode === 'map' ? (
          <ErrorBanner message={errorMessage} onRetry={onRefresh} />
        ) : null}

        {activeQueueEntry || locationBannerText ? (
          <View style={styles.subPillsRow}>
            {activeQueueEntry ? (
              <TouchableOpacity
                onPress={onNavigateToLiveQueue}
                activeOpacity={0.85}
                style={[
                  styles.ticketPill,
                  {
                    backgroundColor: theme.colors.ink,
                    borderColor: theme.colors.accent
                  },
                  theme.shadows.sm
                ]}
              >
                <View
                  style={[styles.liveDot, { backgroundColor: theme.colors.status.success.solid }]}
                />
                <AppText variant="caption" color="accent" weight="700">
                  Ticket #{activeQueueEntry.queue_number}
                </AppText>
                <Ionicons name="chevron-forward" size={13} color={theme.colors.accent} />
              </TouchableOpacity>
            ) : null}

            {locationBannerText ? (
              <StatusPill label={locationBannerText} tone="info" icon="location-outline" />
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Right-edge Floating View & Location Controls */}
      <View
        pointerEvents="box-none"
        style={[
          styles.rightControls,
          {
            bottom:
              shopViewMode === 'map'
                ? carouselTopClearance
                : Math.max(insets.bottom, 10) + UI_FLOATING_TAB_BAR_HEIGHT + 18
          }
        ]}
      >
        <IconButton
          icon={shopViewMode === 'map' ? 'list-outline' : 'map-outline'}
          variant="surface"
          accessibilityLabel={shopViewMode === 'map' ? 'Switch to list view' : 'Switch to map view'}
          onPress={() => onChangeViewMode(shopViewMode === 'map' ? 'list' : 'map')}
          style={theme.shadows.md}
        />

        {shopViewMode === 'map' ? (
          <TouchableOpacity
            onPress={onLocateMe}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="My Location"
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
                size={22}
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
    height: 12
  },
  listFeedbackBox: {
    paddingTop: 48
  },
  topOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 10
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  searchInputFlex: {
    flex: 1
  },
  refreshCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  subPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8
  },
  ticketPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 32
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },
  rightControls: {
    position: 'absolute',
    right: 16,
    alignItems: 'center',
    gap: 10
  },
  locateButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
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
    borderRadius: 24,
    borderWidth: 2,
    borderColor: MAP_LOCATE_COLORS.active
  }
});
