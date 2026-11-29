import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueueEntryWithDetails } from '@quickcut/shared';

interface QueueItemCardProps {
  entry: QueueEntryWithDetails;
  isNextUp: boolean;
  isInChair: boolean;
  queuePosition?: number;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onMarkCancelled: (entry: QueueEntryWithDetails) => void;
  onMarkNoShow: (entry: QueueEntryWithDetails) => void;
  onOpenQRCheckIn: (entry: QueueEntryWithDetails) => void;
}

function formatWaitedDuration(createdAt: string): string {
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return 'Just joined';
  const mins = Math.max(0, Math.floor((Date.now() - createdMs) / 60000));
  if (mins < 1) return 'Just joined';
  if (mins < 60) return `Waited ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `Waited ${hrs}h ${rem}m` : `Waited ${hrs}h`;
}

export function QueueItemCard({
  entry,
  isNextUp,
  isInChair,
  queuePosition,
  onStartService,
  onCompleteService,
  onMarkCancelled,
  onMarkNoShow,
  onOpenQRCheckIn
}: QueueItemCardProps) {
  const isCheckedIn = !!entry.checked_in_at;
  const isOnlineCustomer = !entry.is_walkin;
  const showArrivalNotice = isOnlineCustomer && !isCheckedIn && !isInChair;

  // Status color accent bar
  const accentColor = isInChair
    ? '#22C55E'
    : isNextUp
    ? '#FACC15'
    : entry.status === 'completed'
    ? '#6B7280'
    : '#C8A96E';

  return (
    <View
      style={[
        styles.card,
        { borderLeftColor: accentColor },
        isInChair && styles.cardInChair,
        isNextUp && styles.cardNextUp
      ]}
    >
      {/* Status Header Pill */}
      {isInChair ? (
        <View style={styles.statusPillChair}>
          <Ionicons name="cut-outline" size={12} color="#22C55E" />
          <Text style={styles.statusPillChairText}>IN CHAIR</Text>
        </View>
      ) : isNextUp ? (
        <View style={styles.statusPillNext}>
          <Ionicons name="flash-outline" size={12} color="#FACC15" />
          <Text style={styles.statusPillNextText}>NEXT UP</Text>
        </View>
      ) : null}

      {/* Top Row: Ticket Number + Guest Name + Badges */}
      <View style={styles.topRow}>
        <View style={[styles.ticketBadge, { borderColor: accentColor }]}>
          <Text style={[styles.ticketBadgeText, { color: accentColor }]}>
            #{entry.queue_number}
          </Text>
        </View>

        <View style={styles.customerInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.customerName} numberOfLines={1}>
              {entry.guest_name || 'App Customer'}
            </Text>
            {entry.is_walkin && (
              <View style={styles.walkinPill}>
                <Text style={styles.walkinPillText}>WALK-IN</Text>
              </View>
            )}
          </View>

          {/* Service details row */}
          <Text style={styles.serviceMeta} numberOfLines={1}>
            {entry.service?.name || 'Standard Service'} • ~{entry.service?.avg_minutes || 20}m • ₹{entry.service?.price || 0}
          </Text>
          <Text style={styles.waitPositionMeta} numberOfLines={1}>
            {isInChair
              ? 'Status: In Service'
              : `${queuePosition ? `Position #${queuePosition} • ` : ''}${formatWaitedDuration(entry.created_at)}`}
          </Text>
        </View>

        {/* QR Verified Badge or QR Action Button */}
        {isCheckedIn ? (
          <View style={styles.qrVerifiedBadge}>
            <Ionicons name="checkmark-circle" size={14} color="#22C55E" />
            <Text style={styles.qrVerifiedText}>Verified</Text>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.qrPendingBtn}
            onPress={() => onOpenQRCheckIn(entry)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="qr-code-outline" size={13} color="#C8A96E" />
            <Text style={styles.qrPendingText}>Check In</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Assigned Barber line if available */}
      {entry.barber?.name && (
        <View style={styles.barberRow}>
          <Ionicons name="person-circle-outline" size={14} color="#A0A0A0" />
          <Text style={styles.barberText}>Barber: {entry.barber.name}</Text>
        </View>
      )}

      {/* Arrival Verification Reminder */}
      {showArrivalNotice && (
        <View style={styles.arrivalNoticeBox}>
          <Ionicons name="information-circle-outline" size={16} color="#FACC15" />
          <Text style={styles.arrivalNoticeText}>
            Awaiting QR arrival scan at door
          </Text>
        </View>
      )}

      {/* Bottom Action Row */}
      <View style={styles.bottomActionRow}>
        {isInChair ? (
          /* In Chair State: Complete (green) + Cancel (outline) */
          <View style={styles.inChairActions}>
            <TouchableOpacity
              style={styles.completeBtn}
              onPress={() => onCompleteService(entry)}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark-circle" size={18} color="#0F0F0F" />
              <Text style={styles.completeBtnText}>Complete Service</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelOutlineBtn}
              onPress={() => onMarkCancelled(entry)}
              activeOpacity={0.7}
            >
              <Ionicons name="close-circle-outline" size={16} color="#A0A0A0" />
              <Text style={styles.cancelOutlineBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* Waiting State: Start Service (gold) + Secondary buttons */
          <View style={styles.waitingActions}>
            <TouchableOpacity
              style={[
                styles.startServiceBtn,
                isNextUp && styles.startServiceBtnNextUp
              ]}
              onPress={() => onStartService(entry)}
              activeOpacity={0.85}
            >
              <Ionicons name="play" size={16} color="#0F0F0F" />
              <Text style={styles.startServiceBtnText}>Start Service</Text>
            </TouchableOpacity>

            <View style={styles.secondaryActions}>
              {!isCheckedIn && isOnlineCustomer && (
                <TouchableOpacity
                  style={styles.actionPillBtn}
                  onPress={() => onOpenQRCheckIn(entry)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="qr-code-outline" size={13} color="#C8A96E" />
                  <Text style={styles.actionPillTextGold}>Verify QR</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.actionPillBtn}
                onPress={() => onMarkNoShow(entry)}
                activeOpacity={0.7}
              >
                <Ionicons name="alert-circle-outline" size={13} color="#EF4444" />
                <Text style={styles.actionPillTextRed}>No-Show</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionPillBtn}
                onPress={() => onMarkCancelled(entry)}
                activeOpacity={0.7}
              >
                <Ionicons name="close-circle-outline" size={13} color="#6B7280" />
                <Text style={styles.actionPillTextMuted}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#1A1A1A',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#242424',
    borderLeftWidth: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3
  },
  cardInChair: {
    backgroundColor: '#1E231C',
    borderColor: 'rgba(34, 197, 94, 0.25)'
  },
  cardNextUp: {
    backgroundColor: '#221E17',
    borderColor: 'rgba(250, 204, 21, 0.25)'
  },
  statusPillChair: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 10,
    gap: 4
  },
  statusPillChairText: {
    color: '#22C55E',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8
  },
  statusPillNext: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(250, 204, 21, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 10,
    gap: 4
  },
  statusPillNextText: {
    color: '#FACC15',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  ticketBadge: {
    backgroundColor: '#0F0F0F',
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    minWidth: 46,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ticketBadgeText: {
    fontSize: 16,
    fontWeight: '800'
  },
  customerInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  customerName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F5F5F5',
    flexShrink: 1
  },
  walkinPill: {
    backgroundColor: 'rgba(200, 169, 110, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.3)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  walkinPillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#C8A96E',
    letterSpacing: 0.5
  },
  serviceMeta: {
    fontSize: 13,
    color: '#A0A0A0',
    marginTop: 2
  },
  waitPositionMeta: {
    fontSize: 11,
    color: '#C8A96E',
    fontWeight: '600',
    marginTop: 2
  },
  qrVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 4
  },
  qrVerifiedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#22C55E'
  },
  qrPendingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(200, 169, 110, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    gap: 4
  },
  qrPendingText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#C8A96E'
  },
  barberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 6
  },
  barberText: {
    fontSize: 12,
    color: '#A0A0A0',
    fontWeight: '500'
  },
  arrivalNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(250, 204, 21, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.2)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 10,
    gap: 6
  },
  arrivalNoticeText: {
    fontSize: 12,
    color: '#FACC15',
    fontWeight: '500'
  },
  bottomActionRow: {
    marginTop: 14
  },
  inChairActions: {
    flexDirection: 'row',
    gap: 10
  },
  completeBtn: {
    flex: 3,
    backgroundColor: '#22C55E',
    borderRadius: 10,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#22C55E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2
  },
  completeBtnText: {
    color: '#0F0F0F',
    fontSize: 14,
    fontWeight: '700'
  },
  cancelOutlineBtn: {
    flex: 1,
    backgroundColor: '#0F0F0F',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#333333',
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4
  },
  cancelOutlineBtnText: {
    color: '#A0A0A0',
    fontSize: 13,
    fontWeight: '600'
  },
  waitingActions: {
    gap: 8
  },
  startServiceBtn: {
    backgroundColor: '#C8A96E',
    borderRadius: 10,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#C8A96E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2
  },
  startServiceBtnNextUp: {
    backgroundColor: '#FACC15'
  },
  startServiceBtnText: {
    color: '#0F0F0F',
    fontSize: 14,
    fontWeight: '700'
  },
  secondaryActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8
  },
  actionPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F0F0F',
    borderWidth: 1,
    borderColor: '#242424',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4
  },
  actionPillTextGold: {
    color: '#C8A96E',
    fontSize: 11,
    fontWeight: '600'
  },
  actionPillTextRed: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '600'
  },
  actionPillTextMuted: {
    color: '#6B7280',
    fontSize: 11,
    fontWeight: '600'
  }
});
