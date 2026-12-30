import React, { useEffect, useReducer } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getAppointmentGraceCutoffMs,
  isAppointmentPastDue,
  type QueueEntryWithDetails
} from '@quickcut/shared';
import {
  AppText,
  Button,
  ModalSheet,
  useIsAppActive,
  useResponsiveLayout,
  useTheme
} from '@quickcut/ui';
import { TrimlyLogo } from '../../components/Brand';
import { QRCodeDisplay } from '../../components/QRCodeDisplay';
import type { CustomerAppointmentItem } from '../../services/queueService';
import { formatHistoryDateTime } from '../../utils/historyUi';
import { evaluateQrPassState, type QrPassState } from '../../utils/queueUi';

interface QrCheckinModalProps {
  visible: boolean;
  entry?: QueueEntryWithDetails | null;
  appointment?: CustomerAppointmentItem | null;
  qrPayload: string;
  refreshing?: boolean;
  onRefresh: () => void;
  onClose: () => void;
}

function appointmentPass(appointment: CustomerAppointmentItem): QrPassState {
  const status = appointment.appointment_status;
  if (status === 'checked_in' || status === 'in_service') {
    return {
      status: 'verified',
      badgeLabel: 'Checked In',
      description: 'The salon has verified your arrival.',
      verifiedAtText: null
    };
  }
  if (
    status === 'expired' ||
    isAppointmentPastDue(appointment, appointment.shop?.timezone || 'Asia/Kolkata')
  ) {
    return {
      status: 'expired',
      badgeLabel: 'QR Expired',
      description: 'This appointment’s check-in window has closed.',
      verifiedAtText: null
    };
  }
  if (status !== 'confirmed') {
    return {
      status: 'inactive',
      badgeLabel: 'Check-in unavailable',
      description: 'Check your appointment status before visiting the salon.',
      verifiedAtText: null
    };
  }
  return {
    status: 'ready',
    badgeLabel: 'Appointment Pass',
    description: 'Show this QR code to your barber when you arrive.',
    verifiedAtText: null
  };
}

export function QrCheckinModal(props: QrCheckinModalProps) {
  if (!props.visible || (!props.entry && !props.appointment)) return null;
  return <PassSheet {...props} />;
}

function PassSheet({
  entry,
  appointment,
  qrPayload,
  refreshing,
  onRefresh,
  onClose
}: QrCheckinModalProps) {
  const theme = useTheme();
  const { usableWidth } = useResponsiveLayout();
  const qrSize = Math.min(248, Math.max(1, Math.floor(usableWidth - 48 - 4 * theme.spacing.md)));
  const qrState = appointment ? appointmentPass(appointment) : evaluateQrPassState(entry!);
  const ready = qrState.status === 'ready' && !!qrPayload;
  const verified = qrState.status === 'verified';
  const active = useIsAppActive();
  const [, recheck] = useReducer((n: number) => n + 1, 0);
  const cutoff = appointment ? getAppointmentGraceCutoffMs(appointment) : null;
  const minutesLeft = cutoff == null ? null : Math.ceil((cutoff - Date.now()) / 60000);

  // Re-check the existing date/window rules while a pass stays open. No network polling.
  useEffect(() => {
    if (!active || !ready) return;
    const timer = setInterval(recheck, 60_000);
    const remaining = cutoff == null ? 0 : cutoff - Date.now();
    const expiry =
      remaining > 0 && remaining < 2_147_483_647 ? setTimeout(recheck, remaining + 1) : null;
    return () => {
      clearInterval(timer);
      if (expiry != null) clearTimeout(expiry);
    };
  }, [active, ready, cutoff]);

  const subtitle = appointment
    ? formatHistoryDateTime(
        appointment.appointment_start,
        appointment.shop?.timezone || 'Asia/Kolkata'
      )
    : `Ticket #${entry?.queue_number}`;

  return (
    <ModalSheet visible onClose={onClose}>
      <View style={styles.body}>
        <View style={styles.identity}>
          <TrimlyLogo size={48} borderRadius={16} backgroundColor="#3D2118" />
          <View style={styles.title}>
            <AppText variant="subheading" weight="700">
              {appointment?.shop?.name || entry?.shop?.name || 'Trimmly Salon'}
            </AppText>
            <AppText variant="caption" color="secondary">
              {subtitle}
            </AppText>
          </View>
        </View>
        <View style={styles.pass} accessibilityLiveRegion="polite">
          {ready ? (
            <QRCodeDisplay value={qrPayload} size={qrSize} label={qrState.badgeLabel} />
          ) : (
            <>
              <Ionicons
                name={verified ? 'checkmark-circle' : 'alert-circle-outline'}
                size={48}
                color={
                  verified ? theme.colors.status.success.text : theme.colors.status.warning.text
                }
              />
              <AppText variant="heading" weight="700" align="center">
                {qrState.status === 'ready' ? 'Pass unavailable' : qrState.badgeLabel}
              </AppText>
            </>
          )}
          <AppText color="secondary" align="center">
            {qrState.status === 'ready' && !qrPayload
              ? 'Refresh to check your pass.'
              : qrState.description}
          </AppText>
          {ready && minutesLeft != null && minutesLeft > 0 && minutesLeft <= 60 && (
            <AppText variant="caption" align="center">
              Check-in window closes in{' '}
              {minutesLeft === 1 ? 'under a minute' : minutesLeft + ' min'}
            </AppText>
          )}
        </View>
        <View style={styles.actions}>
          {!verified && (
            <Button
              label="Refresh Check-in Status"
              variant="outline"
              icon="refresh-outline"
              loading={refreshing}
              fullWidth
              onPress={onRefresh}
            />
          )}
          <Button label="Close" fullWidth onPress={onClose} />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 24, paddingTop: 8 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  title: { flex: 1, gap: 4 },
  pass: { alignItems: 'center', gap: 16 },
  actions: { gap: 8 }
});
