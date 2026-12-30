import { useResponsiveLayout } from '@quickcut/ui';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  formatCurrencyINR,
  getQueueEntryCustomerDisplayName,
  type Language,
  QueueEntryWithDetails
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ChangeHighlight,
  ModalSheet,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { formatWaitedDuration } from '../utils/staffFormat';
import { staffT } from '../utils/staffI18n';
import { BookingPaymentBadge } from './BookingPaymentBadge';

interface QueueItemCardProps {
  entry: QueueEntryWithDetails;
  isNextUp: boolean;
  isInChair: boolean;
  hasActiveInChair?: boolean;
  queuePosition?: number;
  language?: Language;
  onCallCustomer?: (entry: QueueEntryWithDetails) => void;
  onSkipCustomer?: (entry: QueueEntryWithDetails) => void;
  onRecallCustomer?: (entry: QueueEntryWithDetails) => void;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onReassignStylist?: (entry: QueueEntryWithDetails, barberId: string | null) => void;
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
  hasActiveInChair = false,
  language = 'en',
  onCallCustomer,
  onSkipCustomer,
  onRecallCustomer,
  onStartService,
  onReassignStylist,
  onMarkCancelled,
  onMarkNoShow,
  onOpenQRCheckIn,
  shopStylists = []
}: QueueItemCardProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const [menuVisible, setMenuVisible] = useState(false);
  const [sheetView, setSheetView] = useState<'menu' | 'details' | 'reassign'>('menu');

  const isCheckedIn = !!entry.checked_in_at;
  const isOnlineCustomer = !entry.is_walkin;
  const isCalled = entry.status === 'called';
  const isSkipped = entry.status === 'skipped';
  const customerName = getQueueEntryCustomerDisplayName(entry, 'App Customer');

  const serviceSummary =
    entry.services_list && entry.services_list.length > 1
      ? entry.services_list.map(s => s.service_name_snapshot).join(' + ')
      : entry.service?.name || 'Standard Service';

  const durationMins = entry.total_duration_minutes ?? entry.service?.avg_minutes ?? 20;
  const servicePaise = entry.final_price_paise ?? null;
  const feePaise = entry.fee_paise ?? 0;
  const priceLabel = servicePaise != null ? formatCurrencyINR(servicePaise) : 'Price TBD';
  const waitLabel = formatWaitedDuration(entry.created_at).replace(/^Waited\s+/i, '');

  const channelLabel = entry.is_walkin ? 'Walk-in' : 'Online';
  const checkInLabel = isCheckedIn ? 'Verified' : isOnlineCustomer ? 'Awaiting QR' : 'Checked in';

  const borderColor = isNextUp ? theme.colors.accent : theme.colors.border;

  // Determine single most relevant primary action
  let primaryLabel = staffT('start', language, 'Start');
  let primaryVariant: 'primary' | 'accent' | 'outline' = isNextUp ? 'accent' : 'primary';
  let primaryPress = () => onStartService(entry);

  if (isSkipped && onRecallCustomer) {
    primaryLabel = 'Recall';
    primaryVariant = 'outline';
    primaryPress = () => onRecallCustomer(entry);
  } else if (isOnlineCustomer && !isCheckedIn) {
    primaryLabel = staffT('verify_qr', language, 'Verify QR');
    primaryVariant = 'primary';
    primaryPress = () => onOpenQRCheckIn(entry);
  } else if (hasActiveInChair && !isCalled && onCallCustomer) {
    primaryLabel = staffT('call_next', language, 'Call Next');
    primaryVariant = 'outline';
    primaryPress = () => onCallCustomer(entry);
  }

  const openMenu = () => {
    setSheetView('menu');
    setMenuVisible(true);
  };

  return (
    <>
      <ChangeHighlight changeKey={`${entry.status}-${isCheckedIn}`}>
        <Card
          highlighted={isNextUp}
          padding={12}
          style={[
            styles.card,
            {
              borderColor,
              borderLeftColor: isNextUp ? theme.colors.accent : theme.colors.ink
            }
          ]}
        >
          {/* Top Line: #Ticket   Name   Wait Duration */}
          <View style={[styles.topRow, layout.stack && styles.stacked]}>
            <View style={[styles.ticketNameWrap, layout.stack && { flex: 0 }]}>
              <AppText
                variant="body"
                weight="800"
                color={isNextUp ? 'accent' : 'primary'}
                style={styles.ticketNum}
              >
                #{entry.queue_number}
              </AppText>
              <AppText variant="body" weight="700" style={styles.customerName}>
                {customerName}
              </AppText>
            </View>
            <AppText variant="caption" color="secondary" weight="600">
              {waitLabel}
            </AppText>
          </View>

          {/* Service + Price + Meta */}
          <AppText variant="caption" color="secondary">
            {serviceSummary} · {priceLabel} · ~{durationMins}m
          </AppText>

          {/* Server-verified Booking Payment Badge (Read-only for staff) */}
          {servicePaise != null && servicePaise > 0 ? (
            <BookingPaymentBadge
              paymentMode={
                (entry as { booking_payment_mode?: 'pay_at_salon' | 'pay_full_online' | null })
                  .booking_payment_mode ?? 'pay_at_salon'
              }
              paymentStatus={
                (
                  entry as {
                    booking_payment_status?:
                      | 'pending_verification'
                      | 'convenience_fee_paid'
                      | 'fully_paid_online'
                      | 'not_required'
                      | 'collected_at_salon'
                      | 'partially_refunded'
                      | 'refunded'
                      | 'disputed'
                      | 'failed'
                      | null;
                  }
                ).booking_payment_status ??
                (!entry.is_walkin && feePaise > 0 ? 'convenience_fee_paid' : 'not_required')
              }
              serviceAmountPaise={servicePaise}
              salonCollectedPaise={
                (entry as { salon_collected_paise?: number | null }).salon_collected_paise ?? 0
              }
              convenienceFeePaidPaise={feePaise}
            />
          ) : null}

          {/* Bottom Row: Compact status tags + Primary Action + Three-dot Menu */}
          <View style={[styles.bottomRow, layout.stack && styles.stacked]}>
            <View style={[styles.metaWrap, layout.stack && { flex: 0 }]}>
              <StatusPill label={channelLabel} tone={entry.is_walkin ? 'info' : 'neutral'} />
              <StatusPill
                label={isCalled ? 'Called' : checkInLabel}
                tone={isCalled || isCheckedIn ? 'success' : 'warning'}
              />
            </View>

            <View style={styles.actionsWrap}>
              <Button
                label={primaryLabel}
                variant={primaryVariant}
                size="sm"
                onPress={primaryPress}
                style={[styles.primaryBtn, layout.stack && { flex: 1 }]}
              />
              <Pressable
                onPress={openMenu}
                accessibilityRole="button"
                accessibilityLabel={`More actions for ticket #${entry.queue_number}`}
                style={[
                  styles.moreBtn,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.sm
                  }
                ]}
              >
                <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.text} />
              </Pressable>
            </View>
          </View>
        </Card>
      </ChangeHighlight>

      <ModalSheet
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        title={
          sheetView === 'details'
            ? `Ticket #${entry.queue_number} Details`
            : sheetView === 'reassign'
              ? 'Reassign Stylist'
              : `Ticket #${entry.queue_number}`
        }
        subtitle={customerName}
      >
        {sheetView === 'menu' ? (
          <View style={styles.menuList}>
            {!isSkipped && !isCalled && onCallCustomer ? (
              <Pressable
                style={[styles.menuItem, { borderColor: theme.colors.border }]}
                onPress={() => {
                  setMenuVisible(false);
                  onCallCustomer(entry);
                }}
              >
                <Ionicons name="notifications-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.menuItemText}>
                  Call customer
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

            {!isSkipped && onSkipCustomer ? (
              <Pressable
                style={[styles.menuItem, { borderColor: theme.colors.border }]}
                onPress={() => {
                  setMenuVisible(false);
                  trimlyAlert(
                    'Skip Customer?',
                    `Move #${entry.queue_number} (${customerName}) to skipped list?`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Skip', onPress: () => onSkipCustomer(entry) }
                    ]
                  );
                }}
              >
                <Ionicons name="play-skip-forward-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.menuItemText}>
                  Skip customer
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

            {shopStylists.length > 1 && onReassignStylist ? (
              <Pressable
                style={[styles.menuItem, { borderColor: theme.colors.border }]}
                onPress={() => setSheetView('reassign')}
              >
                <Ionicons name="swap-horizontal-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.menuItemText}>
                  Reassign stylist
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

            <Pressable
              style={[styles.menuItem, { borderColor: theme.colors.border }]}
              onPress={() => setSheetView('details')}
            >
              <Ionicons name="information-circle-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.menuItemText}>
                View booking details
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.menuItem, { borderColor: theme.colors.border }]}
              onPress={() => {
                setMenuVisible(false);
                onMarkNoShow(entry);
              }}
            >
              <Ionicons
                name="alert-circle-outline"
                size={20}
                color={theme.colors.status.warning.solid}
              />
              <AppText variant="body" weight="600" style={styles.menuItemText}>
                Mark absent
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.menuItem, { borderColor: theme.colors.border }]}
              onPress={() => {
                setMenuVisible(false);
                onMarkCancelled(entry);
              }}
            >
              <Ionicons
                name="close-circle-outline"
                size={20}
                color={theme.colors.status.danger.solid}
              />
              <AppText variant="body" weight="600" color="danger" style={styles.menuItemText}>
                Cancel booking
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        ) : sheetView === 'details' ? (
          <View style={styles.detailBlock}>
            <AppText variant="body" weight="700">
              {serviceSummary}
            </AppText>
            <AppText variant="caption" color="secondary">
              Duration: ~{durationMins} min · Service: {priceLabel}
            </AppText>
            <AppText variant="caption" color="secondary">
              Convenience fee: {feePaise === 0 ? 'FREE' : formatCurrencyINR(feePaise)} · Status:{' '}
              {entry.payment_status ?? 'unpaid'}
            </AppText>
            <AppText variant="caption" color="secondary">
              Channel: {channelLabel} · Check-in: {checkInLabel}
            </AppText>
            {entry.barber?.name ? (
              <AppText variant="caption" color="secondary">
                Assigned stylist: {entry.barber.name}
              </AppText>
            ) : null}
            <Button label="Back" variant="outline" onPress={() => setSheetView('menu')} />
          </View>
        ) : (
          <View style={styles.detailBlock}>
            {shopStylists.map(stylist => (
              <Pressable
                key={stylist.id}
                style={[styles.menuItem, { borderColor: theme.colors.border }]}
                onPress={() => {
                  setMenuVisible(false);
                  onReassignStylist?.(entry, stylist.id);
                }}
              >
                <Ionicons name="person-circle-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.menuItemText}>
                  {stylist.display_name || stylist.name}
                </AppText>
                {entry.barber_id === stylist.id ? (
                  <StatusPill label="Current" tone="info" />
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
                )}
              </Pressable>
            ))}
            <Button label="Back" variant="outline" onPress={() => setSheetView('menu')} />
          </View>
        )}
      </ModalSheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderLeftWidth: 3,
    marginBottom: 8,
    gap: 6
  },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  ticketNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  ticketNum: {
    minWidth: 46
  },
  customerName: {
    flex: 1
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2
  },
  metaWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flex: 1
  },
  actionsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  primaryBtn: {
    minHeight: 48,
    paddingHorizontal: 14
  },
  moreBtn: {
    width: 48,
    height: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  menuList: {
    gap: 8
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 50
  },
  menuItemText: {
    flex: 1
  },
  detailBlock: {
    gap: 8
  }
});
