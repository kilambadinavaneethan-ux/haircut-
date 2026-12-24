import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatShopTime12h, Shop } from '@quickcut/shared';
import { AppText, Screen, SectionCard, useTabBarHeight, useTheme } from '@quickcut/ui';

interface SalonSettingsScreenProps {
  activeShop: Shop;
  onBack: () => void;
  onOpenEditShop: (shop: Shop) => void;
  onOpenLocation: () => void;
  onOpenHolidays: () => void;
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

export function SalonSettingsScreen({
  activeShop,
  onBack,
  onOpenEditShop,
  onOpenLocation,
  onOpenHolidays
}: SalonSettingsScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const hoursLabel =
    activeShop.opening_time && activeShop.closing_time
      ? `${formatShopTime12h(activeShop.opening_time)} – ${formatShopTime12h(
          activeShop.closing_time
        )}`
      : 'Not set';

  return (
    <Screen
      scroll
      bottomPadding={tabBarHeight + Math.max(insets.bottom, 12) + 20}
      edges={['left', 'right']}
    >
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <View style={styles.headerCol}>
          <AppText variant="heading" weight="800">
            Salon Settings
          </AppText>
          <AppText variant="caption" color="secondary" numberOfLines={1}>
            {activeShop.name}
          </AppText>
        </View>
      </View>

      <View style={styles.sectionGap}>
        <SectionCard title="General & Classification">
          <Pressable
            onPress={() => onOpenEditShop(activeShop)}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="storefront-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowCol}>
              <AppText variant="body" weight="600">
                Salon profile & type
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {getSalonTypeLabel(activeShop.salon_type)} · {activeShop.phone || 'No phone'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={() => onOpenEditShop(activeShop)} style={styles.listRowNoBorder}>
            <Ionicons name="sparkles-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowCol}>
              <AppText variant="body" weight="600">
                Facilities & description
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {activeShop.offer_label || 'Amenities, private room & promo label'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      <View style={styles.sectionGap}>
        <SectionCard title="Hours & Capacity">
          <Pressable
            onPress={() => onOpenEditShop(activeShop)}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="time-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowCol}>
              <AppText variant="body" weight="600">
                Opening hours & weekly off
              </AppText>
              <AppText variant="caption" color="secondary">
                {hoursLabel}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={onOpenHolidays}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="calendar-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowCol}>
              <AppText variant="body" weight="600">
                Special holidays
              </AppText>
              <AppText variant="caption" color="secondary">
                Manage festival & closure dates
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={() => onOpenEditShop(activeShop)} style={styles.listRowNoBorder}>
            <Ionicons name="options-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowCol}>
              <AppText variant="body" weight="600">
                Queue capacity & booking channels
              </AppText>
              <AppText variant="caption" color="secondary">
                {activeShop.emergency_closed
                  ? 'Emergency closure active'
                  : `Live Queue: ${activeShop.supports_live_queue !== false ? 'On' : 'Off'} · Appointments: ${activeShop.supports_appointments !== false ? 'On' : 'Off'}`}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      <View style={styles.sectionGap}>
        <SectionCard title="Location">
          <Pressable onPress={onOpenLocation} style={styles.listRowNoBorder}>
            <Ionicons name="location-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.rowCol}>
              <AppText variant="body" weight="600">
                Map location
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {activeShop.latitude != null ? activeShop.address : 'Set your salon location'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>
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
  headerCol: {
    flex: 1,
    gap: 2
  },
  sectionGap: {
    marginBottom: 14
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  listRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 52
  },
  rowCol: {
    flex: 1,
    gap: 2
  }
});
