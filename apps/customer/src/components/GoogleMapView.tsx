import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Linking,
  Platform
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Shop,
  formatEstimatedWaitDisplay,
  COLORS,
  TYPOGRAPHY,
  SPACING,
  RADIUS,
  SHADOWS
} from '@quickcut/shared';

export interface ShopWithQueueInfo extends Shop {
  queueLength: number;
  estimatedWaitMinutes: number;
}

interface GoogleMapViewProps {
  shops: ShopWithQueueInfo[];
  onSelectShop: (shop: ShopWithQueueInfo) => void;
}

export function GoogleMapView({ shops, onSelectShop }: GoogleMapViewProps) {
  const [selectedShopId, setSelectedShopId] = useState<string | null>(
    shops[0]?.id || null
  );

  const activeShop = shops.find((s) => s.id === selectedShopId) || shops[0];

  const handleOpenExternalMaps = (shop: ShopWithQueueInfo) => {
    const lat = shop.latitude || 12.9716;
    const lng = shop.longitude || 77.5946;
    const label = encodeURIComponent(shop.name);
    const url = Platform.select({
      ios: `maps:0,0?q=${label}@${lat},${lng}`,
      android: `geo:0,0?q=${lat},${lng}(${label})`
    }) || `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
    });
  };

  return (
    <View style={styles.container}>
      {/* Visual Shop Finder Map Canvas */}
      <View style={styles.mapCanvas}>
        {/* Map Grid / Street Graphic */}
        <View style={styles.mapGridBackground}>
          {/* Street lines */}
          <View style={styles.avenueH1} />
          <View style={styles.avenueH2} />
          <View style={styles.streetV1} />
          <View style={styles.streetV2} />
          <View style={styles.streetDiagonal} />

          {/* District landmark / park block */}
          <View style={styles.parkBlock} />
        </View>

        {/* Map Header Status Indicator */}
        <View style={styles.mapHeaderBadge}>
          <Ionicons name="navigate-circle-outline" size={14} color={COLORS.brand.gold} />
          <Text style={styles.mapHeaderBadgeText}>Shop Finder • Active Queues</Text>
        </View>

        {/* Shop Markers on the Map */}
        {shops.map((shop, index) => {
          const isSelected = shop.id === selectedShopId;
          const leftOffset = 18 + ((index * 38) % 64);
          const topOffset = 22 + ((index * 32) % 48);

          return (
            <TouchableOpacity
              key={shop.id}
              activeOpacity={0.8}
              style={[
                styles.markerWrapper,
                { left: `${leftOffset}%`, top: `${topOffset}%` },
                isSelected && styles.markerWrapperSelected
              ]}
              onPress={() => setSelectedShopId(shop.id)}
            >
              {/* Marker Pin */}
              <View style={[styles.markerPin, isSelected && styles.markerPinSelected]}>
                <View style={[styles.markerInnerDot, isSelected && styles.markerInnerDotSelected]} />
              </View>

              {/* Marker Label */}
              <View style={[styles.markerLabelPill, isSelected && styles.markerLabelPillSelected]}>
                <Text
                  style={[styles.markerLabelText, isSelected && styles.markerLabelTextSelected]}
                  numberOfLines={1}
                >
                  {shop.name}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Selected Shop Callout Card */}
      {activeShop && (
        <View style={styles.shopDetailCard}>
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLeft}>
              <Text style={styles.shopName} numberOfLines={1}>{activeShop.name}</Text>
              <View style={styles.addressRow}>
                <Ionicons name="location-outline" size={13} color={COLORS.dark.text.muted} />
                <Text style={styles.shopAddress} numberOfLines={1}>
                  {activeShop.address}
                </Text>
              </View>
            </View>

            <View style={styles.waitBadge}>
              <Text style={styles.waitBadgeLabel}>Est. Wait</Text>
              <Text style={styles.waitBadgeValue}>
                {formatEstimatedWaitDisplay(activeShop.estimatedWaitMinutes)}
              </Text>
              <View style={styles.queueCountRow}>
                <Ionicons name="people-outline" size={11} color={COLORS.dark.text.secondary} />
                <Text style={styles.waitBadgeCount}>
                  {activeShop.queueLength} in queue
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.cardActions}>
            <TouchableOpacity
              style={styles.directionsBtn}
              activeOpacity={0.8}
              onPress={() => handleOpenExternalMaps(activeShop)}
            >
              <Ionicons name="navigate-outline" size={15} color={COLORS.brand.gold} />
              <Text style={styles.directionsBtnText}>Directions</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.joinQueueBtn}
              activeOpacity={0.8}
              onPress={() => onSelectShop(activeShop)}
            >
              <Text style={styles.joinQueueText}>View Details & Join</Text>
              <Ionicons name="arrow-forward" size={15} color={COLORS.brand.espresso} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Shop Carousel */}
      <View style={styles.carouselSection}>
        <View style={styles.carouselHeaderRow}>
          <Text style={styles.carouselTitle}>Nearby Barbershops</Text>
          <Text style={styles.carouselCount}>{shops.length} available</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.carouselList}
        >
          {shops.map((shop) => {
            const isSelected = shop.id === selectedShopId;
            return (
              <TouchableOpacity
                key={shop.id}
                style={[
                  styles.carouselItem,
                  isSelected && styles.carouselItemSelected
                ]}
                activeOpacity={0.85}
                onPress={() => {
                  setSelectedShopId(shop.id);
                }}
              >
                <View style={styles.carouselTopRow}>
                  <Text
                    style={[styles.carouselItemName, isSelected && styles.carouselItemNameSelected]}
                    numberOfLines={1}
                  >
                    {shop.name}
                  </Text>
                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={14} color={COLORS.brand.gold} />
                  )}
                </View>
                <View style={styles.carouselStatsRow}>
                  <View style={styles.carouselStat}>
                    <Ionicons name="time-outline" size={12} color={COLORS.brand.gold} />
                    <Text style={styles.carouselItemWait}>
                      {formatEstimatedWaitDisplay(shop.estimatedWaitMinutes)}
                    </Text>
                  </View>
                  <View style={styles.carouselStat}>
                    <Ionicons name="people-outline" size={12} color={COLORS.dark.text.muted} />
                    <Text style={styles.carouselItemQueue}>
                      {shop.queueLength} in line
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: SPACING.lg
  },
  mapCanvas: {
    height: 240,
    backgroundColor: COLORS.dark.bg.primary,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: COLORS.dark.border.default
  },
  mapGridBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0
  },
  avenueH1: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '32%',
    height: 1.5,
    backgroundColor: COLORS.dark.border.subtle
  },
  avenueH2: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '68%',
    height: 1.5,
    backgroundColor: COLORS.dark.border.subtle
  },
  streetV1: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '30%',
    width: 1.5,
    backgroundColor: COLORS.dark.border.subtle
  },
  streetV2: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '70%',
    width: 1.5,
    backgroundColor: COLORS.dark.border.subtle
  },
  streetDiagonal: {
    position: 'absolute',
    width: '120%',
    height: 1,
    backgroundColor: COLORS.dark.border.subtle,
    transform: [{ rotate: '25deg' }],
    top: '45%',
    left: '-10%'
  },
  parkBlock: {
    position: 'absolute',
    width: 80,
    height: 50,
    backgroundColor: '#17221A',
    borderRadius: RADIUS.sm,
    top: '40%',
    left: '38%',
    opacity: 0.6
  },
  mapHeaderBadge: {
    position: 'absolute',
    top: SPACING.md,
    left: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dark.bg.secondary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.dark.border.strong,
    zIndex: 10
  },
  mapHeaderBadgeText: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    fontWeight: '600',
    color: COLORS.brand.gold,
    marginLeft: SPACING.xs,
    letterSpacing: 0.4
  },
  markerWrapper: {
    position: 'absolute',
    alignItems: 'center',
    transform: [{ translateX: -16 }, { translateY: -16 }],
    zIndex: 5
  },
  markerWrapperSelected: {
    zIndex: 20
  },
  markerPin: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.dark.bg.secondary,
    borderWidth: 2,
    borderColor: COLORS.dark.border.strong,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm
  },
  markerPinSelected: {
    borderColor: COLORS.brand.gold,
    backgroundColor: COLORS.brand.espresso,
    transform: [{ scale: 1.2 }],
    ...SHADOWS.md
  },
  markerInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.dark.text.muted
  },
  markerInnerDotSelected: {
    backgroundColor: COLORS.brand.gold
  },
  markerLabelPill: {
    backgroundColor: COLORS.dark.bg.secondary,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    marginTop: 3,
    borderWidth: 1,
    borderColor: COLORS.dark.border.subtle,
    maxWidth: 90
  },
  markerLabelPillSelected: {
    backgroundColor: COLORS.dark.bg.elevated,
    borderColor: COLORS.brand.gold
  },
  markerLabelText: {
    fontSize: 9,
    fontWeight: '600',
    color: COLORS.dark.text.secondary
  },
  markerLabelTextSelected: {
    color: COLORS.brand.gold
  },
  shopDetailCard: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    ...SHADOWS.md
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  cardHeaderLeft: {
    flex: 1,
    marginRight: SPACING.md
  },
  shopName: {
    fontSize: TYPOGRAPHY.heading.fontSize,
    fontWeight: '700',
    color: COLORS.dark.text.primary,
    marginBottom: SPACING.xs
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  shopAddress: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted,
    marginLeft: 3,
    flex: 1
  },
  waitBadge: {
    backgroundColor: COLORS.dark.bg.tertiary,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    alignItems: 'flex-end',
    borderWidth: 1,
    borderColor: COLORS.dark.border.subtle
  },
  waitBadgeLabel: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    textTransform: 'uppercase',
    fontWeight: '600'
  },
  waitBadgeValue: {
    fontSize: TYPOGRAPHY.subheading.fontSize,
    fontWeight: '700',
    color: COLORS.brand.gold,
    marginVertical: 1
  },
  queueCountRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  waitBadgeCount: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.secondary,
    marginLeft: 3
  },
  cardActions: {
    flexDirection: 'row',
    marginTop: SPACING.lg,
    gap: SPACING.sm
  },
  directionsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.brand.gold,
    backgroundColor: 'transparent'
  },
  directionsBtnText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '600',
    color: COLORS.brand.gold,
    marginLeft: SPACING.xs
  },
  joinQueueBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.brand.gold,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md
  },
  joinQueueText: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '700',
    color: COLORS.brand.espresso,
    marginRight: SPACING.xs
  },
  carouselSection: {
    marginTop: SPACING.lg
  },
  carouselHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm
  },
  carouselTitle: {
    fontSize: TYPOGRAPHY.subheading.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.primary
  },
  carouselCount: {
    fontSize: TYPOGRAPHY.caption.fontSize,
    color: COLORS.dark.text.muted
  },
  carouselList: {
    gap: SPACING.sm,
    paddingVertical: SPACING.xs
  },
  carouselItem: {
    backgroundColor: COLORS.dark.bg.secondary,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.dark.border.default,
    width: 155
  },
  carouselItemSelected: {
    borderColor: COLORS.brand.gold,
    backgroundColor: COLORS.dark.bg.tertiary
  },
  carouselTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs
  },
  carouselItemName: {
    fontSize: TYPOGRAPHY.body.fontSize,
    fontWeight: '600',
    color: COLORS.dark.text.primary,
    flex: 1,
    marginRight: 4
  },
  carouselItemNameSelected: {
    color: COLORS.brand.gold
  },
  carouselStatsRow: {
    gap: 3
  },
  carouselStat: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  carouselItemWait: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.brand.gold,
    fontWeight: '600',
    marginLeft: 4
  },
  carouselItemQueue: {
    fontSize: TYPOGRAPHY.micro.fontSize,
    color: COLORS.dark.text.muted,
    marginLeft: 4
  }
});