import React, { useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type BookingPaymentMode,
  buildDualCheckoutButtonLabel,
  calculateDualPaymentBreakdown,
  calculateWalletDeduction,
  CheckoutError,
  type CustomerWallet,
  formatCurrencyINR,
  getAvailableWalletBalancePaise,
  type MultiServiceBookingSummary,
  type Service,
  type ShopOpenEvaluation,
  translate,
  type WalletOperatingMode
} from '@quickcut/shared';
import {
  useResponsiveLayout,
  AppText,
  Button,
  ErrorBanner,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import type { BookingMode } from '../../hooks/useShopDetail';
import { buildPaymentBreakdown, resolveFooterActionState } from '../../utils/salonBookingUi';
import { PaymentOptionSelector } from './PaymentOptionSelector';

interface JoinQueueFooterProps {
  fee: number | null;
  feesEnabled: boolean;
  bookingMode: BookingMode;
  selectedSlotIso: string | null;
  openEvaluation: ShopOpenEvaluation;
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  selectedServices?: Service[];
  multiSummary: MultiServiceBookingSummary;
  isJoining: boolean;
  checkoutError: CheckoutError | null;
  notifyRequested: boolean;
  onNotifyWhenOpen: () => void;
  onRefreshCatalog: () => void;
  onClearCheckoutError: () => void;
  onJoinQueue: () => void;
  onNavigateToLiveQueue?: () => void;
  onNavigateToHistory?: () => void;
  wallet?: CustomerWallet | null;
  walletMode?: WalletOperatingMode;
  paymentSource?: 'wallet' | 'online';
  onChangePaymentSource?: (source: 'wallet' | 'online') => void;
  onOpenAddMoney?: () => void;
  bookingPaymentMode?: BookingPaymentMode;
  onChangeBookingPaymentMode?: (mode: BookingPaymentMode) => void;
  fullOnlineEnabled?: boolean;
  fullOnlineDisabledReason?: string | null;
}

export function JoinQueueFooter({
  fee,
  feesEnabled,
  bookingMode,
  selectedSlotIso,
  openEvaluation,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  selectedServices = [],
  multiSummary,
  isJoining,
  checkoutError,
  notifyRequested,
  onNotifyWhenOpen,
  onRefreshCatalog,
  onClearCheckoutError,
  onJoinQueue,
  onNavigateToLiveQueue,
  onNavigateToHistory,
  wallet = null,
  walletMode = 'sandbox',
  paymentSource = 'online',
  onChangePaymentSource,
  onOpenAddMoney,
  bookingPaymentMode,
  onChangeBookingPaymentMode,
  fullOnlineEnabled = false,
  fullOnlineDisabledReason = 'Online service payments are enabled once salon bank verification is complete.'
}: JoinQueueFooterProps) {
  const theme = useTheme();
  const { stack, short, usableHeight } = useResponsiveLayout();
  const Summary = stack || short ? View : ScrollView;
  const { display } = usePreferences();
  const lang = display.language;
  const [expanded, setExpanded] = useState(false);
  const [localPaymentMode, setLocalPaymentMode] = useState<BookingPaymentMode>('pay_at_salon');
  const activePaymentMode = bookingPaymentMode ?? localPaymentMode;
  const handleSelectPaymentMode = (next: BookingPaymentMode) => {
    setLocalPaymentMode(next);
    onChangeBookingPaymentMode?.(next);
  };

  const effectiveFee = fee == null ? null : feesEnabled ? fee : 0;
  const feePaise = effectiveFee ?? 0;
  const availableWalletPaise = getAvailableWalletBalancePaise(wallet);
  const walletBreakdown = calculateWalletDeduction(
    wallet?.cash_paise ?? 0,
    wallet?.credits_paise ?? 0,
    feePaise,
    walletMode
  );
  const creditsWaived = Boolean(
    effectiveFee != null &&
    effectiveFee > 0 &&
    paymentSource === 'wallet' &&
    walletBreakdown.canPay &&
    walletBreakdown.creditsUsedPaise >= effectiveFee &&
    walletBreakdown.cashUsedPaise === 0
  );

  const actionState = resolveFooterActionState({
    fee: effectiveFee,
    creditsWaived,
    bookingMode,
    selectedSlotIso,
    openEvaluation,
    hasActiveTicket,
    serviceCount: multiSummary.serviceCount,
    isJoining
  });

  const renderCheckoutError = () => {
    if (!checkoutError) return null;

    let retryLabel = 'Retry';
    let onAction: (() => void) | undefined = onJoinQueue;

    if (checkoutError.suggestRefreshPrices) {
      retryLabel = 'Refresh Prices';
      onAction = onRefreshCatalog;
    } else if (checkoutError.code === 'ALREADY_QUEUED' && onNavigateToLiveQueue) {
      retryLabel = 'My Queue';
      onAction = onNavigateToLiveQueue;
    } else if (checkoutError.suggestHistory && onNavigateToHistory) {
      retryLabel = 'History';
      onAction = onNavigateToHistory;
    } else if (!checkoutError.canRetry) {
      retryLabel = 'Dismiss';
      onAction = onClearCheckoutError;
    }

    return (
      <ErrorBanner message={checkoutError.message} retryLabel={retryLabel} onRetry={onAction} />
    );
  };

  const showLoadingFeeRow =
    actionState.actionKind === 'loading_price' &&
    multiSummary.serviceCount > 0 &&
    effectiveFee == null;

  const showSummary =
    actionState.actionKind !== 'view_queue' &&
    actionState.actionKind !== 'closed' &&
    actionState.actionKind !== 'paused' &&
    multiSummary.serviceCount > 0 &&
    effectiveFee != null;

  const breakdown = showSummary
    ? buildPaymentBreakdown({
        serviceCount: multiSummary.serviceCount,
        serviceSubtotalPaise: multiSummary.finalServicePaise,
        feePaise: effectiveFee,
        creditsWaived,
        lang
      })
    : null;

  const payAtSalonBreakdown = showSummary
    ? calculateDualPaymentBreakdown({
        serviceAmountPaise: multiSummary.finalServicePaise,
        convenienceFeePaise: effectiveFee,
        feesEnabled,
        paymentMode: 'pay_at_salon',
        walletCashAvailablePaise: wallet?.cash_paise ?? 0,
        walletCreditsAvailablePaise: wallet?.credits_paise ?? 0,
        useWallet: paymentSource === 'wallet'
      })
    : null;

  const fullOnlineBreakdown = showSummary
    ? calculateDualPaymentBreakdown({
        serviceAmountPaise: multiSummary.finalServicePaise,
        convenienceFeePaise: effectiveFee,
        feesEnabled,
        paymentMode: 'pay_full_online',
        walletCashAvailablePaise: wallet?.cash_paise ?? 0,
        walletCreditsAvailablePaise: wallet?.credits_paise ?? 0,
        useWallet: paymentSource === 'wallet'
      })
    : null;

  const effectiveActiveBreakdown =
    activePaymentMode === 'pay_full_online' && fullOnlineEnabled
      ? fullOnlineBreakdown
      : payAtSalonBreakdown;

  const ctaButtonLabel =
    actionState.actionKind === 'submit_booking' && effectiveActiveBreakdown
      ? buildDualCheckoutButtonLabel({
          paymentMode: effectiveActiveBreakdown.paymentMode,
          bookingKind: bookingMode,
          razorpayDuePaise: effectiveActiveBreakdown.razorpayDuePaise,
          totalOnlineNowPaise: effectiveActiveBreakdown.payOnlineNowPaise,
          busy: isJoining
        })
      : actionState.label;

  const durationText = `${multiSummary.totalDurationMinutes} min`;

  const handlePrimaryPress = () => {
    if (actionState.actionKind === 'view_queue') {
      onNavigateToLiveQueue?.();
      return;
    }
    onJoinQueue();
  };

  const buttonDisabled =
    actionState.disabled || (actionState.actionKind === 'view_queue' && !onNavigateToLiveQueue);

  const feeToneColor =
    breakdown && (breakdown.feeState === 'free' || breakdown.feeState === 'waived')
      ? 'success'
      : 'secondary';

  return (
    <View style={styles.footerStack}>
      <Summary style={!stack && !short ? { maxHeight: usableHeight * 0.38 } : undefined}>
        <View style={styles.footerStack}>
          {renderCheckoutError()}

          {actionState.actionKind === 'view_queue' ? (
            <AppText variant="caption" color="secondary">
              Active ticket #{activeTicketNumber ?? '—'} at {activeShopName || 'another salon'}.
              Complete or leave it before joining another live queue.
            </AppText>
          ) : null}

          {(actionState.actionKind === 'closed' || actionState.actionKind === 'paused') &&
          openEvaluation.bannerMessage ? (
            <View style={styles.closedNoticeRow}>
              <AppText variant="caption" color="secondary" style={styles.closedNoticeText}>
                {openEvaluation.bannerMessage}
              </AppText>
              {openEvaluation.reason === 'outside_hours' ? (
                <TouchableOpacity
                  activeOpacity={0.75}
                  disabled={notifyRequested}
                  onPress={onNotifyWhenOpen}
                  accessibilityRole="button"
                  style={[
                    styles.notifyChip,
                    {
                      borderColor: theme.colors.borderStrong,
                      backgroundColor: notifyRequested
                        ? theme.colors.surfaceMuted
                        : theme.colors.surface
                    }
                  ]}
                >
                  <Ionicons
                    name={notifyRequested ? 'checkmark-circle-outline' : 'notifications-outline'}
                    size={14}
                    color={theme.colors.ink}
                  />
                  <AppText variant="micro" weight="700" color="ink">
                    {notifyRequested ? 'Reminder Set' : 'Notify Me'}
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {showLoadingFeeRow ? (
            <View style={styles.summaryBottomRow}>
              <AppText variant="caption" color="muted">
                {translate('convenience_fee_loading', lang)}
              </AppText>
            </View>
          ) : null}

          {payAtSalonBreakdown && fullOnlineBreakdown ? (
            <PaymentOptionSelector
              selectedMode={fullOnlineEnabled ? activePaymentMode : 'pay_at_salon'}
              onSelectMode={handleSelectPaymentMode}
              payAtSalonBreakdown={payAtSalonBreakdown}
              fullOnlineBreakdown={fullOnlineBreakdown}
              fullOnlineEnabled={fullOnlineEnabled}
              fullOnlineDisabledReason={fullOnlineDisabledReason}
              language={lang}
            />
          ) : null}

          {breakdown ? (
            <View>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setExpanded(prev => !prev)}
                accessibilityRole="button"
                accessibilityLabel={
                  expanded ? 'Hide price breakdown' : 'Show detailed price breakdown'
                }
                style={styles.summaryToggle}
              >
                <View style={styles.summaryTopRow}>
                  <AppText variant="caption" weight="700">
                    {breakdown.serviceCountLabel} · {durationText}
                  </AppText>
                  <AppText variant="body" weight="800">
                    {breakdown.totalCustomerCostText}
                  </AppText>
                </View>

                <View style={styles.summaryBottomRow}>
                  <AppText
                    variant="caption"
                    weight={breakdown.showFeeNote ? '700' : '600'}
                    color={feeToneColor}
                    style={styles.feeLineText}
                  >
                    {breakdown.feeSummaryLine}
                  </AppText>
                  <Ionicons
                    name={expanded ? 'chevron-down' : 'chevron-up'}
                    size={16}
                    color={theme.colors.textSecondary}
                  />
                </View>
              </TouchableOpacity>

              {breakdown.showFeeNote && breakdown.feeNoteText ? (
                <View
                  style={[
                    styles.feeNoteBox,
                    {
                      backgroundColor:
                        theme.mode === 'dark' ? theme.colors.surfaceMuted : '#FBF4E6',
                      borderColor: theme.mode === 'dark' ? theme.colors.border : '#E9D9B8'
                    }
                  ]}
                >
                  <AppText variant="micro" color="secondary" style={styles.feeNoteText}>
                    {breakdown.feeNoteText}
                  </AppText>
                </View>
              ) : null}

              {expanded ? (
                <View
                  style={[
                    styles.expandedBox,
                    {
                      backgroundColor: theme.colors.surfaceMuted,
                      borderColor: theme.colors.border
                    }
                  ]}
                >
                  {selectedServices.length > 0 ? (
                    <View style={styles.selectedList}>
                      <AppText variant="micro" weight="700" color="muted">
                        Selected services:
                      </AppText>
                      {selectedServices.map(service => (
                        <View key={service.id} style={styles.breakdownRow}>
                          <AppText variant="caption" color="secondary" style={styles.serviceLabel}>
                            {service.name}
                          </AppText>
                          <AppText variant="caption" weight="600">
                            ₹{service.price}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" color="secondary">
                      Service amount
                    </AppText>
                    <AppText variant="caption" weight="600">
                      {breakdown.subtotalText}
                    </AppText>
                  </View>

                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" color="secondary">
                      {translate('convenience_fee', lang)}
                    </AppText>
                    <AppText
                      variant="caption"
                      weight="700"
                      color={breakdown.feeState === 'paid' ? 'accent' : 'success'}
                    >
                      {breakdown.feeText}
                    </AppText>
                  </View>

                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" color="secondary">
                      Payable at salon
                    </AppText>
                    <AppText variant="caption" weight="600">
                      {breakdown.payAtSalonText}
                    </AppText>
                  </View>

                  {breakdown.payNowText ? (
                    <View style={styles.breakdownRow}>
                      <AppText variant="caption" color="secondary">
                        Payable online now
                      </AppText>
                      <AppText variant="caption" weight="700" color="accent">
                        {breakdown.payNowText}
                      </AppText>
                    </View>
                  ) : null}

                  <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" weight="700">
                      Total payable
                    </AppText>
                    <AppText variant="body" weight="800" color="ink">
                      {breakdown.totalCustomerCostText}
                    </AppText>
                  </View>

                  {!breakdown.isFreeFee && wallet && onChangePaymentSource ? (
                    <View style={styles.walletPaySection}>
                      <AppText variant="micro" color="secondary" weight="700">
                        PAY CONVENIENCE FEE USING ({formatCurrencyINR(availableWalletPaise, 2)}{' '}
                        AVAILABLE)
                      </AppText>
                      <View style={styles.paySourceRow}>
                        <TouchableOpacity
                          style={[
                            styles.paySourceChip,
                            paymentSource === 'wallet' ? styles.paySourceActive : null
                          ]}
                          onPress={() => onChangePaymentSource('wallet')}
                          activeOpacity={0.8}
                        >
                          <AppText
                            variant="caption"
                            weight="700"
                            style={{ color: paymentSource === 'wallet' ? '#FFFFFF' : '#3B2115' }}
                          >
                            Trimly Wallet
                          </AppText>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.paySourceChip,
                            paymentSource === 'online' ? styles.paySourceActive : null
                          ]}
                          onPress={() => onChangePaymentSource('online')}
                          activeOpacity={0.8}
                        >
                          <AppText
                            variant="caption"
                            weight="700"
                            style={{ color: paymentSource === 'online' ? '#FFFFFF' : '#3B2115' }}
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
            </View>
          ) : null}
        </View>
      </Summary>
      <Button
        label={ctaButtonLabel}
        variant={actionState.actionKind === 'view_queue' ? 'outline' : 'primary'}
        size="lg"
        loading={isJoining}
        disabled={buttonDisabled}
        fullWidth
        onPress={handlePrimaryPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  footerStack: {
    gap: 10
  },
  closedNoticeRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  closedNoticeText: { flexGrow: 1, flexBasis: 154 },
  notifyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1
  },
  summaryToggle: {
    gap: 3
  },
  summaryTopRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  summaryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  feeLineText: {
    flex: 1
  },
  feeNoteBox: {
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1
  },
  feeNoteText: {
    lineHeight: 16
  },
  expandedBox: {
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 6
  },
  selectedList: {
    gap: 4
  },
  serviceLabel: { flexGrow: 1, flexBasis: 112, paddingRight: 8 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 2
  },
  breakdownRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  walletPaySection: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#D6CBBF',
    gap: 6
  },
  paySourceRow: { flexWrap: 'wrap', flexDirection: 'row', gap: 8 },
  paySourceChip: {
    flexGrow: 1,
    flexBasis: 120,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D6CBBF',
    backgroundColor: 'transparent'
  },
  paySourceActive: {
    backgroundColor: '#3B2115',
    borderColor: '#3B2115'
  },
  insufficientRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  }
});
