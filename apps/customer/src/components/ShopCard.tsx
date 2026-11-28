import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatEstimatedWaitDisplay } from '@quickcut/shared';
import { theme } from '../theme';
import {
  ShopWithQueueInfo,
  formatDistanceAndEta,
  formatTime12h,
  hasValidCoordinates,
  isShopWithinHours
} from '../utils/geo';

interface ShopCardProps {
  shop: ShopWithQueueInfo;
  distanceKm: number | null;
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
  isSelected = false,
  cardWidth,
  showMissingCoordsTag = false,
  onPressCard,
  onPressDirections,
  onPressJoinQueue
}: ShopCardProps) {
  const withinHours = isShopWithinHours(shop);
  const filledSegments = Math.min(Math.max(0, shop.queueLength), QUEUE_SEGMENTS);
  const missingCoords = !hasValidCoordinates(shop);

  const statusTone = shop.is_queue_paused
    ? 'paused'
    : withinHours
    ? 'open'
    : 'closed';

  const statusText =
    statusTone === 'paused'
      ? 'Queue paused'
      : statusTone === 'open'
      ? `Open till ${formatTime12h(shop.closing_time)}`
      : `Closed · opens ${formatTime12h(shop.opening_time)}`;

  const statusDotColor =
    statusTone === 'paused'
      ? theme.warning
      : statusTone === 'open'
      ? theme.success
      : theme.textMuted;

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={() => onPressCard?.(shop)}
      disabled={!onPressCard}
      style={[
        styles.card,
        cardWidth !== undefined && { width: cardWidth },
        isSelected && styles.cardSelected
      ]}
    >
      {/* Header: Shop Name + Distance/ETA */}
      <View style={styles.headerRow}>
        <Text style={styles.shopName} numberOfLines={1}>
          {shop.name}
        </Text>

        {distanceKm !== null ? (
          <Text style={styles.distanceText} numberOfLines={1}>
            {formatDistanceAndEta(distanceKm)}
          </Text>
        ) : showMissingCoordsTag && missingCoords ? (
          <View style={styles.noLocationTag}>
            <Text style={styles.noLocationTagText}>Location not set</Text>
          </View>
        ) : null}
      </View>

      {/* Address (1 line, muted) */}
      <Text style={styles.addressText} numberOfLines={1}>
        {shop.address}
      </Text>

      {/* Status Row */}
      <View style={styles.statusRow}>
        <View style={[styles.statusDot, { backgroundColor: statusDotColor }]} />
        <Text
          style={[
            styles.statusText,
            statusTone === 'paused' && styles.statusTextPaused,
            statusTone === 'open' && styles.statusTextOpen
          ]}
          numberOfLines={1}
        >
          {statusText}
        </Text>
      </View>

      {/* 8-segment Queue Bar + Counts */}
      <View style={styles.queueSection}>
        <View style={styles.segmentRow}>
          {Array.from({ length: QUEUE_SEGMENTS }).map((_, idx) => {
            const filled = idx < filledSegments;
            return (
              <View
                key={idx}
                style={[styles.segment, filled && styles.segmentFilled]}
              />
            );
          })}
        </View>

        <View style={styles.queueMetaRow}>
          <Text style={styles.queueCountText}>
            {shop.queueLength} in line
          </Text>
          <Text style={styles.estimatedWaitText} numberOfLines={1}>
            {formatEstimatedWaitDisplay(shop.estimatedWaitMinutes)}
          </Text>
        </View>
      </View>

      {/* Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.directionsBtn}
          activeOpacity={0.8}
          onPress={() => onPressDirections(shop)}
        >
          <Ionicons name="navigate-outline" size={15} color={theme.textPrimary} />
          <Text style={styles.directionsText}>Directions</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.joinBtn,
            shop.is_queue_paused && styles.joinBtnPaused
          ]}
          activeOpacity={0.85}
          onPress={() => onPressJoinQueue(shop)}
        >
          <Text
            style={[
              styles.joinText,
              shop.is_queue_paused && styles.joinTextPaused
            ]}
          >
            Join Queue
          </Text>
          <Ionicons
            name="arrow-forward"
            size={15}
            color={shop.is_queue_paused ? theme.textPrimary : theme.accentText}
          />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.surface,
    borderRadius: theme.radii.xl,
    padding: 14,
    borderWidth: 1.5,
    borderColor: theme.border,
    ...theme.shadow.lg
  },
  cardSelected: {
    borderColor: theme.accent
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  shopName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: theme.textPrimary
  },
  distanceText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.accent
  },
  noLocationTag: {
    backgroundColor: theme.surface2,
    borderRadius: theme.radii.sm,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: theme.border
  },
  noLocationTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: theme.textMuted
  },
  addressText: {
    fontSize: 12,
    color: theme.textMuted,
    marginTop: 2
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 6
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.textMuted
  },
  statusTextOpen: {
    color: theme.success
  },
  statusTextPaused: {
    color: theme.warning
  },
  queueSection: {
    marginTop: 10,
    backgroundColor: theme.surface2,
    borderRadius: theme.radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: theme.borderSubtle
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 4
  },
  segment: {
    flex: 1,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: theme.border
  },
  segmentFilled: {
    backgroundColor: theme.accent
  },
  queueMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    gap: 8
  },
  queueCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.textPrimary
  },
  estimatedWaitText: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.textSecondary,
    flexShrink: 1,
    textAlign: 'right'
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10
  },
  directionsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: theme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 5
  },
  directionsText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textPrimary
  },
  joinBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.accent,
    borderRadius: theme.radii.md,
    paddingVertical: 9,
    paddingHorizontal: 12,
    gap: 5
  },
  joinBtnPaused: {
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.borderStrong
  },
  joinText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.accentText
  },
  joinTextPaused: {
    color: theme.textPrimary
  }
});
