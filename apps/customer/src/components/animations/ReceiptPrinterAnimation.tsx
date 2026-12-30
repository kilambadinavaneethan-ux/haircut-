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
import { AppText, Button } from '@quickcut/ui';
import { TrimlyLogo } from '../Brand';
import { ANIMATION_COLORS, ANIMATION_DURATIONS, triggerTrimlyHaptic } from './animationConfig';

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
 * - Clips receipt inside `overflow: 'hidden'` directly beneath the printer head.
 * - Reserves green success emphasis strictly for `status === 'verified'`.
 * - Distinct icons/copy for `pending`, `failed`, and `refunded`.
 * - Explicit dark espresso text on cream paper for dark-theme contrast.
 * - Plain-text share action labeled accurately as "Share Receipt (Text)".
 */
export function ReceiptPrinterAnimation({
  visible,
  payload,
  animationsActive,
  hapticsEnabled,
  onViewBooking,
  onDone
}: ReceiptPrinterAnimationProps) {
  const printY = useRef(new Animated.Value(animationsActive ? -220 : 0)).current;
  const tearOffset = useRef(new Animated.Value(0)).current;
  const checkOpacity = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;

  useEffect(() => {
    if (!visible || !payload) return;

    let cancelled = false;

    if (!animationsActive) {
      printY.setValue(0);
      tearOffset.setValue(0);
      checkOpacity.setValue(1);
      return;
    }

    printY.setValue(-220);
    tearOffset.setValue(0);
    checkOpacity.setValue(0);

    const seq = Animated.sequence([
      Animated.timing(printY, {
        toValue: 0,
        duration: Math.round(ANIMATION_DURATIONS.receiptPrintMs * 0.72),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.parallel([
        Animated.timing(tearOffset, {
          toValue: 6,
          duration: 180,
          useNativeDriver: true
        }),
        Animated.timing(checkOpacity, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true
        })
      ])
    ]);

    seq.start(({ finished }) => {
      if (finished && !cancelled && payload.status === 'verified') {
        triggerTrimlyHaptic('success', hapticsEnabled);
      }
    });

    return () => {
      cancelled = true;
      seq.stop();
    };
  }, [animationsActive, checkOpacity, hapticsEnabled, payload, printY, tearOffset, visible]);

  if (!visible || !payload) return null;

  const isVerified = payload.status === 'verified';
  const statusIcon =
    payload.status === 'verified'
      ? 'checkmark-circle'
      : payload.status === 'failed'
        ? 'close-circle'
        : payload.status === 'refunded'
          ? 'arrow-undo-circle'
          : 'time-outline';
  const statusColor =
    payload.status === 'verified'
      ? ANIMATION_COLORS.success
      : payload.status === 'failed'
        ? '#B91C1C'
        : payload.status === 'refunded'
          ? '#1D4ED8'
          : ANIMATION_COLORS.brown;

  const feeCopy = formatDynamicConvenienceFeeCopy(
    payload.convenienceFeePaise,
    payload.convenienceFeePaise > 0
  );

  const buildShareText = () => {
    const lines = [
      'Trimmly Payment Receipt',
      `Salon: ${payload.salonName}`,
      `Status: ${payload.status.toUpperCase()}`,
      `Transaction Ref: ${payload.transactionRef}`,
      payload.bookingId ? `Booking ID: ${payload.bookingId}` : null,
      `Date: ${payload.dateTimeLabel}`,
      `Service: ${payload.serviceDetails}`,
      `Service Amount: ${formatCurrencyINR(payload.serviceAmountPaise, 2)}`,
      feeCopy.label,
      payload.discountPaise ? `Discount: -${formatCurrencyINR(payload.discountPaise, 2)}` : null,
      payload.walletUsedPaise
        ? `Wallet Used: ${formatCurrencyINR(payload.walletUsedPaise, 2)}`
        : null,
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
    await Share.share({ message: buildShareText(), title: 'Trimmly Receipt' }).catch(() => {});
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={animationsActive ? 'fade' : 'none'}
      onRequestClose={onDone}
    >
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scrollWrap} showsVerticalScrollIndicator={false}>
          <View style={styles.printerUnit}>
            <View style={styles.printerHead}>
              <View style={styles.slot} />
              <AppText
                variant="micro"
                weight="800"
                style={{ color: ANIMATION_COLORS.gold, letterSpacing: 1 }}
              >
                TRIMMLY RECEIPT PRINTER
              </AppText>
            </View>

            <View style={styles.receiptChute}>
              <Animated.View
                style={[
                  styles.receipt,
                  { transform: [{ translateY: printY }, { translateY: tearOffset }] }
                ]}
              >
                <View style={styles.receiptHeader}>
                  <TrimlyLogo variant="transparent" size={30} accessibilityLabel="Trimmly" />
                  <AppText
                    variant="subheading"
                    weight="800"
                    style={{ color: ANIMATION_COLORS.brown }}
                    align="center"
                  >
                    {payload.salonName}
                  </AppText>
                  <Animated.View style={[styles.statusBadge, { opacity: checkOpacity }]}>
                    <Ionicons name={statusIcon} size={15} color={statusColor} />
                    <AppText variant="micro" weight="800" style={{ color: statusColor }}>
                      {payload.status.toUpperCase()}
                    </AppText>
                  </Animated.View>
                </View>

                <View style={styles.dotted} />

                <View style={styles.section}>
                  <ReceiptRow label="Transaction Ref" value={payload.transactionRef} selectable />
                  {payload.bookingId ? (
                    <ReceiptRow label="Booking ID" value={payload.bookingId} selectable />
                  ) : null}
                  <ReceiptRow label="Date & Time" value={payload.dateTimeLabel} />
                  <ReceiptRow label="Details" value={payload.serviceDetails} />
                  <ReceiptRow label="Method" value={payload.paymentMethod} />
                </View>

                <View style={styles.dotted} />

                <View style={styles.section}>
                  <ReceiptRow
                    label="Service amount"
                    value={formatCurrencyINR(payload.serviceAmountPaise, 2)}
                  />
                  <ReceiptRow
                    label="Convenience fee"
                    value={
                      feeCopy.isFree ? 'FREE' : formatCurrencyINR(payload.convenienceFeePaise, 2)
                    }
                    highlight={feeCopy.isFree && isVerified}
                  />
                  {feeCopy.explanation ? (
                    <AppText variant="micro" style={styles.feeNote}>
                      {feeCopy.explanation}
                    </AppText>
                  ) : null}
                  {payload.discountPaise ? (
                    <ReceiptRow
                      label="Discount"
                      value={`-${formatCurrencyINR(payload.discountPaise, 2)}`}
                      highlight={isVerified}
                    />
                  ) : null}
                  {payload.walletUsedPaise ? (
                    <ReceiptRow
                      label="Wallet used"
                      value={formatCurrencyINR(payload.walletUsedPaise, 2)}
                    />
                  ) : null}
                  <ReceiptRow
                    label="Total amount"
                    value={formatCurrencyINR(payload.totalAmountPaise, 2)}
                    bold
                  />
                  <ReceiptRow
                    label={isVerified ? 'Paid now' : 'Amount'}
                    value={formatCurrencyINR(payload.amountPaidPaise, 2)}
                    bold
                    highlight={isVerified}
                  />
                  {payload.remainingAtSalonPaise ? (
                    <ReceiptRow
                      label="Payable at salon"
                      value={formatCurrencyINR(payload.remainingAtSalonPaise, 2)}
                      bold
                    />
                  ) : null}
                </View>

                <View style={styles.dottedBottom} />
              </Animated.View>
            </View>
          </View>

          <View style={styles.actions}>
            {onViewBooking && payload.bookingId ? (
              <Button label="View Booking" variant="primary" fullWidth onPress={onViewBooking} />
            ) : null}
            <Button
              label="Share Receipt (Text)"
              variant="outline"
              fullWidth
              onPress={() => void handleShare()}
            />
            <TouchableOpacity onPress={onDone} style={styles.doneBtn} accessibilityRole="button">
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
      <AppText variant="caption" style={styles.paperMuted} weight={bold ? '800' : '500'}>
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
    backgroundColor: 'rgba(26, 14, 10, 0.86)',
    justifyContent: 'center'
  },
  scrollWrap: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    gap: 14
  },
  printerUnit: {
    width: '100%'
  },
  printerHead: {
    backgroundColor: ANIMATION_COLORS.brownDeep,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.gold,
    zIndex: 3
  },
  slot: {
    width: '88%',
    height: 4,
    borderRadius: 2,
    backgroundColor: '#120906',
    marginBottom: 4
  },
  receiptChute: {
    overflow: 'hidden',
    paddingBottom: 8,
    marginTop: -4
  },
  receipt: {
    backgroundColor: ANIMATION_COLORS.cream,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 1,
    borderColor: ANIMATION_COLORS.paperBorder,
    padding: 18,
    gap: 10
  },
  receiptHeader: { alignItems: 'center', gap: 4 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  dotted: { borderTopWidth: 1.2, borderStyle: 'dashed', borderColor: ANIMATION_COLORS.gold },
  dottedBottom: {
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: ANIMATION_COLORS.paperBorder,
    marginTop: 4
  },
  section: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  paperMuted: { color: ANIMATION_COLORS.textSecondary },
  feeNote: { fontStyle: 'italic', lineHeight: 16, color: ANIMATION_COLORS.textSecondary },
  actions: { gap: 8 },
  doneBtn: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 22,
    minHeight: 44,
    justifyContent: 'center'
  }
});
