import React from 'react';
import { StyleSheet, View } from 'react-native';
import { evaluateShopBookingAvailability, formatEstimatedWaitDisplay } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  SalonTypeBadge,
  StatusPill,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import {
  estimateTravelMinutes,
  formatDistanceAndEta,
  formatTime12h,
  hasValidCoordinates,
  ShopWithQueueInfo
} from '../utils/geo';

interface ShopCardProps {
  shop: ShopWithQueueInfo;
  distanceKm: number | null;
  distanceUnit?: 'km' | 'mi';
  isSelected?: boolean;
  cardWidth?: number;
  showMissingCoordsTag?: boolean;
  onPressCard?: (shop: ShopWithQueueInfo) => void;
  onPressDirections: (shop: ShopWithQueueInfo) => void;
  onPressJoinQueue: (shop: ShopWithQueueInfo) => void;
}

const QUEUE_SEGMENTS = 8;

export function ShopCard({
  shop,
  distanceKm,
  distanceUnit = 'km',
  isSelected = false,
  cardWidth,
  showMissingCoordsTag = false,
  onPressCard,
  onPressDirections,
  onPressJoinQueue
}: ShopCardProps) {
  const theme = useTheme();
  const { t } = usePreferences();
  const openEval = evaluateShopBookingAvailability(shop, { queueLength: shop.queueLength });
  const withinHours = openEval.withinHours;
  const filledSegments = openEval.isOpen
    ? Math.min(Math.max(0, shop.queueLength ?? 0), QUEUE_SEGMENTS)
    : 0;
  const missingCoords = !hasValidCoordinates(shop);
  const travelMins = distanceKm !== null ? estimateTravelMinutes(distanceKm) : null;
  const totalExpectedMins =
    openEval.isOpen && travelMins !== null && shop.estimatedWaitMinutes >= 0 && !shop.stale
      ? travelMins + shop.estimatedWaitMinutes
      : null;

  const statusTone =
    openEval.reason === 'emergency_closed' || openEval.reason === 'unapproved'
      ? 'danger'
      : openEval.reason === 'paused' || openEval.reason === 'queue_full'
        ? 'warning'
        : openEval.isOpen
          ? 'success'
          : 'neutral';

  const statusLabel =
    openEval.reason === 'emergency_closed'
      ? 'Closed today'
      : openEval.reason === 'holiday'
        ? 'Holiday · closed today'
        : openEval.reason === 'paused'
          ? `Queue paused · closes ${formatTime12h(shop.closing_time)}`
          : openEval.reason === 'queue_full'
            ? 'Queue full'
            : withinHours
              ? `Open till ${formatTime12h(shop.closing_time)}`
              : `Closed · opens ${formatTime12h(shop.opening_time)}`;

  return (
    <Card
      onPress={onPressCard ? () => onPressCard(shop) : undefined}
      highlighted={isSelected}
      accessibilityLabel={`${shop.name}, ${statusLabel}`}
      style={[
        styles.card,
        isSelected && {
          borderColor: theme.colors.accent,
          borderWidth: 1.5
        },
        cardWidth !== undefined && { width: cardWidth }
      ]}
    >
      {/* Header: Shop Name + Distance/ETA */}
      <View style={styles.headerRow}>
        <AppText variant="subheading" weight="700" numberOfLines={1} style={styles.shopName}>
          {shop.name}
        </AppText>

        {distanceKm !== null ? (
          <AppText variant="caption" color="accent" weight="700" numberOfLines={1}>
            {formatDistanceAndEta(distanceKm, distanceUnit)}
          </AppText>
        ) : showMissingCoordsTag && missingCoords ? (
          <StatusPill label="Location not set" tone="neutral" />
        ) : null}
      </View>

      {/* Address */}
      <AppText variant="caption" color="muted" numberOfLines={1} style={styles.addressText}>
        {shop.address}
      </AppText>

      {/* Status Pill, Salon Type Badge & Operating Hours */}
      <View style={styles.statusRow}>
        <SalonTypeBadge salonType={shop.salon_type} compact />
        <StatusPill label={statusLabel} tone={statusTone} />
        {shop.supports_appointments !== false ? (
          <StatusPill label="Appointments" tone="info" icon="calendar-outline" />
        ) : null}
        {shop.offer_label ? <StatusPill label={shop.offer_label} tone="accent" /> : null}
        <AppText variant="caption" color="muted" numberOfLines={1}>
          {formatTime12h(shop.opening_time)} – {formatTime12h(shop.closing_time)}
        </AppText>
      </View>

      {/* 8-Segment Queue Bar + Wait Metadata */}
      <View style={styles.queueSection}>
        <View style={styles.segmentRow}>
          {Array.from({ length: QUEUE_SEGMENTS }).map((_, idx) => {
            const filled = idx < filledSegments;
            return (
              <View
                key={idx}
                style={[
                  styles.segment,
                  {
                    backgroundColor: filled ? theme.colors.accent : theme.colors.surfaceMuted
                  }
                ]}
              />
            );
          })}
        </View>

        <View style={styles.queueMetaRow}>
          <AppText variant="caption" weight="700">
            {!withinHours || openEval.reason === 'holiday' || openEval.reason === 'emergency_closed'
              ? 'Queue closed'
              : shop.queueLength == null
                ? t('Unknown queue')
                : `${shop.queueLength} in line`}
          </AppText>
          <AppText variant="caption" color="secondary" numberOfLines={1}>
            {!withinHours || openEval.reason === 'holiday' || openEval.reason === 'emergency_closed'
              ? `Opens ${formatTime12h(shop.opening_time)}`
              : shop.queueLength == null
                ? t('Offline')
                : formatEstimatedWaitDisplay(shop.estimatedWaitMinutes)}
          </AppText>
        </View>
      </View>

      {totalExpectedMins !== null ? (
        <AppText variant="micro" color="accent" weight="700">
          Est. total {totalExpectedMins} min ({travelMins}m travel + {shop.estimatedWaitMinutes}m
          wait)
        </AppText>
      ) : null}

      <AppText variant="micro" color="secondary">
        {shop.minPrice != null ? 'From ₹' + shop.minPrice + ' · ' : ''}
        {shop.syncedAt
          ? (shop.stale ? 'Offline · Last synced ' : `${t('Last synced')} `) +
            new Date(shop.syncedAt).toLocaleTimeString()
          : 'Waiting for updates'}
      </AppText>
      {/* Actions */}
      <View style={styles.actionsRow}>
        <Button
          label="Directions"
          variant="outline"
          size="sm"
          icon="navigate-outline"
          onPress={() => onPressDirections(shop)}
          style={styles.directionBtn}
        />
        <Button
          label={openEval.isOpen ? 'Join Queue' : openEval.buttonLabel}
          variant={openEval.isOpen ? 'primary' : 'outline'}
          size="sm"
          iconRight={openEval.isOpen ? 'arrow-forward' : undefined}
          icon={openEval.isOpen ? undefined : 'time-outline'}
          disabled={!openEval.isOpen}
          onPress={() => onPressJoinQueue(shop)}
          style={styles.joinBtn}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 14
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  shopName: {
    flex: 1
  },
  addressText: {
    marginTop: 2
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 8
  },
  queueSection: {
    marginTop: 10
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 4
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: 999
  },
  queueMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12
  },
  directionBtn: {
    minHeight: 44
  },
  joinBtn: {
    flex: 1,
    minHeight: 44
  }
});
