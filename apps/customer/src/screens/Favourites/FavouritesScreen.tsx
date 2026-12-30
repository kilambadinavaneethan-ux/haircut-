import { ProfessionalAvatar, SalonCoverPhoto } from '../../components/SalonMedia';
import React, { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  countActiveFavouriteFilters,
  DEFAULT_FAVOURITE_FILTERS,
  type FavouriteAlertPreference,
  type FavouriteFiltersState,
  type FavouritesTabKey,
  type FavouriteStylistItem,
  filterAndSortFavouriteSalons,
  filterAndSortFavouriteStylists,
  filterValidMapSalons,
  formatCurrencyINR,
  getApprovedSalonCoverUrl,
  getFavouriteSalonQueueDisplay,
  getSalonTypeBadge,
  getStylistAvailabilityInfo,
  translate
} from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  SearchBar,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import { ShopsMap, type ShopsMapHandle } from '../../components/ShopsMap';
import { type FavouriteFeedbackToast } from '../../hooks/useCustomerFavourites';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { FavouriteHeartButton } from './FavouriteHeartButton';
import { FavouritesFilterSheet } from './FavouritesFilterSheet';
import { StylistDetailSheet } from './StylistDetailSheet';

interface FavouritesScreenProps {
  visible: boolean;
  shops: readonly ShopWithQueueInfo[];
  favouriteSalonIds: readonly string[];
  favouriteStylists: readonly FavouriteStylistItem<ShopWithQueueInfo>[];
  alertsMap: Record<string, FavouriteAlertPreference>;
  distancesMap: Record<string, number>;
  startingPriceMap: Record<string, number>;
  serviceNamesMap: Record<string, string[]>;
  completedShopIds: Set<string>;
  distanceUnit?: 'km' | 'mi';
  userLocation: { latitude: number; longitude: number } | null;
  loading: boolean;
  error: string | null;
  feedback: FavouriteFeedbackToast | null;
  onClose: () => void;
  onRefresh: () => Promise<void> | void;
  onToggleFavouriteSalon: (shopId: string) => void;
  onToggleFavouriteStylist: (item: FavouriteStylistItem<ShopWithQueueInfo>) => void;
  onToggleAlert: (pref: FavouriteAlertPreference) => void;
  onUndo: () => void;
  onOpenShopDetail: (shop: ShopWithQueueInfo, mode: 'live_queue' | 'appointment') => void;
  onBookAgain: (shop: ShopWithQueueInfo) => Promise<void> | void;
  onExploreSalons: () => void;
}

export function FavouritesScreen({
  visible,
  shops,
  favouriteSalonIds,
  favouriteStylists,
  alertsMap,
  distancesMap,
  startingPriceMap,
  serviceNamesMap,
  completedShopIds,
  distanceUnit = 'km',
  userLocation,
  loading,
  error,
  feedback,
  onClose,
  onRefresh,
  onToggleFavouriteSalon,
  onToggleFavouriteStylist,
  onToggleAlert,
  onUndo,
  onOpenShopDetail,
  onBookAgain,
  onExploreSalons
}: FavouritesScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { display } = usePreferences();
  const lang = display.language;
  const mapRef = useRef<ShopsMapHandle | null>(null);

  const [activeTab, setActiveTab] = useState<FavouritesTabKey>('salons');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<FavouriteFiltersState>(DEFAULT_FAVOURITE_FILTERS);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [selectedStylist, setSelectedStylist] =
    useState<FavouriteStylistItem<ShopWithQueueInfo> | null>(null);
  const [selectedMapShopId, setSelectedMapShopId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [bookAgainBusyId, setBookAgainBusyId] = useState<string | null>(null);

  const savedSalons = useMemo(() => {
    const idSet = new Set(favouriteSalonIds);
    return shops.filter(s => idSet.has(s.id));
  }, [favouriteSalonIds, shops]);

  const filteredSalons = useMemo(
    () =>
      filterAndSortFavouriteSalons(savedSalons, {
        query: searchQuery,
        filters,
        savedOrderIds: favouriteSalonIds,
        distancesMap,
        startingPriceMap,
        serviceNamesMap
      }),
    [
      savedSalons,
      searchQuery,
      filters,
      favouriteSalonIds,
      distancesMap,
      startingPriceMap,
      serviceNamesMap
    ]
  );

  const filteredStylists = useMemo(
    () =>
      filterAndSortFavouriteStylists(favouriteStylists, {
        query: searchQuery,
        filters
      }),
    [favouriteStylists, searchQuery, filters]
  );

  const mapEligibleSalons = useMemo(() => filterValidMapSalons(filteredSalons), [filteredSalons]);
  const activeFilterCount = countActiveFavouriteFilters(filters);

  const handleRefreshPress = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const openDirections = (shop: ShopWithQueueInfo) => {
    if (typeof shop.latitude !== 'number' || typeof shop.longitude !== 'number') return;
    const url = Platform.select({
      ios: `maps:0,0?q=${encodeURIComponent(shop.name)}@${shop.latitude},${shop.longitude}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${shop.latitude},${shop.longitude}`
    });
    if (url) void Linking.openURL(url);
  };

  const handleBookAgainPress = async (shop: ShopWithQueueInfo) => {
    setBookAgainBusyId(shop.id);
    try {
      await onBookAgain(shop);
    } finally {
      setBookAgainBusyId(null);
    }
  };

  const renderSalonCard = ({ item: shop }: { item: ShopWithQueueInfo }) => {
    const qd = getFavouriteSalonQueueDisplay(shop);
    const distKm = distancesMap[shop.id];
    const distLabel =
      typeof distKm === 'number'
        ? distanceUnit === 'mi'
          ? `${(distKm * 0.621371).toFixed(1)} mi`
          : `${distKm.toFixed(1)} km`
        : null;
    const startingPaise = startingPriceMap[shop.id];
    const canBookAgain = completedShopIds.has(shop.id) && !qd.isSuspended;
    const salonAlert = alertsMap[`salon:${shop.id}`];
    const shopExtras = shop as ShopWithQueueInfo & {
      rating_avg?: number | null;
      rating_count?: number | null;
    };
    const hasCover = Boolean(getApprovedSalonCoverUrl(shop));

    return (
      <View
        style={[
          styles.card,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
        ]}
      >
        <SalonCoverPhoto
          name={shop.name}
          logoUrl={shop.logo_url}
          logoPath={shop.logo_path}
          logoStatus={shop.logo_status}
          coverUrl={shop.cover_photo_url}
          coverPath={shop.cover_photo_path}
          coverStatus={shop.cover_photo_status}
          height={hasCover ? 168 : 136}
          logoSize={48}
        >
          <View style={styles.coverTopRight}>
            <TouchableOpacity
              onPress={() =>
                onToggleAlert({
                  target_type: 'salon',
                  target_id: shop.id,
                  is_enabled: !salonAlert?.is_enabled,
                  alert_on_open: !salonAlert?.is_enabled,
                  alert_on_queue_reopen: !salonAlert?.is_enabled,
                  alert_on_short_wait: false,
                  alert_on_stylist_available: false,
                  alert_on_slot_available: false
                })
              }
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Toggle salon availability alerts"
              style={[
                styles.bellBtn,
                {
                  backgroundColor: salonAlert?.is_enabled ? '#3B2115' : theme.colors.surface,
                  borderColor: salonAlert?.is_enabled ? '#C9A968' : theme.colors.borderSubtle
                }
              ]}
            >
              <Ionicons
                name={salonAlert?.is_enabled ? 'notifications' : 'notifications-outline'}
                size={17}
                color={salonAlert?.is_enabled ? '#C9A968' : theme.colors.textSecondary}
              />
            </TouchableOpacity>
            <FavouriteHeartButton isFavourite onPress={() => onToggleFavouriteSalon(shop.id)} />
          </View>
        </SalonCoverPhoto>

        <View style={[styles.cardBody, hasCover && { paddingTop: 28 }]}>
          <View style={styles.cardTitleRow}>
            <AppText
              variant="subheading"
              weight="800"
              color="primary"
              numberOfLines={1}
              style={{ flex: 1 }}
            >
              {shop.name}
            </AppText>
            {typeof startingPaise === 'number' && startingPaise > 0 ? (
              <AppText variant="caption" weight="800" style={{ color: theme.colors.ink }}>
                From {formatCurrencyINR(startingPaise, 2)}
              </AppText>
            ) : null}
          </View>

          {(() => {
            const hasRating =
              typeof shopExtras.rating_avg === 'number' && shopExtras.rating_avg > 0;
            const ratingText = hasRating
              ? `${shopExtras.rating_avg!.toFixed(1)}${shopExtras.rating_count ? ` (${shopExtras.rating_count})` : ''}`
              : null;
            const metaText =
              [
                ratingText,
                shop.salon_type ? getSalonTypeBadge(shop.salon_type, lang).label : null,
                distLabel
              ]
                .filter(Boolean)
                .join(' · ') || 'Trimmly Salon';
            return (
              <View style={styles.metaRow}>
                {hasRating ? <Ionicons name="star" size={12} color={theme.colors.accent} /> : null}
                <AppText
                  variant="caption"
                  color="secondary"
                  numberOfLines={1}
                  style={styles.metaText}
                >
                  {metaText}
                </AppText>
              </View>
            );
          })()}

          {shop.address ? (
            <AppText variant="caption" color="muted" numberOfLines={1}>
              {shop.address}
            </AppText>
          ) : null}

          <View style={styles.statusGroup}>
            <AppText
              variant="caption"
              weight="700"
              style={{
                color: qd.isSuspended
                  ? theme.colors.status.danger.text
                  : qd.isOpen
                    ? '#16A34A'
                    : theme.colors.textSecondary
              }}
            >
              {qd.statusHeadline}
            </AppText>
            <AppText variant="caption" color="secondary">
              {qd.queueSummary}
            </AppText>
          </View>

          <View style={styles.cardActions}>
            {canBookAgain ? (
              <Button
                label={translate('favourites.book_again', lang)}
                variant="outline"
                size="sm"
                loading={bookAgainBusyId === shop.id}
                onPress={() => void handleBookAgainPress(shop)}
                style={{ flex: 1 }}
              />
            ) : null}
            <Button
              label={`${translate('favourites.view_salon', lang)} →`}
              variant="primary"
              size="sm"
              onPress={() => onOpenShopDetail(shop, 'live_queue')}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    );
  };

  const renderStylistCard = ({ item }: { item: FavouriteStylistItem<ShopWithQueueInfo> }) => {
    const { barber, shop, estimatedWaitMinutes } = item;
    const displayName = barber.display_name || barber.name;
    const avail = getStylistAvailabilityInfo(barber, shop);

    return (
      <View
        style={[
          styles.stylistCard,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
        ]}
      >
        <View style={styles.stylistTopRow}>
          <ProfessionalAvatar stylist={barber} size="md" />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="subheading" weight="800" color="primary" numberOfLines={1}>
              {displayName}
            </AppText>
            {barber.specialization ? (
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {barber.specialization}
              </AppText>
            ) : null}
            <AppText variant="caption" color="muted" numberOfLines={1}>
              {shop ? shop.name : 'Salon unavailable'}
            </AppText>
          </View>
          <FavouriteHeartButton isFavourite onPress={() => onToggleFavouriteStylist(item)} />
        </View>

        <View style={styles.stylistBottomRow}>
          <View style={styles.availBadge}>
            <View style={[styles.availDot, { backgroundColor: avail.color }]} />
            <AppText variant="caption" weight="700" style={{ color: avail.color }}>
              {avail.label}
            </AppText>
            {estimatedWaitMinutes !== null && avail.state === 'available' ? (
              <AppText variant="caption" color="secondary">
                · Est. {estimatedWaitMinutes} min
              </AppText>
            ) : null}
          </View>

          <Button
            label={translate('favourites.view_stylist', lang)}
            variant="primary"
            size="sm"
            onPress={() => setSelectedStylist(item)}
          />
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {/* Header */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: theme.colors.background,
              borderBottomColor: theme.colors.borderSubtle
            }
          ]}
        >
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Back to Profile"
            style={styles.headerBtn}
          >
            <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
          </TouchableOpacity>
          <AppText variant="subheading" weight="800" color="primary" style={{ flex: 1 }}>
            {translate('favourites.title', lang)}
          </AppText>
          <TouchableOpacity
            onPress={() => setViewMode(prev => (prev === 'list' ? 'map' : 'list'))}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={viewMode === 'list' ? 'Open Map View' : 'Open List View'}
            style={[
              styles.headerBtn,
              {
                backgroundColor:
                  viewMode === 'map'
                    ? theme.colors.activeTabBackground
                    : theme.colors.elevatedSurface,
                borderWidth: 1,
                borderColor:
                  viewMode === 'map' ? theme.colors.activeTabBackground : theme.colors.border
              }
            ]}
          >
            <Ionicons
              name={viewMode === 'list' ? 'map-outline' : 'list-outline'}
              size={20}
              color={viewMode === 'map' ? theme.colors.activeTabText : theme.colors.text}
            />
          </TouchableOpacity>
        </View>

        {/* Compact Tabs & Search */}
        <View style={styles.controlsWrap}>
          <View
            style={[
              styles.tabsRow,
              { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border }
            ]}
          >
            <TouchableOpacity
              onPress={() => {
                setActiveTab('salons');
              }}
              style={[
                styles.tabBtn,
                activeTab === 'salons' && {
                  backgroundColor: theme.colors.activeTabBackground
                }
              ]}
            >
              <AppText
                variant="caption"
                weight="800"
                style={{
                  color:
                    activeTab === 'salons' ? theme.colors.activeTabText : theme.colors.textSecondary
                }}
              >
                Salons ({savedSalons.length})
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setActiveTab('stylists');
                if (viewMode === 'map') setViewMode('list');
              }}
              style={[
                styles.tabBtn,
                activeTab === 'stylists' && {
                  backgroundColor: theme.colors.activeTabBackground
                }
              ]}
            >
              <AppText
                variant="caption"
                weight="800"
                style={{
                  color:
                    activeTab === 'stylists'
                      ? theme.colors.activeTabText
                      : theme.colors.textSecondary
                }}
              >
                Stylists ({favouriteStylists.length})
              </AppText>
            </TouchableOpacity>
          </View>

          <View style={styles.searchRow}>
            <SearchBar
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={translate('favourites.search_placeholder', lang)}
              style={{ flex: 1 }}
            />
            <TouchableOpacity
              onPress={() => setFilterSheetVisible(true)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Filter favourites"
              style={[
                styles.filterBtn,
                {
                  backgroundColor:
                    activeFilterCount > 0
                      ? theme.colors.activeTabBackground
                      : theme.colors.elevatedSurface,
                  borderColor:
                    activeFilterCount > 0 ? theme.colors.activeTabBackground : theme.colors.border
                }
              ]}
            >
              <Ionicons
                name="options-outline"
                size={20}
                color={activeFilterCount > 0 ? theme.colors.activeTabText : theme.colors.text}
              />
            </TouchableOpacity>
          </View>
        </View>

        {error ? (
          <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
            <ErrorBanner message={error} onRetry={() => void onRefresh()} />
          </View>
        ) : null}

        {viewMode === 'map' && activeTab === 'salons' ? (
          <View style={{ flex: 1 }}>
            <ShopsMap
              mapRef={mapRef}
              shops={mapEligibleSalons}
              selectedShopId={selectedMapShopId}
              userLocation={userLocation}
              distancesMap={distancesMap}
              distanceUnit={distanceUnit}
              hasActiveTicket={false}
              activeTicketShopId={null}
              topPadding={12}
              bottomInset={insets.bottom}
              onMapReady={() => undefined}
              onUserPan={() => undefined}
              onSelectShop={shopId => setSelectedMapShopId(shopId)}
              onPressCard={shop => onOpenShopDetail(shop, 'live_queue')}
              onPressDirections={openDirections}
              onPressJoinQueue={shop => onOpenShopDetail(shop, 'live_queue')}
              onSwitchToList={() => setViewMode('list')}
            />
          </View>
        ) : loading && savedSalons.length === 0 && favouriteStylists.length === 0 ? (
          <View style={{ padding: 16, gap: 12 }}>
            <LoadingSkeleton height={180} />
            <LoadingSkeleton height={180} />
          </View>
        ) : activeTab === 'salons' ? (
          <FlatList
            data={filteredSalons}
            keyExtractor={item => item.id}
            renderItem={renderSalonCard}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 16) + 64 }
            ]}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefreshPress()} />
            }
            ListEmptyComponent={
              savedSalons.length === 0 ? (
                <EmptyState
                  icon="heart-outline"
                  title={translate('favourites.empty_salons_title', lang)}
                  subtitle={translate('favourites.empty_salons_desc', lang)}
                  actionLabel={translate('favourites.explore_salons', lang)}
                  onAction={() => {
                    onClose();
                    onExploreSalons();
                  }}
                />
              ) : (
                <EmptyState
                  icon="search-outline"
                  title={translate('favourites.empty_filtered', lang)}
                  actionLabel={translate('favourites.clear_filters', lang)}
                  onAction={() => {
                    setSearchQuery('');
                    setFilters(DEFAULT_FAVOURITE_FILTERS);
                  }}
                />
              )
            }
          />
        ) : (
          <FlatList
            data={filteredStylists}
            keyExtractor={item => item.barber.id}
            renderItem={renderStylistCard}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 16) + 64 }
            ]}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefreshPress()} />
            }
            ListEmptyComponent={
              favouriteStylists.length === 0 ? (
                <EmptyState
                  icon="person-outline"
                  title={translate('favourites.empty_stylists_title', lang)}
                  subtitle={translate('favourites.empty_stylists_desc', lang)}
                  actionLabel={translate('favourites.explore_stylists', lang)}
                  onAction={() => {
                    onClose();
                    onExploreSalons();
                  }}
                />
              ) : (
                <EmptyState
                  icon="search-outline"
                  title={translate('favourites.empty_filtered', lang)}
                  actionLabel={translate('favourites.clear_filters', lang)}
                  onAction={() => {
                    setSearchQuery('');
                    setFilters(DEFAULT_FAVOURITE_FILTERS);
                  }}
                />
              )
            }
          />
        )}

        {/* Undo / Feedback Toast */}
        {feedback ? (
          <View
            style={[
              styles.toastBar,
              {
                bottom: Math.max(insets.bottom, 16) + 12,
                backgroundColor: feedback.kind === 'error' ? '#991B1B' : '#3B2115'
              }
            ]}
          >
            <AppText variant="caption" weight="700" style={{ color: '#FFFFFF', flex: 1 }}>
              {feedback.message}
            </AppText>
            {feedback.canUndo ? (
              <TouchableOpacity onPress={onUndo} hitSlop={8}>
                <AppText variant="caption" weight="800" style={{ color: '#C9A968' }}>
                  {translate('favourites.undo', lang)}
                </AppText>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <FavouritesFilterSheet
          visible={filterSheetVisible}
          filters={filters}
          onClose={() => setFilterSheetVisible(false)}
          onApply={setFilters}
        />

        <StylistDetailSheet
          item={selectedStylist}
          isFavourite={
            selectedStylist
              ? favouriteStylists.some(s => s.barber.id === selectedStylist.barber.id)
              : false
          }
          alertPref={
            selectedStylist ? alertsMap[`stylist:${selectedStylist.barber.id}`] : undefined
          }
          onClose={() => setSelectedStylist(null)}
          onToggleFavourite={() => {
            if (selectedStylist) onToggleFavouriteStylist(selectedStylist);
          }}
          onToggleAlert={onToggleAlert}
          onOpenSalon={(shop, mode) => {
            onClose();
            onOpenShopDetail(shop, mode);
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center'
  },
  controlsWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10
  },
  tabsRow: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10
  },
  tabBtnActive: {
    backgroundColor: '#3B2115'
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 12
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden'
  },
  coverWrap: {
    height: 148,
    backgroundColor: '#3B2115',
    position: 'relative'
  },
  coverImage: {
    width: '100%',
    height: '100%'
  },
  coverPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3B2115'
  },
  placeholderLogo: {
    width: 58,
    height: 58,
    opacity: 0.9
  },
  coverTopRight: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    gap: 8
  },
  bellBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cardBody: {
    padding: 14,
    gap: 6
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  metaText: {
    flex: 1,
    minWidth: 0
  },
  statusGroup: {
    gap: 2,
    marginTop: 2
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6
  },
  stylistCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12
  },
  stylistTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  stylistAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1.5,
    borderColor: '#C9A968'
  },
  stylistBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  availBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1
  },
  availDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  toastBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  }
});
