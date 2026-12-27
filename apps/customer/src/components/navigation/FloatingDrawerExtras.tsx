import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCurrencyIndianPaise, type Language } from '@quickcut/shared';
import { AppText, ModalSheet, type ThemePreference, TrimlyLogo } from '@quickcut/ui';

export interface DrawerThemeTokens {
  isDark: boolean;
  drawerBg: string;
  cardBg: string;
  cardElevatedBg: string;
  gold: string;
  goldLight: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  divider: string;
  activeRowBg: string;
  activeIndicator: string;
  activeText: string;
  badgeBg: string;
  badgeText: string;
}

export const DRAWER_THEMES: Record<'dark' | 'light', DrawerThemeTokens> = {
  dark: {
    isDark: true,
    drawerBg: '#1C1512',
    cardBg: '#2B1D18',
    cardElevatedBg: '#34231C',
    gold: '#E7BA68',
    goldLight: '#F3D79A',
    textPrimary: '#FFF9F2',
    textSecondary: '#C9BDB3',
    border: '#49362B',
    divider: 'rgba(231, 186, 104, 0.18)',
    activeRowBg: 'rgba(231, 186, 104, 0.14)',
    activeIndicator: '#E7BA68',
    activeText: '#FFF9F2',
    badgeBg: '#36251E',
    badgeText: '#F3D79A'
  },
  light: {
    isDark: false,
    drawerBg: '#FAF8F4',
    cardBg: '#FFFFFF',
    cardElevatedBg: '#F4EFE7',
    gold: '#C9A45C',
    goldLight: '#8C6828',
    textPrimary: '#241C18',
    textSecondary: '#71675F',
    border: '#E5DBD0',
    divider: 'rgba(61, 33, 24, 0.12)',
    activeRowBg: 'rgba(201, 164, 92, 0.14)',
    activeIndicator: '#C9A45C',
    activeText: '#3D2118',
    badgeBg: '#F3ECE2',
    badgeText: '#3D2118'
  }
};

export interface DrawerWalletSummary {
  availablePaise: number;
  cashPaise: number;
  creditsPaise: number;
  isTestMode?: boolean;
  loaded: boolean;
}

export function FloatingWalletCard({
  wallet,
  palette,
  language,
  onPressWallet
}: {
  wallet: DrawerWalletSummary;
  palette: DrawerThemeTokens;
  language: Language;
  onPressWallet: () => void;
}) {
  const [hidden, setHidden] = useState(false);
  const isTa = language === 'ta';

  return (
    <TouchableOpacity
      onPress={onPressWallet}
      activeOpacity={0.88}
      accessibilityRole="button"
      accessibilityLabel={isTa ? 'டிரிம்லி பணப்பையைத் திற' : 'Open Trimly Wallet'}
      style={[
        styles.walletCard,
        {
          backgroundColor: palette.isDark ? '#2F1F18' : '#3D2118',
          borderColor: 'rgba(231, 186, 104, 0.42)'
        }
      ]}
    >
      <TrimlyLogo
        variant="watermark"
        size={88}
        opacity={0.11}
        style={styles.walletWatermark}
      />
      <View style={styles.walletTop}>
        <View style={styles.walletLabelRow}>
          <Ionicons name="wallet-outline" size={14} color="#E7BA68" />
          <AppText variant="micro" weight="800" style={{ color: '#E7BA68', letterSpacing: 0.8 }}>
            {isTa ? 'டிரிம்லி பணப்பை' : 'TRIMLY WALLET'}
          </AppText>
          {wallet.isTestMode ? (
            <View style={styles.testBadge}>
              <AppText variant="micro" weight="800" style={{ color: '#21130D', fontSize: 9 }}>
                TEST
              </AppText>
            </View>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={e => {
            e.stopPropagation?.();
            setHidden(h => !h);
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Show wallet balance' : 'Hide wallet balance'}
        >
          <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={16} color="#E7BA68" />
        </TouchableOpacity>
      </View>

      <View style={styles.walletMiddle}>
        <AppText variant="heading" weight="800" style={{ color: '#FFF9F2' }}>
          {!wallet.loaded
            ? '—'
            : hidden
              ? '₹•••••'
              : formatCurrencyIndianPaise(wallet.availablePaise, { decimals: 2 })}
        </AppText>
        <AppText variant="micro" weight="700" style={{ color: '#E7BA68' }}>
          {isTa ? 'பணப்பை →' : 'View Wallet →'}
        </AppText>
      </View>

      {wallet.loaded ? (
        <AppText variant="micro" style={{ color: '#D8C7B6' }}>
          {hidden
            ? isTa
              ? 'ரொக்கம் ••••   வரவு ••••'
              : 'Cash ••••   Credits ••••'
            : `${isTa ? 'ரொக்கம்' : 'Cash'} ${formatCurrencyIndianPaise(wallet.cashPaise, {
                decimals: 2
              })}  ·  ${isTa ? 'வரவு' : 'Credits'} ${formatCurrencyIndianPaise(wallet.creditsPaise, {
                decimals: 2
              })}`}
        </AppText>
      ) : null}
    </TouchableOpacity>
  );
}

export function FloatingQuickShortcuts({
  palette,
  language,
  hasActiveQueue,
  upcomingCount,
  favouriteCount,
  onPressQueue,
  onPressBookings,
  onPressFavourites
}: {
  palette: DrawerThemeTokens;
  language: Language;
  hasActiveQueue: boolean;
  upcomingCount: number;
  favouriteCount: number;
  onPressQueue: () => void;
  onPressBookings: () => void;
  onPressFavourites: () => void;
}) {
  const isTa = language === 'ta';
  const items = [
    {
      key: 'queue',
      label: isTa ? 'வரிசை' : 'My Queue',
      icon: 'ticket-outline' as const,
      badge: hasActiveQueue ? '●' : null,
      dotOnly: hasActiveQueue,
      onPress: onPressQueue
    },
    {
      key: 'bookings',
      label: isTa ? 'முன்பதிவு' : 'Bookings',
      icon: 'calendar-outline' as const,
      badge: upcomingCount > 0 ? String(upcomingCount) : null,
      dotOnly: false,
      onPress: onPressBookings
    },
    {
      key: 'favs',
      label: isTa ? 'பிடித்தவை' : 'Favourites',
      icon: 'heart-outline' as const,
      badge: favouriteCount > 0 ? String(favouriteCount) : null,
      dotOnly: false,
      onPress: onPressFavourites
    }
  ];

  return (
    <View style={styles.shortcutsRow}>
      {items.map(tile => (
        <TouchableOpacity
          key={tile.key}
          onPress={tile.onPress}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={tile.label}
          style={[
            styles.shortcutTile,
            { backgroundColor: palette.cardBg, borderColor: palette.border }
          ]}
        >
          <View style={styles.shortcutIconWrap}>
            <Ionicons name={tile.icon} size={19} color={palette.gold} />
            {tile.dotOnly ? (
              <View style={[styles.liveDot, { backgroundColor: palette.gold }]} />
            ) : tile.badge ? (
              <View style={[styles.countPill, { backgroundColor: palette.gold }]}>
                <AppText variant="micro" weight="800" style={{ color: '#21130D', fontSize: 9 }}>
                  {tile.badge}
                </AppText>
              </View>
            ) : null}
          </View>
          <AppText
            variant="micro"
            weight="700"
            numberOfLines={1}
            style={{ color: palette.textPrimary }}
          >
            {tile.label}
          </AppText>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export interface DrawerActiveBookingInfo {
  kind: 'queue' | 'appointment';
  headline: string;
  subtitle: string;
}

export function FloatingActiveBookingCard({
  booking,
  palette,
  language,
  onPress
}: {
  booking: DrawerActiveBookingInfo | null;
  palette: DrawerThemeTokens;
  language: Language;
  onPress: () => void;
}) {
  if (!booking) return null;
  const isTa = language === 'ta';
  const isQueue = booking.kind === 'queue';

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.86}
      accessibilityRole="button"
      style={[
        styles.activeCard,
        {
          backgroundColor: palette.activeRowBg,
          borderColor: palette.gold
        }
      ]}
    >
      <View style={styles.activeCardBody}>
        <AppText variant="micro" weight="800" style={{ color: palette.gold, letterSpacing: 0.7 }}>
          {isQueue
            ? isTa
              ? 'நேரடி வரிசை'
              : 'LIVE QUEUE'
            : isTa
              ? 'அடுத்த முன்பதிவு'
              : 'UPCOMING APPOINTMENT'}
        </AppText>
        <AppText variant="caption" weight="800" numberOfLines={1} style={{ color: palette.textPrimary }}>
          {booking.headline}
        </AppText>
        <AppText variant="micro" numberOfLines={1} style={{ color: palette.textSecondary }}>
          {booking.subtitle}
        </AppText>
      </View>
      <AppText variant="micro" weight="800" style={{ color: palette.gold }}>
        {isQueue ? (isTa ? 'பார் →' : 'View Queue →') : isTa ? 'பார் →' : 'View →'}
      </AppText>
    </TouchableOpacity>
  );
}

export function FloatingQuickPreferenceSheet({
  mode,
  themePreference,
  language,
  onClose,
  onSelectTheme,
  onSelectLanguage
}: {
  mode: 'appearance' | 'language' | null;
  themePreference: ThemePreference;
  language: Language;
  onClose: () => void;
  onSelectTheme: (next: ThemePreference) => void;
  onSelectLanguage: (next: Language) => void;
}) {
  const isTa = language === 'ta';
  return (
    <ModalSheet
      visible={mode !== null}
      onClose={onClose}
      title={
        mode === 'appearance'
          ? isTa
            ? 'தோற்றம் & தீம்'
            : 'Appearance & Theme'
          : isTa
            ? 'மொழி'
            : 'Language'
      }
    >
      {mode === 'appearance' ? (
        <View style={{ gap: 8 }}>
          {(
            [
              { key: 'system', label: isTa ? 'கணினி இயல்புநிலை' : 'System Default', icon: 'phone-portrait-outline' },
              { key: 'light', label: isTa ? 'வெளிச்ச முறை' : 'Light Mode', icon: 'sunny-outline' },
              { key: 'dark', label: isTa ? 'இருண்ட முறை' : 'Dark Mode', icon: 'moon-outline' }
            ] as const
          ).map(opt => {
            const active = themePreference === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                onPress={() => {
                  onSelectTheme(opt.key);
                  onClose();
                }}
                style={[
                  styles.optionRow,
                  active && { borderColor: '#E7BA68', backgroundColor: 'rgba(231, 186, 104, 0.14)' }
                ]}
              >
                <Ionicons name={opt.icon} size={18} color={active ? '#E7BA68' : '#9A8D82'} />
                <AppText variant="body" weight={active ? '800' : '600'} style={{ flex: 1 }}>
                  {opt.label}
                </AppText>
                {active ? <Ionicons name="checkmark-circle" size={18} color="#E7BA68" /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ) : mode === 'language' ? (
        <View style={{ gap: 8 }}>
          {(
            [
              { key: 'en', label: 'English' },
              { key: 'ta', label: 'தமிழ் (Tamil)' }
            ] as const
          ).map(opt => {
            const active = language === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                onPress={() => {
                  onSelectLanguage(opt.key);
                  onClose();
                }}
                style={[
                  styles.optionRow,
                  active && { borderColor: '#E7BA68', backgroundColor: 'rgba(231, 186, 104, 0.14)' }
                ]}
              >
                <AppText variant="body" weight={active ? '800' : '600'} style={{ flex: 1 }}>
                  {opt.label}
                </AppText>
                {active ? <Ionicons name="checkmark-circle" size={18} color="#E7BA68" /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  walletCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 4,
    overflow: 'hidden',
    position: 'relative'
  },
  walletWatermark: {
    position: 'absolute',
    right: -12,
    bottom: -14
  },
  walletTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  walletLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  testBadge: {
    backgroundColor: '#E7BA68',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4
  },
  walletMiddle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 2
  },
  shortcutsRow: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 10
  },
  shortcutTile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 5
  },
  shortcutIconWrap: {
    position: 'relative',
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  liveDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 8,
    height: 8,
    borderRadius: 4
  },
  countPill: {
    position: 'absolute',
    top: -2,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  activeCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  activeCardBody: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(154, 141, 130, 0.3)'
  }
});
