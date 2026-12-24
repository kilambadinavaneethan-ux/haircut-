import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCurrencyINR, formatDynamicConvenienceFeeCopy } from '@quickcut/shared';
import { AppText, Button, TrimlyLogo } from '@quickcut/ui';
import {
  ANIMATION_COLORS,
  ANIMATION_DURATIONS,
  triggerTrimlyHaptic
} from './animationConfig';

export interface ReceiptPrinterAnimationPayload {
  eventId: string;
  salonName: string;
  bookingId?: string;
  transactionRef: string;
  dateTimeLabel: string;
  serviceDetails: string;
  serviceAmountPaise: number;
  convenienceFeePaise: number;
  discountPaise?: number;
  walletUsedPaise?: number;
  totalAmountPaise: number;
  amountPaidPaise: number;
  remainingAtSalonPaise?: number;
  paymentMethod: string;
  status: 'verified' | 'pending' | 'failed' | 'refunded';
}

export interface ReceiptPrinterAnimationProps {
  visible: boolean;
  payload: ReceiptPrinterAnimationPayload | null;
  animationsActive: boolean;
  hapticsEnabled: boolean;
  onViewBooking?: () => void;
  onDone: () => void;
}

/**
 * Realistic thermal payment receipt printer animation (1,000–1,500 ms).
 * Triggered ONLY after backend payment verification — never trusts client callback alone.
 */
export function ReceiptPrinterAnimation({
  visible,
  payload,
  animationsActive,
  hapticsEnabled,
  onViewBooking,
  onDone
}: ReceiptPrinterAnimationProps) {
  const printY = useRef(new Animated.Value(animationsActive ? -180 : 0)).current;
  const tearOffset = useRef(new Animated.Value(0)).current;
  const checkOpacity = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;

  useEffect(() => {
    if (!visible || !payload) return;
    if (!animationsActive) {
      printY.setValue(0);
      tearOffset.setValue(0);
      checkOpacity.setValue(1);
      return;
    }

    printY.setValue(-180);
    tearOffset.setValue(0);
    checkOpacity.setValue(0);

    Animated.sequence([
      Animated.timing(printY, {
        toValue: 0,
        duration: Math.round(ANIMATION_DURATIONS.receiptPrintMs * 0.72),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.parallel([
        Animated.timing(tearOffset, {
          toValue: 8,
          duration: 180,
          useNativeDriver: true
        }),
        Animated.timing(checkOpacity, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true
        })
      ])
    ]).start(() => {
      if (payload.status === 'verified') {
        triggerTrimlyHaptic('success', hapticsEnabled);
      }
    });
  }, [animationsActive, checkOpacity, hapticsEnabled, payload, printY, tearOffset, visible]);

  if (!visible || !payload) return null;

  const feeCopy = formatDynamicConvenienceFeeCopy(
    payload.convenienceFeePaise,
    payload.convenienceFeePaise > 0
  );

  const buildShareText = () => {
    const lines = [
      'Trimly Payment Receipt',
      `Salon: ${payload.salonName}`,
      `Status: ${payload.status.toUpperCase()}`,
      `Transaction Ref: ${payload.transactionRef}`,
      payload.bookingId ? `Booking ID: ${payload.bookingId}` : null,
      `Date: ${payload.dateTimeLabel}`,
      `Service: ${payload.serviceDetails}`,
      `Service Amount: ${formatCurrencyINR(payload.serviceAmountPaise, 2)}`,
      feeCopy.label,
      payload.discountPaise ? `Discount: -${formatCurrencyINR(payload.discountPaise, 2)}` : null,
      payload.walletUsedPaise ? `Wallet Used: ${formatCurrencyINR(payload.walletUsedPaise, 2)}` : null,
      `Total: ${formatCurrencyINR(payload.totalAmountPaise, 2)}`,
      `Paid Online: ${formatCurrencyINR(payload.amountPaidPaise, 2)}`,
      payload.remainingAtSalonPaise
        ? `Payable at Salon: ${formatCurrencyINR(payload.remainingAtSalonPaise, 2)}`
        : null,
      `Method: ${payload.paymentMethod}`
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleShare = async () => {
    await Share.share({ message: buildShareText(), title: 'Trimly Receipt' }).catch(() => {});
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scrollWrap} showsVerticalScrollIndicator={false}>
          <View style={styles.printerHead}>
            <View style={styles.slot} />
            <AppText variant="micro" weight="800" style={{ color: ANIMATION_COLORS.gold, letterSpacing: 1 }}>
              TRIMLY RECEIPT PRINTER
            </AppText>
          </View>

          <Animated.View
            style={[
              styles.receipt,
              { transform: [{ translateY: printY }, { translateY: tearOffset }] }
            ]}
          >
            <View style={styles.receiptHeader}>
              <TrimlyLogo variant="transparent" size={30} accessibilityLabel="Trimly" />
              <AppText variant="subheading" weight="800" style={{ color: ANIMATION_COLORS.brown }}>
                {payload.salonName}
              </AppText>
              <Animated.View style={[styles.statusBadge, { opacity: checkOpacity }]}>
                <Ionicons
                  name={payload.status === 'verified' ? 'checkmark-circle' : 'time-outline'}
                  size={15}
                  color={payload.status === 'verified' ? ANIMATION_COLORS.success : ANIMATION_COLORS.brown}
                />
                <AppText
                  variant="micro"
                  weight="800"
                  style={{ color: payload.status === 'verified' ? ANIMATION_COLORS.success : ANIMATION_COLORS.brown }}
                >
                  {payload.status.toUpperCase()}
                </AppText>
              </Animated.View>
            </View>

            <View style={styles.dotted} />

            <View style={styles.section}>
              <ReceiptRow label="Transaction Ref" value={payload.transactionRef} selectable />
              {payload.bookingId ? <ReceiptRow label="Booking ID" value={payload.bookingId} selectable /> : null}
              <ReceiptRow label="Date & Time" value={payload.dateTimeLabel} />
              <ReceiptRow label="Details" value={payload.serviceDetails} />
              <ReceiptRow label="Method" value={payload.paymentMethod} />
            </View>

            <View style={styles.dotted} />

            <View style={styles.section}>
              <ReceiptRow label="Service amount" value={formatCurrencyINR(payload.serviceAmountPaise, 2)} />
              <ReceiptRow label={feeCopy.isFree ? 'Convenience fee' : 'Convenience fee'} value={feeCopy.isFree ? 'FREE' : formatCurrencyINR(payload.convenienceFeePaise, 2)} highlight={feeCopy.isFree} />
              {feeCopy.explanation ? (
                <AppText variant="micro" color="secondary" style={styles.feeNote}>
                  {feeCopy.explanation}
                </AppText>
              ) : null}
              {payload.discountPaise ? (
                <ReceiptRow label="Discount" value={`-${formatCurrencyINR(payload.discountPaise, 2)}`} highlight />
              ) : null}
              {payload.walletUsedPaise ? (
                <ReceiptRow label="Wallet used" value={formatCurrencyINR(payload.walletUsedPaise, 2)} />
              ) : null}
              <ReceiptRow label="Total amount" value={formatCurrencyINR(payload.totalAmountPaise, 2)} bold />
              <ReceiptRow label="Paid now" value={formatCurrencyINR(payload.amountPaidPaise, 2)} bold highlight />
              {payload.remainingAtSalonPaise ? (
                <ReceiptRow label="Payable at salon" value={formatCurrencyINR(payload.remainingAtSalonPaise, 2)} bold />
              ) : null}
            </View>

            <View style={styles.dottedBottom} />
          </Animated.View>

          <View style={styles.actions}>
            {onViewBooking ? (
              <Button label="View Booking" variant="primary" fullWidth onPress={onViewBooking} />
            ) : null}
            <Button label="Share / Download Receipt" variant="outline" fullWidth onPress={() => void handleShare()} />
            <TouchableOpacity onPress={onDone} style={styles.doneBtn}>
              <AppText variant="caption" weight="700" style={{ color: ANIMATION_COLORS.gold }}>
                Done
              </AppText>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function ReceiptRow({
  label,
  value,
  bold,
  highlight,
  selectable
}: {
  label: string;
  value: string;
  bold?: boolean;
  highlight?: boolean;
  selectable?: boolean;
}) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" color="secondary" weight={bold ? '800' : '500'}>
        {label}
      </AppText>
      <AppText
        variant="caption"
        selectable={selectable}
        weight={bold ? '800' : '700'}
        style={{
          color: highlight ? ANIMATION_COLORS.success : ANIMATION_COLORS.textPrimary,
          flexShrink: 1,
          textAlign: 'right'
        }}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 14, 10, 0.85)',
    justifyContent: 'center'
  },
  scrollWrap: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    gap: 14
  },
  printerHead: {
    backgroundColor: ANIMATION_COLORS.brownDeep,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.gold,
    zIndex: 2
  },
  slot: {
    width: '88%',
    height: 4,
    borderRadius: 2,
    backgroundColor: '#120906',
    marginBottom: 4
  },
  receipt: {
    backgroundColor: ANIMATION_COLORS.cream,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.paperBorder,
    padding: 18,
    gap: 10
  },
  receiptHeader: { alignItems: 'center', gap: 4 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  dotted: { borderTopWidth: 1.2, borderStyle: 'dashed', borderColor: ANIMATION_COLORS.gold },
  dottedBottom: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: ANIMATION_COLORS.paperBorder, marginTop: 4 },
  section: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  feeNote: { fontStyle: 'italic', lineHeight: 16 },
  actions: { gap: 8 },
  doneBtn: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 20 }
});
