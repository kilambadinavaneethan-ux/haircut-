import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type BookingPaymentMode,
  buildWalletCheckoutButtonLabel,
  type CheckoutError,
  type DualPaymentBreakdown,
  formatCompactRupees,
  type MultiServiceBookingSummary,
  type ShopOpenEvaluation,
  translate
} from '@quickcut/shared';
import {
  AppText,
  Button,
  ChangeHighlight,
  ErrorBanner,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import type { BookingMode } from '../../hooks/useShopDetail';
import { resolveFooterActionState } from '../../utils/salonBookingUi';

interface JoinQueueFooterProps {
  fee: number | null;
  feesEnabled: boolean;
  bookingMode: BookingMode;
  selectedSlotIso: string | null;
  openEvaluation: ShopOpenEvaluation;
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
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
  activeBreakdown: DualPaymentBreakdown | null;
  bookingPaymentMode?: BookingPaymentMode;
  creditsWaived?: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
}

/**
 * Compact fixed bottom checkout footer: displays only the 2-line payment summary
 * (linked to the single scrollable price breakdown) and the primary confirmation CTA.
 * Zero nested ScrollViews, zero oversized payment cards, zero duplicate breakdowns.
 */
export function JoinQueueFooter({
  fee,
  feesEnabled,
  bookingMode,
  selectedSlotIso,
  openEvaluation,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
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
  activeBreakdown,
  bookingPaymentMode = 'pay_at_salon',
  creditsWaived = false,
  expanded,
  onToggleExpanded
}: JoinQueueFooterProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;

  const effectiveFee = fee == null ? null : feesEnabled ? fee : 0;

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

  const showCompactSummary =
    actionState.actionKind !== 'view_queue' &&
    actionState.actionKind !== 'closed' &&
    actionState.actionKind !== 'paused' &&
    multiSummary.serviceCount > 0 &&
    activeBreakdown != null;

  const serviceCountLabel =
    multiSummary.serviceCount === 1
      ? '1 service'
      : `${multiSummary.serviceCount} services`;
  const durationText = `${multiSummary.totalDurationMinutes} min`;

  const ctaButtonLabel =
    actionState.actionKind === 'submit_booking' && activeBreakdown
      ? buildWalletCheckoutButtonLabel({
          bookingKind: bookingMode,
          totalWalletUsedPaise: activeBreakdown.totalWalletUsedPaise,
          razorpayDuePaise: activeBreakdown.razorpayDuePaise,
          busy: isJoining
        })
      : actionState.label;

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

      {showLoadingFeeRow ? (
        <AppText variant="caption" color="muted">
          {translate('convenience_fee_loading', lang)}
        </AppText>
      ) : null}

      {showCompactSummary && activeBreakdown ? (
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={onToggleExpanded}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? 'Hide price breakdown' : 'View price breakdown'}
          style={styles.summaryRow}
        >
          <View style={styles.topLine}>
            <AppText variant="caption" weight="700" color="primary">
              {serviceCountLabel} • {durationText}
            </AppText>
            <ChangeHighlight changeKey={activeBreakdown.grossTotalPaise}>
              <AppText variant="body" weight="800" color="primary">
                {formatCompactRupees(activeBreakdown.grossTotalPaise)}
              </AppText>
            </ChangeHighlight>
          </View>

          <View style={styles.bottomLine}>
            <AppText variant="micro" color="secondary" numberOfLines={1} style={styles.splitText}>
              {activeBreakdown.totalWalletUsedPaise > 0
                ? lang === 'ta'
                  ? `பணப்பை ${formatCompactRupees(activeBreakdown.totalWalletUsedPaise)} • இப்போது ${formatCompactRupees(activeBreakdown.razorpayDuePaise)}`
                  : `Wallet ${formatCompactRupees(activeBreakdown.totalWalletUsedPaise)} • Pay ${formatCompactRupees(activeBreakdown.razorpayDuePaise)} • Salon ${formatCompactRupees(activeBreakdown.payAtSalonPaise)}`
                : lang === 'ta'
                  ? `இப்போது ${formatCompactRupees(activeBreakdown.payOnlineNowPaise)} • சலூனில் ${formatCompactRupees(activeBreakdown.payAtSalonPaise)}`
                  : `Pay now ${formatCompactRupees(activeBreakdown.payOnlineNowPaise)} • At salon ${formatCompactRupees(activeBreakdown.payAtSalonPaise)}`}
            </AppText>
            <Ionicons
              name={expanded ? 'chevron-down' : 'chevron-up'}
              size={16}
              color={theme.colors.textSecondary}
            />
          </View>
        </TouchableOpacity>
      ) : null}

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
    gap: 8
  },
  closedNoticeRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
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
  summaryRow: {
    gap: 2
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  splitText: {
    flex: 1
  }
});
