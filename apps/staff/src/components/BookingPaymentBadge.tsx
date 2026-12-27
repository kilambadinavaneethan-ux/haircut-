import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type BookingPaymentMode,
  type BookingPaymentStatus,
  resolveStaffPaymentBadge
} from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';

interface BookingPaymentBadgeProps {
  paymentMode?: BookingPaymentMode | null;
  paymentStatus?: BookingPaymentStatus | null;
  serviceAmountPaise: number;
  salonCollectedPaise?: number;
  refundedPaise?: number;
  convenienceFeePaidPaise?: number;
}

/**
 * Displays verified booking payment status cleanly inside Staff App queue/appointment cards.
 * Never allows staff to alter online payment totals or mark Razorpay payments paid manually.
 */
export function BookingPaymentBadge(props: BookingPaymentBadgeProps) {
  const theme = useTheme();
  const badge = resolveStaffPaymentBadge(props);

  const toneColors =
    badge.tone === 'success'
      ? theme.colors.status.success
      : badge.tone === 'danger'
        ? theme.colors.status.danger
        : badge.tone === 'warning'
          ? theme.colors.status.warning
          : theme.colors.status.info;

  const iconName =
    badge.tone === 'success'
      ? 'checkmark-circle-outline'
      : badge.tone === 'danger'
        ? 'alert-circle-outline'
        : badge.tone === 'warning'
          ? 'time-outline'
          : 'cash-outline';

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: toneColors.bg,
          borderColor: toneColors.border
        }
      ]}
    >
      <Ionicons name={iconName} size={14} color={toneColors.text} />
      <View style={styles.textCol}>
        <AppText variant="micro" weight="800" style={{ color: toneColors.text }}>
          {badge.headline}
        </AppText>
        <AppText variant="micro" style={{ color: toneColors.text, opacity: 0.9 }}>
          {badge.subline}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginTop: 4
  },
  textCol: {
    flex: 1,
    gap: 1
  }
});
