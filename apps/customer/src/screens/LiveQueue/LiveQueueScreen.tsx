import React, { useMemo, useState } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TrimlyButtonLoader } from '../../components/loading';
import {
  formatCurrencyINR,
  generateQueueQRPayload,
  QueueEntryWithDetails,
  translate
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  DetailRow,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  ModalSheet,
  showConfirmDialog,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import type { ActiveTicketViewState } from '../../hooks/useActiveTicket';
import { useLiveQueue } from '../../hooks/useLiveQueue';
import type { NotifyTurnOptions } from '../../services/notifications';
import type { CustomerAppointmentItem, PendingPaymentOrder } from '../../services/queueService';
import { openShopDirections } from '../../utils/geo';
import { formatHistoryDateTime } from '../../utils/historyUi';
import { checkoutUrl } from '../../utils/queueState';
import {
  buildQueueServiceSummary,
  canLeaveQueueEntry,
  evaluateQrPassState,
  formatShopHoursRange
} from '../../utils/queueUi';
import { LiveTicketHero } from './LiveTicketHero';
import { QrCheckinModal } from './QrCheckinModal';
import { QueueProgressTracker } from './QueueProgressTracker';

interface LiveQueueScreenProps {
  ticketState: ActiveTicketViewState;
  activeEntry: QueueEntryWithDetails | null;
  recentTerminalEntry?: QueueEntryWithDetails | null;
  upcomingAppointment?: CustomerAppointmentItem | null;
  onDismissTerminalEntry?: () => void;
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
  recentTerminalEntry = null,
  upcomingAppointment = null,
  onDismissTerminalEntry,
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
  const { display } = usePreferences();
  const lang = display.language;
  const insets = useSafeAreaInsets();
  const [servicesExpanded, setServicesExpanded] = useState(false);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [apptQrModalVisible, setApptQrModalVisible] = useState(false);
  const [detailsModalVisible, setDetailsModalVisible] = useState(false);

  const {
    peopleAhead,
    estimatedMinutes,
    barbersById,
    lastUpdatedAt,
    refreshing,
    cancelling,
    errorMessage,
    handlePullRefresh,
    leaveQueue,
    retrySync
  } = useLiveQueue(activeEntry, onRefresh, autoRefreshEnabled, alertOptions);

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

  const apptQrPayload = useMemo(() => {
    if (
      !upcomingAppointment?.id ||
      !upcomingAppointment.shop_id ||
      !upcomingAppointment.qr_code_token
    ) {
      return '';
    }
    const parsedCreatedAt = upcomingAppointment.created_at
      ? Date.parse(upcomingAppointment.created_at)
      : Number.NaN;
    const stableTimestamp = Number.isFinite(parsedCreatedAt) ? parsedCreatedAt : 0;
    return generateQueueQRPayload(
      upcomingAppointment.id,
      upcomingAppointment.shop_id,
      upcomingAppointment.qr_code_token,
      stableTimestamp
    );
  }, [
    upcomingAppointment?.id,
    upcomingAppointment?.shop_id,
    upcomingAppointment?.qr_code_token,
    upcomingAppointment?.created_at
  ]);

  const renderUpcomingAppointmentCard = () => {
    if (!upcomingAppointment) return null;
    const apptServices =
      upcomingAppointment.appointment_services &&
      upcomingAppointment.appointment_services.length > 0
        ? upcomingAppointment.appointment_services.map(s => s.service_name_snapshot).join(', ')
        : 'Scheduled Appointment';
    const apptTotalPaise =
      upcomingAppointment.total_service_amount_paise +
      (upcomingAppointment.convenience_fee_paise ?? 0);
    const apptDateText = formatHistoryDateTime(
      upcomingAppointment.appointment_start,
      upcomingAppointment.shop?.timezone || 'Asia/Kolkata'
    );
    const apptStatusLabel =
      upcomingAppointment.appointment_status === 'checked_in'
        ? 'Checked In'
        : upcomingAppointment.appointment_status === 'in_service'
          ? 'In Service'
          : upcomingAppointment.appointment_status === 'pending_payment'
            ? 'Pending'
            : 'Confirmed';
    const apptStatusTone =
      upcomingAppointment.appointment_status === 'pending_payment' ? 'warning' : 'success';

    return (
      <View
        style={[
          styles.apptCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border
          }
        ]}
      >
        <View style={styles.apptHeaderRow}>
          <View style={styles.apptTitleCol}>
            <AppText variant="micro" weight="700" color="muted">
              UPCOMING APPOINTMENT
            </AppText>
            <AppText variant="subheading" weight="800" numberOfLines={1}>
              {upcomingAppointment.shop?.name || 'Trimly Salon'}
            </AppText>
          </View>
          <StatusPill label={apptStatusLabel} tone={apptStatusTone} icon="calendar-outline" />
        </View>

        <AppText variant="body" weight="700" color="ink">
          {apptDateText} · {upcomingAppointment.total_duration_minutes} mins
        </AppText>
        <AppText variant="caption" color="secondary" numberOfLines={2}>
          {apptServices} · {formatCurrencyINR(apptTotalPaise)}
          {upcomingAppointment.barber?.display_name || upcomingAppointment.barber?.name
            ? ` · ${upcomingAppointment.barber?.display_name || upcomingAppointment.barber?.name}`
            : ''}
        </AppText>

        <View style={styles.secondaryRow}>
          {apptQrPayload ? (
            <Button
              label="Show Check-in QR"
              variant="primary"
              icon="qr-code-outline"
              onPress={() => setApptQrModalVisible(true)}
              style={styles.secondaryBtn}
            />
          ) : null}
          <Button
            label="View Bookings"
            variant="outline"
            icon="calendar-outline"
            onPress={onNavigateToHistory}
            style={styles.secondaryBtn}
          />
        </View>
      </View>
    );
  };

  const effectiveSyncedAt = lastUpdatedAt ?? lastSyncedAt;
  const bottomScrollPadding = UI_FLOATING_TAB_BAR_HEIGHT + Math.max(insets.bottom, 8) + 20;

  const handleManualRefresh = () => {
    if (activeEntry) {
      void handlePullRefresh();
      return;
    }
    void onRefresh();
  };

  const handleLeavePress = () => {
    if (cancelling || !canLeaveQueueEntry(activeEntry)) return;
    showConfirmDialog({
      title: 'Leave Queue',
      message: 'Are you sure you want to leave this queue? Your spot cannot be restored.',
      confirmLabel: 'Leave Queue',
      cancelLabel: 'Stay in Line',
      destructive: true,
      onConfirm: async () => {
        try {
          await leaveQueue();
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Could not leave queue';
          trimlyAlert('Unable to Leave Queue', message);
        }
      }
    });
  };

  const renderHeader = () => {
    const syncText = !autoRefreshEnabled
      ? 'Auto-refresh off'
      : effectiveSyncedAt
        ? `Updated ${new Date(effectiveSyncedAt).toLocaleTimeString('en-IN', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
          })}`
        : 'Live queue';

    return (
      <View
        style={[
          styles.header,
          {
            borderBottomColor: theme.colors.borderSubtle
          }
        ]}
      >
        <View style={styles.headerLeft}>
          <AppText variant="title" weight="800" numberOfLines={1}>
            My Queue
          </AppText>
          <View style={styles.syncMetaRow}>
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor:
                    ticketError || errorMessage
                      ? theme.colors.status.warning.solid
                      : autoRefreshEnabled
                        ? theme.colors.status.success.solid
                        : theme.colors.textMuted
                }
              ]}
            />
            <AppText variant="micro" color="muted" numberOfLines={1}>
              {ticketError || errorMessage ? `${syncText} · Connection stale` : syncText}
            </AppText>
          </View>
        </View>

        <TouchableOpacity
          onPress={handleManualRefresh}
          disabled={refreshing}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Refresh queue status"
          style={[
            styles.refreshButton,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border
            }
          ]}
        >
          {refreshing ? (
            <TrimlyButtonLoader size={18} color={theme.colors.ink} />
          ) : (
            <Ionicons name="refresh-outline" size={20} color={theme.colors.ink} />
          )}
        </TouchableOpacity>
      </View>
    );
  };

  // STATE 1: LOADING
  if (ticketState === 'loading') {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <View style={styles.stateBody}>
          <Card style={styles.skeletonCard}>
            <AppText variant="subheading" weight="700">
              Checking your queue ticket...
            </AppText>
            <LoadingSkeleton lines={4} height={22} />
          </Card>
        </View>
      </View>
    );
  }

  // STATE 3: PAYMENT PENDING OR REFUND IN PROGRESS
  if (ticketState === 'payment_pending' && pendingOrder) {
    const isRefunding =
      pendingOrder.status === 'refund_pending' || pendingOrder.status === 'refunding';
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomScrollPadding }]}
          refreshControl={
            <RefreshControl
              refreshing={checkingPayment}
              onRefresh={() => void onCheckPaymentStatus()}
              tintColor={theme.colors.ink}
            />
          }
        >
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
              {pendingOrder.shop?.name || 'Trimly Shop'} ·{' '}
              {formatCurrencyINR(pendingOrder.amount_paise)}
            </AppText>
            <AppText variant="caption" color="secondary">
              {isRefunding
                ? 'This booking could not be confirmed, so an automatic refund has been queued.'
                : 'If you completed payment in Razorpay, tap Check Payment Status to restore your ticket.'}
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
                label="Resume Checkout"
                variant="outline"
                icon="open-outline"
                fullWidth
                onPress={async () => {
                  try {
                    await Linking.openURL(checkoutUrl(pendingOrder.checkout_url));
                  } catch {
                    trimlyAlert('Checkout link expired', 'Cancel and start a fresh checkout.');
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
                variant="outline"
                size="sm"
                fullWidth
                onPress={() => void onCancelPendingOrder()}
              />
            ) : null}
          </Card>
        </ScrollView>
      </View>
    );
  }

  // STATE 5: REAL NETWORK FAILURE
  if (ticketState === 'network_error') {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <View style={[styles.emptyWrap, { paddingBottom: bottomScrollPadding }]}>
          <EmptyState
            icon="cloud-offline-outline"
            title="Unable to Connect"
            subtitle="Check your internet connection and pull or tap retry."
            actionLabel="Retry"
            onAction={() => void onRefresh()}
          />
        </View>
      </View>
    );
  }

  // STATE 6: SESSION EXPIRED
  if (ticketState === 'session_expired') {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <View style={[styles.emptyWrap, { paddingBottom: bottomScrollPadding }]}>
          <EmptyState
            icon="lock-closed-outline"
            title="Session Expired"
            subtitle={ticketFetchErrorMessage || 'Please sign in again to load your queue ticket.'}
            actionLabel="Sign In Again"
            onAction={() => void onSignOut()}
          />
        </View>
      </View>
    );
  }

  // STATE 7: DATABASE OR SERVER FAILURE
  if (ticketState === 'server_error') {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <View style={[styles.emptyWrap, { paddingBottom: bottomScrollPadding }]}>
          <EmptyState
            icon="server-outline"
            title="Queue Service Unavailable"
            subtitle={
              ticketFetchErrorMessage ||
              'Could not load your queue status right now. Please try again.'
            }
            actionLabel="Retry"
            onAction={() => void onRefresh()}
          />
        </View>
      </View>
    );
  }

  // RECENTLY COMPLETED / CANCELLED TICKET TRANSITION
  if (!activeEntry && recentTerminalEntry) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomScrollPadding }]}
          showsVerticalScrollIndicator={false}
        >
          <LiveTicketHero entry={recentTerminalEntry} peopleAhead={0} estimatedMinutes={0} />
          <QueueProgressTracker
            status={recentTerminalEntry.status}
            checkedInAt={recentTerminalEntry.checked_in_at}
          />
          <View style={styles.terminalActions}>
            <Button
              label="Explore Barbershops"
              variant="primary"
              fullWidth
              onPress={() => {
                onDismissTerminalEntry?.();
                onNavigateToShops();
              }}
            />
            <Button
              label="View Receipt in History"
              variant="outline"
              fullWidth
              onPress={() => {
                onDismissTerminalEntry?.();
                onNavigateToHistory();
              }}
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  // UPCOMING APPOINTMENT ONLY (NO ACTIVE LIVE QUEUE TICKET)
  if (!activeEntry && upcomingAppointment) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomScrollPadding }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onRefresh()}
              tintColor={theme.colors.ink}
            />
          }
        >
          {renderUpcomingAppointmentCard()}

          <Button
            label="Explore Barbershops"
            variant="outline"
            fullWidth
            onPress={onNavigateToShops}
          />
        </ScrollView>

        <QrCheckinModal
          visible={apptQrModalVisible}
          appointment={upcomingAppointment}
          qrPayload={apptQrPayload}
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          onClose={() => setApptQrModalVisible(false)}
        />
      </View>
    );
  }

  // STATE 2: EMPTY QUEUE STATE
  if (!activeEntry) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        {renderHeader()}
        <View style={[styles.emptyWrap, { paddingBottom: bottomScrollPadding }]}>
          <View
            style={[
              styles.emptyIconCircle,
              {
                backgroundColor: theme.colors.accentSoft,
                borderColor: theme.colors.accentBorder
              }
            ]}
          >
            <Ionicons name="ticket-outline" size={32} color={theme.colors.ink} />
          </View>
          <AppText variant="subheading" weight="800" align="center">
            {"You're not in a queue"}
          </AppText>
          <AppText variant="caption" color="secondary" align="center">
            Find a nearby barbershop to get started
          </AppText>
          <View style={styles.emptyActionWrap}>
            <Button
              label="Explore Barbershops"
              variant="primary"
              fullWidth
              onPress={onNavigateToShops}
            />
          </View>
        </View>
      </View>
    );
  }

  // STATE 4: ACTIVE QUEUE
  const qrPassState = evaluateQrPassState(activeEntry);
  const serviceSummary = buildQueueServiceSummary(activeEntry, barbersById);
  const shopHours = formatShopHoursRange(activeEntry);
  const showLeaveButton = canLeaveQueueEntry(activeEntry);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {renderHeader()}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomScrollPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handlePullRefresh()}
            tintColor={theme.colors.ink}
            colors={[theme.colors.ink]}
          />
        }
      >
        {ticketError ? (
          <ErrorBanner
            message="Showing last known ticket status. Check connection."
            retryLabel="Retry"
            onRetry={() => void onRefresh()}
          />
        ) : null}

        {errorMessage ? (
          <ErrorBanner message={errorMessage} retryLabel="Retry" onRetry={() => void retrySync()} />
        ) : null}

        {/* 1. Compact Premium Digital Ticket Card */}
        <LiveTicketHero
          entry={activeEntry}
          peopleAhead={peopleAhead}
          estimatedMinutes={estimatedMinutes}
        />

        {/* 2. Visual Queue Progress Tracker */}
        <QueueProgressTracker status={activeEntry.status} checkedInAt={activeEntry.checked_in_at} />

        {/* 3. Expandable Booking & Service Summary */}
        <View
          style={[
            styles.summaryCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border
            }
          ]}
        >
          <TouchableOpacity
            onPress={() => setServicesExpanded(prev => !prev)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={
              servicesExpanded
                ? 'Collapse booking service details'
                : 'Expand booking service details'
            }
            style={styles.summaryToggleRow}
          >
            <View style={styles.summaryLeft}>
              <AppText variant="body" weight="700" numberOfLines={1}>
                {serviceSummary.assignedBarberName}
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {serviceSummary.serviceCountLabel}
                {serviceSummary.totalDurationLabel ? ` · ${serviceSummary.totalDurationLabel}` : ''}
              </AppText>
            </View>

            <View style={styles.summaryRight}>
              {serviceSummary.totalAmountLabel ? (
                <AppText variant="body" weight="800" color="ink">
                  {serviceSummary.totalAmountLabel}
                </AppText>
              ) : null}
              <Ionicons
                name={servicesExpanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.colors.textSecondary}
              />
            </View>
          </TouchableOpacity>

          {servicesExpanded ? (
            <View style={[styles.expandedBody, { borderTopColor: theme.colors.borderSubtle }]}>
              {serviceSummary.lines.map(line => (
                <View key={line.id} style={styles.serviceLineRow}>
                  <View style={styles.serviceLineLeft}>
                    <AppText variant="caption" weight="700">
                      {line.name}
                    </AppText>
                    <AppText variant="micro" color="muted">
                      {[
                        line.durationMinutes ? `${line.durationMinutes} min` : null,
                        line.stylistName,
                        line.statusLabel
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </AppText>
                  </View>

                  {line.pricePaise != null ? (
                    <AppText variant="caption" weight="700">
                      {formatCurrencyINR(line.pricePaise)}
                    </AppText>
                  ) : null}
                </View>
              ))}

              {serviceSummary.hasConvenienceFee ? (
                <>
                  <DetailRow
                    label="Convenience fee"
                    value={formatCurrencyINR(serviceSummary.feePaise)}
                  />
                  <View
                    style={[
                      styles.feeNoteBox,
                      {
                        backgroundColor:
                          theme.mode === 'dark' ? theme.colors.surfaceMuted : '#FBF4E6',
                        borderColor:
                          theme.mode === 'dark' ? theme.colors.border : '#E9D9B8'
                      }
                    ]}
                  >
                    <AppText variant="micro" color="secondary" style={styles.feeNoteText}>
                      {translate('convenience_fee_note', lang)}
                    </AppText>
                  </View>
                </>
              ) : (
                <DetailRow
                  label="Convenience fee"
                  value={lang === 'ta' ? 'இலவசம்' : 'FREE'}
                />
              )}

              {serviceSummary.totalAmountLabel ? (
                <DetailRow label="Total" value={serviceSummary.totalAmountLabel} />
              ) : null}
            </View>
          ) : null}
        </View>

        {/* 4. Action Hierarchy */}
        <View style={styles.actionsBlock}>
          {/* Primary Action: Check-in QR OR Checked In Indicator */}
          {qrPassState.status === 'verified' ? (
            <View
              style={[
                styles.verifiedBanner,
                {
                  backgroundColor: theme.colors.status.success.bg,
                  borderColor: theme.colors.status.success.border
                }
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={22}
                color={theme.colors.status.success.text}
              />
              <View style={styles.verifiedTextCol}>
                <AppText variant="body" weight="700" color="success">
                  Checked In
                </AppText>
                <AppText variant="micro" color="secondary">
                  {qrPassState.description}
                </AppText>
              </View>
            </View>
          ) : (
            <Button
              label="Show Check-in QR"
              variant="primary"
              size="lg"
              icon="qr-code-outline"
              fullWidth
              onPress={() => setQrModalVisible(true)}
            />
          )}

          {/* Secondary Actions */}
          <View style={styles.secondaryRow}>
            {activeEntry.shop ? (
              <Button
                label="Directions to shop"
                variant="outline"
                icon="navigate-outline"
                onPress={() => {
                  if (activeEntry.shop) openShopDirections(activeEntry.shop);
                }}
                style={styles.secondaryBtn}
              />
            ) : null}

            <Button
              label="View booking details"
              variant="outline"
              icon="information-circle-outline"
              onPress={() => setDetailsModalVisible(true)}
              style={styles.secondaryBtn}
            />
          </View>

          {/* Compact Destructive Action */}
          {showLeaveButton ? (
            <TouchableOpacity
              onPress={handleLeavePress}
              disabled={cancelling}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Leave Queue"
              style={[
                styles.leaveButton,
                {
                  borderColor: theme.colors.status.danger.border,
                  backgroundColor: theme.colors.surface,
                  opacity: cancelling ? 0.6 : 1
                }
              ]}
            >
              {cancelling ? (
                <TrimlyButtonLoader size={18} color={theme.colors.status.danger.text} />
              ) : (
                <Ionicons name="exit-outline" size={16} color={theme.colors.status.danger.text} />
              )}
              <AppText variant="caption" weight="700" color="danger">
                {cancelling ? 'Leaving Queue...' : 'Leave Queue'}
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>

        {renderUpcomingAppointmentCard()}
      </ScrollView>

      <QrCheckinModal
        visible={qrModalVisible}
        entry={activeEntry}
        qrPayload={qrPayload}
        refreshing={refreshing}
        onRefresh={() => void handlePullRefresh()}
        onClose={() => setQrModalVisible(false)}
      />

      <QrCheckinModal
        visible={apptQrModalVisible}
        appointment={upcomingAppointment}
        qrPayload={apptQrPayload}
        refreshing={refreshing}
        onRefresh={() => void onRefresh()}
        onClose={() => setApptQrModalVisible(false)}
      />

      <ModalSheet
        visible={detailsModalVisible}
        onClose={() => setDetailsModalVisible(false)}
        title={activeEntry.shop?.name || 'Booking Details'}
        subtitle={activeEntry.shop?.address ?? undefined}
        footer={
          <Button
            label="Close"
            variant="primary"
            fullWidth
            onPress={() => setDetailsModalVisible(false)}
          />
        }
      >
        <View style={styles.detailsSheetBody}>
          <DetailRow label="Ticket Number" value={`#${activeEntry.queue_number}`} />
          <DetailRow label="Booking Ref" value={activeEntry.id.slice(0, 8).toUpperCase()} />
          <DetailRow label="Assigned Barber" value={serviceSummary.assignedBarberName} />
          {shopHours ? <DetailRow label="Opening Hours" value={shopHours} /> : null}
          <DetailRow
            label="Joined Queue"
            value={new Date(activeEntry.created_at).toLocaleString('en-IN', {
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
              hour12: true
            })}
          />
          <DetailRow label="Check-in Status" value={qrPassState.badgeLabel} />
          {serviceSummary.hasConvenienceFee ? (
            <>
              <DetailRow label="Convenience fee" value={formatCurrencyINR(serviceSummary.feePaise)} />
              <View
                style={[
                  styles.feeNoteBox,
                  {
                    backgroundColor:
                      theme.mode === 'dark' ? theme.colors.surfaceMuted : '#FBF4E6',
                    borderColor:
                      theme.mode === 'dark' ? theme.colors.border : '#E9D9B8'
                  }
                ]}
              >
                <AppText variant="micro" color="secondary" style={styles.feeNoteText}>
                  {translate('convenience_fee_note', lang)}
                </AppText>
              </View>
            </>
          ) : (
            <DetailRow label="Convenience fee" value={lang === 'ta' ? 'இலவசம்' : 'FREE'} />
          )}
          {serviceSummary.totalAmountLabel ? (
            <DetailRow label="Total Amount" value={serviceSummary.totalAmountLabel} />
          ) : null}
        </View>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  syncMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },
  refreshButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12
  },
  stateBody: {
    paddingHorizontal: 16,
    paddingTop: 16
  },
  skeletonCard: {
    gap: 12,
    padding: 16
  },
  pendingCard: {
    gap: 12,
    padding: 16
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 8
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6
  },
  emptyActionWrap: {
    width: '100%',
    maxWidth: 260,
    marginTop: 12
  },
  terminalActions: {
    gap: 10,
    marginTop: 4
  },
  summaryCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden'
  },
  summaryToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 54
  },
  summaryLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  summaryRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0
  },
  expandedBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8
  },
  serviceLineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10
  },
  serviceLineLeft: {
    flex: 1,
    minWidth: 0,
    gap: 1
  },
  actionsBlock: {
    gap: 10,
    marginTop: 2
  },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52
  },
  verifiedTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10
  },
  secondaryBtn: {
    flex: 1
  },
  leaveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 48,
    paddingHorizontal: 14
  },
  detailsSheetBody: {
    gap: 6,
    paddingBottom: 6
  },
  apptCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8
  },
  apptHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10
  },
  apptTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  feeNoteBox: {
    marginTop: 2,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1
  },
  feeNoteText: {
    lineHeight: 16
  }
});
