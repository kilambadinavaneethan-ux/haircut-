import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  calculateWalletDeduction,
  type CustomerWallet,
  type DualPaymentBreakdown,
  formatCompactRupees,
  formatCurrencyINR,
  getAvailableWalletBalancePaise,
  type Language,
  type Service,
  translate,
  type WalletOperatingMode
} from '@quickcut/shared';
import { AppText, Button, ModalSheet, useTheme } from '@quickcut/ui';

const FEE_INFO_TITLE_EN = 'Why a convenience fee?';
const FEE_INFO_DESC_EN =
  'This small fee helps us maintain and improve Trimly. Thank you for supporting us.';
const FEE_INFO_TITLE_TA = 'வசதிக் கட்டணம் ஏன்?';
const FEE_INFO_DESC_TA =
  'இந்தச் சிறிய கட்டணம் Trimly செயலியைப் பராமரிக்கவும் மேம்படுத்தவும் உதவுகிறது. உங்கள் ஆதரவுக்கு நன்றி.';

interface CheckoutPriceBreakdownProps {
  breakdown: DualPaymentBreakdown;
  selectedServices: Service[];
  expanded: boolean;
  onToggleExpanded: () => void;
  language?: Language;
  wallet?: CustomerWallet | null;
  walletMode?: WalletOperatingMode;
  paymentSource?: 'wallet' | 'online';
  onChangePaymentSource?: (source: 'wallet' | 'online') => void;
  onOpenAddMoney?: () => void;
}

/**
 * Single centralized checkout price breakdown rendered inside the main scrollable content.
 * Includes the compact convenience fee line with an info icon that opens a small bottom sheet.
 */
export function CheckoutPriceBreakdown({
  breakdown,
  selectedServices,
  expanded,
  onToggleExpanded,
  language = 'en',
  wallet = null,
  walletMode = 'sandbox',
  paymentSource = 'online',
  onChangePaymentSource,
  onOpenAddMoney
}: CheckoutPriceBreakdownProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const [feeInfoVisible, setFeeInfoVisible] = useState(false);

  const isFree = breakdown.feeDisplayMode === 'free';
  const isWaived = breakdown.feeDisplayMode === 'waived';
  const feeValueLabel = isFree
    ? language === 'ta'
      ? 'இலவசம்'
      : 'FREE'
    : isWaived
      ? language === 'ta'
        ? 'தள்ளுபடி'
        : 'Waived'
      : formatCompactRupees(breakdown.convenienceFeePaise);

  const availableWalletPaise = getAvailableWalletBalancePaise(wallet);
  const walletBreakdown = calculateWalletDeduction(
    wallet?.cash_paise ?? 0,
    wallet?.credits_paise ?? 0,
    breakdown.convenienceFeePaise,
    walletMode
  );

  return (
    <View style={styles.wrap}>
      {/* Inline Convenience Fee Disclosure + Toggle Row */}
      <View
        style={[
          styles.disclosureBar,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border
          }
        ]}
      >
        <View style={styles.feeInline}>
          <AppText variant="caption" color="secondary" weight="600">
            {language === 'ta' ? 'வசதிக் கட்டணம்:' : 'Convenience fee:'}{' '}
          </AppText>
          <AppText
            variant="caption"
            weight="800"
            color={isFree || isWaived ? 'success' : 'primary'}
          >
            {feeValueLabel}
          </AppText>
          {!isFree ? (
            <TouchableOpacity
              onPress={() => setFeeInfoVisible(true)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={language === 'ta' ? FEE_INFO_TITLE_TA : FEE_INFO_TITLE_EN}
              style={styles.infoBtn}
            >
              <Ionicons
                name="information-circle-outline"
                size={16}
                color={theme.colors.textSecondary}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={onToggleExpanded}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? 'Hide price breakdown' : 'View price breakdown'}
          style={styles.toggleBtn}
        >
          <AppText variant="micro" weight="700" style={{ color: theme.colors.link }}>
            {expanded
              ? language === 'ta'
                ? 'சுருக்கவும்'
                : 'Hide breakdown'
              : language === 'ta'
                ? 'விலை விவரம்'
                : 'View price breakdown'}
          </AppText>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={15}
            color={theme.colors.link}
          />
        </TouchableOpacity>
      </View>

      {/* Single Expanded Breakdown Card (collapsed by default) */}
      {expanded ? (
        <View
          style={[
            styles.expandedCard,
            {
              backgroundColor: isDark ? theme.colors.surfaceMuted : '#FFFDFA',
              borderColor: theme.colors.border
            }
          ]}
        >
          {selectedServices.length > 0 ? (
            <View style={styles.section}>
              {selectedServices.map(service => (
                <View key={service.id} style={styles.lineRow}>
                  <AppText variant="caption" color="secondary" style={styles.serviceLabel}>
                    {service.name}
                  </AppText>
                  <AppText variant="caption" weight="600">
                    {formatCompactRupees(Math.round(service.price * 100))}
                  </AppText>
                </View>
              ))}
              <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
            </View>
          ) : null}

          <View style={styles.lineRow}>
            <AppText variant="caption" color="secondary">
              {language === 'ta' ? 'சேவைத் தொகை' : 'Service amount'}
            </AppText>
            <AppText variant="caption" weight="600">
              {formatCompactRupees(breakdown.finalServicePaise)}
            </AppText>
          </View>

          <View style={styles.lineRow}>
            <AppText variant="caption" color="secondary">
              {translate('convenience_fee', language)}
            </AppText>
            <AppText
              variant="caption"
              weight="700"
              color={isFree || isWaived ? 'success' : 'primary'}
            >
              {feeValueLabel}
            </AppText>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

          <View style={styles.lineRow}>
            <AppText variant="caption" weight="800">
              {language === 'ta' ? 'மொத்தத் தொகை' : 'Total payable'}
            </AppText>
            <AppText variant="body" weight="800" color="primary">
              {formatCompactRupees(breakdown.grossTotalPaise)}
            </AppText>
          </View>

          {breakdown.walletCreditsUsedPaise > 0 ? (
            <View style={styles.lineRow}>
              <AppText variant="caption" color="success">
                {language === 'ta' ? 'Trimly கிரெடிட்ஸ்' : 'Trimly Credits applied'}
              </AppText>
              <AppText variant="caption" weight="700" color="success">
                -{formatCompactRupees(breakdown.walletCreditsUsedPaise)}
              </AppText>
            </View>
          ) : null}

          {breakdown.walletCashUsedPaise > 0 ? (
            <View style={styles.lineRow}>
              <AppText variant="caption" color="success">
                {language === 'ta' ? 'Trimly பணம்' : 'Trimly Cash applied'}
              </AppText>
              <AppText variant="caption" weight="700" color="success">
                -{formatCompactRupees(breakdown.walletCashUsedPaise)}
              </AppText>
            </View>
          ) : null}

          <View style={styles.lineRow}>
            <AppText variant="caption" color="secondary">
              {breakdown.totalWalletUsedPaise > 0
                ? language === 'ta'
                  ? 'மீதமுள்ள ஆன்லைன் தொகை'
                  : 'Remaining online payment'
                : language === 'ta'
                  ? 'இப்போது ஆன்லைனில்'
                  : 'Pay online now'}
            </AppText>
            <AppText
              variant="caption"
              weight="800"
              style={{ color: isDark ? theme.colors.accent : theme.colors.ink }}
            >
              {formatCompactRupees(
                breakdown.totalWalletUsedPaise > 0
                  ? breakdown.razorpayDuePaise
                  : breakdown.payOnlineNowPaise
              )}
            </AppText>
          </View>

          <View style={styles.lineRow}>
            <AppText variant="caption" color="secondary">
              {language === 'ta' ? 'சலூனில் செலுத்த வேண்டியது' : 'Pay at salon'}
            </AppText>
            <AppText variant="caption" weight="600">
              {formatCompactRupees(breakdown.payAtSalonPaise)}
            </AppText>
          </View>

          {!isFree && wallet && onChangePaymentSource ? (
            <View style={[styles.walletSection, { borderTopColor: theme.colors.border }]}>
              <AppText variant="micro" color="secondary" weight="700">
                PAY CONVENIENCE FEE USING ({formatCurrencyINR(availableWalletPaise, 2)} AVAILABLE)
              </AppText>
              <View style={styles.paySourceRow}>
                <TouchableOpacity
                  style={[
                    styles.paySourceChip,
                    { borderColor: theme.colors.borderStrong },
                    paymentSource === 'wallet' && {
                      backgroundColor: theme.colors.accent,
                      borderColor: theme.colors.accent
                    }
                  ]}
                  onPress={() => onChangePaymentSource('wallet')}
                  activeOpacity={0.8}
                >
                  <AppText
                    variant="caption"
                    weight="700"
                    style={{
                      color:
                        paymentSource === 'wallet'
                          ? theme.colors.accentForeground
                          : theme.colors.text
                    }}
                  >
                    Trimly Wallet
                  </AppText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.paySourceChip,
                    { borderColor: theme.colors.borderStrong },
                    paymentSource === 'online' && {
                      backgroundColor: theme.colors.accent,
                      borderColor: theme.colors.accent
                    }
                  ]}
                  onPress={() => onChangePaymentSource('online')}
                  activeOpacity={0.8}
                >
                  <AppText
                    variant="caption"
                    weight="700"
                    style={{
                      color:
                        paymentSource === 'online'
                          ? theme.colors.accentForeground
                          : theme.colors.text
                    }}
                  >
                    Online Payment
                  </AppText>
                </TouchableOpacity>
              </View>
              {paymentSource === 'wallet' ? (
                walletBreakdown.canPay ? (
                  <AppText variant="micro" color="secondary">
                    Uses {formatCurrencyINR(walletBreakdown.creditsUsedPaise, 2)} Credits +{' '}
                    {formatCurrencyINR(walletBreakdown.cashUsedPaise, 2)} Cash
                  </AppText>
                ) : (
                  <View style={styles.insufficientRow}>
                    <AppText variant="micro" color="danger">
                      Insufficient wallet balance.
                    </AppText>
                    {onOpenAddMoney ? (
                      <TouchableOpacity onPress={onOpenAddMoney}>
                        <AppText variant="micro" weight="800" color="accent">
                          Add Money
                        </AppText>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                )
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Convenience Fee Info Bottom Sheet */}
      <ModalSheet
        visible={feeInfoVisible}
        onClose={() => setFeeInfoVisible(false)}
        title={language === 'ta' ? FEE_INFO_TITLE_TA : FEE_INFO_TITLE_EN}
        snapPoint="40%"
      >
        <View style={styles.sheetBody}>
          <AppText variant="body" color="secondary" style={styles.sheetDesc}>
            {language === 'ta' ? FEE_INFO_DESC_TA : FEE_INFO_DESC_EN}
          </AppText>
          <View
            style={[
              styles.feeBadgeBox,
              {
                backgroundColor: isDark ? theme.colors.surfaceMuted : '#FBF4E6',
                borderColor: isDark ? theme.colors.border : '#E9D9B8'
              }
            ]}
          >
            <AppText variant="caption" color="secondary">
              {language === 'ta' ? 'தற்போதைய வசதிக் கட்டணம்' : 'Current convenience fee'}
            </AppText>
            <AppText
              variant="body"
              weight="800"
              color={isFree || isWaived ? 'success' : 'primary'}
            >
              {feeValueLabel}
            </AppText>
          </View>
          <Button
            label={language === 'ta' ? 'புரிந்தது' : 'Got it'}
            variant="primary"
            fullWidth
            onPress={() => setFeeInfoVisible(false)}
          />
        </View>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8
  },
  disclosureBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    flexWrap: 'wrap'
  },
  feeInline: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1
  },
  infoBtn: {
    marginLeft: 5,
    padding: 2
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3
  },
  expandedCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6
  },
  section: {
    gap: 5
  },
  serviceLabel: {
    flexGrow: 1,
    flexBasis: 120,
    paddingRight: 8
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 3
  },
  walletSection: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6
  },
  paySourceRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap'
  },
  paySourceChip: {
    flexGrow: 1,
    flexBasis: 118,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10
  },
  insufficientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  sheetBody: {
    gap: 14,
    paddingBottom: 8
  },
  sheetDesc: {
    lineHeight: 22
  },
  feeBadgeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1
  }
});
