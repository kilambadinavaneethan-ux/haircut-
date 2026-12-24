import { queuePrice } from '../../utils/report';
import React, { useMemo } from 'react';
import {
  type Appointment,
  calculateEstimatedWaitTime,
  getQueueEntryCustomerDisplayName,
  getQueueEntryCustomerPhone,
  QueueEntryWithDetails,
  Service
} from '@quickcut/shared';
import { THEME } from '../../theme';
import { QueueStatusUpdate } from '../../services/ownerWebQueueService';
import { QueueFilterKey } from '../../utils/ownerStats';
import { IconClock, IconPause, IconPlay, IconPlus, IconQueue } from '../../components/Icons';

interface QueueMonitorTabProps {
  entries: QueueEntryWithDetails[];
  allLiveEntries?: QueueEntryWithDetails[];
  appointments?: Appointment[];
  overdueAppointments?: Appointment[];
  shopTimezone?: string;
  processingAppointmentId?: string | null;
  services?: Service[];
  activeBarberIds?: string[];
  queueFilter: QueueFilterKey;
  isQueuePaused: boolean;
  onSelectFilter: (filter: QueueFilterKey) => void;
  onToggleQueuePaused: () => void;
  onOpenAddWalkin: () => void;
  onUpdateStatus: (entryId: string, newStatus: QueueStatusUpdate) => void;
  onUpdateAppointmentStatus?: (
    appointmentId: string,
    nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show'
  ) => void;
}

export function QueueMonitorTab({
  entries,
  allLiveEntries,
  appointments = [],
  overdueAppointments = [],
  shopTimezone = 'Asia/Kolkata',
  processingAppointmentId = null,
  services = [],
  activeBarberIds = [],
  queueFilter,
  isQueuePaused,
  onSelectFilter,
  onToggleQueuePaused,
  onOpenAddWalkin,
  onUpdateStatus,
  onUpdateAppointmentStatus
}: QueueMonitorTabProps) {
  const servicesMap = useMemo(
    () => Object.fromEntries(services.map(s => [s.id, { id: s.id, avg_minutes: s.avg_minutes }])),
    [services]
  );
  const queueScope = allLiveEntries ?? entries;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        style={{
          backgroundColor: THEME.colors.card,
          border: `1px solid ${THEME.colors.border}`,
          borderRadius: THEME.radii.xl,
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          boxShadow: THEME.shadows.card
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 6,
            backgroundColor: THEME.colors.bgSubtle,
            padding: 4,
            borderRadius: THEME.radii.md
          }}
        >
          {(['all', 'waiting', 'in_service'] as const).map(filterKey => (
            <button
              key={filterKey}
              type="button"
              onClick={() => onSelectFilter(filterKey)}
              style={{
                padding: '6px 14px',
                borderRadius: THEME.radii.sm,
                fontSize: 12,
                fontWeight: 700,
                backgroundColor: queueFilter === filterKey ? THEME.colors.brandGold : 'transparent',
                color:
                  queueFilter === filterKey
                    ? THEME.colors.brandEspresso
                    : THEME.colors.textSecondary,
                textTransform: 'capitalize'
              }}
            >
              {filterKey.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: THEME.radii.full,
                backgroundColor: isQueuePaused
                  ? THEME.colors.status.warning
                  : THEME.colors.status.success
              }}
            />
            <span style={{ fontSize: 13, fontWeight: 600, color: THEME.colors.textPrimary }}>
              {isQueuePaused ? 'Queue Acceptance Paused' : 'Live Realtime Queue Active'}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenAddWalkin}
            style={{
              backgroundColor: THEME.colors.brandEspresso,
              color: THEME.colors.textInverse,
              padding: '7px 14px',
              borderRadius: THEME.radii.md,
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <IconPlus size={14} />
            <span>Add Walk-in</span>
          </button>

          <button
            type="button"
            onClick={onToggleQueuePaused}
            style={{
              backgroundColor: THEME.colors.card,
              border: `1px solid ${THEME.colors.border}`,
              color: THEME.colors.textPrimary,
              padding: '6px 12px',
              borderRadius: THEME.radii.md,
              fontSize: 12,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            {isQueuePaused ? <IconPlay size={14} /> : <IconPause size={14} />}
            <span>{isQueuePaused ? 'Resume Taking Guests' : 'Pause Queue'}</span>
          </button>
        </div>
      </div>

      <div
        style={{
          backgroundColor: THEME.colors.card,
          border: `1px solid ${THEME.colors.border}`,
          borderRadius: THEME.radii.xl,
          overflow: 'hidden',
          boxShadow: THEME.shadows.card
        }}
      >
        <div className="table-container">
          <table className="record-table">
            <thead>
              <tr>
                <th style={{ width: 80 }}>#</th>
                <th>Customer</th>
                <th>Service</th>
                <th>Status</th>
                <th>Wait Time</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(entry => {
                const sim =
                  entry.status === 'waiting'
                    ? calculateEstimatedWaitTime({
                        targetEntryId: entry.id,
                        queueEntries: queueScope,
                        servicesMap,
                        activeBarberIds: activeBarberIds.length > 0 ? activeBarberIds : undefined
                      })
                    : null;
                const minsWait =
                  entry.status === 'in_service' || entry.status === 'called'
                    ? 0
                    : sim && sim.estimatedMinutes >= 0
                      ? sim.estimatedMinutes
                      : entry.service?.avg_minutes || 20;
                const customerName = getQueueEntryCustomerDisplayName(entry, 'App Customer');
                const customerPhone = getQueueEntryCustomerPhone(entry);
                return (
                  <tr key={entry.id}>
                    <td
                      data-label="Queue number"
                      style={{ fontWeight: 800, color: THEME.colors.brandEspresso, fontSize: 15 }}
                    >
                      #{entry.queue_number}
                    </td>

                    <td data-label="Customer">
                      <div
                        style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                      >
                        <span style={{ fontWeight: 700, color: THEME.colors.textPrimary }}>
                          {customerName}
                        </span>
                        {entry.customer?.customer_code && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              color: THEME.colors.brandEspresso,
                              backgroundColor: THEME.colors.brandGoldLight,
                              border: `1px solid ${THEME.colors.brandGoldBorder}`,
                              padding: '2px 6px',
                              borderRadius: THEME.radii.sm
                            }}
                          >
                            {entry.customer.customer_code}
                          </span>
                        )}
                        {entry.is_walkin && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 600,
                              color: THEME.colors.status.info,
                              backgroundColor: THEME.colors.status.infoBg,
                              padding: '2px 6px',
                              borderRadius: THEME.radii.sm
                            }}
                          >
                            Walk-in
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 11, color: THEME.colors.textMuted }}>
                        Joined{' '}
                        {new Date(entry.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                        {customerPhone ? ` · ${customerPhone}` : ''}
                      </span>
                    </td>

                    <td data-label="Service">
                      <p style={{ margin: 0, fontWeight: 600, color: THEME.colors.textPrimary }}>
                        {entry.service?.name || 'Custom Cut'}
                      </p>
                      <span
                        style={{
                          fontSize: 12,
                          color: THEME.colors.brandGoldHover,
                          fontWeight: 700
                        }}
                      >
                        {queuePrice(entry)}
                      </span>
                    </td>

                    <td data-label="Status">
                      <span className={`badge badge-${entry.status}`}>
                        {entry.status.replace('_', ' ')}
                      </span>
                    </td>

                    <td data-label="Wait Time">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                        <IconClock size={14} color={THEME.colors.textMuted} />
                        <span style={{ color: THEME.colors.textPrimary, fontWeight: 600 }}>
                          ~{minsWait} mins
                        </span>
                      </div>
                    </td>

                    <td data-label="Actions" style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8 }}>
                        {entry.status === 'waiting' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(entry.id, 'in_service')}
                            style={{
                              backgroundColor: THEME.colors.brandGold,
                              color: THEME.colors.brandEspresso,
                              padding: '6px 12px',
                              borderRadius: THEME.radii.sm,
                              fontSize: 12,
                              fontWeight: 700
                            }}
                          >
                            Seat / Start
                          </button>
                        )}

                        {entry.status === 'in_service' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(entry.id, 'completed')}
                            style={{
                              backgroundColor: THEME.colors.status.success,
                              color: THEME.colors.textInverse,
                              padding: '6px 12px',
                              borderRadius: THEME.radii.sm,
                              fontSize: 12,
                              fontWeight: 700
                            }}
                          >
                            Finish Cut
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onUpdateStatus(entry.id, 'no_show')}
                          style={{
                            backgroundColor: 'transparent',
                            border: `1px solid ${THEME.colors.border}`,
                            color: THEME.colors.textSecondary,
                            padding: '6px 10px',
                            borderRadius: THEME.radii.sm,
                            fontSize: 12,
                            fontWeight: 600
                          }}
                          title="Mark as No-Show"
                        >
                          No-Show
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {entries.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '48px 16px' }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 8
                      }}
                    >
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: THEME.radii.full,
                          backgroundColor: THEME.colors.bgSubtle,
                          color: THEME.colors.brandEspresso,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <IconQueue size={24} />
                      </div>
                      <h4
                        style={{
                          margin: 0,
                          fontSize: 16,
                          fontWeight: 700,
                          color: THEME.colors.textPrimary
                        }}
                      >
                        No customers currently in queue
                      </h4>
                      <p style={{ margin: 0, fontSize: 13, color: THEME.colors.textSecondary }}>
                        When guests walk in or book online, their queue tickets will appear here in
                        real-time.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {appointments.length > 0 && (
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <h3 style={{ margin: '0 0 12px 0', fontSize: 16, fontWeight: 700 }}>
            Upcoming Salon Appointments ({appointments.length})
          </h3>
          <div style={{ display: 'grid', gap: 10 }}>
            {appointments.map(appt => {
              const busy = processingAppointmentId === appt.id;
              return (
                <div
                  key={appt.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: THEME.radii.lg,
                    border: `1px solid ${THEME.colors.border}`,
                    backgroundColor: THEME.colors.bgSubtle
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: THEME.colors.textPrimary }}>
                      {new Date(appt.appointment_start).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                        timeZone: shopTimezone
                      })}
                    </div>
                    <div style={{ fontSize: 12, color: THEME.colors.textSecondary }}>
                      Duration: {appt.total_duration_minutes}m · Services ₹
                      {Math.round((appt.total_service_amount_paise ?? 0) / 100)} · Status:{' '}
                      {appt.appointment_status.replaceAll('_', ' ').toUpperCase()}
                    </div>
                  </div>
                  {onUpdateAppointmentStatus ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      {appt.appointment_status === 'confirmed' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onUpdateAppointmentStatus(appt.id, 'checked_in')}
                          style={{
                            backgroundColor: THEME.colors.brandGold,
                            color: THEME.colors.brandEspresso,
                            padding: '6px 12px',
                            borderRadius: THEME.radii.md,
                            fontSize: 12,
                            fontWeight: 700,
                            opacity: busy ? 0.6 : 1,
                            cursor: busy ? 'not-allowed' : 'pointer'
                          }}
                        >
                          {busy ? 'Checking In...' : 'Check In'}
                        </button>
                      ) : null}
                      {appt.appointment_status === 'checked_in' ||
                      appt.appointment_status === 'in_service' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onUpdateAppointmentStatus(appt.id, 'completed')}
                          style={{
                            backgroundColor: THEME.colors.status.success,
                            color: THEME.colors.textInverse,
                            padding: '6px 12px',
                            borderRadius: THEME.radii.md,
                            fontSize: 12,
                            fontWeight: 700,
                            opacity: busy ? 0.6 : 1,
                            cursor: busy ? 'not-allowed' : 'pointer'
                          }}
                        >
                          Complete
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateAppointmentStatus(appt.id, 'cancelled')}
                        style={{
                          backgroundColor: THEME.colors.status.errorBg,
                          color: THEME.colors.status.error,
                          padding: '6px 12px',
                          borderRadius: THEME.radii.md,
                          fontSize: 12,
                          fontWeight: 700,
                          opacity: busy ? 0.6 : 1,
                          cursor: busy ? 'not-allowed' : 'pointer'
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {overdueAppointments.length > 0 && (
        <div
          style={{
            backgroundColor: THEME.colors.card,
            border: `1px solid ${THEME.colors.border}`,
            borderRadius: THEME.radii.xl,
            padding: '20px',
            boxShadow: THEME.shadows.card
          }}
        >
          <h3 style={{ margin: '0 0 12px 0', fontSize: 16, fontWeight: 700 }}>
            Overdue Appointments ({overdueAppointments.length})
          </h3>
          <div style={{ display: 'grid', gap: 10 }}>
            {overdueAppointments.map(appt => {
              const busy = processingAppointmentId === appt.id;
              return (
                <div
                  key={appt.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: THEME.radii.lg,
                    border: `1px solid ${THEME.colors.border}`,
                    backgroundColor: THEME.colors.bgSubtle
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: THEME.colors.textPrimary }}>
                      {new Date(appt.appointment_start).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                        timeZone: shopTimezone
                      })}
                    </div>
                    <div style={{ fontSize: 12, color: THEME.colors.status.error }}>
                      Duration: {appt.total_duration_minutes}m · Services ₹
                      {Math.round((appt.total_service_amount_paise ?? 0) / 100)} · OVERDUE
                    </div>
                  </div>
                  {onUpdateAppointmentStatus ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateAppointmentStatus(appt.id, 'no_show')}
                        style={{
                          backgroundColor: THEME.colors.card,
                          color: THEME.colors.textPrimary,
                          border: `1px solid ${THEME.colors.border}`,
                          padding: '6px 12px',
                          borderRadius: THEME.radii.md,
                          fontSize: 12,
                          fontWeight: 700,
                          opacity: busy ? 0.6 : 1,
                          cursor: busy ? 'not-allowed' : 'pointer'
                        }}
                      >
                        No Show
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateAppointmentStatus(appt.id, 'cancelled')}
                        style={{
                          backgroundColor: THEME.colors.status.errorBg,
                          color: THEME.colors.status.error,
                          padding: '6px 12px',
                          borderRadius: THEME.radii.md,
                          fontSize: 12,
                          fontWeight: 700,
                          opacity: busy ? 0.6 : 1,
                          cursor: busy ? 'not-allowed' : 'pointer'
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
