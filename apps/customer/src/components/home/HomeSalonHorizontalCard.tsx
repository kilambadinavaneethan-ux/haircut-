import React from 'react';
import { Image, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  evaluateShopBookingAvailability,
  formatCurrencyINR,
  getApprovedSalonCoverUrl,
  type Language
} from '@quickcut/shared';
import { useResponsiveLayout, AppText, SalonCoverPhoto, SalonTypeBadge, useTheme } from '@quickcut/ui';
import { TRIMLY_COLORS } from '../../constants/homeRedesign';
import { formatCompactDistance } from '../../utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../../utils/geo';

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
  const cardWidth = Math.min(contentWidth, Math.round(244 * Math.min(1.4, Math.max(1, fontScale))));
  const availability = evaluateShopBookingAvailability(shop, {
    queueLength: shop.queueLength
  });
  const distText = formatCompactDistance(distanceKm, distanceUnit);
  const hasCover = Boolean(getApprovedSalonCoverUrl(shop));
  const rating =
    typeof (shop as unknown as { rating?: number | null }).rating === 'number'
      ? (shop as unknown as { rating?: number | null }).rating
      : null;

  const waitLabel =
    shop.stale || shop.estimatedWaitMinutes < 0
      ? language === 'ta'
        ? 'இணைப்பு இல்லை'
        : 'Queue offline'
      : shop.estimatedWaitMinutes === 0
        ? language === 'ta'
          ? 'உடனடி சேவை'
          : 'No wait'
        : `${shop.estimatedWaitMinutes} min wait`;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        {
          width: cardWidth,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border
        }
      ]}
      onPress={onPress}
      activeOpacity={0.86}
    >
      <SalonCoverPhoto
        name={shop.name}
        logoUrl={shop.logo_url}
        logoPath={shop.logo_path}
        logoStatus={shop.logo_status}
        coverUrl={shop.cover_photo_url}
        coverPath={shop.cover_photo_path}
        coverStatus={shop.cover_photo_status}
        height={118}
        logoSize={46}
      >
        <View style={styles.topOverlay}>
          <View
            style={[
              styles.statusPill,
              availability.isOpen
                ? {
                    backgroundColor:
                      theme.mode === 'dark' ? 'rgba(20, 83, 45, 0.88)' : '#DCFCE7',
                    borderColor:
                      theme.mode === 'dark' ? 'rgba(112, 207, 145, 0.45)' : 'transparent',
                    borderWidth: theme.mode === 'dark' ? 1 : 0
                  }
                : {
                    backgroundColor:
                      theme.mode === 'dark' ? 'rgba(127, 29, 29, 0.88)' : '#FEE2E2',
                    borderColor:
                      theme.mode === 'dark' ? 'rgba(255, 133, 133, 0.45)' : 'transparent',
                    borderWidth: theme.mode === 'dark' ? 1 : 0
                  }
            ]}
          >
            <AppText
              variant="micro"
              weight="700"
              style={{
                color: availability.isOpen
                  ? theme.mode === 'dark'
                    ? '#70CF91'
                    : '#14532D'
                  : theme.mode === 'dark'
                    ? '#FF8585'
                    : '#7F1D1D'
              }}
            >
              {availability.isOpen
                ? language === 'ta'
                  ? 'திறந்துள்ளது'
                  : 'Open'
                : language === 'ta'
                  ? 'மூடப்பட்டது'
                  : 'Closed'}
            </AppText>
          </View>

          {onToggleFavourite ? (
            <TouchableOpacity
              onPress={onToggleFavourite}
              style={[
                styles.favBtn,
                {
                  backgroundColor:
                    theme.mode === 'dark'
                      ? 'rgba(36, 25, 20, 0.88)'
                      : 'rgba(255, 255, 255, 0.92)',
                  borderColor:
                    theme.mode === 'dark' ? 'rgba(228, 186, 104, 0.4)' : 'transparent',
                  borderWidth: theme.mode === 'dark' ? 1 : 0
                }
              ]}
              hitSlop={8}
              accessibilityLabel={isFavourite ? 'Remove favourite' : 'Add favourite'}
            >
              <Ionicons
                name={isFavourite ? 'heart' : 'heart-outline'}
                size={16}
                color={
                  isFavourite
                    ? theme.mode === 'dark'
                      ? '#FF8585'
                      : '#DC2626'
                    : theme.mode === 'dark'
                      ? '#FFF8EF'
                      : TRIMLY_COLORS.darkBrown
                }
              />
            </TouchableOpacity>
          ) : null}
        </View>
      </SalonCoverPhoto>

      <View style={[styles.body, hasCover && styles.bodyWithOverlap]}>
        <View style={styles.titleRow}>
          <AppText
            variant="body"
            weight="800"
            numberOfLines={2}
            style={[styles.title, { color: theme.colors.text }]}
          >
            {shop.name}
          </AppText>
          {rating && rating > 0 ? (
            <View style={[styles.ratingPill, { backgroundColor: theme.colors.accentSoft }]}>
              <Ionicons name="star" size={11} color={theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown} />
              <AppText variant="micro" weight="800" style={{ color: theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown }}>
                {rating.toFixed(1)}
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={styles.badgeRow}>
          <SalonTypeBadge salonType={shop.salon_type} compact />
          {distText ? (
            <AppText variant="micro" weight="600" style={{ color: theme.colors.textSecondary }}>
              • {distText}
            </AppText>
          ) : null}
        </View>

        <View style={styles.footerRow}>
          <View style={[styles.waitBadge, { backgroundColor: theme.colors.surfaceMuted }]}>
            <Ionicons name="time-outline" size={12} color={theme.colors.ink} />
            <AppText
              variant="micro"
              weight="700"

              style={{ flexShrink: 1, color: theme.colors.ink }}
            >
              {typeof totalMinutes === 'number' && typeof travelMinutes === 'number'
                ? `${travelMinutes}m travel • ${shop.estimatedWaitMinutes}m wait`
                : waitLabel}
            </AppText>
          </View>

          {typeof shop.minPrice === 'number' && shop.minPrice > 0 ? (
            <AppText variant="caption" weight="800" style={{ color: theme.colors.ink }}>
              {formatCurrencyINR(shop.minPrice * 100)}+
            </AppText>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: TRIMLY_COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border,
    overflow: 'hidden'
  },
  mediaWrap: {
    height: 112,
    backgroundColor: TRIMLY_COLORS.darkBrown
  },
  photo: {
    width: '100%',
    height: '100%'
  },
  photoPlaceholder: {
    flex: 1,
    backgroundColor: TRIMLY_COLORS.darkBrown,
    alignItems: 'center',
    justifyContent: 'center'
  },
  monogramBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: TRIMLY_COLORS.darkBrownDeep,
    borderWidth: 1.5,
    borderColor: TRIMLY_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center'
  },
  topOverlay: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  statusPill: { flexShrink: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  statusOpen: {
    backgroundColor: '#DCFCE7'
  },
  statusClosed: {
    backgroundColor: '#FEE2E2'
  },
  favBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  body: {
    padding: 12,
    gap: 6
  },
  bodyWithOverlap: {
    paddingTop: 26
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6
  },
  title: {
    flex: 1
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: TRIMLY_COLORS.goldSoft,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  badgeRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 2
  },
  waitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: TRIMLY_COLORS.cream,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
    flexShrink: 1
  }
});
