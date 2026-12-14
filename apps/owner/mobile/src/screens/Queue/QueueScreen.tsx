import { queuePrice } from '../../../../src/utils/report';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  type Appointment,
  getQueueEntryCustomerDisplayName,
  getQueueEntryCustomerPhone,
  QueueEntryWithDetails
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';

export interface QueueScreenProps {
  activeQueueEntries: QueueEntryWithDetails[];
  appointments?: Appointment[];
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
    nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled'
  ) => void;
  onOpenAddWalkin: () => void;
}

export function QueueScreen({
  activeQueueEntries,
  appointments = [],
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
  const theme = useTheme();

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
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
            Active Customer Queue
          </AppText>
          <StatusPill
            label={isLive ? 'Live' : 'Connecting'}
            tone={isLive ? 'success' : 'neutral'}
          />
          <AppText variant="caption" color="secondary" weight="700">
            {activeQueueEntries.length} active
          </AppText>
        </View>
        <Button
          label="Add Walk-in"
          variant="primary"
          size="sm"
          icon="person-add-outline"
          onPress={onOpenAddWalkin}
        />
      </View>

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Loading live queue..." size="small" />
        </View>
      ) : null}

      {appointments.length > 0 ? (
        <View style={styles.sectionGap}>
          <AppText variant="subheading" weight="800" style={styles.apptHeader}>
            Upcoming Appointments ({appointments.length})
          </AppText>
          <View style={styles.cardsGap}>
            {appointments.map(appt => (
              <Card key={appt.id} style={styles.queueCard}>
                <View style={styles.cardTop}>
                  <View style={styles.infoCol}>
                    <AppText variant="body" weight="700">
                      {new Date(appt.appointment_start).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short'
                      })}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      Duration: {appt.total_duration_minutes}m · Services ₹
                      {Math.round((appt.total_service_amount_paise ?? 0) / 100)}
                    </AppText>
                  </View>
                  <StatusPill
                    label={appt.appointment_status.replace('_', ' ').toUpperCase()}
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
                        onPress={() => onUpdateAppointmentStatus(appt.id, 'completed')}
                        style={styles.flexBtn}
                      />
                    ) : null}
                    <Button
                      label="Cancel"
                      variant="danger"
                      size="sm"
                      onPress={() => onUpdateAppointmentStatus(appt.id, 'cancelled')}
                    />
                  </View>
                ) : null}
              </Card>
            ))}
          </View>
        </View>
      ) : null}

      {activeQueueEntries.length === 0 ? (
        <EmptyState
          icon="calendar-clear-outline"
          title="Queue Is Currently Clear"
          subtitle="Customers who join your queue via the Customer App will appear here in real-time."
        />
      ) : (
        <View style={styles.cardsGap}>
          {activeQueueEntries.map(entry => {
            const isCheckedIn = !!entry.checked_in_at;
            const isInChair = entry.status === 'in_service';
            const customerName = getQueueEntryCustomerDisplayName(entry, 'Walk-in Guest');
            const customerPhone = getQueueEntryCustomerPhone(entry);

            return (
              <Card
                key={entry.id}
                highlighted={isInChair}
                style={[
                  styles.queueCard,
                  {
                    borderLeftColor: isInChair
                      ? theme.colors.status.success.solid
                      : theme.colors.accent
                  }
                ]}
              >
                <View style={styles.cardTop}>
                  <View
                    style={[
                      styles.numBadge,
                      {
                        backgroundColor: theme.colors.surfaceMuted,
                        borderColor: isInChair
                          ? theme.colors.status.success.solid
                          : theme.colors.ink,
                        borderRadius: theme.radius.md
                      }
                    ]}
                  >
                    <AppText
                      variant="subheading"
                      color={isInChair ? 'success' : 'primary'}
                      weight="800"
                    >
                      #{entry.queue_number}
                    </AppText>
                  </View>

                  <View style={styles.infoCol}>
                    <AppText variant="subheading" weight="700" numberOfLines={1}>
                      {customerName}
                    </AppText>
                    {customerPhone ? (
                      <AppText variant="caption" color="secondary" numberOfLines={1}>
                        {customerPhone}
                      </AppText>
                    ) : null}
                    <AppText variant="caption" color="secondary" numberOfLines={1}>
                      {entry.service?.name || 'Haircut Service'} • {queuePrice(entry)}
                    </AppText>
                    <View style={styles.arrivalRow}>
                      <StatusPill
                        label={isCheckedIn ? 'Arrival Verified' : 'Waiting Arrival Pass'}
                        tone={isCheckedIn ? 'success' : 'warning'}
                        icon={isCheckedIn ? 'checkmark-circle' : 'time-outline'}
                      />
                      {entry.customer?.customer_code ? (
                        <StatusPill label={entry.customer.customer_code} tone="accent" />
                      ) : null}
                    </View>
                  </View>

                  <StatusPill
                    label={isInChair ? 'IN CHAIR' : 'WAITING'}
                    tone={isInChair ? 'success' : 'warning'}
                  />
                </View>

                <View style={styles.actionsRow}>
                  {!isCheckedIn ? (
                    <Chip
                      label="Accept Arrival"
                      icon="qr-code-outline"
                      onPress={() => onVerifyCheckIn(entry)}
                    />
                  ) : null}

                  {!isInChair ? (
                    <Button
                      label="Seat / Start Service"
                      variant="primary"
                      size="sm"
                      onPress={() => onStartService(entry)}
                      style={styles.flexBtn}
                    />
                  ) : (
                    <Button
                      label="Complete Cut"
                      variant="accent"
                      size="sm"
                      onPress={() => onCompleteService(entry)}
                      style={styles.flexBtn}
                    />
                  )}

                  <Button
                    label="Cancel"
                    variant="danger"
                    size="sm"
                    onPress={() => onCancelTicket(entry)}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 14
  },
  apptHeader: {
    marginBottom: 8
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    flexWrap: 'wrap'
  },
  cardsGap: {
    gap: 12
  },
  queueCard: {
    borderLeftWidth: 4,
    gap: 12
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  numBadge: {
    minWidth: 48,
    height: 48,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6
  },
  infoCol: {
    flex: 1,
    gap: 4
  },
  arrivalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 2
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center'
  },
  flexBtn: {
    flex: 1
  }
});
