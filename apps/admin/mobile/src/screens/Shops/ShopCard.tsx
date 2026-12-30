import React from 'react';
import { Image, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatShopTime12h,
  getSalonTypeBadge,
  type Language,
  Shop,
  ShopStatus
} from '@quickcut/shared';
import { AppText, Button, Card, SalonTypeBadge, StatusPill, useTheme } from '@quickcut/ui';
import {
  formatShortShopAddress,
  getShopQueueStatusCategory,
  hasValidShopCoordinates,
  tShops
} from './shopFilters';

interface ShopCardProps {
  shop: Shop;
  lang?: Language;
  onPress: () => void;
  onManage: (shop: Shop) => void;
  isSelected?: boolean;
  cardWidth?: number;
  style?: StyleProp<ViewStyle>;
}

function getShopTone(status: ShopStatus): 'success' | 'danger' | 'warning' {
  if (status === 'approved') return 'success';
  if (status === 'suspended') return 'danger';
  return 'warning';
}

function getQueueDisplay(
  shop: Shop,
  lang: Language
): {
  label: string;
  color: 'success' | 'warning' | 'muted';
} {
  const cat = getShopQueueStatusCategory(shop);
  if (cat === 'paused') return { label: tShops('queue_paused', lang), color: 'warning' };
  if (cat === 'closed') return { label: tShops('closed', lang), color: 'muted' };
  return { label: tShops('accepting_customers', lang), color: 'success' };
}

export function ShopCard({
  shop,
  lang = 'en',
  onPress,
  onManage,
  isSelected = false,
  cardWidth,
  style
}: ShopCardProps) {
  const theme = useTheme();
  const queueInfo = getQueueDisplay(shop, lang);

  return (
    <Card
      onPress={onPress}
      padding={12}
      accessibilityLabel={`Inspect salon ${shop.name}`}
      style={[
        styles.previewCard,
        { borderRadius: 16 },
        cardWidth ? { width: cardWidth, marginBottom: 0 } : null,
        isSelected ? { borderColor: theme.colors.accent, borderWidth: 2 } : null,
        style
      ]}
    >
      {/* ROW 1: Salon name */}
      <AppText
        variant="subheading"
        weight="800"
        color="primary"
        numberOfLines={2}
        style={styles.salonName}
      >
        {shop.name}
      </AppText>

      {/* ROW 2: Salon type · Approval status */}
      <View style={styles.typeStatusRow}>
        <SalonTypeBadge salonType={shop.salon_type} compact />
        <AppText variant="micro" color="muted">
          ·
        </AppText>
        <StatusPill label={shop.status.toUpperCase()} tone={getShopTone(shop.status)} />
      </View>

      {/* ROW 3: Short address */}
      <AppText variant="caption" color="secondary" numberOfLines={1} style={styles.shortAddress}>
        {formatShortShopAddress(shop)}
      </AppText>

      {/* ROW 4: Opening hours · Queue status */}
      <View style={styles.hoursQueueRow}>
        <AppText variant="micro" weight="600" color="secondary" numberOfLines={1}>
          {formatShopTime12h(shop.opening_time)} – {formatShopTime12h(shop.closing_time)}
        </AppText>
        <AppText variant="micro" color="muted">
          ·
        </AppText>
        <AppText
          variant="micro"
          weight="700"
          color={queueInfo.color}
          numberOfLines={1}
          style={styles.queueText}
        >
          {queueInfo.label}
        </AppText>
      </View>

      {/* BOTTOM ACTION: View Details · Manage */}
      <View style={styles.bottomActions}>
        <Button
          label={tShops('view_details', lang)}
          variant="outline"
          size="sm"
          onPress={onPress}
          style={styles.actionBtn}
        />
        <Button
          label={tShops('manage', lang)}
          variant="primary"
          size="sm"
          onPress={() => onManage(shop)}
          style={styles.actionBtn}
        />
      </View>
    </Card>
  );
}

interface ShopListRowProps {
  shop: Shop;
  ownerName?: string | null;
  lang?: Language;
  onPress: () => void;
  onManage: (shop: Shop) => void;
}

export function ShopListRow({ shop, ownerName, lang = 'en', onPress, onManage }: ShopListRowProps) {
  const theme = useTheme();
  const hasCoords = hasValidShopCoordinates(shop);
  const queueInfo = getQueueDisplay(shop, lang);
  const typeMeta = getSalonTypeBadge(shop.salon_type, lang);
  const initials = shop.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <Card
      onPress={onPress}
      padding={12}
      accessibilityLabel={`Inspect salon ${shop.name}`}
      style={[styles.listCard, { borderRadius: 16 }]}
    >
      <View style={styles.listRowTop}>
        {shop.logo_url ? (
          <Image source={{ uri: shop.logo_url }} style={styles.avatarImg} />
        ) : (
          <View
            style={[
              styles.avatarFallback,
              { backgroundColor: typeMeta.bgColor, borderColor: typeMeta.borderColor }
            ]}
          >
            <AppText variant="caption" weight="800" style={{ color: typeMeta.color }}>
              {initials || 'S'}
            </AppText>
          </View>
        )}

        <View style={styles.listMain}>
          <View style={styles.listTitleRow}>
            <AppText
              variant="body"
              weight="700"
              color="primary"
              numberOfLines={2}
              style={styles.listName}
            >
              {shop.name}
            </AppText>
            <TouchableOpacity
              onPress={() => onManage(shop)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Manage ${shop.name}`}
              style={styles.menuBtn}
            >
              <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.listMetaRow}>
            <SalonTypeBadge salonType={shop.salon_type} compact />
            <StatusPill label={shop.status.toUpperCase()} tone={getShopTone(shop.status)} />
          </View>

          <AppText variant="caption" color="secondary" numberOfLines={1} style={styles.listAddress}>
            {formatShortShopAddress(shop)}
          </AppText>

          <View style={styles.listFooterRow}>
            <AppText variant="micro" weight="700" color={queueInfo.color} numberOfLines={1}>
              {queueInfo.label}
            </AppText>
            {ownerName ? (
              <AppText variant="micro" color="muted" numberOfLines={1} style={styles.ownerText}>
                · {ownerName}
              </AppText>
            ) : null}
            {!hasCoords ? (
              <View style={styles.missingGpsTag}>
                <Ionicons
                  name="location-outline"
                  size={12}
                  color={theme.colors.status.warning.solid}
                />
                <AppText variant="micro" weight="700" color="warning">
                  {tShops('missing_gps_short', lang)}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  previewCard: {
    marginBottom: 0
  },
  salonName: {
    lineHeight: 21
  },
  typeStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4
  },
  shortAddress: {
    marginTop: 4
  },
  hoursQueueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4
  },
  queueText: {
    flexShrink: 1
  },
  bottomActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10
  },
  actionBtn: {
    flex: 1,
    minHeight: 40
  },
  listCard: {
    marginBottom: 10
  },
  listRowTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  avatarImg: {
    width: 42,
    height: 42,
    borderRadius: 12
  },
  avatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  listMain: {
    flex: 1,
    minWidth: 0
  },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 6
  },
  listName: {
    flex: 1,
    lineHeight: 20
  },
  menuBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -6,
    marginRight: -6
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4
  },
  listAddress: {
    marginTop: 4
  },
  listFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4
  },
  ownerText: {
    flexShrink: 1
  },
  missingGpsTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3
  }
});
