import React, { useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  evaluateShopBookingAvailability,
  getApprovedSalonCoverUrl,
  getApprovedSalonLogoUrl
} from '@quickcut/shared';
import { useResponsiveLayout, AppText, Button, Card, SalonLogo, useTheme } from '@quickcut/ui';
import {
  buildCompactPreviewSummary,
  formatCompactDistance,
  resolveSalonPrimaryAction
} from '../utils/discoveryFilters';
import { SalonCoverPhoto } from './SalonMedia';
import { SalonImage } from './Editorial';
import { FavouriteHeartButton } from '../screens/Favourites/FavouriteHeartButton';
import { hasValidCoordinates, ShopWithQueueInfo } from '../utils/geo';

interface ShopCardProps {
  shop: ShopWithQueueInfo;
  distanceKm: number | null;
  distanceUnit?: 'km' | 'mi';
  isSelected?: boolean;
  showStylists?: boolean;
  isFavourite?: boolean;
  onToggleFavourite?: () => void;
  cardWidth?: number;
  hasActiveTicket?: boolean;
  activeTicketShopId?: string | null;
  preferAppointment?: boolean;
  showMissingCoordsTag?: boolean;
  onPressCard?: (shop: ShopWithQueueInfo) => void;
  onPressDirections: (shop: ShopWithQueueInfo) => void;
  onPressJoinQueue: (shop: ShopWithQueueInfo) => void;
}

export function ShopCard({
  shop,
  distanceKm,
  distanceUnit = 'km',
  isSelected = false,
  showStylists = false,
  isFavourite = false,
  onToggleFavourite,
  cardWidth,
  hasActiveTicket = false,
  activeTicketShopId = null,
  preferAppointment,
  showMissingCoordsTag = false,
  onPressCard,
  onPressDirections,
  onPressJoinQueue
}: ShopCardProps) {
  const theme = useTheme();
  const { stack } = useResponsiveLayout();
  const openEval = evaluateShopBookingAvailability(shop, { queueLength: shop.queueLength });
  const summary = buildCompactPreviewSummary(shop, openEval);
  const primaryAction = resolveSalonPrimaryAction({
    shop,
    openEval,
    hasActiveTicket,
    activeTicketShopId,
    preferAppointment
  });
  const compactDist = formatCompactDistance(distanceKm, distanceUnit);
  const cover = getApprovedSalonCoverUrl(shop);
  const { rating_avg: rating, rating_count: reviews } = shop as ShopWithQueueInfo & {
    rating_avg?: number;
    rating_count?: number;
  };
  const missingCoords = !hasValidCoordinates(shop);

  const onSwipeUpRef = useRef(onPressCard);
  onSwipeUpRef.current = onPressCard;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Boolean(onSwipeUpRef.current) &&
          gesture.dy < -12 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.4,
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dy < -24) {
            onSwipeUpRef.current?.(shop);
          }
        }
      }),
    [shop]
  );

  const dotColor =
    openEval.reason === 'emergency_closed' || openEval.reason === 'unapproved'
      ? theme.colors.status.danger.solid
      : openEval.reason === 'paused' || openEval.reason === 'queue_full'
        ? theme.colors.status.warning.solid
        : openEval.isOpen
          ? theme.colors.status.success.solid
          : theme.colors.textMuted;

  return (
    <View {...(!stack && cardWidth ? panResponder.panHandlers : {})}>
      <Card
        onPress={onPressCard ? () => onPressCard(shop) : undefined}
        highlighted={isSelected}
        accessibilityLabel={`${shop.name}, ${summary.metaLine}`}
        style={[
          styles.card,
          isSelected && {
            borderColor: theme.colors.accent,
            borderWidth: 1.5
          },
          cardWidth !== undefined && { width: cardWidth }
        ]}
      >
        {cardWidth ? (
          <View {...(stack ? panResponder.panHandlers : {})} style={styles.handleRow}>
            <View style={[styles.dragHandle, { backgroundColor: theme.colors.borderStrong }]} />
          </View>
        ) : (
          <SalonCoverPhoto
            name={shop.name}
            logoUrl={shop.logo_url}
            logoPath={shop.logo_path}
            logoStatus={shop.logo_status}
            coverUrl={shop.cover_photo_url}
            coverPath={shop.cover_photo_path}
            coverStatus={shop.cover_photo_status}
            height={cover ? 166 : 120}
            logoSize={44}
            borderRadius={16}
            style={{ marginBottom: cover ? 16 : 4 }}
          >
            {onToggleFavourite ? (
              <FavouriteHeartButton
                isFavourite={isFavourite}
                onPress={onToggleFavourite}
                style={{ position: 'absolute', top: 8, right: 8 }}
              />
            ) : null}
          </SalonCoverPhoto>
        )}
        {/* Row 1: Salon Logo + Name + Distance */}
        <View style={styles.row1}>
          {cardWidth ? (
            cover ? (
              <SalonImage
                uri={cover}
                label={shop.name}
                style={{ width: 68, height: 56, borderRadius: 14 }}
              />
            ) : (
              <SalonLogo name={shop.name} uri={getApprovedSalonLogoUrl(shop)} size={50} />
            )
          ) : null}
          <AppText variant="subheading" weight="700" numberOfLines={2} style={styles.shopName}>
            {shop.name}
          </AppText>

          {compactDist ? (
            <AppText variant="caption" color="accent" weight="700" style={styles.distanceText}>
              {compactDist}
            </AppText>
          ) : showMissingCoordsTag && missingCoords ? (
            <AppText variant="micro" color="muted" style={styles.distanceText}>
              Location not set
            </AppText>
          ) : null}
        </View>

        {rating && rating > 0 && rating <= 5 ? (
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={12} color={theme.colors.accent} />
            <AppText variant="caption" weight="600">
              {rating.toFixed(1)}
              {reviews ? ` (${reviews})` : ''}
            </AppText>
          </View>
        ) : null}
        {showStylists && shop.barberNames?.length ? (
          <AppText variant="caption">{shop.barberNames.join(' · ')}</AppText>
        ) : null}
        {/* Row 2: Salon Type + Open/Closed Status */}
        <View style={styles.row2}>
          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
          <AppText variant="caption" color="secondary" style={styles.metaText}>
            {summary.metaLine}
          </AppText>
          {shop.stale ? (
            <View
              style={[
                styles.offlineBadge,
                {
                  backgroundColor: theme.colors.status.warning.bg,
                  borderColor: theme.colors.status.warning.border
                }
              ]}
            >
              <AppText variant="micro" color="warning" weight="700">
                Offline
              </AppText>
            </View>
          ) : null}
        </View>

        {/* Row 3: 3 Compact Info Columns (Waiting | Est. Wait | Starting Price) */}
        <View
          style={[
            styles.metricsRow,
            stack && { flexWrap: 'wrap', rowGap: 4 },
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderRadius: theme.radius.sm
            }
          ]}
        >
          <View style={[styles.metricCol, stack && { flexBasis: 96, flexGrow: 1 }]}>
            <AppText
              variant="caption"
              weight="700"
              color={summary.isQueueUnavailable ? 'warning' : 'primary'}
            >
              {summary.waitingText}
            </AppText>
          </View>
          <View
            style={[
              styles.metricDivider,
              stack && { display: 'none' },
              { backgroundColor: theme.colors.border }
            ]}
          />
          <View style={[styles.metricCol, stack && { flexBasis: 96, flexGrow: 1 }]}>
            <AppText
              variant="caption"
              weight="600"
              color={summary.isQueueUnavailable ? 'warning' : 'secondary'}
            >
              {summary.waitTimeText}
            </AppText>
          </View>
          <View
            style={[
              styles.metricDivider,
              stack && { display: 'none' },
              { backgroundColor: theme.colors.border }
            ]}
          />
          <View style={[styles.metricCol, stack && { flexBasis: 96, flexGrow: 1 }]}>
            <AppText variant="caption" weight="700" color="primary">
              {summary.priceText}
            </AppText>
          </View>
        </View>

        {/* Row 4: Small Directions Icon Button + Large Primary CTA Button */}
        <View style={styles.actionsRow}>
          <TouchableOpacity
            onPress={() => onPressDirections(shop)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Get directions to ${shop.name}`}
            style={[
              styles.directionsIconBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <Ionicons name="navigate-outline" size={19} color={theme.colors.ink} />
          </TouchableOpacity>

          <Button
            label={primaryAction.label}
            variant={primaryAction.disabled ? 'outline' : 'primary'}
            size="sm"
            iconRight={primaryAction.kind === 'join_queue' ? 'arrow-forward' : undefined}
            icon={primaryAction.kind === 'join_queue' ? undefined : primaryAction.icon}
            disabled={primaryAction.disabled}
            onPress={() => onPressJoinQueue(shop)}
            style={styles.primaryCtaBtn}
          />
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 6
  },
  handleRow: {
    alignItems: 'center',
    paddingBottom: 1
  },
  dragHandle: {
    width: 32,
    height: 3,
    borderRadius: 2
  },
  row1: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  shopName: { flexGrow: 1, flexShrink: 1, flexBasis: 106, minWidth: 0 },
  distanceText: { flexShrink: 0 },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  row2: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },
  metaText: {
    flex: 1
  },
  offlineBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginTop: 1
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2
  },
  metricDivider: {
    width: 1,
    height: 14
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2
  },
  directionsIconBtn: {
    width: 48,
    height: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  primaryCtaBtn: {
    flex: 1,
    minHeight: 44
  }
});
