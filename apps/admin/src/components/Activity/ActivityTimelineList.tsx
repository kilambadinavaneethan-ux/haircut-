import React from 'react';
import type { TimelineEvent } from '../../utils/anomalyDetector';

interface ActivityTimelineListProps {
  events: TimelineEvent[];
  selectedEventType: string;
  onSelectEventType: (eventType: string) => void;
}

const EVENT_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'QUEUE_JOIN', label: 'Queues' },
  { id: 'QR_CHECKIN', label: 'Check-ins' },
  { id: 'SERVICE_COMPLETE', label: 'Fulfilled' },
  { id: 'SHOP_UPDATE', label: 'Salons' }
];

function getEventBadgeText(type: TimelineEvent['type']): string {
  switch (type) {
    case 'QUEUE_JOIN':
      return 'Ticket';
    case 'SERVICE_COMPLETE':
      return 'Done';
    case 'QR_CHECKIN':
      return 'Check-in';
    case 'SHOP_UPDATE':
      return 'Shop';
    default:
      return 'Event';
  }
}

export function ActivityTimelineList({
  events,
  selectedEventType,
  onSelectEventType
}: ActivityTimelineListProps) {
  return (
    <div className="admin-card">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 18,
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <h3 style={{ fontSize: 16 }}>Live Platform Telemetry Stream</h3>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EVENT_FILTERS.map(ef => {
            const active = selectedEventType === ef.id;
            return (
              <button
                key={ef.id}
                type="button"
                onClick={() => onSelectEventType(ef.id)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 6,
                  fontSize: 11.5,
                  fontWeight: 600,
                  background: active ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                  border: active ? '1px solid var(--accent-gold-border)' : '1px solid transparent',
                  color: active ? 'var(--accent-gold-text)' : 'var(--text-secondary)'
                }}
              >
                {ef.label}
              </button>
            );
          })}
        </div>
      </div>

      {events.length === 0 ? (
        <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
          No activity telemetry recorded matching this filter.
        </div>
      ) : (
        <div style={{ position: 'relative', paddingLeft: 28 }}>
          <div
            style={{
              position: 'absolute',
              left: 11,
              top: 8,
              bottom: 8,
              width: 2,
              background: 'var(--border-color)'
            }}
          />
          {events.map(ev => (
            <div key={ev.id} style={{ position: 'relative', marginBottom: 18 }}>
              <div
                style={{
                  position: 'absolute',
                  left: -26,
                  top: 3,
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  background:
                    ev.type === 'SERVICE_COMPLETE'
                      ? 'var(--accent-green-bg)'
                      : ev.type === 'QR_CHECKIN'
                        ? 'var(--accent-blue-bg)'
                        : 'var(--bg-subtle)',
                  border: `2px solid ${
                    ev.type === 'SERVICE_COMPLETE'
                      ? 'var(--accent-green)'
                      : ev.type === 'QR_CHECKIN'
                        ? 'var(--accent-blue)'
                        : 'var(--accent-gold)'
                  }`
                }}
              />
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 10,
                  background: 'var(--bg-page)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 12,
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span
                      className="badge"
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--accent-gold-text)'
                      }}
                    >
                      {getEventBadgeText(ev.type)}
                    </span>
                    <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                      {ev.title}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {ev.description}
                  </div>
                </div>
                <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {ev.shopName}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {new Date(ev.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
