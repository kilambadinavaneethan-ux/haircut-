import React from 'react';
import { Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type QueueEntryWithDetails } from '@quickcut/shared';
import { useResponsiveLayout, AppText, Button, StatusPill, useTheme } from '@quickcut/ui';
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

export function QrCheckinModal({
  visible,
  entry = null,
  appointment = null,
  qrPayload,
  refreshing = false,
  onRefresh,
  onClose
}: QrCheckinModalProps) {
  const theme = useTheme();
  const { usableWidth } = useResponsiveLayout();
  const qrSize = Math.min(230, Math.max(1, Math.floor(usableWidth - 44 - 4 * theme.spacing.md)));

  if (!entry && !appointment) return null;

  const qrState: QrPassState = appointment
    ? appointment.appointment_status === 'checked_in' ||
      appointment.appointment_status === 'in_service'
      ? {
          status: 'verified',
          badgeLabel: 'Checked In',
          description: 'Appointment check-in verified by staff',
          verifiedAtText: null
        }
      : {
          status: 'ready',
          badgeLabel: 'Appointment Pass',
          description: 'Show this QR code to your barber when you arrive.',
          verifiedAtText: null
        }
    : evaluateQrPassState(entry!);

  const shopName = appointment?.shop?.name || entry?.shop?.name || 'Trimly Salon';
  const subtitleText = appointment
    ? formatHistoryDateTime(
        appointment.appointment_start,
        appointment.shop?.timezone || 'Asia/Kolkata'
      )
    : `Ticket #${entry?.queue_number ?? ''}`;

  const statusTone =
    qrState.status === 'verified'
      ? 'success'
      : qrState.status === 'expired'
        ? 'danger'
        : qrState.status === 'inactive'
          ? 'neutral'
          : 'accent';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <View
          style={[
            styles.headerBar,
            {
              borderBottomColor: theme.colors.borderSubtle
            }
          ]}
        >
          <View style={styles.headerText}>
            <AppText variant="subheading" weight="800" numberOfLines={1}>
              {shopName}
            </AppText>
            <AppText variant="caption" weight="700" color="secondary" numberOfLines={1}>
              {subtitleText}
            </AppText>
          </View>

          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Close QR pass"
            style={[
              styles.closeButton,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border
              }
            ]}
          >
            <Ionicons name="close" size={22} color={theme.colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <View style={styles.centerBody}>
            <StatusPill
              label={qrState.badgeLabel}
              tone={statusTone}
              icon={
                qrState.status === 'verified'
                  ? 'checkmark-circle-outline'
                  : qrState.status === 'expired'
                    ? 'time-outline'
                    : 'qr-code-outline'
              }
            />

            {qrState.status === 'verified' ? (
              <View
                style={[
                  styles.verifiedCard,
                  {
                    backgroundColor: theme.colors.status.success.bg,
                    borderColor: theme.colors.status.success.border
                  }
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={48}
                  color={theme.colors.status.success.text}
                />
                <AppText variant="heading" weight="800" color="success" align="center">
                  Checked In Successfully
                </AppText>
                <AppText variant="body" color="secondary" align="center">
                  {qrState.description}
                </AppText>
              </View>
            ) : (
              <QRCodeDisplay value={qrPayload} size={qrSize} label="Scan at Salon Desk" />
            )}

            <AppText variant="body" weight="600" color="secondary" align="center">
              {qrState.status === 'verified'
                ? 'No further scan needed — your barber has your booking.'
                : qrState.status === 'expired'
                  ? qrState.description
                  : 'Show this QR code to your barber'}
            </AppText>
          </View>

          <View style={styles.footer}>
            {qrState.status !== 'verified' ? (
              <Button
                label="Refresh Check-in Status"
                variant="outline"
                icon="refresh-outline"
                loading={refreshing}
                fullWidth
                onPress={onRefresh}
              />
            ) : null}

            <Button label="Close" variant="primary" fullWidth onPress={onClose} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  centerBody: {
    flexGrow: 1,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16
  },
  verifiedCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 8
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    gap: 10
  }
});
