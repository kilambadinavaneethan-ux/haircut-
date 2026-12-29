import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  evaluateShopBookingAvailability,
  formatCurrencyINR,
  getApprovedSalonCoverUrl,
  type Language
} from '@quickcut/shared';
import { useResponsiveLayout, AppText, SalonTypeBadge, useTheme } from '@quickcut/ui';
import { SalonCoverPhoto } from '../SalonMedia';
import { FavouriteHeartButton } from '../../screens/Favourites/FavouriteHeartButton';

import { formatCompactDistance } from '../../utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { homeRating } from '../../utils/homeShelves';

interface HomeSalonHorizontalCardProps {
  shop: ShopWithQueueInfo;
  distanceKm?: number | null;
  distanceUnit?: 'km' | 'mi';
  isFavourite: boolean;
  travelMinutes?: number | null;
  totalMinutes?: number | null;
  language?: Language;
  onPress: () => void;
  onToggleFavourite?: () => void;
}

export function HomeSalonHorizontalCard({
  shop,
  distanceKm,
  distanceUnit = 'km',
  isFavourite,
  travelMinutes,
  totalMinutes,
  language = 'en',
  onPress,
  onToggleFavourite
}: HomeSalonHorizontalCardProps) {
  const theme = useTheme();
  const { contentWidth, fontScale } = useResponsiveLayout();
  const cardWidth = Math.min(contentWidth, Math.round(270 * Math.min(1.4, Math.max(1, fontScale))));
  const availability = evaluateShopBookingAvailability(shop, {
    queueLength: shop.queueLength
  });
  const distText = formatCompactDistance(distanceKm, distanceUnit);
  const hasCover = Boolean(getApprovedSalonCoverUrl(shop));
  const rating = homeRating(shop);
  const count = (shop as ShopWithQueueInfo & { rating_count?: number }).rating_count;

  const ta = language === 'ta';
  const status =
    availability.reason === 'paused'
      ? ta
        ? 'இடைநிறுத்தம்'
        : 'Paused'
      : availability.reason === 'queue_full'
        ? ta
          ? 'வரிசை நிரம்பியது'
          : 'Queue full'
        : availability.reason === 'no_barbers'
          ? ta
            ? 'இப்போது கிடைக்கவில்லை'
            : 'Unavailable'
          : availability.isOpen
            ? ta
              ? 'திறந்துள்ளது'
              : 'Open'
            : ta
              ? 'மூடப்பட்டது'
              : 'Closed';
  const hasQueue = availability.isOpen && shop.supports_live_queue !== false;
  const knownWait =
    !shop.stale &&
    shop.queueLength != null &&
    Number.isFinite(shop.estimatedWaitMinutes) &&
    shop.estimatedWaitMinutes >= 0;
  const travel =
    typeof totalMinutes === 'number' &&
    typeof travelMinutes === 'number' &&
    Number.isFinite(travelMinutes) &&
    travelMinutes >= 0
      ? ta
        ? travelMinutes + ' நிமி பயணம் · '
        : travelMinutes + 'm travel · '
      : '';
  const waitLabel = !knownWait
    ? ta
      ? 'நேரம் கிடைக்கவில்லை'
      : 'Wait unavailable'
    : travel +
      (shop.estimatedWaitMinutes === 0
        ? ta
          ? 'காத்திருப்பு இல்லை'
          : 'No wait'
        : Math.ceil(shop.estimatedWaitMinutes) + (ta ? ' நிமி காத்திருப்பு' : ' min wait'));
  const price =
    typeof shop.minPrice === 'number' && Number.isFinite(shop.minPrice) && shop.minPrice > 0
      ? formatCurrencyINR(Math.round(shop.minPrice * 100), 2)
      : null;
  const badge = availability.isOpen ? theme.colors.status.success : theme.colors.status.danger;
  return (
    <View
      style={[
        styles.card,
        {
          width: cardWidth,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle
        }
      ]}
    >
      <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} onPress={onPress}>
        <SalonCoverPhoto
          name={shop.name}
          logoUrl={shop.logo_url}
          logoPath={shop.logo_path}
          logoStatus={shop.logo_status}
          coverUrl={shop.cover_photo_url}
          coverPath={shop.cover_photo_path}
          coverStatus={shop.cover_photo_status}
          height={hasCover ? Math.round(cardWidth * 0.6) : 132}
          logoSize={46}
        >
          <View style={[styles.badge, { backgroundColor: theme.colors.surface }]}>
            <View style={[styles.dot, { backgroundColor: badge.solid }]} />
            <AppText variant="micro" weight="700" style={{ color: badge.text, flexShrink: 1 }}>
              {status}
            </AppText>
          </View>
        </SalonCoverPhoto>
        <View style={[styles.body, hasCover && styles.withLogo]}>
          <AppText variant="body" weight="700" numberOfLines={2}>
            {shop.name}
          </AppText>
          <View style={styles.meta}>
            {rating > 0 && (
              <View style={styles.meta}>
                <Ionicons name="star" size={14} color={theme.colors.ink} />
                <AppText variant="caption" weight="700">
                  {rating.toFixed(1)} ({count})
                </AppText>
              </View>
            )}
            {distText && (
              <View style={styles.meta}>
                <Ionicons name="location-outline" size={14} color={theme.colors.textSecondary} />
                <AppText variant="caption" color="secondary">
                  {distText}
                </AppText>
              </View>
            )}
            <SalonTypeBadge salonType={shop.salon_type} compact />
          </View>
          {hasQueue && (
            <View style={styles.line}>
              <Ionicons name="time-outline" size={15} color={theme.colors.textSecondary} />
              <AppText variant="caption" style={{ flexShrink: 1 }} color="secondary">
                {waitLabel}
              </AppText>
            </View>
          )}
          <View style={[styles.footer, { borderColor: theme.colors.borderSubtle }]}>
            <AppText variant="caption" weight="700" color="ink" style={{ flexShrink: 1 }}>
              {price
                ? ta
                  ? price + ' முதல்'
                  : 'From ' + price
                : ta
                  ? 'சேவைகளைப் பார்'
                  : 'View services'}
            </AppText>
            <Ionicons name="arrow-forward" size={17} color={theme.colors.ink} />
          </View>
        </View>
      </TouchableOpacity>
      {onToggleFavourite && (
        <View style={styles.heart}>
          <FavouriteHeartButton
            isFavourite={isFavourite}
            onPress={onToggleFavourite}
            accessibilityLabel={
              (ta
                ? isFavourite
                  ? 'பிடித்தவற்றிலிருந்து நீக்கு'
                  : 'பிடித்தவற்றில் சேர்'
                : isFavourite
                  ? 'Remove favourite'
                  : 'Add favourite') +
              ' · ' +
              shop.name
            }
          />
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  badge: {
    position: 'absolute',
    top: 12,
    left: 10,
    maxWidth: '65%',
    borderRadius: 17,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  heart: { position: 'absolute', right: 8, top: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  body: { paddingHorizontal: 14, paddingVertical: 12, gap: 7 },
  withLogo: { paddingTop: 28 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 6
  }
});
