import React from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCurrencyINR,
  getAvailableWalletBalancePaise,
  getApprovedSalonLogoUrl,
  getApprovedSalonCoverUrl,
  type CustomerWallet,
  type Language
} from '@quickcut/shared';
import { AppText, SalonLogo, useTheme, useResponsiveLayout } from '@quickcut/ui';
import { getCustomerPalette } from '../../theme/customerTheme';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { TrimlyLogo } from '../Brand';
import { SalonImage } from '../Editorial';

interface Props {
  language: Language;
  wallet: CustomerWallet | null;
  recent: readonly ShopWithQueueInfo[];
  favourites: readonly ShopWithQueueInfo[];
  onOpenWallet: () => void;
  onOpenFavourites: () => void;
  onSelectSalon: (shop: ShopWithQueueInfo) => void;
}

type QuickAction = {
  id: string;
  label: string;
  value: string;
  tint: string;
  press: () => void;
  salon?: ShopWithQueueInfo;
};

export function HomeQuickActions({
  language,
  wallet,
  recent,
  favourites,
  onOpenWallet,
  onOpenFavourites,
  onSelectSalon
}: Props) {
  const { gutter, usableWidth, fontScale } = useResponsiveLayout();
  const theme = useTheme();
  const palette = getCustomerPalette(theme.mode);
  const ta = language === 'ta';
  const previous = recent[0];
  const actions: QuickAction[] = [];
  if (wallet) {
    actions.push({
      id: 'wallet',
      label: ta ? 'வாலெட்' : 'My wallet',
      value: formatCurrencyINR(getAvailableWalletBalancePaise(wallet), 2),
      press: onOpenWallet,
      tint: palette.chipBg
    });
  }
  if (previous) {
    actions.push({
      id: 'recent',
      label: ta ? 'மீண்டும் பதிவு' : 'Book again',
      value: previous.name,
      tint: palette.peach,
      press: () => onSelectSalon(previous),
      salon: previous
    });
  }
  if (favourites.length) {
    actions.push({
      id: 'saved',
      label: ta ? 'பிடித்தவை' : 'Favourites',
      value: ta ? 'அனைத்தும்' : 'View all',
      tint: palette.lavender,
      press: onOpenFavourites,
      salon: favourites[0]
    });
  }
  if (wallet && wallet.credits_paise > 0) {
    actions.push({
      id: 'credits',
      label: ta ? 'கிரெடிட்ஸ்' : 'Trimmly credits',
      value: formatCurrencyINR(wallet.credits_paise, 2),
      tint: palette.accentSoft,
      press: onOpenWallet
    });
  }
  if (!actions.length) return null;
  const available = usableWidth - 2 * gutter;
  const width = Math.min(
    available,
    actions.length === 1
      ? available
      : actions.length === 2
        ? (available - 10) / 2
        : Math.min(216, Math.max((usableWidth - gutter - 20) / 2.3, 124 * fontScale))
  );
  const single = actions.length === 1;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: gutter, gap: 10 }}
      snapToInterval={width + 10}
      decelerationRate="fast"
    >
      {actions.map(({ id, label, value, tint, press, salon }) => {
        const cover = getApprovedSalonCoverUrl(salon);
        return (
          <TouchableOpacity
            key={id}
            accessibilityRole="button"
            accessibilityLabel={label + ', ' + value}
            onPress={press}
            activeOpacity={0.78}
            style={[styles.card, { width, backgroundColor: tint }, single && styles.single]}
          >
            <View style={styles.head}>
              {salon ? (
                cover ? (
                  <SalonImage label={salon.name} uri={cover} style={styles.thumbnail} />
                ) : (
                  <SalonLogo name={salon.name} uri={getApprovedSalonLogoUrl(salon)} size={36} />
                )
              ) : id === 'wallet' ? (
                <TrimlyLogo size={36} variant="appIcon" accessibilityLabel="" />
              ) : (
                <Ionicons name="gift-outline" size={30} color={theme.colors.ink} />
              )}
              {!single && <Ionicons name="arrow-forward" size={16} color={theme.colors.ink} />}
            </View>
            <View style={[styles.detail, single && { flex: 1 }]}>
              <AppText variant="micro" weight="600" color="ink">
                {label}
              </AppText>
              <AppText
                variant="caption"
                weight="700"
                numberOfLines={id === 'recent' ? 2 : undefined}
              >
                {value}
              </AppText>
            </View>
            {single && <Ionicons name="arrow-forward" size={18} color={theme.colors.ink} />}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  card: { padding: 12, borderRadius: 18, gap: 9, justifyContent: 'space-between' },
  single: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  thumbnail: { width: 40, height: 36, borderRadius: 11 },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 36
  },
  detail: { gap: 2 }
});
