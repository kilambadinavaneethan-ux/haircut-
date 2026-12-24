import { useResponsiveLayout } from '@quickcut/ui';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  formatCurrencyINR,
  getSupabaseClient,
  isAppointmentInGraceWindow,
  type Language,
  QueueEntryWithDetails,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  LoadingState,
  ModalSheet,
  Screen,
  StatusPill,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { CurrentlyServingCard } from '../../components/CurrentlyServingCard';
import { QueueItemCard } from '../../components/QueueItemCard';
import {
  getStaffAvailabilityStatus,
  StaffAvailabilitySheet
} from '../../components/StaffAvailabilitySheet';
import { WorkplaceVerificationCard } from '../../components/WorkplaceVerificationCard';
import type { StaffAppointmentItem } from '../../services/staffQueueService';
import { staffT } from '../../utils/staffI18n';
import { HomeHeroCard } from './HomeHeroCard';

export interface HomeScreenProps {
  chair: string | null;
  available: boolean;
  activeBreakKind: 'break' | 'shift_end' | null;
  breakEndsAt: number | null;
  language: Language;
  reload: () => Promise<void>;
  staffName: string;
  assignedShop: Shop;
  inChairEntry: QueueEntryWithDetails | null;
  waitingEntries: QueueEntryWithDetails[];
  skippedEntries?: QueueEntryWithDetails[];
  todayAppointments?: StaffAppointmentItem[];
  overdueAppointments?: StaffAppointmentItem[];
  processingAppointmentId?: string | null;
  shopStylists?: Barber[];
  servedTodayCount: number;
  isQueuePaused: boolean;
  loadingQueue: boolean;
  refreshing: boolean;
  queueError: string | null;
  onRefresh: () => void;
  onTogglePauseQueue: () => void;
  onSetBreakEndTime: (breakEndsAt: number | null) => void;
  onViewSalonInfo: () => void;
  onOpenQRScanner: (entry: QueueEntryWithDetails | null) => void;
  onOpenWalkinModal: () => void;
  onCallCustomer?: (entry: QueueEntryWithDetails) => void;
  onSkipCustomer?: (entry: QueueEntryWithDetails) => void;
  onRecallCustomer?: (entry: QueueEntryWithDetails) => void;
  onStartService: (entry: QueueEntryWithDetails) => void;
  onCompleteService: (entry: QueueEntryWithDetails) => void;
  onAdvanceStage?: (
    entryServiceId: string,
    status: 'in_progress' | 'completed',
    nextStylistId?: string | null
  ) => void;
  onReassignStylist?: (entry: QueueEntryWithDetails, barberId: string | null) => void;
  onReportIssue?: (entry: QueueEntryWithDetails, reason: string) => void;
  onMarkCancelled: (entry: QueueEntryWithDetails) => void;
  onMarkNoShow: (entry: QueueEntryWithDetails) => void;
  onUpdateAppointmentStatus?: (
    appt: StaffAppointmentItem,
    nextStatus: 'checked_in' | 'in_service' | 'completed' | 'no_show'
  ) => void;
}

export function HomeScreen({
  chair,
  available,
  activeBreakKind,
  breakEndsAt,
  language,
  reload,
  staffName,
  assignedShop,
  inChairEntry,
  waitingEntries,
  skippedEntries = [],
  todayAppointments = [],
  overdueAppointments = [],
  processingAppointmentId = null,
  shopStylists = [],
  servedTodayCount,
  isQueuePaused,
  loadingQueue,
  refreshing,
  queueError,
  onRefresh,
  onTogglePauseQueue,
  onSetBreakEndTime,
  onViewSalonInfo,
  onOpenQRScanner,
  onOpenWalkinModal,
  onCallCustomer,
  onSkipCustomer,
  onRecallCustomer,
  onStartService,
  onCompleteService,
  onAdvanceStage,
  onReassignStylist,
  onReportIssue,
  onMarkCancelled,
  onMarkNoShow,
  onUpdateAppointmentStatus
}: HomeScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [appointmentsModalOpen, setAppointmentsModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<StaffAppointmentItem | null>(null);
  const [workplaceState, setWorkplaceState] = useState<{
    checkedIn: boolean;
    operationalAllowed: boolean;
    status: string;
  }>({ checkedIn: false, operationalAllowed: false, status: 'loading' });

  const availabilityStatus = getStaffAvailabilityStatus({
    hasChair: !!chair,
    isServing: !!inChairEntry,
    isActive: available,
    activeBreakKind
  });

  async function changeShift(action: 'break' | 'resume' | 'shift_end', durationMinutes?: number) {
    if (!chair) {
      trimlyAlert('Chair Not Assigned', 'Ask your salon owner to assign a chair to your account.');
      return;
    }
    setAvailabilityBusy(true);
    try {
      const { error } = await (
        getSupabaseClient() as unknown as {
          rpc: (
            fn: string,
            p: Record<string, unknown>
          ) => Promise<{ error: { message: string } | null }>;
        }
      ).rpc('set_chair_state', { chair, action });
      if (error) throw new Error(error.message);

      if (action === 'break' && durationMinutes && durationMinutes > 0) {
        onSetBreakEndTime(Date.now() + durationMinutes * 60_000);
      } else {
        onSetBreakEndTime(null);
      }
      await reload();
      onRefresh();
      setAvailabilityOpen(false);
    } catch (e) {
      trimlyAlert('Chair unavailable', e instanceof Error ? e.message : 'Retry later');
    } finally {
      setAvailabilityBusy(false);
    }
  }

  const handleEndShiftConfirm = () => {
    if (inChairEntry) {
      trimlyAlert(
        'Finish Active Service',
        'Complete or transfer the active customer before ending your shift.'
      );
      return;
    }
    trimlyAlert('End Shift?', 'New bookings will pause for your chair.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Shift',
        style: 'destructive',
        onPress: () => void changeShift('shift_end')
      }
    ]);
  };

  const shopTz = assignedShop.timezone || 'Asia/Kolkata';
  const appointmentsEnabled = todayAppointments.length > 0 || overdueAppointments.length > 0;
  const previewAppointments = todayAppointments.slice(0, 3);

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={tabBarHeight + 24}
      edges={['left', 'right']}
    >
      {/* 1. Compact Salon Header + 2. Staff Availability + 3. Compact Stats */}
      <View style={styles.sectionGap}>
        <HomeHeroCard
          staffName={staffName}
          assignedShop={assignedShop}
          inChairEntry={inChairEntry}
          waitingCount={waitingEntries.length}
          servedTodayCount={servedTodayCount}
          isQueuePaused={isQueuePaused}
          availabilityStatus={availabilityStatus}
          breakEndsAt={breakEndsAt}
          language={language}
          onOpenAvailability={() => setAvailabilityOpen(true)}
          onTogglePauseQueue={onTogglePauseQueue}
          onRefresh={onRefresh}
          onViewSalonInfo={onViewSalonInfo}
        />
      </View>

      {/* Workplace Location & Smart Attendance Verification */}
      <View style={styles.sectionGap}>
        <WorkplaceVerificationCard
          assignedShop={assignedShop}
          language={language}
          isOnBreak={availabilityStatus === 'on_break'}
          onStartBreak={() => setAvailabilityOpen(true)}
          onResumeWork={() => void changeShift('resume')}
          onVerificationStateChange={setWorkplaceState}
        />
      </View>

      {/* 4. Two Primary Quick Action Buttons */}
      <View
        style={[
          styles.quickActionsRow,
          layout.stack && { flexDirection: 'column' },
          styles.sectionGap
        ]}
      >
        <Button
          label={staffT('scan_qr', language, 'Scan QR')}
          variant="primary"
          icon="qr-code-outline"
          disabled={!workplaceState.operationalAllowed}
          onPress={() => onOpenQRScanner(null)}
          style={layout.stack ? { minHeight: 50 } : styles.quickActionBtn}
        />
        <Button
          label={staffT('add_walkin', language, 'Add Walk-in')}
          variant="accent"
          icon="person-add-outline"
          disabled={!workplaceState.operationalAllowed}
          onPress={onOpenWalkinModal}
          style={layout.stack ? { minHeight: 50 } : styles.quickActionBtn}
        />
      </View>

      {/* 5. Currently Serving (when applicable) */}
      {inChairEntry ? (
        <View style={styles.sectionGap}>
          <CurrentlyServingCard
            entry={inChairEntry}
            shopStylists={shopStylists}
            language={language}
            onCompleteService={onCompleteService}
            onAdvanceStage={onAdvanceStage}
            onReassignStylist={onReassignStylist}
            onReportIssue={onReportIssue}
            onMarkCancelled={onMarkCancelled}
          />
        </View>
      ) : null}

      {/* 6. Waiting Queue */}
      <View style={styles.sectionGap}>
        <View style={styles.sectionHeader}>
          <AppText variant="subheading" weight="800">
            {staffT('waiting_queue', language, 'Waiting Queue')} ({waitingEntries.length})
          </AppText>
          <View style={styles.liveRow}>
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor: queueError
                    ? theme.colors.status.danger.solid
                    : theme.colors.status.success.solid
                }
              ]}
            />
            <AppText variant="caption" weight="700" color={queueError ? 'danger' : 'success'}>
              {queueError ? 'Offline' : staffT('live', language, 'Live')}
            </AppText>
          </View>
        </View>

        {queueError ? (
          <ErrorBanner message={queueError} onRetry={onRefresh} />
        ) : loadingQueue && waitingEntries.length === 0 && !inChairEntry ? (
          <LoadingState message="Loading queue..." />
        ) : waitingEntries.length === 0 ? (
          <View
            style={[
              styles.emptyCompact,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <Ionicons name="people-outline" size={24} color={theme.colors.textMuted} />
            <AppText variant="body" weight="700">
              {staffT('no_customers_waiting', language, 'No customers waiting')}
            </AppText>
            <AppText variant="caption" color="secondary" style={styles.emptyHint}>
              {staffT('empty_queue_hint', language, 'Scan QR or add a walk-in to get started.')}
            </AppText>
          </View>
        ) : (
          waitingEntries.map((entry, index) => (
            <QueueItemCard
              key={entry.id}
              entry={entry}
              isNextUp={index === 0}
              isInChair={false}
              hasActiveInChair={!!inChairEntry}
              queuePosition={index + 1}
              language={language}
              shopStylists={shopStylists}
              onCallCustomer={onCallCustomer}
              onSkipCustomer={onSkipCustomer}
              onStartService={onStartService}
              onCompleteService={onCompleteService}
              onAdvanceStage={onAdvanceStage}
              onReassignStylist={onReassignStylist}
              onMarkCancelled={onMarkCancelled}
              onMarkNoShow={onMarkNoShow}
              onOpenQRCheckIn={item => onOpenQRScanner(item)}
            />
          ))
        )}
      </View>

      {/* Skipped Customers (compact, only when present) */}
      {skippedEntries.length > 0 ? (
        <View style={styles.sectionGap}>
          <View style={styles.sectionHeader}>
            <AppText variant="subheading" weight="800">
              Skipped ({skippedEntries.length})
            </AppText>
          </View>
          {skippedEntries.map(entry => (
            <QueueItemCard
              key={entry.id}
              entry={entry}
              isNextUp={false}
              isInChair={false}
              language={language}
              shopStylists={shopStylists}
              onRecallCustomer={onRecallCustomer}
              onStartService={onStartService}
              onCompleteService={onCompleteService}
              onReassignStylist={onReassignStylist}
              onMarkCancelled={onMarkCancelled}
              onMarkNoShow={onMarkNoShow}
              onOpenQRCheckIn={item => onOpenQRScanner(item)}
            />
          ))}
        </View>
      ) : null}

      {/* 7. Upcoming Appointments (compact, only when present) */}
      {appointmentsEnabled ? (
        <View style={styles.sectionGap}>
          <View style={styles.sectionHeader}>
            <AppText variant="subheading" weight="800">
              {staffT('upcoming_appointments', language, 'Upcoming Appointments')} (
              {todayAppointments.length + overdueAppointments.length})
            </AppText>
            <Pressable
              onPress={() => {
                setSelectedAppointment(null);
                setAppointmentsModalOpen(true);
              }}
              hitSlop={8}
            >
              <AppText variant="caption" weight="700" color="accent">
                {staffT('view_all', language, 'View All')}
              </AppText>
            </Pressable>
          </View>

          <Card padding={0} style={styles.apptListCard}>
            {previewAppointments.map((appt, idx) => {
              const customerDisplay = appt.customer?.hide_name_from_shop
                ? appt.customer?.customer_code || 'Customer'
                : appt.customer?.full_name || appt.customer?.customer_code || 'Customer';
              const serviceSummary =
                appt.appointment_services && appt.appointment_services.length > 0
                  ? appt.appointment_services.map(s => s.service_name_snapshot).join(' + ')
                  : 'Scheduled Appointment';
              const timeStr = new Date(appt.appointment_start).toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: shopTz
              });
              const isLast = idx === previewAppointments.length - 1;

              return (
                <Pressable
                  key={appt.id}
                  onPress={() => {
                    setSelectedAppointment(appt);
                    setAppointmentsModalOpen(true);
                  }}
                  style={[
                    styles.apptCompactRow,
                    !isLast && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.colors.border
                    }
                  ]}
                >
                  <AppText variant="caption" weight="700" color="secondary" style={styles.apptTime}>
                    {timeStr}
                  </AppText>
                  <View style={styles.apptInfoCol}>
                    <AppText variant="body" weight="700">
                      {customerDisplay}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      {serviceSummary} · {appt.total_duration_minutes} min
                    </AppText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                </Pressable>
              );
            })}
            {todayAppointments.length === 0 && overdueAppointments.length > 0 ? (
              <Pressable
                onPress={() => {
                  setSelectedAppointment(null);
                  setAppointmentsModalOpen(true);
                }}
                style={styles.apptCompactRow}
              >
                <AppText variant="caption" weight="700" color="danger">
                  {overdueAppointments.length} overdue appointment
                  {overdueAppointments.length > 1 ? 's' : ''} need attention
                </AppText>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}
          </Card>
        </View>
      ) : null}

      {/* Staff Availability Bottom Sheet */}
      <StaffAvailabilitySheet
        visible={availabilityOpen}
        status={availabilityStatus}
        breakEndsAt={breakEndsAt}
        language={language}
        busy={availabilityBusy}
        onClose={() => setAvailabilityOpen(false)}
        onTakeBreak={mins => changeShift('break', mins)}
        onResumeWork={() => changeShift('resume')}
        onStartShift={() => changeShift('resume')}
        onEndShift={handleEndShiftConfirm}
      />

      {/* Appointments Details / List Modal */}
      <ModalSheet
        visible={appointmentsModalOpen}
        onClose={() => {
          setAppointmentsModalOpen(false);
          setSelectedAppointment(null);
        }}
        title={selectedAppointment ? 'Appointment Details' : 'All Appointments'}
        subtitle={assignedShop.name}
      >
        {(() => {
          const renderApptCard = (appt: StaffAppointmentItem, isOverdue: boolean) => {
            const busy = processingAppointmentId === appt.id;
            const inGrace =
              !isOverdue &&
              isAppointmentInGraceWindow(
                appt,
                shopTz,
                Date.now(),
                assignedShop.arrival_grace_minutes ?? 15
              );
            const customerDisplay = appt.customer?.hide_name_from_shop
              ? appt.customer?.customer_code || 'Customer'
              : appt.customer?.full_name || appt.customer?.customer_code || 'Customer';
            const serviceSummary =
              appt.appointment_services && appt.appointment_services.length > 0
                ? appt.appointment_services.map(s => s.service_name_snapshot).join(' + ')
                : 'Scheduled Appointment';
            const stylistDisplay =
              appt.barber?.display_name || appt.barber?.name || 'Any qualified stylist';
            const totalPaise = appt.total_service_amount_paise + (appt.convenience_fee_paise ?? 0);
            const tone = isOverdue
              ? ('danger' as const)
              : appt.appointment_status === 'in_service'
                ? ('accent' as const)
                : appt.appointment_status === 'checked_in'
                  ? ('success' as const)
                  : inGrace
                    ? ('warning' as const)
                    : ('info' as const);

            return (
              <Card key={appt.id} style={styles.apptModalCard}>
                <View style={styles.apptModalRow}>
                  <AppText variant="body" weight="700">
                    {new Date(appt.appointment_start).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: shopTz
                    })}
                  </AppText>
                  <StatusPill
                    label={
                      isOverdue
                        ? 'OVERDUE'
                        : inGrace && appt.appointment_status === 'confirmed'
                          ? 'LATE GRACE'
                          : appt.appointment_status.replaceAll('_', ' ').toUpperCase()
                    }
                    tone={tone}
                  />
                </View>

                <AppText variant="body" weight="700">
                  {customerDisplay}
                </AppText>
                <AppText variant="caption" color="secondary">
                  {serviceSummary} · {appt.total_duration_minutes} min ·{' '}
                  {formatCurrencyINR(totalPaise)}
                </AppText>
                <AppText variant="caption" color="secondary">
                  Stylist: {stylistDisplay}
                  {appt.customer_notes ? ` · Note: ${appt.customer_notes}` : ''}
                </AppText>

                {onUpdateAppointmentStatus ? (
                  <View style={styles.apptActionsRow}>
                    {!isOverdue && appt.appointment_status === 'confirmed' ? (
                      <Button
                        label="Check In"
                        size="sm"
                        variant="primary"
                        disabled={busy}
                        loading={busy}
                        onPress={() => onUpdateAppointmentStatus(appt, 'checked_in')}
                      />
                    ) : null}
                    {!isOverdue && appt.appointment_status === 'checked_in' ? (
                      <Button
                        label="Start Service"
                        size="sm"
                        variant="primary"
                        disabled={busy}
                        loading={busy}
                        onPress={() => onUpdateAppointmentStatus(appt, 'in_service')}
                      />
                    ) : null}
                    {!isOverdue && appt.appointment_status === 'in_service' ? (
                      <Button
                        label="Complete"
                        size="sm"
                        variant="primary"
                        disabled={busy}
                        loading={busy}
                        onPress={() => onUpdateAppointmentStatus(appt, 'completed')}
                      />
                    ) : null}
                    {appt.appointment_status === 'confirmed' ||
                    appt.appointment_status === 'checked_in' ? (
                      <Button
                        label="No Show"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onPress={() => onUpdateAppointmentStatus(appt, 'no_show')}
                      />
                    ) : null}
                  </View>
                ) : null}
              </Card>
            );
          };

          if (selectedAppointment) {
            return renderApptCard(
              selectedAppointment,
              overdueAppointments.some(a => a.id === selectedAppointment.id)
            );
          }

          return (
            <View style={styles.apptModalList}>
              {todayAppointments.map(appt => renderApptCard(appt, false))}
              {overdueAppointments.length > 0 ? (
                <>
                  <AppText variant="caption" weight="800" color="danger">
                    Overdue Appointments ({overdueAppointments.length})
                  </AppText>
                  {overdueAppointments.map(appt => renderApptCard(appt, true))}
                </>
              ) : null}
            </View>
          );
        })()}
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 12
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10
  },
  quickActionBtn: {
    flex: 1,
    minHeight: 50
  },
  sectionHeader: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  emptyCompact: {
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 18,
    alignItems: 'center',
    gap: 4
  },
  emptyHint: {
    textAlign: 'center'
  },
  apptListCard: {
    overflow: 'hidden'
  },
  apptCompactRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    minHeight: 52
  },
  apptTime: {
    minWidth: 72,
    flexShrink: 1
  },
  apptInfoCol: { minWidth: 100, flex: 1, gap: 2 },
  apptModalList: {
    gap: 10
  },
  apptModalCard: {
    gap: 6,
    marginBottom: 8
  },
  apptModalRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  apptActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4
  }
});
