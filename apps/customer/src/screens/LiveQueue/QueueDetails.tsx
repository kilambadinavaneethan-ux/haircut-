import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Barber, formatCurrencyINR } from '@quickcut/shared';
import { AppText, Button, ModalSheet } from '@quickcut/ui';
import { ProfessionalAvatar } from '../../components/SalonMedia';
import type { QueueTicket } from '../../services/queueService';
import { formatPaymentStatusLabel } from '../../utils/historyUi';
import { buildQueueServiceSummary, canLeaveQueueEntry } from '../../utils/queueUi';
import { Glass, useQueueColors } from './QueueKit';

const money = (paise: number) => formatCurrencyINR(paise, 2);

function Item({ label, value, note }: { label: string; value?: string; note?: string }) {
  const colors = useQueueColors();
  return (
    <View style={styles.item}>
      <View style={styles.itemText}>
        <AppText style={{ color: colors.ink }}>{label}</AppText>
        {note && (
          <AppText variant="caption" style={{ color: colors.muted }}>
            {note}
          </AppText>
        )}
      </View>
      {value && (
        <AppText weight="600" style={[styles.amount, { color: colors.ink }]}>
          {value}
        </AppText>
      )}
    </View>
  );
}

function PaymentInfo({ entry }: { entry: QueueTicket }) {
  const order = entry.payment_order;
  // Newly added booking columns default to zero on older tickets. Don't present
  // those defaults as a verified balance or infer paid amounts from prices.
  const bookingStatus = entry.booking_payment_status;
  const hasBookingStatus = !!bookingStatus && bookingStatus !== 'not_required';
  const status = hasBookingStatus ? bookingStatus : entry.payment_status;
  const atSalon = entry.salon_collected_paise || entry.collected_paise;
  const outstanding = hasBookingStatus
    ? (entry.amount_due_at_salon_paise ?? entry.outstanding_paise)
    : entry.amount_due_at_salon_paise || entry.outstanding_paise;
  const wallet =
    order &&
    ['paid', 'refund_pending', 'refunding', 'refunded', 'partially_refunded'].includes(order.status)
      ? order
      : null;
  return (
    <>
      {status ? <Item label="Payment" value={formatPaymentStatusLabel(status)} /> : null}
      {order && order.status !== status ? (
        <Item label="Online order" value={formatPaymentStatusLabel(order.status)} />
      ) : null}
      {wallet && wallet.wallet_cash_used_paise > 0 && (
        <Item label="Trimmly Cash used" value={money(wallet.wallet_cash_used_paise)} />
      )}
      {wallet && wallet.wallet_credits_used_paise > 0 && (
        <Item label="Trimmly Credits used" value={money(wallet.wallet_credits_used_paise)} />
      )}
      {entry.fee_collected && entry.fee_paise != null && entry.fee_paise > 0 && (
        <Item label="Fee paid" value={money(entry.fee_paise)} />
      )}
      {entry.service_paid_online_paise != null && entry.service_paid_online_paise > 0 && (
        <Item label="Services paid online" value={money(entry.service_paid_online_paise)} />
      )}
      {atSalon != null && atSalon > 0 && <Item label="Paid at salon" value={money(atSalon)} />}
      {outstanding != null && <Item label="Remaining at salon" value={money(outstanding)} />}
      {entry.refund_paise != null && entry.refund_paise > 0 && (
        <Item label="Refund" value={money(entry.refund_paise)} />
      )}
    </>
  );
}

interface ServiceProps {
  entry: QueueTicket;
  barbersById: ReadonlyMap<string, Barber>;
}

export function ServiceCard({ entry, barbersById }: ServiceProps) {
  const colors = useQueueColors();
  const [expanded, setExpanded] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const summary = buildQueueServiceSummary(entry, barbersById);
  const assignedId =
    entry.barber_id ??
    entry.services_list?.find(line => line.service_status === 'in_progress')?.assigned_stylist_id;
  const stylist = entry.barber ?? (assignedId ? barbersById.get(assignedId) : null);
  const name =
    stylist?.display_name ||
    stylist?.name ||
    (assignedId ? 'Assigned stylist' : 'Any qualified stylist');
  const services = [summary.serviceCountLabel, summary.totalDurationLabel]
    .filter(Boolean)
    .join(' · ');
  const knownPrices =
    entry.final_price_paise != null || summary.lines.every(line => line.pricePaise != null);
  const amount =
    knownPrices && summary.totalAmountPaise != null ? money(summary.totalAmountPaise) : null;
  const stackPrice = width / fontScale < 375 || (amount?.length ?? 0) > 10;
  return (
    <Glass>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityHint={
          expanded ? 'Hide service and payment details' : 'Show service and payment details'
        }
        activeOpacity={0.72}
        onPress={() => setExpanded(value => !value)}
        style={styles.summary}
      >
        {stylist ? (
          <ProfessionalAvatar stylist={stylist} />
        ) : (
          <View style={[styles.stylist, { backgroundColor: colors.surface }]}>
            <Ionicons name="cut-outline" color={colors.gold} size={24} />
          </View>
        )}
        <View style={styles.text}>
          <AppText variant="subheading" weight="600" style={{ color: colors.ink }}>
            {name}
          </AppText>
          {stylist?.specialization?.trim() ? (
            <AppText variant="caption" style={{ color: colors.muted }}>
              {stylist.specialization}
            </AppText>
          ) : null}
          <AppText variant="caption" style={{ color: colors.muted }}>
            {services}
          </AppText>
          {stackPrice && amount && (
            <AppText weight="700" style={{ color: colors.gold }}>
              {amount}
            </AppText>
          )}
        </View>
        {!stackPrice && amount && (
          <AppText weight="700" style={{ color: colors.gold }}>
            {amount}
          </AppText>
        )}
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </TouchableOpacity>

      {expanded && (
        <View style={[styles.section, { borderTopColor: colors.line }]}>
          {summary.lines.map(line => (
            <Item
              key={line.id}
              label={line.name}
              note={[
                line.durationMinutes != null ? `${line.durationMinutes} min` : null,
                line.stylistName,
                line.statusLabel
              ]
                .filter(Boolean)
                .join(' · ')}
              value={line.pricePaise != null ? money(line.pricePaise) : undefined}
            />
          ))}
          {entry.fee_paise != null && (
            <Item label="Convenience fee" value={money(entry.fee_paise)} />
          )}
          {amount && <Item label="Total" value={amount} />}
          <PaymentInfo entry={entry} />
        </View>
      )}
    </Glass>
  );
}

interface LeaveProps {
  entry: QueueTicket;
  visible: boolean;
  cancelling: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function LeaveSheet({ entry, visible, cancelling, onClose, onConfirm }: LeaveProps) {
  if (!visible || !canLeaveQueueEntry(entry)) return null;
  return (
    <ModalSheet
      visible
      onClose={() => {
        if (!cancelling) onClose();
      }}
      title="Leave the queue?"
      subtitle="You may lose your current position."
    >
      <View style={styles.content}>
        <AppText weight="600">
          {entry.shop?.name ? `${entry.shop.name} · ` : ''}Ticket #{entry.queue_number}
        </AppText>
        {entry.fee_paise != null && entry.fee_paise > 0 && (
          <Item label="Convenience fee" value={money(entry.fee_paise)} />
        )}
        <PaymentInfo entry={entry} />
        <AppText color="secondary">
          Your checkout policy determines whether your payment and convenience fee are refundable.
          Eligible refunds go back to the original payment source. Trimmly Credits follow the offer
          terms.
        </AppText>
        <View style={styles.actions}>
          <Button
            fullWidth
            size="lg"
            label="Stay in Queue"
            disabled={cancelling}
            onPress={onClose}
          />
          <Button
            fullWidth
            label="Leave Queue"
            variant="danger"
            loading={cancelling}
            onPress={onConfirm}
          />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 48 },
  text: { flex: 1, minWidth: 0, gap: 4 },
  stylist: {
    height: 48,
    width: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  section: { marginTop: 16, paddingTop: 16, gap: 16, borderTopWidth: StyleSheet.hairlineWidth },
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 },
  itemText: { flexGrow: 1, flexBasis: 120, gap: 4 },
  amount: { flexShrink: 1, fontVariant: ['tabular-nums'] },
  content: { gap: 16 },
  actions: { gap: 8 }
});
