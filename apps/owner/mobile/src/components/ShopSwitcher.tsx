import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Shop } from '@quickcut/shared';
import { ownerTheme } from '../theme';

export interface ShopSwitcherProps {
  shops: Shop[];
  activeShop: Shop;
  onSelectShop: (shopId: string) => void;
  onOpenAddShop: () => void;
  onPressSetLocation: () => void;
  onBack?: () => void;
}

function getStatusBadge(status: Shop['status']) {
  if (status === 'approved') {
    return {
      label: 'Approved',
      textColor: ownerTheme.success,
      bgColor: ownerTheme.successBg,
      borderColor: ownerTheme.successBorder
    };
  }
  if (status === 'suspended') {
    return {
      label: 'Suspended',
      textColor: ownerTheme.danger,
      bgColor: ownerTheme.dangerBg,
      borderColor: ownerTheme.dangerBorder
    };
  }
  return {
    label: 'Pending',
    textColor: ownerTheme.warning,
    bgColor: ownerTheme.warningBg,
    borderColor: ownerTheme.warningBorder
  };
}

export function ShopSwitcher({
  shops,
  activeShop,
  onSelectShop,
  onOpenAddShop,
  onPressSetLocation,
  onBack
}: ShopSwitcherProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const badge = getStatusBadge(activeShop.status);
  const missingLocation =
    activeShop.latitude == null || activeShop.longitude == null;

  return (
    <View style={styles.wrapper}>
      {/* Slim Top Bar */}
      <View style={styles.topBar}>
        {onBack ? (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onBack}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-back" size={16} color={ownerTheme.accent} />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.shopTrigger}
          onPress={() => setSheetOpen(true)}
          activeOpacity={0.8}
        >
          <Ionicons
            name="storefront-outline"
            size={16}
            color={ownerTheme.accent}
          />
          <Text style={styles.shopName} numberOfLines={1}>
            {activeShop.name}
          </Text>
          <Ionicons
            name="chevron-down"
            size={15}
            color={ownerTheme.textSecondary}
          />
        </TouchableOpacity>

        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: badge.bgColor,
              borderColor: badge.borderColor
            }
          ]}
        >
          <View
            style={[styles.statusDot, { backgroundColor: badge.textColor }]}
          />
          <Text style={[styles.statusText, { color: badge.textColor }]}>
            {badge.label}
          </Text>
        </View>
      </View>

      {/* Pending approval banner */}
      {activeShop.status === 'pending' ? (
        <View style={styles.bannerAmber}>
          <Ionicons name="time-outline" size={15} color={ownerTheme.warning} />
          <Text style={styles.bannerAmberText}>
            Waiting for admin approval. Customers can&apos;t see your shop yet.
          </Text>
        </View>
      ) : null}

      {/* Location not set banner */}
      {missingLocation ? (
        <View style={styles.bannerAmber}>
          <Ionicons
            name="location-outline"
            size={15}
            color={ownerTheme.warning}
          />
          <Text style={styles.bannerAmberText}>
            Shop location not set. Customers can&apos;t find you on the map.
          </Text>
          <TouchableOpacity
            style={styles.setLocationBtn}
            onPress={onPressSetLocation}
            activeOpacity={0.85}
          >
            <Text style={styles.setLocationBtnText}>Set location</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Bottom Sheet Listing Shops */}
      <Modal
        visible={sheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <TouchableOpacity
            style={styles.backdropTouch}
            activeOpacity={1}
            onPress={() => setSheetOpen(false)}
          />
          <View style={styles.sheetContainer}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>My Shops ({shops.length})</Text>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setSheetOpen(false)}
              >
                <Ionicons
                  name="close"
                  size={18}
                  color={ownerTheme.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.sheetScroll}
              showsVerticalScrollIndicator={false}
            >
              {shops.map((shop) => {
                const isSelected = shop.id === activeShop.id;
                const sBadge = getStatusBadge(shop.status);
                return (
                  <TouchableOpacity
                    key={shop.id}
                    style={[
                      styles.shopRow,
                      isSelected && styles.shopRowSelected
                    ]}
                    onPress={() => {
                      onSelectShop(shop.id);
                      setSheetOpen(false);
                    }}
                    activeOpacity={0.85}
                  >
                    <View style={styles.shopRowInfo}>
                      <View style={styles.shopRowTitleLine}>
                        <Text style={styles.shopRowName} numberOfLines={1}>
                          {shop.name}
                        </Text>
                        {isSelected ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color={ownerTheme.accent}
                          />
                        ) : null}
                      </View>
                      <Text style={styles.shopRowAddress} numberOfLines={1}>
                        {shop.address}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.rowBadge,
                        {
                          backgroundColor: sBadge.bgColor,
                          borderColor: sBadge.borderColor
                        }
                      ]}
                    >
                      <Text
                        style={[
                          styles.rowBadgeText,
                          { color: sBadge.textColor }
                        ]}
                      >
                        {sBadge.label}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={styles.addShopSheetBtn}
              onPress={() => {
                setSheetOpen(false);
                onOpenAddShop();
              }}
              activeOpacity={0.85}
            >
              <Ionicons
                name="add-circle-outline"
                size={18}
                color={ownerTheme.accentText}
              />
              <Text style={styles.addShopSheetBtnText}>+ Add shop</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: ownerTheme.background,
    borderBottomWidth: 1,
    borderBottomColor: ownerTheme.borderSubtle
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  shopTrigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 4,
    minWidth: 0
  },
  shopName: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700'
  },
  bannerAmber: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.warningBg,
    borderWidth: 1,
    borderColor: ownerTheme.warningBorder
  },
  bannerAmberText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.warning,
    lineHeight: 16
  },
  setLocationBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accent
  },
  setLocationBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end'
  },
  backdropTouch: {
    flex: 1
  },
  sheetContainer: {
    backgroundColor: ownerTheme.surface,
    borderTopLeftRadius: ownerTheme.radii.xl,
    borderTopRightRadius: ownerTheme.radii.xl,
    borderTopWidth: 1,
    borderColor: ownerTheme.borderStrong,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: '72%'
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: ownerTheme.borderStrong,
    marginBottom: 14
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.surface2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sheetScroll: {
    maxHeight: 320,
    marginBottom: 14
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    marginBottom: 10
  },
  shopRowSelected: {
    borderColor: ownerTheme.accent,
    backgroundColor: ownerTheme.accentSoft
  },
  shopRowInfo: {
    flex: 1,
    minWidth: 0
  },
  shopRowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  shopRowName: {
    fontSize: 15,
    fontWeight: '700',
    color: ownerTheme.textPrimary
  },
  shopRowAddress: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 2
  },
  rowBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1
  },
  rowBadgeText: {
    fontSize: 10,
    fontWeight: '800'
  },
  addShopSheetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  addShopSheetBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: ownerTheme.accentText
  }
});
