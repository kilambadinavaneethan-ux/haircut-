import { openShopDirections } from '../../utils/geo';
import React, { useMemo } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { generateQueueQRPayload, QueueEntryWithDetails } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  Screen,
  SectionCard,
  showConfirmDialog,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { QRCodeDisplay } from '../../components/QRCodeDisplay';
import type { ActiveTicketViewState } from '../../hooks/useActiveTicket';
import { useLiveQueue } from '../../hooks/useLiveQueue';
import type { NotifyTurnOptions } from '../../services/notifications';
import type { PendingPaymentOrder } from '../../services/queueService';
import { checkoutUrl } from '../../utils/queueState';
import { LiveTicketHero } from './LiveTicketHero';

interface LiveQueueScreenProps {
  ticketState: ActiveTicketViewState;
  activeEntry: QueueEntryWithDetails | null;
  pendingOrder: PendingPaymentOrder | null;
  ticketError: boolean;
  errorMessage: string | null;
  paymentActionError: string | null;
  loadingTicket?: boolean;
  checkingPayment?: boolean;
  lastSyncedAt?: number | null;
  autoRefreshEnabled?: boolean;
  alertOptions?: NotifyTurnOptions;
  onRefresh: (options?: { silent?: boolean }) => Promise<void>;
  onCheckPaymentStatus: () => Promise<void>;
  onCancelPendingOrder: () => Promise<void>;
  onNavigateToShops: () => void;
  onNavigateToHistory: () => void;
  onSignOut: () => Promise<void>;
}

export function LiveQueueScreen({
  ticketState,
  activeEntry,
  pendingOrder,
  ticketError,
  errorMessage: ticketFetchErrorMessage,
  paymentActionError,
  checkingPayment = false,
  lastSyncedAt = null,
  autoRefreshEnabled = true,
  alertOptions,
  onRefresh,
  onCheckPaymentStatus,
  onCancelPendingOrder,
  onNavigateToShops,
  onNavigateToHistory,
  onSignOut
}: LiveQueueScreenProps) {
  const theme = useTheme();
  const {
    peopleAhead,
    estimatedMinutes,
    lastUpdatedAt,
    refreshing,
    cancelling,
    errorMessage,
    handlePullRefresh,
    leaveQueue,
    retrySync
  } = useLiveQueue(activeEntry, onRefresh, autoRefreshEnabled, alertOptions);

  const handleLeavePress = () => {
    showConfirmDialog({
      title: 'Leave Queue',
      message: 'Are you sure you want to surrender your spot in line?',
      confirmLabel: 'Leave Queue',
      cancelLabel: 'Keep Spot',
      destructive: true,
      onConfirm: async () => {
        try {
          await leaveQueue();
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Could not leave queue';
          Alert.alert('Error', message);
        }
      }
    });
  };

  const activeEntryId = activeEntry?.id;
  const activeShopId = activeEntry?.shop_id;
  const activeQrToken = activeEntry?.qr_code_token;
  const activeCreatedAt = activeEntry?.created_at;

  const qrPayload = useMemo(() => {
    if (!activeEntryId || !activeShopId || !activeQrToken) return '';
    const parsedCreatedAt = activeCreatedAt ? Date.parse(activeCreatedAt) : Number.NaN;
    const stableTimestamp = Number.isFinite(parsedCreatedAt) ? parsedCreatedAt : 0;
    return generateQueueQRPayload(activeEntryId, activeShopId, activeQrToken, stableTimestamp);
  }, [activeEntryId, activeShopId, activeQrToken, activeCreatedAt]);

  // STATE 1: LOADING
  if (ticketState === 'loading') {
    return (
      <Screen
        paddingTop={16}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
        edges={['left', 'right']}
      >
        <View style={styles.stateContainer}>
          <Card style={styles.skeletonCard}>
            <AppText variant="subheading" weight="700">
              Checking your queue ticket...
            </AppText>
            <LoadingSkeleton lines={5} height={24} />
          </Card>
        </View>
      </Screen>
    );
  }

  // STATE 3: PAYMENT PENDING OR REFUND IN PROGRESS
  if (ticketState === 'payment_pending' && pendingOrder) {
    const isRefunding =
      pendingOrder.status === 'refund_pending' || pendingOrder.status === 'refunding';
    return (
      <Screen
        scroll
        refreshing={checkingPayment}
        onRefresh={() => void onCheckPaymentStatus()}
        paddingTop={16}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
        edges={['left', 'right']}
      >
        <View style={styles.stateContainer}>
          <Card style={styles.pendingCard}>
            <StatusPill
              label={isRefunding ? 'Refund Pending' : 'Verification Pending'}
              tone="warning"
              icon="time-outline"
            />
            <AppText variant="heading" weight="800">
              {isRefunding
                ? 'Your convenience fee refund is in progress.'
                : 'Your payment is being verified.'}
            </AppText>
            <AppText variant="body" color="secondary">
              {pendingOrder.shop?.name || 'QuickCut Shop'} · Convenience fee ₹
              {pendingOrder.amount_paise / 100}
            </AppText>
            <AppText variant="micro" color="muted" selectable>
              Order {pendingOrder.id}
            </AppText>
            <AppText variant="caption" color="secondary">
              {isRefunding
                ? 'A booking slot could not be confirmed (for example, the shop closed or filled during checkout), so an automatic refund has been queued.'
                : 'If you already completed payment in Razorpay, tap Check Payment Status to recover your queue ticket immediately.'}
            </AppText>

            {paymentActionError ? <ErrorBanner message={paymentActionError} /> : null}

            <Button
              label="Check Payment Status"
              variant="primary"
              icon="refresh-outline"
              loading={checkingPayment}
              fullWidth
              onPress={() => void onCheckPaymentStatus()}
            />

            {!isRefunding && pendingOrder.checkout_url ? (
              <Button
                label="Resume Razorpay Checkout"
                variant="outline"
                icon="open-outline"
                fullWidth
                onPress={async () => {
                  try {
                    await Linking.openURL(checkoutUrl(pendingOrder.checkout_url));
                  } catch {
                    Alert.alert('Checkout link expired', 'Cancel and start a fresh checkout.');
                  }
                }}
              />
            ) : null}

            <Button
              label="View Payment History"
              variant="ghost"
              icon="receipt-outline"
              fullWidth
              onPress={onNavigateToHistory}
            />

            {!isRefunding && pendingOrder.status === 'pending' ? (
              <Button
                label="Cancel Pending Checkout"
                variant="danger"
                size="sm"
                fullWidth
                onPress={() => void onCancelPendingOrder()}
              />
            ) : null}
          </Card>
        </View>
      </Screen>
    );
  }

  // STATE 5: REAL NETWORK FAILURE
  if (ticketState === 'network_error') {
    return (
      <Screen
        paddingTop={16}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
        edges={['left', 'right']}
      >
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="cloud-offline-outline"
            title="Unable to Connect"
            subtitle="Unable to connect. Please check your internet."
            actionLabel="Retry"
            onAction={() => void onRefresh()}
          />
        </View>
      </Screen>
    );
  }

  // STATE 6: SESSION EXPIRED
  if (ticketState === 'session_expired') {
    return (
      <Screen
        paddingTop={16}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
        edges={['left', 'right']}
      >
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="lock-closed-outline"
            title="Session Expired"
            subtitle={
              ticketFetchErrorMessage ||
              'Your login session has expired. Please sign in again to load your queue ticket.'
            }
            actionLabel="Sign In Again"
            onAction={() => void onSignOut()}
          />
        </View>
      </Screen>
    );
  }

  // STATE 7: DATABASE OR SERVER FAILURE
  if (ticketState === 'server_error') {
    return (
      <Screen
        paddingTop={16}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
        edges={['left', 'right']}
      >
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="server-outline"
            title="Queue Service Unavailable"
            subtitle={
              ticketFetchErrorMessage ||
              'We could not load your queue status from the server right now. Please try again.'
            }
            actionLabel="Retry"
            onAction={() => void onRefresh()}
          />
        </View>
      </Screen>
    );
  }

  // STATE 2: NO ACTIVE TICKET (EMPTY STATE)
  if (!activeEntry) {
    return (
      <Screen edges={['left', 'right']} bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}>
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="ticket-outline"
            title="No active queue"
            subtitle="Find a nearby barber shop and join a queue."
            actionLabel="Explore Barber Shops"
            onAction={onNavigateToShops}
          />
        </View>
      </Screen>
    );
  }

  // STATE 4: ACTIVE QUEUE
  const isCheckedIn = !!activeEntry.checked_in_at;
  const effectiveSyncedAt = lastUpdatedAt ?? lastSyncedAt;

  const statusTone =
    activeEntry.status === 'in_service'
      ? 'accent'
      : activeEntry.status === 'called'
        ? 'success'
        : activeEntry.status === 'skipped'
          ? 'danger'
          : isCheckedIn
            ? 'success'
            : 'warning';

  const statusLabel =
    activeEntry.status === 'in_service'
      ? 'Currently In Chair'
      : activeEntry.status === 'called'
        ? 'Called • Proceed to Chair'
        : activeEntry.status === 'skipped'
          ? 'Skipped • Check with Staff'
          : isCheckedIn
            ? 'Checked In • Ready for Cut'
            : 'Waiting in Queue';

  const statusIcon =
    activeEntry.status === 'in_service'
      ? 'cut-outline'
      : activeEntry.status === 'called'
        ? 'notifications'
        : activeEntry.status === 'skipped'
          ? 'alert-circle-outline'
          : isCheckedIn
            ? 'checkmark-circle'
            : 'time-outline';

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={handlePullRefresh}
      paddingTop={12}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
      edges={['left', 'right']}
    >
      <View style={styles.topRow}>
        <Button
          label="Back to Barbershops"
          variant="ghost"
          size="sm"
          icon="arrow-back"
          onPress={onNavigateToShops}
        />
        <StatusPill label={statusLabel} tone={statusTone} icon={statusIcon} />
      </View>

      <View style={styles.autoSyncRow}>
        <StatusPill
          label={autoRefreshEnabled ? 'Realtime live' : 'Auto-refresh OFF'}
          tone={autoRefreshEnabled ? 'success' : 'neutral'}
          icon={autoRefreshEnabled ? 'sync-outline' : 'pause-circle-outline'}
        />
        {effectiveSyncedAt ? (
          <AppText variant="micro" color="muted">
            Synced{' '}
            {new Date(effectiveSyncedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit'
            })}
          </AppText>
        ) : null}
      </View>

      {ticketError ? (
        <View style={styles.sectionSpacing}>
          <ErrorBanner
            message="Showing last known ticket status. Check connection."
            onRetry={() => void onRefresh()}
          />
        </View>
      ) : null}
      {errorMessage ? (
        <View style={styles.sectionSpacing}>
          <ErrorBanner message={errorMessage} onRetry={retrySync} />
        </View>
      ) : null}

      <View style={styles.sectionSpacing}>
        <LiveTicketHero
          entry={activeEntry}
          peopleAhead={peopleAhead}
          estimatedMinutes={estimatedMinutes}
        />
      </View>

      <View style={styles.sectionSpacing}>
        <SectionCard
          title={isCheckedIn ? 'Checked In with Barber' : 'Arrival Check-In Pass'}
          subtitle={
            isCheckedIn
              ? 'Your arrival is confirmed'
              : 'Show this QR pass to your barber upon arrival'
          }
        >
          {isCheckedIn ? (
            <View style={styles.checkedInBox}>
              <View
                style={[
                  styles.checkedInCircle,
                  {
                    backgroundColor: theme.colors.status.success.bg,
                    borderColor: theme.colors.status.success.border
                  }
                ]}
              >
                <Ionicons name="checkmark" size={28} color={theme.colors.status.success.text} />
              </View>
              <AppText variant="body" color="secondary" align="center">
                Your arrival has been verified. Please take a seat in the waiting lounge — your
                barber will call #{activeEntry.queue_number} shortly.
              </AppText>
            </View>
          ) : (
            <View style={styles.qrCenter}>
              <QRCodeDisplay value={qrPayload} size={170} label="Show this to your barber" />
            </View>
          )}
        </SectionCard>
      </View>

      {activeEntry.shop ? (
        <Button
          label="Directions to shop"
          icon="navigate-outline"
          variant="ghost"
          onPress={() => {
            if (activeEntry.shop) openShopDirections(activeEntry.shop);
          }}
        />
      ) : null}
      {activeEntry.status === 'waiting' ||
      activeEntry.status === 'called' ||
      activeEntry.status === 'skipped' ? (
        <Button
          label="Leave Queue"
          variant="danger"
          icon="exit-outline"
          loading={cancelling}
          fullWidth
          onPress={handleLeavePress}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  emptyWrap: {
    flex: 1,
    justifyContent: 'center'
  },
  stateContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 16
  },
  skeletonCard: {
    gap: 14,
    padding: 18
  },
  pendingCard: {
    gap: 12,
    padding: 18
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8
  },
  autoSyncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12
  },
  sectionSpacing: {
    marginBottom: 16
  },
  checkedInBox: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8
  },
  checkedInCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  qrCenter: {
    alignItems: 'center',
    paddingVertical: 6
  }
});
