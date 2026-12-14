import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  getQueueEntryCustomerDisplayName,
  getQueueEntryCustomerPhone,
  QueueEntryWithDetails
} from '@quickcut/shared';
import { AppText, Button, Card, Chip, StatusPill, useTheme } from '@quickcut/ui';
import { formatWaitedDuration } from '../utils/staffFormat';

interface QueueItemCardProps {
  entry: QueueEntryWithDetails;
  isNextUp: boolean;
  isInChair: boolean;
  queuePosition?: number;
  onCallCustomer?: (entry: QueueEntryWithDetails) => void;
  onSkipCustomer?: (entry: QueueEntryWithDetails) => void;
  onRecallCustomer?: (entry: QueueEntryWithDetails) => void;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onMarkCancelled: (entry: QueueEntryWithDetails) => void;
  onMarkNoShow: (entry: QueueEntryWithDetails) => void;
  onOpenQRCheckIn: (entry: QueueEntryWithDetails) => void;
  shopStylists?: Barber[];
  onAdvanceStage?: (
    entryServiceId: string,
    status: 'in_progress' | 'completed',
    nextStylistId?: string | null
  ) => void;
}

export function QueueItemCard({
  entry,
  isNextUp,
  isInChair,
  queuePosition,
  onCallCustomer,
  onSkipCustomer,
  onRecallCustomer,
  onStartService,
  onCompleteService,
  onMarkCancelled,
  onMarkNoShow,
  onOpenQRCheckIn,
  shopStylists = [],
  onAdvanceStage
}: QueueItemCardProps) {
  const theme = useTheme();
  const isCheckedIn = !!entry.checked_in_at;
  const isOnlineCustomer = !entry.is_walkin;
  const isCalled = entry.status === 'called';
  const isSkipped = entry.status === 'skipped';
  const showArrivalNotice = isOnlineCustomer && !isCheckedIn && !isInChair && !isSkipped;
  const customerName = getQueueEntryCustomerDisplayName(entry, 'App Customer');
  const customerPhone = getQueueEntryCustomerPhone(entry);

  const serviceRupees = entry.final_price_paise != null ? entry.final_price_paise / 100 : null;
  const feeRupees = entry.fee_paise != null ? entry.fee_paise / 100 : null;
  const totalPayableRupees =
    serviceRupees != null ? serviceRupees + (entry.is_walkin ? (feeRupees ?? 0) : 0) : null;

  const accentBarColor = isInChair
    ? theme.colors.status.success.solid
    : isNextUp
      ? theme.colors.accent
      : theme.colors.ink;

  const badgeTextColor: 'success' | 'accent' | 'primary' = isInChair
    ? 'success'
    : isNextUp
      ? 'accent'
      : 'primary';

  return (
    <Card
      highlighted={isNextUp || isInChair}
      style={[
        styles.card,
        { borderLeftColor: accentBarColor },
        isNextUp && !isInChair && { borderColor: theme.colors.accent }
      ]}
    >
      {/* Top Status Header */}
      {isInChair ? (
        <View style={styles.pillHeader}>
          <StatusPill label="IN CHAIR" tone="success" icon="cut-outline" />
        </View>
      ) : isCalled ? (
        <View style={styles.pillHeader}>
          <StatusPill label="CALLED" tone="success" icon="notifications-outline" />
        </View>
      ) : isSkipped ? (
        <View style={styles.pillHeader}>
          <StatusPill label="SKIPPED" tone="warning" icon="play-skip-forward-outline" />
        </View>
      ) : isNextUp ? (
        <View style={styles.pillHeader}>
          <StatusPill label="NEXT UP" tone="accent" icon="flash-outline" />
        </View>
      ) : null}

      {/* Ticket Number + Customer Details + Verification Status */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.ticketBadge,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: accentBarColor,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <AppText variant="subheading" color={badgeTextColor} weight="800">
            #{entry.queue_number}
          </AppText>
        </View>

        <View style={styles.customerInfo}>
          <View style={styles.nameRow}>
            <AppText
              variant="subheading"
              weight="700"
              numberOfLines={1}
              style={styles.customerName}
            >
              {customerName}
            </AppText>
            {entry.customer?.customer_code ? (
              <StatusPill label={entry.customer.customer_code} tone="accent" />
            ) : null}
            {entry.is_walkin ? <StatusPill label="WALK-IN" tone="info" /> : null}
          </View>

          {customerPhone ? (
            <AppText variant="caption" color="secondary" numberOfLines={1}>
              {customerPhone}
            </AppText>
          ) : null}

          <AppText variant="caption" color="secondary" numberOfLines={2}>
            {entry.services_list && entry.services_list.length > 1
              ? `${entry.services_list.length} Services (${entry.services_list.map(s => s.service_name_snapshot).join(', ')}) • ~${entry.total_duration_minutes ?? entry.service?.avg_minutes ?? 20}m`
              : `${entry.service?.name || 'Standard Service'} • ~${entry.total_duration_minutes ?? entry.service?.avg_minutes ?? 20}m`}{' '}
            • {serviceRupees == null ? 'Price unknown' : `₹${serviceRupees}`}
          </AppText>
          <AppText variant="caption" color="secondary">
            {entry.fee_paise == null
              ? 'Fee unknown'
              : entry.fee_paise === 0
                ? `Convenience Fee: FREE · Collect ₹${serviceRupees ?? '—'}`
                : entry.is_walkin
                  ? `Fee ₹${feeRupees} · Collect ₹${totalPayableRupees ?? '—'}`
                  : `Fee ₹${feeRupees} paid online · Collect ₹${serviceRupees ?? '—'}`}{' '}
            · {entry.payment_status ?? 'unpaid'}
          </AppText>

          <AppText variant="caption" color="muted" numberOfLines={1}>
            {isInChair
              ? 'Status: In Service'
              : `${queuePosition ? `Position #${queuePosition} • ` : ''}${formatWaitedDuration(
                  entry.created_at
                )}`}
          </AppText>
        </View>

        {isCheckedIn ? (
          <StatusPill label="Verified" tone="success" icon="checkmark-circle" />
        ) : (
          <Chip label="Check In" icon="qr-code-outline" onPress={() => onOpenQRCheckIn(entry)} />
        )}
      </View>

      {/* Assigned Stylist */}
      {entry.barber?.name ? (
        <View style={styles.barberRow}>
          <Ionicons name="person-circle-outline" size={15} color={theme.colors.textSecondary} />
          <AppText variant="caption" color="secondary">
            Stylist: {entry.barber.name}
          </AppText>
        </View>
      ) : null}

      {/* Sequential Multi-Service Stages */}
      {entry.services_list && entry.services_list.length > 1 && onAdvanceStage ? (
        <View
          style={[
            styles.stagesBox,
            { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border }
          ]}
        >
          <AppText variant="micro" weight="800" color="secondary">
            SERVICE STAGES (
            {entry.services_list.filter(s => s.service_status === 'completed').length}/
            {entry.services_list.length})
          </AppText>
          {entry.services_list.map(stage => (
            <View key={stage.id} style={styles.stageRow}>
              <AppText variant="caption" weight="600" style={{ flex: 1 }}>
                {stage.sequence_number}. {stage.service_name_snapshot} (
                {stage.service_status.replace('_', ' ')})
              </AppText>
              {stage.service_status === 'ready' || stage.service_status === 'pending' ? (
                <Chip
                  label="Start"
                  icon="play-outline"
                  onPress={() => onAdvanceStage(stage.id, 'in_progress')}
                />
              ) : stage.service_status === 'in_progress' ? (
                <View style={styles.stageActions}>
                  <Chip
                    label="Done"
                    icon="checkmark-outline"
                    onPress={() => onAdvanceStage(stage.id, 'completed')}
                  />
                  {shopStylists.length > 1 ? (
                    <Chip
                      label="Transfer"
                      icon="swap-horizontal-outline"
                      onPress={() => {
                        const other = shopStylists.find(b => b.id !== stage.assigned_stylist_id);
                        onAdvanceStage(stage.id, 'completed', other?.id ?? null);
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {/* Arrival Reminder */}
      {showArrivalNotice ? (
        <View
          style={[
            styles.arrivalNoticeBox,
            {
              backgroundColor: theme.colors.status.warning.bg,
              borderColor: theme.colors.status.warning.border,
              borderRadius: theme.radius.sm
            }
          ]}
        >
          <Ionicons
            name="information-circle-outline"
            size={16}
            color={theme.colors.status.warning.text}
          />
          <AppText variant="caption" color="warning" weight="600" style={styles.arrivalText}>
            Awaiting QR arrival scan at door
          </AppText>
        </View>
      ) : null}

      {/* Actions */}
      <View style={styles.bottomActions}>
        {isInChair ? (
          <View style={styles.inChairActions}>
            <Button
              label="Complete Service"
              variant="primary"
              icon="checkmark-circle"
              onPress={() => onCompleteService(entry)}
              style={styles.flexAction}
            />
            <Button
              label="Cancel"
              variant="outline"
              icon="close-circle-outline"
              onPress={() => onMarkCancelled(entry)}
            />
          </View>
        ) : isSkipped ? (
          <View style={styles.waitingActions}>
            {onRecallCustomer ? (
              <Button
                label="Recall"
                variant="outline"
                icon="refresh-outline"
                fullWidth
                onPress={() => onRecallCustomer(entry)}
              />
            ) : null}
            <View style={styles.secondaryActions}>
              <Chip
                label="Mark Absent"
                icon="alert-circle-outline"
                onPress={() => onMarkNoShow(entry)}
              />
              <Chip
                label="Cancel"
                icon="close-circle-outline"
                onPress={() => onMarkCancelled(entry)}
              />
            </View>
          </View>
        ) : (
          <View style={styles.waitingActions}>
            <Button
              label="Start Service"
              variant={isNextUp ? 'accent' : 'primary'}
              icon="play"
              fullWidth
              onPress={() => onStartService(entry)}
            />

            <View style={styles.secondaryActions}>
              {!isCalled && onCallCustomer ? (
                <Chip
                  label="Call"
                  icon="notifications-outline"
                  onPress={() => onCallCustomer(entry)}
                />
              ) : null}
              {onSkipCustomer ? (
                <Chip
                  label="Skip"
                  icon="play-skip-forward-outline"
                  onPress={() => onSkipCustomer(entry)}
                />
              ) : null}
              {!isCheckedIn && isOnlineCustomer ? (
                <Chip
                  label="Verify QR"
                  icon="qr-code-outline"
                  onPress={() => onOpenQRCheckIn(entry)}
                />
              ) : null}
              <Chip
                label="Mark Absent"
                icon="alert-circle-outline"
                onPress={() => onMarkNoShow(entry)}
              />
              <Chip
                label="Cancel"
                icon="close-circle-outline"
                onPress={() => onMarkCancelled(entry)}
              />
            </View>
          </View>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    borderLeftWidth: 4,
    marginBottom: 12,
    gap: 10
  },
  pillHeader: {
    alignSelf: 'flex-start'
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  ticketBadge: {
    minWidth: 52,
    height: 52,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  customerInfo: {
    flex: 1,
    gap: 2
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  customerName: {
    flexShrink: 1
  },
  barberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  arrivalNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  arrivalText: {
    flex: 1
  },
  bottomActions: {
    marginTop: 2
  },
  inChairActions: {
    flexDirection: 'row',
    gap: 10
  },
  flexAction: {
    flex: 1
  },
  waitingActions: {
    gap: 8
  },
  secondaryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  stagesBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 6
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  stageActions: {
    flexDirection: 'row',
    gap: 6
  }
});
