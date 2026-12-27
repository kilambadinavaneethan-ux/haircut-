import React from 'react';
import { Platform, StyleSheet, TouchableOpacity, Vibration, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type BookingPaymentMode,
  type DualPaymentBreakdown,
  formatCompactRupees,
  type Language
} from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';

interface PaymentOptionSelectorProps {
  selectedMode: BookingPaymentMode;
  onSelectMode: (mode: BookingPaymentMode) => void;
  payAtSalonBreakdown: DualPaymentBreakdown;
  fullOnlineBreakdown: DualPaymentBreakdown;
  payAtSalonEnabled?: boolean;
  fullOnlineEnabled?: boolean;
  fullOnlineDisabledReason?: string | null;
  language?: Language;
}

export function PaymentOptionSelector({
  selectedMode,
  onSelectMode,
  payAtSalonBreakdown,
  fullOnlineBreakdown,
  payAtSalonEnabled = true,
  fullOnlineEnabled = true,
  fullOnlineDisabledReason = null,
  language = 'en'
}: PaymentOptionSelectorProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const handleSelect = (mode: BookingPaymentMode, enabled: boolean) => {
    if (!enabled) return;
    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate(8);
      } catch {
        // Ignore unsupported vibration hardware
      }
    }
    onSelectMode(mode);
  };

  const renderCard = (
    mode: BookingPaymentMode,
    title: string,
    subtitle: string,
    icon: 'storefront-outline' | 'card-outline',
    breakdown: DualPaymentBreakdown,
    enabled: boolean,
    disabledReason: string | null
  ) => {
    const selected = selectedMode === mode && enabled;
    const cardBg = isDark
      ? selected
        ? '#2B221E'
        : theme.colors.surface
      : selected
        ? '#FBF4E6'
        : theme.colors.surface;
    const borderColor = selected ? theme.colors.accent : theme.colors.border;

    return (
      <TouchableOpacity
        key={mode}
        activeOpacity={enabled ? 0.85 : 1}
        disabled={!enabled}
        onPress={() => handleSelect(mode, enabled)}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled: !enabled }}
        style={[
          styles.card,
          {
            backgroundColor: cardBg,
            borderColor,
            borderWidth: selected ? 1.8 : 1,
            opacity: enabled ? 1 : 0.6
          }
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardLeft}>
            <View
              style={[
                styles.radioOuter,
                {
                  borderColor: selected ? theme.colors.accent : theme.colors.borderStrong
                }
              ]}
            >
              {selected ? (
                <View style={[styles.radioInner, { backgroundColor: theme.colors.accent }]} />
              ) : null}
            </View>
            <Ionicons
              name={icon}
              size={18}
              color={selected ? theme.colors.accent : theme.colors.textSecondary}
            />
            <View style={styles.titleCol}>
              <AppText variant="caption" weight="800" color="primary">
                {title}
              </AppText>
              <AppText variant="micro" color="secondary" numberOfLines={2}>
                {subtitle}
              </AppText>
            </View>
          </View>
          <AppText variant="caption" weight="800" style={{ color: selected ? theme.colors.ink : theme.colors.text }}>
            {breakdown.payOnlineNowPaise === 0
              ? language === 'ta'
                ? '₹0 இப்போது'
                : '₹0 now'
              : `${formatCompactRupees(breakdown.payOnlineNowPaise)} ${language === 'ta' ? 'இப்போது' : 'now'}`}
          </AppText>
        </View>

        {!enabled && disabledReason ? (
          <View style={[styles.disabledNote, { backgroundColor: theme.colors.surfaceMuted }]}>
            <Ionicons name="information-circle-outline" size={14} color={theme.colors.textSecondary} />
            <AppText variant="micro" color="secondary" style={{ flex: 1 }}>
              {disabledReason}
            </AppText>
          </View>
        ) : null}

        {selected ? (
          <View style={[styles.breakdownBox, { borderTopColor: theme.colors.border }]}>
            <View style={styles.row}>
              <AppText variant="micro" color="secondary">
                {language === 'ta' ? 'சேவைத் தொகை' : 'Service amount'}
              </AppText>
              <AppText variant="micro" weight="700">
                {formatCompactRupees(breakdown.finalServicePaise)}
              </AppText>
            </View>
            <View style={styles.row}>
              <AppText variant="micro" color="secondary">
                {language === 'ta' ? 'வசதிக் கட்டணம்' : 'Convenience fee'}
              </AppText>
              <AppText
                variant="micro"
                weight="700"
                color={breakdown.feeDisplayMode === 'paid' ? 'primary' : 'success'}
              >
                {breakdown.feeDisplayMode === 'free'
                  ? language === 'ta'
                    ? 'இலவசம்'
                    : 'FREE'
                  : breakdown.feeDisplayMode === 'waived'
                    ? language === 'ta'
                      ? 'தள்ளுபடி'
                      : 'Waived'
                    : formatCompactRupees(breakdown.convenienceFeePaise)}
              </AppText>
            </View>
            <View style={styles.row}>
              <AppText variant="micro" color="secondary">
                {language === 'ta' ? 'இப்போது ஆன்லைனில்' : 'Pay online now'}
              </AppText>
              <AppText variant="micro" weight="800" style={{ color: theme.colors.ink }}>
                {formatCompactRupees(breakdown.razorpayDuePaise)}
              </AppText>
            </View>
            <View style={styles.row}>
              <AppText variant="micro" color="secondary">
                {language === 'ta' ? 'சலூனில் செலுத்த வேண்டியது' : 'Pay at salon'}
              </AppText>
              <AppText variant="micro" weight="700">
                {formatCompactRupees(breakdown.payAtSalonPaise)}
              </AppText>
            </View>
            <View style={[styles.totalDivider, { backgroundColor: theme.colors.border }]} />
            <View style={styles.row}>
              <AppText variant="caption" weight="800">
                {language === 'ta' ? 'மொத்தத் தொகை' : 'Total payable'}
              </AppText>
              <AppText variant="caption" weight="800">
                {formatCompactRupees(breakdown.grossTotalPaise)}
              </AppText>
            </View>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <AppText variant="caption" weight="800" color="primary">
        {language === 'ta' ? 'கட்டண விருப்பத்தைத் தேர்ந்தெடுக்கவும்' : 'Choose payment option'}
      </AppText>

      {renderCard(
        'pay_at_salon',
        language === 'ta' ? 'சலூனில் செலுத்துக' : 'Pay at Salon',
        language === 'ta'
          ? 'வசதிக் கட்டணத்தை மட்டும் இப்போது செலுத்தி, சேவைத் தொகையை சலூனில் செலுத்துங்கள்.'
          : 'Pay only the convenience fee now and pay for your service directly at the salon.',
        'storefront-outline',
        payAtSalonBreakdown,
        payAtSalonEnabled,
        payAtSalonEnabled ? null : 'Pay at Salon is currently unavailable.'
      )}

      {renderCard(
        'pay_full_online',
        language === 'ta' ? 'முழுத் தொகையையும் ஆன்லைனில் செலுத்துக' : 'Pay Full Amount Online',
        language === 'ta'
          ? 'இப்போதே கட்டணத்தை முடித்து தொந்தரவற்ற சலூன் அனுபவத்தைப் பெறுங்கள்.'
          : 'Complete your payment now and enjoy a hassle-free salon visit.',
        'card-outline',
        fullOnlineBreakdown,
        fullOnlineEnabled,
        fullOnlineDisabledReason
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
    marginBottom: 4
  },
  card: {
    borderRadius: 14,
    padding: 12,
    gap: 8
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  cardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  titleCol: {
    flex: 1,
    gap: 1
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5
  },
  disabledNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6
  },
  breakdownBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 4
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  totalDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 2
  }
});
