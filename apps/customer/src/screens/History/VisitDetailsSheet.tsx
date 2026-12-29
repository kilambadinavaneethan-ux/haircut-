import { SalonImage } from '../../components/Editorial';
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { translate } from '@quickcut/shared';
import {
  AppText,
  Button,
  DetailRow,
  ErrorBanner,
  ModalSheet,
  showConfirmDialog,
  StatusPill,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import { cancelCustomerAppointment } from '../../services/queueService';
import { FavouriteHeartButton } from '../Favourites/FavouriteHeartButton';
import { cancelPendingCheckout, verifyPendingOrder } from '../../services/shopsService';
import {
  formatHistoryDateTime,
  formatRecordCurrency,
  getHistoryStatusPresentation,
  type UnifiedBookingRecord
} from '../../utils/historyUi';
import { checkoutUrl } from '../../utils/queueState';

interface VisitDetailsSheetProps {
  visible: boolean;
  record: UnifiedBookingRecord | null;
  onClose: () => void;
  onOpenRating: (record: UnifiedBookingRecord) => void;
  onAppointmentCancelled: () => Promise<void> | void;
  onPaymentUpdated: () => Promise<void> | void;
  onOrderCancelledLocally: (orderId: string) => void;
  onNavigateToLiveQueue?: () => void;
  favouriteSalonIds?: readonly string[];
  onToggleFavouriteSalon?: (shopId: string) => void;
  onRebookShop?: (
    shopId: string,
    preferredServiceIds?: string[],
    mode?: 'live_queue' | 'appointment'
  ) => Promise<void> | void;
}

const STAR_RANGE = [1, 2, 3, 4, 5] as const;

export function VisitDetailsSheet({
  visible,
  record,
  onClose,
  onOpenRating,
  onAppointmentCancelled,
  onPaymentUpdated,
  onOrderCancelledLocally,
  onNavigateToLiveQueue,
  favouriteSalonIds = [],
  onToggleFavouriteSalon,
  onRebookShop
}: VisitDetailsSheetProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setActionError(null);
      setActionSuccess(null);
      setBusyAction(null);
    }
  }, [visible, record?.uniqueKey]);

  if (!record) return null;

  const badge = getHistoryStatusPresentation(record.displayStatus);
  const dateText = formatHistoryDateTime(record.timestampIso, record.shopTimezone);
  const serviceSubtotalText = formatRecordCurrency(record.serviceAmountPaise);
  const feeText = record.feePaise > 0 ? formatRecordCurrency(record.feePaise) : 'FREE';
  const discountText = record.discountPaise > 0 ? formatRecordCurrency(record.discountPaise) : null;
  const totalText = formatRecordCurrency(record.totalAmountPaise);

  const handleCancelAppointment = () => {
    showConfirmDialog({
      title: 'Cancel Appointment',
      message: `Cancel your scheduled visit at ${record.shopName}?`,
      confirmLabel: 'Cancel Appointment',
      cancelLabel: 'Keep Booking',
      destructive: true,
      onConfirm: async () => {
        setBusyAction('cancel_appt');
        setActionError(null);
        try {
          await cancelCustomerAppointment(record.recordId);
          setActionSuccess('Appointment cancelled.');
          await onAppointmentCancelled();
          setTimeout(() => {
            onClose();
          }, 500);
        } catch (err: unknown) {
          setActionError(
            err instanceof Error ? err.message : 'Unable to cancel this appointment right now.'
          );
        } finally {
          setBusyAction(null);
        }
      }
    });
  };

  const handleVerifyPayment = async () => {
    setBusyAction('verify');
    setActionError(null);
    try {
      const outcome = await verifyPendingOrder(record.recordId);
      setActionSuccess(`Payment status: ${outcome.status.replaceAll('_', ' ')}.`);
      await onPaymentUpdated();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to check payment status right now.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleResumeCheckout = async () => {
    if (!record.checkoutUrl) return;
    setBusyAction('resume');
    setActionError(null);
    try {
      await Linking.openURL(checkoutUrl(record.checkoutUrl));
    } catch {
      setActionError('Unable to open checkout link.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelPendingOrder = () => {
    showConfirmDialog({
      title: 'Cancel Pending Booking',
      message: 'Cancel this pending checkout order?',
      confirmLabel: 'Cancel Booking',
      cancelLabel: 'Keep Pending',
      destructive: true,
      onConfirm: async () => {
        setBusyAction('cancel_order');
        setActionError(null);
        try {
          await cancelPendingCheckout(record.recordId);
          onOrderCancelledLocally(record.recordId);
          setActionSuccess('Pending booking cancelled.');
          await onPaymentUpdated();
        } catch (err: unknown) {
          setActionError(err instanceof Error ? err.message : 'Could not cancel pending checkout.');
        } finally {
          setBusyAction(null);
        }
      }
    });
  };

  const handleRebook = async () => {
    if (!onRebookShop || !record.shopId) return;
    setBusyAction('rebook');
    setActionError(null);
    try {
      const targetMode = record.source === 'appointment' ? 'appointment' : 'live_queue';
      onClose();
      await onRebookShop(
        record.shopId,
        record.serviceIds.length > 0 ? record.serviceIds : undefined,
        targetMode
      );
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to open salon for rebooking.');
    } finally {
      setBusyAction(null);
    }
  };

  const showRebookButton =
    Boolean(onRebookShop) &&
    Boolean(record.shopId) &&
    (record.tab === 'completed' || record.tab === 'cancelled');

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={record.shopName}
      subtitle={record.shopAddress ?? undefined}
      footer={
        <View style={styles.footerStack}>
          {record.source === 'queue' && record.tab === 'upcoming' && onNavigateToLiveQueue ? (
            <Button
              label="Open My Queue"
              variant="primary"
              icon="ticket-outline"
              fullWidth
              onPress={() => {
                onClose();
                onNavigateToLiveQueue();
              }}
            />
          ) : null}

          {record.canCancelAppointment ? (
            <Button
              label="Cancel Appointment"
              variant="outline"
              loading={busyAction === 'cancel_appt'}
              disabled={busyAction !== null}
              fullWidth
              onPress={handleCancelAppointment}
            />
          ) : null}

          {record.canResumeCheckout ? (
            <Button
              label="Resume Checkout"
              variant="primary"
              loading={busyAction === 'resume'}
              disabled={busyAction !== null}
              fullWidth
              onPress={() => {
                void handleResumeCheckout();
              }}
            />
          ) : null}

          {record.canVerifyPayment || record.canCheckRefund ? (
            <Button
              label={record.canCheckRefund ? 'Check Refund Status' : 'Verify Payment Status'}
              variant="outline"
              loading={busyAction === 'verify'}
              disabled={busyAction !== null}
              fullWidth
              onPress={() => {
                void handleVerifyPayment();
              }}
            />
          ) : null}

          {record.canCancelPendingOrder ? (
            <Button
              label="Cancel Pending Booking"
              variant="outline"
              loading={busyAction === 'cancel_order'}
              disabled={busyAction !== null}
              fullWidth
              onPress={handleCancelPendingOrder}
            />
          ) : null}

          {showRebookButton ? (
            <Button
              label="Rebook"
              variant="primary"
              icon="repeat-outline"
              loading={busyAction === 'rebook'}
              disabled={busyAction !== null}
              fullWidth
              onPress={() => {
                void handleRebook();
              }}
            />
          ) : null}
        </View>
      }
    >
      <View style={styles.bodyStack}>
        {record.shopCoverUrl ? (
          <SalonImage
            uri={record.shopCoverUrl}
            label={record.shopName}
            style={{ width: '100%', aspectRatio: 2.8, borderRadius: 18 }}
          />
        ) : null}
        <View style={styles.statusRow}>
          <StatusPill label={badge.label} tone={badge.tone} icon={badge.icon} />
          {record.ticketNumber != null ? (
            <AppText variant="caption" weight="700" color="secondary">
              Ticket #{record.ticketNumber}
            </AppText>
          ) : null}
          {record.shopId && onToggleFavouriteSalon ? (
            <FavouriteHeartButton
              isFavourite={favouriteSalonIds.includes(record.shopId)}
              onPress={() => onToggleFavouriteSalon(record.shopId!)}
              size={18}
            />
          ) : null}
        </View>

        {actionError ? <ErrorBanner message={actionError} /> : null}

        {actionSuccess ? (
          <View
            style={[
              styles.successBox,
              {
                backgroundColor: theme.colors.status.success.bg,
                borderColor: theme.colors.status.success.border
              }
            ]}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={16}
              color={theme.colors.status.success.text}
            />
            <AppText variant="caption" weight="700" color="success">
              {actionSuccess}
            </AppText>
          </View>
        ) : null}

        {/* Visit & Booking Information */}
        <View
          style={[
            styles.infoBox,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.border
            }
          ]}
        >
          <DetailRow label="Booking Reference" value={record.bookingReference} />
          <DetailRow label="Date & Time" value={dateText} />
          {record.durationMinutes ? (
            <DetailRow label="Duration" value={`${record.durationMinutes} mins`} />
          ) : null}
          {record.barberName ? <DetailRow label="Stylist" value={record.barberName} /> : null}
          <DetailRow label="QR Verification" value={record.qrStatusText} />
          <DetailRow label="Payment Status" value={record.paymentStatusText} />
        </View>

        {/* Service & Price Breakdown */}
        <View
          style={[
            styles.infoBox,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.border
            }
          ]}
        >
          <AppText variant="caption" weight="700" color="muted">
            SERVICES & PRICE BREAKDOWN
          </AppText>

          {record.services.map((line, index) => (
            <View key={`${line.serviceId ?? line.name}-${index}`} style={styles.lineRow}>
              <AppText variant="caption" color="primary" style={styles.lineLabel}>
                {line.name}
                {line.durationMinutes ? ` · ${line.durationMinutes} min` : ''}
              </AppText>
              <AppText variant="caption" weight="600">
                {formatRecordCurrency(line.pricePaise) ?? '—'}
              </AppText>
            </View>
          ))}

          {serviceSubtotalText ? (
            <DetailRow label="Service amount" value={serviceSubtotalText} />
          ) : null}
          <DetailRow label={translate('convenience_fee', lang)} value={feeText || 'FREE'} />
          {record.feePaise > 0 ? (
            <View
              style={[
                styles.feeNoteBox,
                {
                  backgroundColor: theme.mode === 'dark' ? theme.colors.surface : '#FBF4E6',
                  borderColor: theme.mode === 'dark' ? theme.colors.border : '#E9D9B8'
                }
              ]}
            >
              <AppText variant="micro" color="secondary" style={styles.feeNoteText}>
                {translate('convenience_fee_note', lang)}
              </AppText>
            </View>
          ) : null}
          {discountText ? <DetailRow label="Discount" value={`-${discountText}`} /> : null}
          {totalText ? <DetailRow label="Total payable" value={totalText} /> : null}
        </View>

        {/* Review & Rating (Completed visits only) */}
        {record.canRate ? (
          <View
            style={[
              styles.infoBox,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border
              }
            ]}
          >
            <View style={styles.reviewHeader}>
              <AppText variant="caption" weight="700" color="muted">
                YOUR REVIEW
              </AppText>
              <Button
                label={record.review ? 'Edit Review' : 'Rate Visit'}
                variant="outline"
                size="sm"
                icon={record.review ? 'create-outline' : 'star-outline'}
                onPress={() => {
                  onClose();
                  onOpenRating(record);
                }}
              />
            </View>

            {record.review ? (
              <View style={styles.reviewPreview}>
                <View style={styles.starsRow}>
                  {STAR_RANGE.map(star => (
                    <Ionicons
                      key={star}
                      name={star <= (record.review?.rating ?? 0) ? 'star' : 'star-outline'}
                      size={16}
                      color={
                        star <= (record.review?.rating ?? 0)
                          ? theme.colors.accent
                          : theme.colors.textMuted
                      }
                    />
                  ))}
                  <AppText variant="caption" weight="700" color="ink" style={styles.scoreText}>
                    {record.review.rating}/5
                  </AppText>
                </View>
                {record.review.comment ? (
                  <AppText variant="caption" color="secondary">
                    {`"${record.review.comment}"`}
                  </AppText>
                ) : null}
              </View>
            ) : (
              <AppText variant="caption" color="secondary">
                No rating submitted yet.
              </AppText>
            )}
          </View>
        ) : null}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  bodyStack: {
    gap: 12,
    paddingBottom: 6
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1
  },
  infoBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 6
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  lineLabel: {
    flex: 1
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  reviewPreview: {
    gap: 4
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  scoreText: {
    marginLeft: 4
  },
  footerStack: {
    gap: 8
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
