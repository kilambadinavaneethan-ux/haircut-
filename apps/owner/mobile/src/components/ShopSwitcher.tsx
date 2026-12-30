import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Shop } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  IconButton,
  ModalSheet,
  StatusPill,
  useTheme
} from '@quickcut/ui';

export interface ShopSwitcherProps {
  shops: Shop[];
  activeShop: Shop;
  ownerName?: string;
  onSelectShop: (shopId: string) => void;
  onOpenAddShop: () => void;
  onPressSetLocation: () => void;
  onOpenProfile?: () => void;
  onBack?: () => void;
}

function getStatusPillProps(status: Shop['status']) {
  if (status === 'approved') {
    return { label: 'Approved', tone: 'success' as const };
  }
  if (status === 'suspended') {
    return { label: 'Suspended', tone: 'danger' as const };
  }
  return { label: 'Pending', tone: 'warning' as const };
}

export function ShopSwitcher({
  shops,
  activeShop,
  ownerName = 'Owner',
  onSelectShop,
  onOpenAddShop,
  onPressSetLocation,
  onOpenProfile,
  onBack
}: ShopSwitcherProps) {
  const theme = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);

  const badge = getStatusPillProps(activeShop.status);
  const missingLocation = activeShop.latitude == null || activeShop.longitude == null;

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: theme.colors.surface,
          borderBottomColor: theme.colors.borderSubtle
        }
      ]}
    >
      {/* Top Bar */}
      <View style={styles.topBar}>
        {onBack ? (
          <IconButton
            icon="arrow-back"
            variant="subtle"
            accessibilityLabel="Back to All Apps"
            onPress={onBack}
          />
        ) : null}

        <TouchableOpacity
          onPress={() => setSheetOpen(true)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Active shop: ${activeShop.name}`}
          style={[
            styles.shopTrigger,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <Ionicons name="storefront-outline" size={16} color={theme.colors.accent} />
          <AppText variant="body" weight="700" numberOfLines={2} style={styles.shopName}>
            {activeShop.name}
          </AppText>
          <Ionicons name="chevron-down" size={15} color={theme.colors.textSecondary} />
        </TouchableOpacity>

        <StatusPill label={badge.label} tone={badge.tone} />

        {onOpenProfile ? (
          <TouchableOpacity
            onPress={onOpenProfile}
            accessibilityRole="button"
            accessibilityLabel="Open owner profile"
            activeOpacity={0.8}
          >
            <Avatar name={ownerName} size="sm" variant="ink" />
          </TouchableOpacity>
        ) : null}
      </View>

      {activeShop.status === 'pending' ? (
        <View
          style={[
            styles.bannerBox,
            {
              backgroundColor: theme.colors.status.warning.bg,
              borderColor: theme.colors.status.warning.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <Ionicons name="time-outline" size={15} color={theme.colors.status.warning.text} />
          <AppText variant="caption" color="warning" style={styles.bannerText}>
            Waiting for admin approval. Customers can&apos;t see your shop yet.
          </AppText>
        </View>
      ) : null}

      {missingLocation ? (
        <View
          style={[
            styles.bannerBox,
            {
              backgroundColor: theme.colors.status.warning.bg,
              borderColor: theme.colors.status.warning.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <Ionicons name="location-outline" size={15} color={theme.colors.status.warning.text} />
          <AppText variant="caption" color="warning" style={styles.bannerText}>
            Shop location not set. Customers can&apos;t find you on the map.
          </AppText>
          <Button label="Set location" variant="accent" size="sm" onPress={onPressSetLocation} />
        </View>
      ) : null}

      <ModalSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={`My Shops (${shops.length})`}
        subtitle="Select active barbershop across the app"
        footer={
          <Button
            label="Register Another Shop"
            variant="primary"
            icon="add"
            fullWidth
            onPress={() => {
              setSheetOpen(false);
              onOpenAddShop();
            }}
          />
        }
      >
        <View style={styles.sheetList}>
          {shops.map(shop => {
            const isSelected = shop.id === activeShop.id;
            const sBadge = getStatusPillProps(shop.status);
            return (
              <Card
                key={shop.id}
                highlighted={isSelected}
                onPress={() => {
                  setSheetOpen(false);
                  onSelectShop(shop.id);
                }}
                style={[
                  styles.sheetShopCard,
                  isSelected && { borderColor: theme.colors.accent, borderWidth: 1.5 }
                ]}
              >
                <View style={styles.sheetShopRow}>
                  <View style={styles.sheetShopInfo}>
                    <View style={styles.sheetTitleRow}>
                      <AppText variant="subheading" weight="700" numberOfLines={1}>
                        {shop.name}
                      </AppText>
                      {isSelected ? <StatusPill label="Active" tone="accent" /> : null}
                    </View>
                    <AppText variant="caption" color="muted" numberOfLines={1}>
                      {shop.address}
                    </AppText>
                  </View>
                  <StatusPill label={sBadge.label} tone={sBadge.tone} />
                </View>
              </Card>
            );
          })}
        </View>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    gap: 8
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  shopTrigger: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  shopName: {
    flex: 1
  },
  bannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  bannerText: {
    flex: 1
  },
  sheetList: {
    gap: 10
  },
  sheetShopCard: {
    padding: 14
  },
  sheetShopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  sheetShopInfo: {
    flex: 1,
    gap: 2
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  }
});
