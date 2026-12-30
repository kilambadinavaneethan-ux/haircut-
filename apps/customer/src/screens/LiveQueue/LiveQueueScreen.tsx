import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Linking,
  RefreshControl,
  AppState,
  Text,
  Share,
  useWindowDimensions,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  formatCurrencyINR,
  isAppointmentPastDue,
  generateQueueQRPayload,
  QueueEntryWithDetails,
  translate
} from '@quickcut/shared';
import {
  AppText,
  Button,
  DetailRow,
  ErrorBanner,
  ModalSheet,
  StatusPill,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import type { ActiveTicketViewState } from '../../hooks/useActiveTicket';
import { useSmartNavigation } from '../../components/navigation';
import { useLiveQueue } from '../../hooks/useLiveQueue';
import type { NotifyTurnOptions } from '../../services/notifications';
import type { CustomerAppointmentItem, PendingPaymentOrder } from '../../services/queueService';
import { openShopDirections } from '../../utils/geo';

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

import { useTrimlyAnimationsOptional } from '../../components/animations/AnimationProvider';
import { TrimlyLogo } from '../../components/Brand';
import { QueueCompletion } from './QueueCompletion';
import { LeaveSheet, ServiceCard } from './QueueDetails';
import { QueueAppointments } from './QueueAppointments';
import {
  Glass,
  QueueAction,
  QueueBackdrop,
  QueueHeader,
  QueueSkeleton,
  useQueueColors
} from './QueueKit';
import {
  appointmentPass,
  combinedSync,
  queuePhotos,
  ticketDisplay,
  type Tone
} from './queuePresentation';
import type { QueueSyncState } from '../../services/queueService';
import { formatCompactDistance } from '../../utils/discoveryFilters';

function pass(item?: QueueEntryWithDetails | CustomerAppointmentItem | null) {
  if (!item?.id || !item.shop_id || !item.qr_code_token) return '';
  const created = Date.parse(item.created_at || '');
  return generateQueueQRPayload(
    item.id,
    item.shop_id,
    item.qr_code_token,
    Number.isFinite(created) ? created : 0
  );
}

interface LiveQueueScreenProps {
  focused: boolean;
  customerSync: QueueSyncState;
  upcomingAppointments: CustomerAppointmentItem[];
  distanceKm?: number | null;
  distanceUnit?: 'km' | 'mi';
  onOpenSalon: (id: string) => void;
  onBookAppointment: () => void;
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
  focused,
  customerSync,
  upcomingAppointments,
  onOpenSalon,
  onBookAppointment,
  distanceKm,
  distanceUnit,
  loadingTicket,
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
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const colors = useQueueColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const smartNav = useSmartNavigation();
  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const [sheet, setSheet] = useState<'details' | 'leave' | 'qr' | null>(null);
  const [appointmentId, setAppointmentId] = useState<string | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [now, setNow] = useState(Date.now);
  const [campaign, setCampaign] = useState(false);
  const animations = useTrimlyAnimationsOptional();
  const visible = focused && foreground;
  const animate = visible && Boolean(animations?.animationsActive);
  const live = useLiveQueue(activeEntry, onRefresh, autoRefreshEnabled, alertOptions, focused);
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
    shopSync,
    estimateUnavailable
  } = live;
  const sync =
    refreshing || checkingPayment || loadingTicket
      ? 'updating'
      : combinedSync(customerSync, activeEntry ? shopSync : undefined);
  const stale = sync === 'offline' || sync === 'reconnecting';
  const appointments = (
    upcomingAppointments.length
      ? upcomingAppointments
      : upcomingAppointment
        ? [upcomingAppointment]
        : []
  ).filter(item => !isAppointmentPastDue(item, item.shop?.timezone || 'Asia/Kolkata', now));
  const appt = appointments.find(a => a.id === appointmentId);
  const terminal = !activeEntry ? recentTerminalEntry : null;
  const loading = ticketState === 'loading' && !appointments.length && !terminal;
  const hasContent = !!(activeEntry || terminal || pendingOrder || appointments.length);
  const empty = !hasContent && !loading && !ticketError && !stale;
  const display = activeEntry
    ? ticketDisplay(
        activeEntry,
        estimateUnavailable ? -1 : peopleAhead,
        estimateUnavailable ? -1 : estimatedMinutes,
        lastUpdatedAt
      )
    : null;
  const tone: Tone =
    display?.tone ??
    (terminal ? (terminal.status === 'completed' ? 'completed' : 'cancelled') : 'waiting');
  const photos = queuePhotos((activeEntry ?? terminal ?? appointments[0])?.shop);
  const isRefunding =
    pendingOrder?.status === 'refund_pending' || pendingOrder?.status === 'refunding';
  const effectiveSync =
    activeEntry && lastUpdatedAt && lastSyncedAt
      ? Math.min(lastUpdatedAt, lastSyncedAt)
      : lastSyncedAt;
  const refresh = () => {
    setNow(Date.now());
    if (pendingOrder) void onCheckPaymentStatus();
    else if (activeEntry) void handlePullRefresh();
    else void onRefresh();
  };
  const home = () => {
    onDismissTerminalEntry?.();
    onNavigateToShops();
  };
  const history = () => {
    onDismissTerminalEntry?.();
    onNavigateToHistory();
  };
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!visible || (!appointments.length && !activeEntry?.id)) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [visible, appointments.length, activeEntry?.id]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [terminal?.id, activeEntry?.id]);
  useEffect(() => {
    setSheet(null);
    setAppointmentId(null);
  }, [activeEntry?.id, focused]);
  const entrance = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!animate || !empty) {
      entrance.setValue(1);
      return;
    }
    entrance.setValue(0);
    const fade = Animated.timing(entrance, { toValue: 1, duration: 400, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [animate, empty, entrance]);
  const renderActive = (entry: QueueEntryWithDetails) => {
    const shop = entry.shop;
    const phone = shop?.phone?.replace(/[^0-9+]/g, '');
    const qrPassState = evaluateQrPassState(entry, now);
    const canShow =
      qrPassState.status === 'ready' &&
      !!entry.qr_code_token &&
      ['waiting', 'called'].includes(entry.status);
    const serviceSummary = buildQueueServiceSummary(entry, barbersById);
    const shopHours = formatShopHoursRange(entry);
    return (
      <React.Fragment key={entry.id}>
        {display && (
          <LiveTicketHero
            entry={entry}
            display={display}
            animate={animate}
            peopleAhead={peopleAhead}
            onOpenSalon={() => onOpenSalon(entry.shop_id)}
            distance={formatCompactDistance(distanceKm, distanceUnit)}
          />
        )}
        <QueueProgressTracker
          key={entry.id}
          status={entry.status}
          next={display?.tone === 'next'}
          checkedInAt={entry.checked_in_at}
          animate={animate}
        />
        <ServiceCard entry={entry} barbersById={barbersById} />
        {canShow && (
          <QueueAction
            primary
            label="Show Check-in QR"
            icon="qr-code-outline"
            onPress={() => setSheet('qr')}
          />
        )}
        {qrPassState.status === 'expired' && (
          <Glass>
            <AppText>{qrPassState.description}</AppText>
          </Glass>
        )}
        <View style={styles.actions}>
          {shop && (shop.address || (shop.latitude != null && shop.longitude != null)) ? (
            <QueueAction
              label="Directions"
              icon="navigate-outline"
              onPress={() => openShopDirections(shop)}
            />
          ) : null}
          <QueueAction
            label="Booking Details"
            icon="receipt-outline"
            onPress={() => setSheet('details')}
          />
          {phone && /^\+?\d{6,15}$/.test(phone) ? (
            <QueueAction
              label="Call Salon"
              icon="call-outline"
              onPress={() =>
                void Linking.openURL('tel:' + phone).catch(() =>
                  trimlyAlert('Call unavailable', phone)
                )
              }
            />
          ) : null}
          {shop?.address ? (
            <QueueAction
              label="Share Salon"
              icon="share-social-outline"
              onPress={() =>
                void Share.share({ message: shop.name + ' · ' + shop.address }).catch(() =>
                  trimlyAlert('Sharing unavailable', 'Please try again.')
                )
              }
            />
          ) : null}
        </View>
        {canLeaveQueueEntry(entry) && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setSheet('leave')}
            style={styles.leave}
          >
            <Ionicons name="exit-outline" size={18} color={colors.dark ? '#FFB8AB' : '#902F29'} />
            <Text
              style={{
                fontSize: 15,
                fontWeight: '600',
                color: colors.dark ? '#FFB8AB' : '#902F29'
              }}
            >
              Leave Queue
            </Text>
          </TouchableOpacity>
        )}
        <LeaveSheet
          entry={entry}
          visible={sheet === 'leave'}
          cancelling={cancelling}
          onClose={() => setSheet(null)}
          onConfirm={async () => {
            try {
              await leaveQueue();
            } catch {
              trimlyAlert('Unable to leave queue', 'Refresh your ticket and try again.');
            } finally {
              setSheet(null);
            }
          }}
        />
        {canShow && sheet === 'qr' && (
          <QrCheckinModal
            visible
            entry={entry}
            qrPayload={pass(entry)}
            refreshing={refreshing}
            onRefresh={refresh}
            onClose={() => setSheet(null)}
          />
        )}
        <ModalSheet
          visible={sheet === 'details'}
          onClose={() => setSheet(null)}
          title={entry.shop?.name || 'Booking Details'}
          subtitle={entry.shop?.address ?? undefined}
          footer={
            <Button label="Close" variant="primary" fullWidth onPress={() => setSheet(null)} />
          }
        >
          <View style={styles.detailsSheetBody}>
            <DetailRow label="Ticket Number" value={`#${entry.queue_number}`} />
            <DetailRow label="Booking Ref" value={entry.id.slice(0, 8).toUpperCase()} />
            <DetailRow
              label="Assigned Barber"
              value={serviceSummary.assignedBarberName || 'Any qualified stylist'}
            />
            {shopHours ? <DetailRow label="Opening Hours" value={shopHours} /> : null}
            <DetailRow
              label="Joined Queue"
              value={new Date(entry.created_at).toLocaleString('en-IN', {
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
                      borderColor: theme.mode === 'dark' ? theme.colors.border : '#E9D9B8'
                    }
                  ]}
                >
                  <AppText variant="micro" color="secondary" style={styles.feeNoteText}>
                    {translate('convenience_fee_note', 'en')}
                  </AppText>
                </View>
              </>
            ) : entry.fee_paise === 0 ? (
              <DetailRow label="Convenience fee" value={'FREE'} />
            ) : null}
            {serviceSummary.totalAmountLabel ? (
              <DetailRow label="Total Amount" value={serviceSummary.totalAmountLabel} />
            ) : null}
          </View>
        </ModalSheet>
      </React.Fragment>
    );
  };
  const gutter = width >= 400 ? 24 : 16;
  return (
    <View style={{ flex: 1, backgroundColor: colors.base }}>
      <QueueBackdrop
        photos={photos}
        onCampaign={setCampaign}
        tone={tone}
        scroll={scrollY}
        animate={animate}
        loading={loading}
      />
      <View
        style={{
          paddingTop: insets.top + 4,
          paddingLeft: insets.left + gutter,
          paddingRight: insets.right + gutter
        }}
      >
        <QueueHeader
          sync={sync}
          active={!!activeEntry}
          animate={animate}
          onHome={home}
          onRefresh={refresh}
          refreshing={refreshing || checkingPayment || !!loadingTicket}
        />
      </View>
      <Animated.ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          width: '100%',
          maxWidth: 688,
          alignSelf: 'center',
          gap: 16,
          paddingTop: 8,
          paddingLeft: insets.left + gutter,
          paddingRight: insets.right + gutter,
          paddingBottom: tabBarHeight + Math.max(insets.bottom, 16) + 32
        }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: (e: { nativeEvent: { contentOffset: { y: number } } }) =>
            smartNav.reportScrollY(e.nativeEvent.contentOffset.y, 'live_queue')
        })}
        refreshControl={
          <RefreshControl
            refreshing={refreshing || checkingPayment}
            onRefresh={refresh}
            tintColor="#FFF"
          />
        }
      >
        {loading && <QueueSkeleton animate={animate} />}
        {(stale || ticketError || errorMessage) && !loading && (
          <Glass>
            <Text style={{ color: colors.ink, fontSize: 15 }}>
              {ticketFetchErrorMessage || errorMessage || 'Trying to restore live updates.'}
            </Text>
            {hasContent && (
              <Text style={{ color: colors.muted }}>
                Information may be outdated.
                {effectiveSync
                  ? ' Last updated ' +
                    new Date(effectiveSync).toLocaleTimeString('en-IN', {
                      hour: 'numeric',
                      minute: '2-digit'
                    })
                  : ''}
              </Text>
            )}
            {ticketState === 'session_expired' ? (
              <Button label="Sign In Again" onPress={() => void onSignOut()} />
            ) : (
              <Button label="Retry" onPress={refresh} />
            )}
          </Glass>
        )}
        {activeEntry && renderActive(activeEntry)}
        {!activeEntry && pendingOrder && (
          <Glass>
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
              {pendingOrder.shop?.name || 'Trimmly Shop'} ·{' '}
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
          </Glass>
        )}
        {terminal && (
          <QueueCompletion
            key={terminal.id}
            entry={terminal}
            animate={animate}
            onHistory={history}
            onHome={home}
            onBookAgain={() => {
              onDismissTerminalEntry?.();
              onOpenSalon(terminal.shop_id);
            }}
          />
        )}
        {terminal?.status === 'completed' && (
          <QueueProgressTracker
            status="completed"
            checkedInAt={terminal.checked_in_at}
            animate={animate}
          />
        )}
        {appointments.length > 0 && (
          <QueueAppointments
            key={focused ? 'visible' : 'hidden'}
            items={appointments}
            featured={!activeEntry && !pendingOrder && !terminal}
            now={now}
            onQr={setAppointmentId}
            onHistory={history}
          />
        )}
        {empty && (
          <Animated.View style={{ paddingTop: Math.min(height * 0.25, 240), opacity: entrance }}>
            <Glass style={{ padding: 24 }}>
              <TrimlyLogo size={64} backgroundColor="#3D2118" borderRadius={20} />
              <Text style={{ fontSize: 28, fontWeight: '700', color: colors.ink }}>
                Ready for a fresh look?
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 24, color: colors.muted }}>
                Find a salon nearby and join the queue before you arrive.
              </Text>
              <QueueAction
                primary
                label="Explore Nearby Salons"
                icon="compass-outline"
                onPress={home}
              />
              <QueueAction
                label="Book an Appointment"
                icon="calendar-outline"
                onPress={onBookAppointment}
              />
            </Glass>
          </Animated.View>
        )}
        {hasContent && (
          <QueueAction
            label="Book an Appointment"
            icon="calendar-outline"
            onPress={onBookAppointment}
          />
        )}
        {campaign && hasContent && (
          <Text style={{ textAlign: 'center', fontSize: 12, color: colors.muted }}>
            Background photo · Trimmly collection
          </Text>
        )}
      </Animated.ScrollView>
      {appt && appointmentPass(appt, now) && (
        <QrCheckinModal
          visible
          appointment={appt}
          qrPayload={pass(appt)}
          refreshing={!!loadingTicket}
          onRefresh={() => void onRefresh()}
          onClose={() => setAppointmentId(null)}
        />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  leave: {
    alignSelf: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    alignItems: 'center'
  },
  detailsSheetBody: { gap: 16 },
  feeNoteBox: { padding: 8, borderRadius: 8, borderWidth: 1 },
  feeNoteText: { lineHeight: 18 }
});
