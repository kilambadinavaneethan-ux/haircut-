import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatShopTime12h, Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ModalSheet,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';

interface MySalonsScreenProps {
  shops: Shop[];
  activeShopId: string;
  onBack: () => void;
  onSelectShop: (shopId: string) => void;
  onOpenAddShop: () => void;
  onOpenEditShop: (shop: Shop) => void;
  onOpenLocation: (shop: Shop) => void;
  onOpenHolidays: (shop: Shop) => void;
}

function getApprovalMeta(status: Shop['status']) {
  if (status === 'approved') return { label: 'Approved', tone: 'success' as const };
  if (status === 'suspended') return { label: 'Suspended', tone: 'danger' as const };
  return { label: 'Pending', tone: 'warning' as const };
}

function getSalonTypeLabel(salonType: string | null | undefined): string {
  switch (salonType) {
    case 'men':
      return "Men's Salon";
    case 'women':
      return "Women's Salon";
    default:
      return 'Unisex Salon';
  }
}

export function MySalonsScreen({
  shops,
  activeShopId,
  onBack,
  onSelectShop,
  onOpenAddShop,
  onOpenEditShop,
  onOpenLocation,
  onOpenHolidays
}: MySalonsScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [menuShop, setMenuShop] = useState<Shop | null>(null);
  const [detailsShop, setDetailsShop] = useState<Shop | null>(null);

  return (
    <Screen
      scroll
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 20}
      edges={['left', 'right']}
    >
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          My Salons
        </AppText>
        <Button
          label="Add Salon"
          variant="primary"
          size="sm"
          icon="add"
          onPress={onOpenAddShop}
        />
      </View>

      <View style={styles.cardsGap}>
        {shops.map(shop => {
          const isSelected = shop.id === activeShopId;
          const approval = getApprovalMeta(shop.status);

          return (
            <Card
              key={shop.id}
              highlighted={isSelected}
              onPress={() => onSelectShop(shop.id)}
              padding={14}
              style={[
                styles.salonCard,
                isSelected && { borderColor: theme.colors.accent, borderWidth: 1.5 }
              ]}
            >
              <View style={styles.cardTop}>
                <View style={styles.infoCol}>
                  <AppText variant="subheading" weight="700" numberOfLines={2}>
                    {shop.name}
                  </AppText>
                  <AppText variant="caption" color="secondary" numberOfLines={1}>
                    {getSalonTypeLabel(shop.salon_type)} · {approval.label}
                  </AppText>
                  <AppText variant="caption" color="muted" numberOfLines={1}>
                    {shop.address}
                  </AppText>
                </View>

                <Pressable
                  onPress={() => setMenuShop(shop)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Actions for ${shop.name}`}
                  style={styles.moreBtn}
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.text} />
                </Pressable>
              </View>

              <View style={styles.cardFooter}>
                <StatusPill label={approval.label} tone={approval.tone} />
                {isSelected ? (
                  <StatusPill label="Selected" tone="accent" />
                ) : (
                  <Pressable onPress={() => onSelectShop(shop.id)} hitSlop={6}>
                    <AppText variant="caption" color="accent" weight="700">
                      Switch Salon
                    </AppText>
                  </Pressable>
                )}
              </View>
            </Card>
          );
        })}
      </View>

      {/* Three-dot Menu Sheet */}
      <ModalSheet
        visible={!!menuShop}
        onClose={() => setMenuShop(null)}
        title={menuShop?.name || 'Salon Options'}
        subtitle={menuShop ? getSalonTypeLabel(menuShop.salon_type) : undefined}
      >
        {menuShop ? (
          <View style={styles.menuList}>
            <Pressable
              style={[styles.menuRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = menuShop;
                setMenuShop(null);
                setDetailsShop(target);
              }}
            >
              <Ionicons name="information-circle-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                View salon details
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.menuRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = menuShop;
                setMenuShop(null);
                onOpenEditShop(target);
              }}
            >
              <Ionicons name="create-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Edit salon, facilities & hours
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            {menuShop.id !== activeShopId ? (
              <Pressable
                style={[styles.menuRow, { borderColor: theme.colors.border }]}
                onPress={() => {
                  const target = menuShop;
                  setMenuShop(null);
                  onSelectShop(target.id);
                }}
              >
                <Ionicons name="swap-horizontal-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.flexText}>
                  Switch to this salon
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

            <Pressable
              style={[styles.menuRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = menuShop;
                setMenuShop(null);
                onSelectShop(target.id);
                onOpenLocation(target);
              }}
            >
              <Ionicons name="location-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Map location
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.menuRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = menuShop;
                setMenuShop(null);
                onSelectShop(target.id);
                onOpenHolidays(target);
              }}
            >
              <Ionicons name="calendar-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Holiday management
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        ) : null}
      </ModalSheet>

      {/* Salon Details Modal */}
      <ModalSheet
        visible={!!detailsShop}
        onClose={() => setDetailsShop(null)}
        title={detailsShop?.name || 'Salon Details'}
        subtitle={detailsShop ? getSalonTypeLabel(detailsShop.salon_type) : undefined}
      >
        {detailsShop ? (
          <View style={styles.detailsGap}>
            <AppText variant="caption" color="secondary">
              Address: {detailsShop.address}
            </AppText>
            <AppText variant="caption" color="secondary">
              Phone: {detailsShop.phone || 'Not set'}
            </AppText>
            <AppText variant="caption" color="secondary">
              Hours: {formatShopTime12h(detailsShop.opening_time)} –{' '}
              {formatShopTime12h(detailsShop.closing_time)}
            </AppText>
            <AppText variant="caption" color="secondary">
              Queue Status: {detailsShop.is_queue_paused ? 'Paused' : 'Open'}
            </AppText>
            <Button
              label="Edit Salon"
              variant="primary"
              fullWidth
              onPress={() => {
                const target = detailsShop;
                setDetailsShop(null);
                onOpenEditShop(target);
              }}
            />
          </View>
        ) : null}
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8
  },
  headerTitle: {
    flex: 1
  },
  cardsGap: {
    gap: 10
  },
  salonCard: {
    gap: 10
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8
  },
  infoCol: {
    flex: 1,
    gap: 2
  },
  moreBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -6
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  menuList: {
    gap: 8
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48
  },
  flexText: {
    flex: 1
  },
  detailsGap: {
    gap: 8
  }
});
