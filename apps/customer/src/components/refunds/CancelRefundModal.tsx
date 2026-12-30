import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatCompactRupees, type RefundCalculationResult } from '@quickcut/shared';
import { AppText, Button, ModalSheet, useTheme } from '@quickcut/ui';

export interface CancelRefundModalProps {
  visible: boolean;
  refundPlan: RefundCalculationResult;
  busy?: boolean;
  onKeepBooking: () => void;
  onConfirmCancel: () => void;
}

/**
 * Displays dynamically calculated refund details before cancelling a booking.
 * Never forces wallet credits for externally funded Razorpay payments.
 */
export function CancelRefundModal({
  visible,
  refundPlan,
  busy = false,
  onKeepBooking,
  onConfirmCancel
}: CancelRefundModalProps) {
  const theme = useTheme();

  return (
    <ModalSheet visible={visible} onClose={onKeepBooking} title="Cancel Booking?" snapPoint="40%">
      <View style={styles.body}>
        <View
          style={[
            styles.summaryBox,
            { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border }
          ]}
        >
          <View style={styles.row}>
            <AppText variant="caption" color="secondary">
              Service amount
            </AppText>
            <AppText variant="caption" weight="700">
              {formatCompactRupees(refundPlan.serviceRefundPaise)}
            </AppText>
          </View>
          <View style={styles.row}>
            <AppText variant="caption" color="secondary">
              Convenience fee
            </AppText>
            <AppText variant="caption" weight="700">
              {refundPlan.feeRefundPaise === 0
                ? '₹0'
                : formatCompactRupees(refundPlan.feeRefundPaise)}
            </AppText>
          </View>
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.row}>
            <AppText variant="body" weight="800">
              Refund amount
            </AppText>
            <AppText variant="body" weight="800" color="success">
              {formatCompactRupees(refundPlan.totalRefundPaise)}
            </AppText>
          </View>
          <View style={styles.row}>
            <AppText variant="caption" color="secondary">
              Refund destination
            </AppText>
            <AppText
              variant="caption"
              weight="800"
              color="primary"
              style={{ flexShrink: 1, textAlign: 'right' }}
            >
              {refundPlan.destinationLabel}
            </AppText>
          </View>
        </View>

        <AppText variant="caption" color="secondary" style={styles.note}>
          {refundPlan.summaryMessage}
        </AppText>

        <View style={styles.actions}>
          <Button
            label="Keep Booking"
            variant="outline"
            disabled={busy}
            onPress={onKeepBooking}
            style={{ flex: 1 }}
          />
          <Button
            label={busy ? 'Processing...' : 'Cancel & Refund'}
            variant="danger"
            loading={busy}
            disabled={busy}
            onPress={onConfirmCancel}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 12,
    paddingBottom: 8
  },
  summaryBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 6
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 2
  },
  note: {
    lineHeight: 18
  },
  actions: {
    flexDirection: 'row',
    gap: 10
  }
});
