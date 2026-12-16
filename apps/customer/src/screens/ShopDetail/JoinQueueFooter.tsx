import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  calculateWalletDeduction,
  CheckoutError,
  type CustomerWallet,
  formatCurrencyINR,
  getAvailableWalletBalancePaise,
  type MultiServiceBookingSummary,
  type Service,
  type ShopOpenEvaluation,
  type WalletOperatingMode
} from '@quickcut/shared';
import { AppText, Button, ErrorBanner, useTheme } from '@quickcut/ui';
import type { BookingMode } from '../../hooks/useShopDetail';
import { buildPaymentBreakdown, resolveFooterActionState } from '../../utils/salonBookingUi';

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
  onOpenAddMoney
}: JoinQueueFooterProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);

  const effectiveFee = fee == null ? null : feesEnabled ? fee : 0;
  const feePaise = effectiveFee ?? 0;
  const availableWalletPaise = getAvailableWalletBalancePaise(wallet);
  const walletBreakdown = calculateWalletDeduction(
    wallet?.cash_paise ?? 0,
    wallet?.credits_paise ?? 0,
    feePaise,
    walletMode
  );

  const actionState = resolveFooterActionState({
    fee: effectiveFee,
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
        feePaise: effectiveFee
      })
    : null;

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

  return (
    <View style={styles.footerStack}>
      {renderCheckoutError()}

      {actionState.actionKind === 'view_queue' ? (
        <AppText variant="caption" color="secondary" numberOfLines={2}>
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

      {breakdown ? (
        <View>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setExpanded(prev => !prev)}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Hide price breakdown' : 'Show detailed price breakdown'}
            style={styles.summaryToggle}
          >
            <View style={styles.summaryTopRow}>
              <AppText variant="caption" weight="700">
                {breakdown.serviceCountLabel} · {durationText}
              </AppText>
              <AppText variant="body" weight="800">
                {breakdown.subtotalText}
              </AppText>
            </View>

            <View style={styles.summaryBottomRow}>
              <AppText
                variant="caption"
                weight="600"
                color={breakdown.isFreeFee ? 'success' : 'secondary'}
              >
                {breakdown.isFreeFee
                  ? 'Convenience fee: FREE'
                  : `Trimly fee payable now: ${breakdown.feeText}`}
              </AppText>
              <Ionicons
                name={expanded ? 'chevron-down' : 'chevron-up'}
                size={16}
                color={theme.colors.textSecondary}
              />
            </View>
          </TouchableOpacity>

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

              {breakdown.isFreeFee ? (
                <>
                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" color="secondary">
                      Service subtotal
                    </AppText>
                    <AppText variant="caption" weight="600">
                      {breakdown.subtotalText}
                    </AppText>
                  </View>
                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" color="secondary">
                      Trimly convenience fee
                    </AppText>
                    <AppText variant="caption" weight="700" color="success">
                      FREE
                    </AppText>
                  </View>
                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" color="secondary">
                      Total payable at salon
                    </AppText>
                    <AppText variant="caption" weight="700">
                      {breakdown.payAtSalonText}
                    </AppText>
                  </View>
                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" weight="700">
                      Total customer cost
                    </AppText>
                    <AppText variant="body" weight="800" color="ink">
                      {breakdown.totalCustomerCostText}
                    </AppText>
                  </View>

                  {wallet && onChangePaymentSource ? (
                    <View style={styles.walletPaySection}>
                      <AppText variant="micro" color="secondary" weight="700">
                        PAY CONVENIENCE FEE USING ({formatCurrencyINR(availableWalletPaise, 2)} AVAILABLE)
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
                </>
              ) : (
                <>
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
                      Pay at salon
                    </AppText>
                    <AppText variant="caption" weight="600">
                      {breakdown.payAtSalonText}
                    </AppText>
                  </View>
                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" color="secondary">
                      Trimly fee payable now
                    </AppText>
                    <AppText variant="caption" weight="700" color="accent">
                      {breakdown.payNowText}
                    </AppText>
                  </View>
                  <View style={styles.breakdownRow}>
                    <AppText variant="caption" weight="700">
                      Total customer cost
                    </AppText>
                    <AppText variant="body" weight="800" color="ink">
                      {breakdown.totalCustomerCostText}
                    </AppText>
                  </View>

                  {wallet && onChangePaymentSource ? (
                    <View style={styles.walletPaySection}>
                      <AppText variant="micro" color="secondary" weight="700">
                        PAY CONVENIENCE FEE USING ({formatCurrencyINR(availableWalletPaise, 2)} AVAILABLE)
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
                </>
              )}
            </View>
          ) : null}
        </View>
      ) : null}

      <Button
        label={actionState.label}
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  closedNoticeText: {
    flex: 1
  },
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  summaryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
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
  serviceLabel: {
    flex: 1,
    paddingRight: 8
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 2
  },
  breakdownRow: {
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
  paySourceRow: {
    flexDirection: 'row',
    gap: 8
  },
  paySourceChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D6CBBF',
    backgroundColor: '#FAF8F3'
  },
  paySourceActive: {
    backgroundColor: '#3B2115',
    borderColor: '#3B2115'
  },
  insufficientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  }
});
