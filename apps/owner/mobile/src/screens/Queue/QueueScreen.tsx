import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Appointment,
  formatShopLocalDate,
  getQueueEntryCustomerDisplayName,
  QueueEntryWithDetails
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FilterChips,
  LoadingState,
  ModalSheet,
  Screen,
  StatusPill,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { queuePrice } from '../../../../src/utils/report';

type QueueSegment = 'waiting' | 'in_service' | 'appointments' | 'completed';

export interface QueueScreenProps {
  activeQueueEntries: QueueEntryWithDetails[];
  completedEntries30d?: QueueEntryWithDetails[];
  appointments?: Appointment[];
  overdueAppointments?: Appointment[];
  shopTimezone?: string;
  processingAppointmentId?: string | null;
  loadingData: boolean;
  refreshing: boolean;
  isLive: boolean;
  dataError: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  onVerifyCheckIn: (entry: QueueEntryWithDetails) => void;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onCancelTicket: (entry: QueueEntryWithDetails) => void;
  onUpdateAppointmentStatus?: (
    appointmentId: string,
    nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show'
  ) => void;
  onOpenAddWalkin: () => void;
}

function formatWaitMinutes(createdAt: string): string {
  const ms = Date.now() - new Date(createdAt).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m wait`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function QueueScreen({
  activeQueueEntries,
  completedEntries30d = [],
  appointments = [],
  overdueAppointments = [],
  shopTimezone = 'Asia/Kolkata',
  processingAppointmentId = null,
  loadingData,
  refreshing,
  isLive,
  dataError,
  onRetry,
  onRefresh,
  onVerifyCheckIn,
  onStartService,
  onCompleteService,
  onCancelTicket,
  onUpdateAppointmentStatus,
  onOpenAddWalkin
}: QueueScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [segment, setSegment] = useState<QueueSegment>('waiting');
  const [menuEntry, setMenuEntry] = useState<QueueEntryWithDetails | null>(null);

  const todayStr = useMemo(() => formatShopLocalDate(Date.now(), shopTimezone), [shopTimezone]);

  const waitingEntries = useMemo(
    () =>
      activeQueueEntries.filter(
        e => e.status === 'waiting' || e.status === 'called' || e.status === 'skipped'
      ),
    [activeQueueEntries]
  );

  const inServiceEntries = useMemo(
    () => activeQueueEntries.filter(e => e.status === 'in_service'),
    [activeQueueEntries]
  );

  const completedToday = useMemo(
    () =>
      completedEntries30d.filter(
        e => formatShopLocalDate(e.completed_at || e.created_at, shopTimezone) === todayStr
      ),
    [completedEntries30d, shopTimezone, todayStr]
  );

  const renderQueueCard = (entry: QueueEntryWithDetails, isCompleted = false) => {
    const isCheckedIn = !!entry.checked_in_at;
    const isOnline = !entry.is_walkin;
    const isInService = entry.status === 'in_service';
    const customerName = getQueueEntryCustomerDisplayName(entry, 'App Customer');
    const serviceSummary =
      entry.services_list && entry.services_list.length > 1
        ? entry.services_list.map(s => s.service_name_snapshot).join(' + ')
        : entry.service?.name || 'Standard Service';

    let primaryLabel = 'Start';
    let primaryVariant: 'primary' | 'accent' | 'outline' = 'primary';
    let primaryPress = () => onStartService(entry);

    if (isInService) {
      primaryLabel = 'Complete';
      primaryVariant = 'accent';
      primaryPress = () => onCompleteService(entry);
    } else if (isOnline && !isCheckedIn) {
      primaryLabel = 'Verify QR';
      primaryVariant = 'primary';
      primaryPress = () => onVerifyCheckIn(entry);
    }

    return (
      <Card key={entry.id} padding={12} style={styles.queueCard}>
        <View style={styles.cardTop}>
          <View style={styles.ticketNameRow}>
            <AppText variant="body" weight="800" color={isInService ? 'accent' : 'primary'}>
              #{entry.queue_number}
            </AppText>
            <AppText variant="body" weight="700" numberOfLines={1} style={styles.flexText}>
              {customerName}
            </AppText>
          </View>
          <AppText variant="caption" color="secondary">
            {isCompleted ? queuePrice(entry) : formatWaitMinutes(entry.created_at)}
          </AppText>
        </View>

        <AppText variant="caption" color="secondary" numberOfLines={1}>
          {serviceSummary}
          {entry.barber?.name ? ` · ${entry.barber.name}` : ''}
          {!isCompleted ? ` · ${queuePrice(entry)}` : ''}
        </AppText>

        <View style={styles.cardBottom}>
          <View style={styles.pillRow}>
            <StatusPill
              label={entry.is_walkin ? 'Walk-in' : 'Online'}
              tone={entry.is_walkin ? 'info' : 'neutral'}
            />
            <StatusPill
              label={
                isCompleted
                  ? 'Completed'
                  : isInService
                    ? 'In Service'
                    : isCheckedIn
                      ? 'Verified'
                      : 'Awaiting QR'
              }
              tone={isCompleted || isInService || isCheckedIn ? 'success' : 'warning'}
            />
          </View>

          {!isCompleted ? (
            <View style={styles.actionsRow}>
              <Button
                label={primaryLabel}
                variant={primaryVariant}
                size="sm"
                onPress={primaryPress}
              />
              <Pressable
                onPress={() => setMenuEntry(entry)}
                accessibilityLabel={`More actions for #${entry.queue_number}`}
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
          ) : null}
        </View>
      </Card>
    );
  };

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={tabBarHeight + 28}
      edges={['left', 'right']}
    >
      {dataError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={dataError} onRetry={onRetry} />
        </View>
      ) : null}

      <View style={[styles.headerRow, styles.sectionGap]}>
        <View style={styles.headerLeft}>
          <AppText variant="heading" weight="800">
            Queue
          </AppText>
          <StatusPill
            label={isLive ? 'Live' : 'Connecting'}
            tone={isLive ? 'success' : 'neutral'}
          />
        </View>
        <Button
          label="Add Walk-in"
          variant="primary"
          size="sm"
          icon="person-add-outline"
          onPress={onOpenAddWalkin}
        />
      </View>

      <View style={styles.sectionGap}>
        <FilterChips
          scrollable
          options={[
            { key: 'waiting', label: `Waiting (${waitingEntries.length})` },
            { key: 'in_service', label: `In Service (${inServiceEntries.length})` },
            {
              key: 'appointments',
              label: `Appointments (${appointments.length + overdueAppointments.length})`
            },
            { key: 'completed', label: `Completed (${completedToday.length})` }
          ]}
          value={segment}
          onChange={v => setSegment(v as QueueSegment)}
        />
      </View>

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Loading live queue..." size="small" />
        </View>
      ) : null}

      {segment === 'waiting' ? (
        waitingEntries.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="No customers waiting"
            subtitle="Add a walk-in or wait for online bookings."
            actionLabel="Add Walk-in"
            onAction={onOpenAddWalkin}
          />
        ) : (
          <View style={styles.cardsGap}>{waitingEntries.map(e => renderQueueCard(e))}</View>
        )
      ) : null}

      {segment === 'in_service' ? (
        inServiceEntries.length === 0 ? (
          <EmptyState
            icon="cut-outline"
            title="No active services"
            subtitle="Start a waiting customer when a chair is ready."
          />
        ) : (
          <View style={styles.cardsGap}>{inServiceEntries.map(e => renderQueueCard(e))}</View>
        )
      ) : null}

      {segment === 'appointments' ? (
        appointments.length === 0 && overdueAppointments.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="No appointments today"
            subtitle="Upcoming and overdue appointments will appear here."
          />
        ) : (
          <View style={styles.cardsGap}>
            {appointments.map(appt => {
              const busy = processingAppointmentId === appt.id;
              return (
                <Card key={appt.id} style={styles.queueCard}>
                  <View style={styles.cardTop}>
                    <View style={styles.flexText}>
                      <AppText variant="body" weight="700">
                        {new Date(appt.appointment_start).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          timeZone: shopTimezone
                        })}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {appt.total_duration_minutes}m · ₹
                        {Math.round((appt.total_service_amount_paise ?? 0) / 100)}
                      </AppText>
                    </View>
                    <StatusPill
                      label={appt.appointment_status.replaceAll('_', ' ').toUpperCase()}
                      tone={appt.appointment_status === 'confirmed' ? 'success' : 'warning'}
                    />
                  </View>
                  {onUpdateAppointmentStatus ? (
                    <View style={styles.actionsRow}>
                      {appt.appointment_status === 'confirmed' ? (
                        <Button
                          label="Check In"
                          variant="primary"
                          size="sm"
                          disabled={busy}
                          loading={busy}
                          onPress={() => onUpdateAppointmentStatus(appt.id, 'checked_in')}
                          style={styles.flexBtn}
                        />
                      ) : null}
                      {appt.appointment_status === 'checked_in' ||
                      appt.appointment_status === 'in_service' ? (
                        <Button
                          label="Complete"
                          variant="accent"
                          size="sm"
                          disabled={busy}
                          loading={busy}
                          onPress={() => onUpdateAppointmentStatus(appt.id, 'completed')}
                          style={styles.flexBtn}
                        />
                      ) : null}
                      <Button
                        label="Cancel"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onPress={() => onUpdateAppointmentStatus(appt.id, 'cancelled')}
                      />
                    </View>
                  ) : null}
                </Card>
              );
            })}

            {overdueAppointments.length > 0 ? (
              <View style={styles.sectionGap}>
                <AppText variant="subheading" weight="800" style={styles.apptHeader}>
                  Overdue Appointments ({overdueAppointments.length})
                </AppText>
                <View style={styles.cardsGap}>
                  {overdueAppointments.map(appt => {
                    const busy = processingAppointmentId === appt.id;
                    return (
                      <Card key={appt.id} style={styles.queueCard}>
                        <View style={styles.cardTop}>
                          <View style={styles.flexText}>
                            <AppText variant="body" weight="700">
                              {new Date(appt.appointment_start).toLocaleString('en-IN', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                                timeZone: shopTimezone
                              })}
                            </AppText>
                            <AppText variant="caption" color="secondary">
                              {appt.total_duration_minutes}m · ₹
                              {Math.round((appt.total_service_amount_paise ?? 0) / 100)}
                            </AppText>
                          </View>
                          <StatusPill label="OVERDUE" tone="danger" />
                        </View>
                        {onUpdateAppointmentStatus ? (
                          <View style={styles.actionsRow}>
                            <Button
                              label="No Show"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              loading={busy}
                              onPress={() => onUpdateAppointmentStatus(appt.id, 'no_show')}
                              style={styles.flexBtn}
                            />
                            <Button
                              label="Cancel"
                              variant="danger"
                              size="sm"
                              disabled={busy}
                              onPress={() => onUpdateAppointmentStatus(appt.id, 'cancelled')}
                            />
                          </View>
                        ) : null}
                      </Card>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        )
      ) : null}

      {segment === 'completed' ? (
        completedToday.length === 0 ? (
          <EmptyState
            icon="checkmark-done-outline"
            title="No completed services today"
            subtitle="Completed tickets from today will appear here."
          />
        ) : (
          <View style={styles.cardsGap}>{completedToday.map(e => renderQueueCard(e, true))}</View>
        )
      ) : null}

      {/* Secondary Actions Sheet */}
      <ModalSheet
        visible={!!menuEntry}
        onClose={() => setMenuEntry(null)}
        title={menuEntry ? `Ticket #${menuEntry.queue_number}` : ''}
        subtitle={menuEntry ? getQueueEntryCustomerDisplayName(menuEntry, 'Customer') : undefined}
      >
        {menuEntry ? (
          <View style={styles.menuList}>
            <View style={styles.detailRow}>
              <AppText variant="caption" color="secondary">
                Service
              </AppText>
              <AppText variant="body" weight="700">
                {menuEntry.service?.name || 'Standard Service'} · {queuePrice(menuEntry)}
              </AppText>
            </View>
            <View style={styles.detailRow}>
              <AppText variant="caption" color="secondary">
                Payment status
              </AppText>
              <AppText variant="body" weight="600">
                {menuEntry.payment_status ?? 'unpaid'}
              </AppText>
            </View>
            <Button
              label="Cancel Ticket"
              variant="danger"
              icon="close-circle-outline"
              fullWidth
              onPress={() => {
                const target = menuEntry;
                setMenuEntry(null);
                onCancelTicket(target);
              }}
            />
          </View>
        ) : null}
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 12
  },
  headerRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  cardsGap: {
    gap: 8
  },
  queueCard: {
    gap: 6
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  ticketNameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  flexText: {
    flex: 1
  },
  cardBottom: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1
  },
  actionsRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 6 },
  flexBtn: { flexBasis: 140, flexGrow: 1, flexShrink: 1 },
  moreBtn: {
    width: 48,
    height: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  apptHeader: {
    marginBottom: 8
  },
  menuList: {
    gap: 12
  },
  detailRow: {
    gap: 2
  }
});
