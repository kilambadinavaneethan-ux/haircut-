import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Shop, ShopStatus } from '@quickcut/shared';
import { AppText, Button, Card, SalonTypeBadge, StatusPill, useTheme } from '@quickcut/ui';

interface ShopCardProps {
  shop: Shop;
  onPress: () => void;
  onApproveShop: (shop: Shop) => Promise<void>;
  onSuspendShop: (shop: Shop) => void;
  onToggleEmergencyPause: (shop: Shop) => Promise<void>;
  isSelected?: boolean;
  cardWidth?: number;
  style?: StyleProp<ViewStyle>;
}

function getShopTone(status: ShopStatus): 'success' | 'danger' | 'warning' {
  if (status === 'approved') return 'success';
  if (status === 'suspended') return 'danger';
  return 'warning';
}

export function ShopCard({
  shop,
  onPress,
  onApproveShop,
  onSuspendShop,
  onToggleEmergencyPause,
  isSelected = false,
  cardWidth,
  style
}: ShopCardProps) {
  const theme = useTheme();
  const hasCoords = shop.latitude != null && shop.longitude != null;

  return (
    <Card
      onPress={onPress}
      padding={14}
      accessibilityLabel={`Inspect shop ${shop.name}`}
      style={[
        styles.shopCard,
        cardWidth ? { width: cardWidth, marginBottom: 0 } : null,
        isSelected ? { borderColor: theme.colors.accent, borderWidth: 2 } : null,
        style
      ]}
    >
      <View style={styles.cardTop}>
        <View style={styles.cardInfo}>
          <View style={styles.titleBadgeRow}>
            <AppText
              variant="body"
              weight="800"
              color="primary"
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {shop.name}
            </AppText>
            <SalonTypeBadge salonType={shop.salon_type} compact />
          </View>
          <AppText variant="caption" color="secondary" numberOfLines={2} style={styles.shopAddress}>
            {shop.address}
          </AppText>
          {shop.pending_salon_type ? (
            <AppText variant="micro" color="accent" weight="700">
              Pending type change → {shop.pending_salon_type}
            </AppText>
          ) : null}
          <AppText variant="micro" color="muted" style={styles.shopMetaLine}>
            {shop.phone || 'No phone'} • {hasCoords ? 'Coordinates set' : 'Location missing'}
          </AppText>
        </View>

        <StatusPill label={shop.status.toUpperCase()} tone={getShopTone(shop.status)} />
      </View>

      <View style={[styles.metaRow, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="micro" weight="600" color="secondary">
          Hours: {shop.opening_time.slice(0, 5)} – {shop.closing_time.slice(0, 5)}
        </AppText>
        <AppText variant="micro" weight="700" color={shop.is_queue_paused ? 'warning' : 'success'}>
          Queue: {shop.is_queue_paused ? 'Paused' : 'Open'}
        </AppText>
      </View>

      <View style={styles.actionRow}>
        {shop.status === 'pending' ? (
          <>
            <Button
              label="Approve Shop"
              variant="accent"
              size="sm"
              onPress={() => void onApproveShop(shop)}
              style={styles.actionBtn}
            />
            <Button
              label="Reject"
              variant="danger"
              size="sm"
              onPress={() => onSuspendShop(shop)}
              style={styles.actionBtn}
            />
          </>
        ) : null}

        {shop.status === 'approved' ? (
          <Button
            label="Suspend"
            variant="danger"
            size="sm"
            onPress={() => onSuspendShop(shop)}
            style={styles.actionBtn}
          />
        ) : null}

        {shop.status === 'suspended' ? (
          <Button
            label="Reinstate"
            variant="accent"
            size="sm"
            onPress={() => void onApproveShop(shop)}
            style={styles.actionBtn}
          />
        ) : null}

        <Button
          label={shop.is_queue_paused ? 'Resume Queue' : 'Pause Queue'}
          variant="outline"
          size="sm"
          onPress={() => void onToggleEmergencyPause(shop)}
          style={styles.actionBtn}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  shopCard: {
    marginBottom: 12
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10
  },
  cardInfo: {
    flex: 1,
    minWidth: 0
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6
  },
  shopAddress: {
    marginTop: 2
  },
  shopMetaLine: {
    marginTop: 4
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10
  },
  actionBtn: {
    flex: 1
  }
});
