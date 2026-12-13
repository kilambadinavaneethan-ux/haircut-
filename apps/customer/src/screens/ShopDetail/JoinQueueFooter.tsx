import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CheckoutError, Service, type ShopOpenEvaluation } from '@quickcut/shared';
import { AppText, Button, Card, ErrorBanner, StatusPill } from '@quickcut/ui';

interface JoinQueueFooterProps {
  fee: number | null;
  feesEnabled: boolean;
  openEvaluation: ShopOpenEvaluation;
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  selectedService?: Service;
  selectedServiceId: string | null;
  isJoining: boolean;
  checkoutError: CheckoutError | null;
  notifyRequested: boolean;
  onNotifyWhenOpen: () => void;
  onRefreshCatalog: () => void;
  onClearCheckoutError: () => void;
  onJoinQueue: () => void;
  onNavigateToLiveQueue?: () => void;
  onNavigateToHistory?: () => void;
}

export function JoinQueueFooter({
  fee,
  feesEnabled,
  openEvaluation,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  selectedService,
  selectedServiceId,
  isJoining,
  checkoutError,
  notifyRequested,
  onNotifyWhenOpen,
  onRefreshCatalog,
  onClearCheckoutError,
  onJoinQueue,
  onNavigateToLiveQueue,
  onNavigateToHistory
}: JoinQueueFooterProps) {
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

  if (hasActiveTicket) {
    return (
      <View style={styles.footerStack}>
        {renderCheckoutError()}
        <Card muted style={styles.activeWarningCard}>
          <AppText variant="body" weight="700">
            Ticket #{activeTicketNumber} Active
          </AppText>
          <AppText variant="caption" color="secondary">
            At {activeShopName || 'another shop'} • Complete or leave it before joining another shop
          </AppText>
          {onNavigateToLiveQueue ? (
            <Button
              label="View My Queue Ticket"
              size="sm"
              variant="outline"
              icon="ticket-outline"
              onPress={onNavigateToLiveQueue}
            />
          ) : null}
        </Card>
      </View>
    );
  }

  if (!openEvaluation.isOpen) {
    return (
      <View style={styles.footerStack}>
        {openEvaluation.bannerMessage ? (
          <Card muted style={styles.closedNoticeCard}>
            <View style={styles.closedHeaderRow}>
              <StatusPill
                label={openEvaluation.buttonLabel}
                tone={openEvaluation.reason === 'paused' ? 'warning' : 'neutral'}
                icon="time-outline"
              />
            </View>
            <AppText variant="caption" color="secondary">
              {openEvaluation.bannerMessage}
            </AppText>
          </Card>
        ) : null}

        {openEvaluation.reason === 'outside_hours' ? (
          <Button
            label={notifyRequested ? 'Reminder Set for Opening' : 'Notify Me When Open'}
            variant="outline"
            size="sm"
            icon={notifyRequested ? 'checkmark-circle-outline' : 'notifications-outline'}
            disabled={notifyRequested}
            fullWidth
            onPress={onNotifyWhenOpen}
          />
        ) : null}

        <Button
          label={openEvaluation.buttonLabel}
          variant="outline"
          icon={openEvaluation.reason === 'paused' ? 'pause-circle-outline' : 'lock-closed-outline'}
          disabled
          fullWidth
          onPress={() => undefined}
        />
      </View>
    );
  }

  const ctaLabel =
    fee == null
      ? 'Loading pricing...'
      : fee > 0
        ? 'Pay ₹' + fee / 100 + ' via Razorpay'
        : 'Join Queue';

  return (
    <View style={styles.footerStack}>
      {renderCheckoutError()}

      {selectedService && fee != null ? (
        <Card muted style={styles.breakdownCard}>
          <View style={styles.breakdownRow}>
            <AppText variant="caption" color="secondary">
              Service Amount
            </AppText>
            <AppText variant="caption" weight="700">
              ₹{selectedService.price}
            </AppText>
          </View>
          <View style={styles.breakdownRow}>
            <AppText variant="caption" color="secondary">
              {fee > 0 ? 'QuickCut Fee' : 'Convenience Fee'}
            </AppText>
            <AppText variant="caption" weight="700" color={fee === 0 ? 'success' : 'primary'}>
              {fee > 0 ? `₹${fee / 100}` : 'FREE'}
            </AppText>
          </View>
          <View style={styles.breakdownRow}>
            <AppText variant="caption" weight="700">
              {fee > 0 ? 'Total' : 'Total Payable at Shop'}
            </AppText>
            <AppText variant="caption" weight="800" color="accent">
              ₹{(Math.round(selectedService.price * 100) + fee) / 100}
            </AppText>
          </View>
          {!feesEnabled || fee === 0 ? (
            <AppText variant="micro" color="muted">
              Instant confirmation • Pay service amount directly at shop
            </AppText>
          ) : (
            <AppText variant="micro" color="muted">
              Pay ₹{fee / 100} now via Razorpay + ₹{selectedService.price} at the shop
            </AppText>
          )}
        </Card>
      ) : null}

      <Button
        label={ctaLabel}
        variant="primary"
        size="lg"
        iconRight={fee != null ? 'arrow-forward' : undefined}
        loading={isJoining}
        disabled={!selectedServiceId || fee == null || isJoining}
        fullWidth
        onPress={onJoinQueue}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  footerStack: {
    gap: 8
  },
  breakdownCard: {
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 12
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  activeWarningCard: {
    gap: 6
  },
  closedNoticeCard: {
    gap: 6
  },
  closedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center'
  }
});
