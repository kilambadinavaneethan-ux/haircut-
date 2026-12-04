import React from 'react';
import type { FlaggedAnomaly } from '../../utils/anomalyDetector';

interface AnomalyAlertCardProps {
  anomaly: FlaggedAnomaly;
  onInvestigate: (anomaly: FlaggedAnomaly) => void;
  onDismiss: (anomaly: FlaggedAnomaly) => void;
}

export function AnomalyAlertCard({ anomaly, onInvestigate, onDismiss }: AnomalyAlertCardProps) {
  const borderColor =
    anomaly.severity === 'HIGH'
      ? 'var(--accent-rose)'
      : anomaly.severity === 'MEDIUM'
        ? 'var(--accent-amber)'
        : 'var(--accent-blue)';

  return (
    <div
      className="admin-card"
      style={{
        padding: 20,
        borderLeft: `4px solid ${borderColor}`
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div style={{ flex: '1 1 380px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <span className={`badge badge-${anomaly.severity.toLowerCase()}`}>
              {anomaly.severity} SEVERITY
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              {anomaly.patternType.replace(/_/g, ' ')}
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Ticket #{anomaly.entry.queue_number}
            </span>
          </div>

          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{anomaly.shopName}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 12 }}>
            Customer: {anomaly.entry.guest_name || 'App Customer'} • Recorded:{' '}
            {new Date(anomaly.timestamp).toLocaleString()}
          </div>

          <div
            style={{
              background: 'var(--bg-page)',
              border: '1px solid var(--border-color)',
              borderRadius: 8,
              padding: '10px 14px',
              fontSize: 13,
              color: 'var(--text-primary)'
            }}
          >
            {anomaly.description}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => onInvestigate(anomaly)}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: 12.5,
              fontWeight: 600
            }}
          >
            Investigate
          </button>
          <button
            type="button"
            onClick={() => onDismiss(anomaly)}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              background: 'transparent',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              fontSize: 12.5,
              fontWeight: 600
            }}
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
