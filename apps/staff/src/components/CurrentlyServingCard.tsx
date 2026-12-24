import { useResponsiveLayout } from '@quickcut/ui';
import React, { useEffect, useState } from 'react';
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
  Chip,
  ModalSheet,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { formatElapsedMmSs } from '../utils/staffFormat';
import { staffT } from '../utils/staffI18n';

interface CurrentlyServingCardProps {
  entry: QueueEntryWithDetails;
  shopStylists: Barber[];
  language: Language;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onAdvanceStage?: (
    entryServiceId: string,
    status: 'in_progress' | 'completed',
    nextStylistId?: string | null
  ) => void;
  onReassignStylist?: (entry: QueueEntryWithDetails, barberId: string | null) => void;
  onReportIssue?: (entry: QueueEntryWithDetails, reason: string) => void;
  onMarkCancelled: (entry: QueueEntryWithDetails) => void;
}

export function CurrentlyServingCard({
  entry,
  shopStylists,
  language,
  onCompleteService,
  onAdvanceStage,
  onReassignStylist,
  onReportIssue,
  onMarkCancelled
}: CurrentlyServingCardProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [menuVisible, setMenuVisible] = useState(false);
  const [detailsMode, setDetailsMode] = useState<'menu' | 'customer' | 'services' | 'transfer'>(
    'menu'
  );

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const customerName = getQueueEntryCustomerDisplayName(entry, 'Walk-in Guest');
  const startIso = entry.service_started_at || entry.called_at || entry.created_at;
  const elapsedLabel = formatElapsedMmSs(startIso, nowMs);

  const totalMinutes = entry.total_duration_minutes ?? entry.service?.avg_minutes ?? 20;
  const startMs = new Date(startIso).getTime();
  const elapsedMins = Number.isNaN(startMs)
    ? 0
    : Math.max(0, Math.floor((nowMs - startMs) / 60000));
  const remainingMins = Math.max(0, totalMinutes - elapsedMins);

  const servicesList = entry.services_list ?? [];
  const hasMultipleServices = servicesList.length > 1;
  const completedStagesCount = servicesList.filter(s => s.service_status === 'completed').length;
  const activeStage =
    servicesList.find(s => s.service_status === 'in_progress') ||
    servicesList.find(s => s.service_status === 'ready' || s.service_status === 'pending') ||
    null;
  const currentServiceIndex = activeStage
    ? servicesList.findIndex(s => s.id === activeStage.id) + 1
    : completedStagesCount;
  const hasPendingStages =
    hasMultipleServices && servicesList.some(s => s.service_status !== 'completed');

  const serviceSummary = hasMultipleServices
    ? servicesList.map(s => s.service_name_snapshot).join(' + ')
    : entry.service?.name || 'Standard Service';

  const servicePaise = entry.final_price_paise ?? null;
  const feePaise = entry.is_walkin ? (entry.fee_paise ?? 0) : 0;
  const totalCollectPaise = servicePaise != null ? servicePaise + feePaise : null;
  const paymentLabel =
    entry.payment_status === 'paid'
      ? 'Paid'
      : totalCollectPaise != null
        ? `Collect ${formatCurrencyINR(totalCollectPaise)}`
        : 'Unpaid';

  const handlePrimaryComplete = () => {
    if (hasPendingStages && activeStage && onAdvanceStage) {
      trimlyAlert(
        'Additional Services Pending',
        `${servicesList.length - completedStagesCount} of ${servicesList.length} services are not marked done yet. Complete "${activeStage.service_name_snapshot}" first or finish the entire booking?`,
        [
          { text: 'Cancel', style: 'cancel' },
          ...(activeStage.service_status === 'in_progress'
            ? [
                {
                  text: `Done: ${activeStage.service_name_snapshot}`,
                  onPress: () => onAdvanceStage(activeStage.id, 'completed')
                }
              ]
            : activeStage.service_status === 'ready' || activeStage.service_status === 'pending'
              ? [
                  {
                    text: `Start: ${activeStage.service_name_snapshot}`,
                    onPress: () => onAdvanceStage(activeStage.id, 'in_progress')
                  }
                ]
              : []),
          {
            text: 'Complete Entire Booking',
            onPress: () => onCompleteService(entry)
          }
        ]
      );
      return;
    }
    onCompleteService(entry);
  };

  const openMenu = () => {
    setDetailsMode('menu');
    setMenuVisible(true);
  };

  return (
    <>
      <Card
        highlighted
        style={[
          styles.card,
          {
            borderColor: theme.colors.status.info.border,
            borderLeftColor: theme.colors.status.info.solid
          }
        ]}
      >
        {/* Header Row */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={[styles.liveDot, { backgroundColor: theme.colors.status.info.solid }]} />
            <AppText variant="micro" color="info" weight="800">
              {staffT('currently_serving', language)}
            </AppText>
          </View>
          <StatusPill
            label={paymentLabel}
            tone={entry.payment_status === 'paid' ? 'success' : 'warning'}
          />
        </View>

        {/* Ticket & Elapsed */}
        <View
          style={[
            styles.ticketRow,
            layout.stack && { alignItems: 'flex-start', flexDirection: 'column' }
          ]}
        >
          <AppText variant="heading" weight="800">
            #{entry.queue_number}
          </AppText>
          <AppText variant="caption" color="info" weight="700">
            {elapsedLabel} elapsed
          </AppText>
        </View>

        {/* Details */}
        <View style={styles.detailsCol}>
          <AppText variant="body" weight="700">
            Customer: {customerName}
          </AppText>
          <AppText variant="caption" color="secondary">
            Service: {serviceSummary}
          </AppText>
          <AppText variant="caption" color="secondary">
            Duration: {totalMinutes} min · ~{remainingMins} min left
          </AppText>
        </View>

        {/* Multi-service progress */}
        {hasMultipleServices ? (
          <View
            style={[
              styles.stageBox,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                borderRadius: theme.radius.sm
              }
            ]}
          >
            <AppText variant="micro" weight="800" color="secondary">
              Service {Math.max(1, currentServiceIndex)} of {servicesList.length}
              {activeStage ? ` · ${activeStage.service_name_snapshot}` : ''}
            </AppText>
            {activeStage && onAdvanceStage ? (
              <View style={styles.stageChips}>
                {activeStage.service_status === 'ready' ||
                activeStage.service_status === 'pending' ? (
                  <Chip
                    label={`Start ${activeStage.service_name_snapshot}`}
                    icon="play-outline"
                    onPress={() => onAdvanceStage(activeStage.id, 'in_progress')}
                  />
                ) : activeStage.service_status === 'in_progress' ? (
                  <Chip
                    label={`Done: ${activeStage.service_name_snapshot}`}
                    icon="checkmark-outline"
                    onPress={() => onAdvanceStage(activeStage.id, 'completed')}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Actions */}
        <View style={styles.actionRow}>
          <Button
            label={staffT('complete_service', language)}
            variant="primary"
            icon="checkmark-circle-outline"
            onPress={handlePrimaryComplete}
            style={styles.completeBtn}
          />
          <Pressable
            onPress={openMenu}
            accessibilityRole="button"
            accessibilityLabel="More actions for current service"
            style={[
              styles.moreBtn,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceMuted,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <Ionicons name="ellipsis-vertical" size={20} color={theme.colors.text} />
          </Pressable>
        </View>
      </Card>

      <ModalSheet
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        title={
          detailsMode === 'customer'
            ? 'Customer Details'
            : detailsMode === 'services'
              ? 'Selected Services'
              : detailsMode === 'transfer'
                ? 'Transfer Service'
                : `Ticket #${entry.queue_number}`
        }
        subtitle={customerName}
      >
        {detailsMode === 'menu' ? (
          <View style={styles.menuList}>
            <Pressable
              style={[styles.menuItem, { borderColor: theme.colors.border }]}
              onPress={() => setDetailsMode('customer')}
            >
              <Ionicons name="person-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.menuItemText}>
                View customer details
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.menuItem, { borderColor: theme.colors.border }]}
              onPress={() => setDetailsMode('services')}
            >
              <Ionicons name="cut-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.menuItemText}>
                View selected services
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            {shopStylists.length > 1 && (onReassignStylist || onAdvanceStage) ? (
              <Pressable
                style={[styles.menuItem, { borderColor: theme.colors.border }]}
                onPress={() => setDetailsMode('transfer')}
              >
                <Ionicons name="swap-horizontal-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.menuItemText}>
                  Transfer service
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

            {onReportIssue ? (
              <Pressable
                style={[styles.menuItem, { borderColor: theme.colors.border }]}
                onPress={() => {
                  setMenuVisible(false);
                  onReportIssue(entry, 'Staff flagged service issue');
                }}
              >
                <Ionicons name="flag-outline" size={20} color={theme.colors.status.warning.solid} />
                <AppText variant="body" weight="600" style={styles.menuItemText}>
                  Report issue
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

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
                Cancel service
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        ) : detailsMode === 'customer' ? (
          <View style={styles.detailBlock}>
            <AppText variant="body" weight="700">
              {customerName}
            </AppText>
            {entry.customer?.customer_code ? (
              <AppText variant="caption" color="secondary">
                Customer ID: {entry.customer.customer_code}
              </AppText>
            ) : null}
            <AppText variant="caption" color="secondary">
              Type: {entry.is_walkin ? 'Walk-in' : 'Online Booking'}
            </AppText>
            <AppText variant="caption" color="secondary">
              Payment: {paymentLabel}
            </AppText>
            <Button label="Back" variant="outline" onPress={() => setDetailsMode('menu')} />
          </View>
        ) : detailsMode === 'services' ? (
          <View style={styles.detailBlock}>
            {servicesList.length > 0 ? (
              servicesList.map(svc => (
                <View
                  key={svc.id}
                  style={[styles.serviceRow, { borderColor: theme.colors.border }]}
                >
                  <AppText variant="body" weight="600" style={styles.menuItemText}>
                    {svc.sequence_number}. {svc.service_name_snapshot}
                  </AppText>
                  <StatusPill
                    label={svc.service_status.replace('_', ' ')}
                    tone={svc.service_status === 'completed' ? 'success' : 'info'}
                  />
                </View>
              ))
            ) : (
              <AppText variant="body" weight="600">
                {serviceSummary} · {totalMinutes} min
              </AppText>
            )}
            <Button label="Back" variant="outline" onPress={() => setDetailsMode('menu')} />
          </View>
        ) : (
          <View style={styles.detailBlock}>
            {shopStylists
              .filter(b => b.id !== entry.barber_id)
              .map(stylist => (
                <Pressable
                  key={stylist.id}
                  style={[styles.menuItem, { borderColor: theme.colors.border }]}
                  onPress={() => {
                    setMenuVisible(false);
                    if (hasMultipleServices && activeStage && onAdvanceStage) {
                      onAdvanceStage(activeStage.id, 'completed', stylist.id);
                    } else if (onReassignStylist) {
                      onReassignStylist(entry, stylist.id);
                    }
                  }}
                >
                  <Ionicons name="person-circle-outline" size={20} color={theme.colors.text} />
                  <AppText variant="body" weight="600" style={styles.menuItemText}>
                    {stylist.display_name || stylist.name}
                  </AppText>
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
                </Pressable>
              ))}
            <Button label="Back" variant="outline" onPress={() => setDetailsMode('menu')} />
          </View>
        )}
      </ModalSheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderLeftWidth: 4,
    gap: 8,
    padding: 14
  },
  headerRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  headerLeft: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  ticketRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8
  },
  detailsCol: {
    gap: 2
  },
  stageBox: {
    borderWidth: 1,
    padding: 10,
    gap: 6
  },
  stageChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4
  },
  completeBtn: {
    flex: 1,
    minHeight: 48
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
    gap: 10
  },
  serviceRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 8
  }
});
