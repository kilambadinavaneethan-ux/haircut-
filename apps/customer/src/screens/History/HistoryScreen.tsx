import { Payments } from './Payments';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCurrencyINR } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { useVisitHistory } from '../../hooks/useVisitHistory';
import {
  cancelCustomerAppointment,
  type CustomerAppointmentItem,
  fetchCustomerAppointments
} from '../../services/queueService';
import { HistoryVisitCard } from './HistoryVisitCard';

interface HistoryScreenProps {
  customerId: string;
  onBrowseShops?: () => void;
}

export function HistoryScreen({ customerId, onBrowseShops }: HistoryScreenProps) {
  const theme = useTheme();
  const { history, groupedHistory, loading, refreshing, errorMessage, onRefresh, reloadHistory } =
    useVisitHistory(customerId);
  const [appointments, setAppointments] = useState<CustomerAppointmentItem[]>([]);

  const loadAppointments = useCallback(async () => {
    const list = await fetchCustomerAppointments(customerId);
    setAppointments(list);
  }, [customerId]);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const handleRefreshAll = useCallback(() => {
    onRefresh();
    void loadAppointments();
  }, [onRefresh, loadAppointments]);

  const handleCancelAppt = async (apptId: string) => {
    try {
      await cancelCustomerAppointment(apptId);
      await loadAppointments();
    } catch (err: unknown) {
      Alert.alert(
        'Cancellation Failed',
        err instanceof Error ? err.message : 'Could not cancel appointment.'
      );
    }
  };

  if (loading) {
    return (
      <Screen edges={['left', 'right']}>
        <LoadingState message="Loading your visit history..." />
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={handleRefreshAll}
      paddingTop={12}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
      edges={['left', 'right']}
    >
      <View style={styles.headerArea}>
        {onBrowseShops ? (
          <View style={styles.backRow}>
            <Button
              label="Back to Salons"
              variant="ghost"
              size="sm"
              icon="arrow-back"
              onPress={onBrowseShops}
            />
          </View>
        ) : null}
        <AppText variant="title" weight="800">
          Bookings & History
        </AppText>
        <AppText variant="caption" color="secondary">
          Scheduled appointments, styling visits, and queue receipts
        </AppText>
      </View>

      {appointments.length > 0 ? (
        <View style={styles.groupSection}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="calendar-outline" size={14} color={theme.colors.accent} />
            <AppText variant="caption" weight="700" color="secondary">
              Your Appointments
            </AppText>
          </View>
          <View style={styles.cardsStack}>
            {appointments.map(appt => (
              <Card key={appt.id} style={styles.groupSection}>
                <View style={styles.sectionHeaderRow}>
                  <AppText variant="body" weight="700" style={{ flex: 1 }}>
                    {appt.shop?.name || 'QuickCut Salon'}
                  </AppText>
                  <StatusPill
                    label={appt.appointment_status.toUpperCase()}
                    tone={
                      appt.appointment_status === 'confirmed'
                        ? 'success'
                        : appt.appointment_status === 'cancelled'
                          ? 'neutral'
                          : 'warning'
                    }
                  />
                </View>
                <AppText variant="caption" color="secondary">
                  {new Date(appt.appointment_start).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short'
                  })}{' '}
                  • {appt.total_duration_minutes} mins •{' '}
                  {formatCurrencyINR(appt.total_service_amount_paise)}
                </AppText>
                {appt.barber?.name ? (
                  <AppText variant="micro" color="muted">
                    Stylist: {appt.barber.display_name || appt.barber.name}
                  </AppText>
                ) : null}
                {(appt.appointment_status === 'confirmed' ||
                  appt.appointment_status === 'pending_payment') && (
                  <Button
                    label="Cancel Appointment"
                    size="sm"
                    variant="outline"
                    onPress={() => void handleCancelAppt(appt.id)}
                  />
                )}
              </Card>
            ))}
          </View>
        </View>
      ) : null}

      <Payments customerId={customerId} refreshing={refreshing} />
      {errorMessage ? (
        <View style={styles.errorBox}>
          <ErrorBanner message={errorMessage} onRetry={reloadHistory} />
        </View>
      ) : null}

      {!errorMessage && history.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="No Past Visits Yet"
          subtitle="Your completed salon visits and queue tickets will be cataloged here once you finish a session."
          actionLabel={onBrowseShops ? 'Browse Salons' : undefined}
          onAction={onBrowseShops}
        />
      ) : (
        groupedHistory.map(group => (
          <View key={group.monthYear} style={styles.groupSection}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="calendar-outline" size={14} color={theme.colors.accent} />
              <AppText variant="caption" weight="700" color="secondary">
                {group.monthYear}
              </AppText>
            </View>

            <View style={styles.cardsStack}>
              {group.entries.map(entry => (
                <HistoryVisitCard key={entry.id} entry={entry} />
              ))}
            </View>
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerArea: {
    gap: 4,
    marginBottom: 18
  },
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 4
  },
  errorBox: {
    marginBottom: 16
  },
  groupSection: {
    marginBottom: 22
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10
  },
  cardsStack: {
    gap: 12
  }
});
