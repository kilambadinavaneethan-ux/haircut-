import { openShopDirections } from '../../utils/geo';
import React, { useMemo } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { generateQueueQRPayload, QueueEntryWithDetails } from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Screen,
  SectionCard,
  showConfirmDialog,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { QRCodeDisplay } from '../../components/QRCodeDisplay';
import { useLiveQueue } from '../../hooks/useLiveQueue';
import type { NotifyTurnOptions } from '../../services/notifications';
import { LiveTicketHero } from './LiveTicketHero';

interface LiveQueueScreenProps {
  activeEntry: QueueEntryWithDetails | null;
  ticketError: boolean;
  loadingTicket?: boolean;
  autoRefreshEnabled?: boolean;
  alertOptions?: NotifyTurnOptions;
  onRefresh: (options?: { silent?: boolean }) => Promise<void>;
  onNavigateToShops: () => void;
}

export function LiveQueueScreen({
  activeEntry,
  ticketError,
  loadingTicket = false,
  autoRefreshEnabled = true,
  alertOptions,
  onRefresh,
  onNavigateToShops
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

  if (loadingTicket && !activeEntry) {
    return (
      <Screen edges={['left', 'right']}>
        <LoadingState message="Loading your queue ticket..." />
      </Screen>
    );
  }

  if (!activeEntry && ticketError)
    return (
      <ErrorBanner
        message="Ticket unavailable. Check your connection."
        onRetry={() => onRefresh()}
      />
    );
  if (!activeEntry) {
    return (
      <Screen edges={['left', 'right']} bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}>
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="ticket-outline"
            title="No Active Queue Ticket"
            subtitle="You are not currently in any barbershop queue. Select a shop nearby to take your ticket and skip the waiting room."
            actionLabel="Find Barbershops"
            onAction={onNavigateToShops}
          />
        </View>
      </Screen>
    );
  }

  const isCheckedIn = !!activeEntry.checked_in_at;

  const statusTone =
    activeEntry.status === 'in_service' ? 'accent' : isCheckedIn ? 'success' : 'warning';

  const statusLabel =
    activeEntry.status === 'in_service'
      ? 'Currently In Chair'
      : isCheckedIn
        ? 'Checked In • Ready for Cut'
        : 'Waiting in Queue';

  const statusIcon =
    activeEntry.status === 'in_service'
      ? 'cut-outline'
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
          label={autoRefreshEnabled ? 'Auto-refresh on' : 'Auto-refresh OFF'}
          tone={autoRefreshEnabled ? 'success' : 'neutral'}
          icon={autoRefreshEnabled ? 'sync-outline' : 'pause-circle-outline'}
        />
        {lastUpdatedAt ? (
          <AppText variant="micro" color="muted">
            Updated{' '}
            {new Date(lastUpdatedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit'
            })}
          </AppText>
        ) : null}
      </View>

      {ticketError ? (
        <ErrorBanner
          message="Ticket offline. Showing last known status."
          onRetry={() => onRefresh()}
        />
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
      {activeEntry.status === 'waiting' ? (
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
