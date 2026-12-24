import React from 'react';
import type { AuditLog } from '@quickcut/shared';
import { AdminNavigationTab } from '../../utils/anomalyDetector';

interface OverviewBottomPanelsProps {
  pendingShopsCount: number;
  logs: AuditLog[];
  onNavigate: (tabId: AdminNavigationTab) => void;
}

export function OverviewBottomPanels({
  pendingShopsCount,
  logs,
  onNavigate
}: OverviewBottomPanelsProps) {
  return (
    <div
      className="stack-grid"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: 20
      }}
    >
      <div className="admin-card">
        <h3
          style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6 }}
        >
          Administrative Shortcuts
        </h3>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
          Frequently accessed governance actions and oversight workflows.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {pendingShopsCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('shops')}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--accent-amber-bg)',
                border: '1px solid var(--accent-amber-border)',
                color: 'var(--accent-amber-text)',
                padding: '12px 16px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                textAlign: 'left'
              }}
            >
              <span>Review {pendingShopsCount} Pending Shop Applications</span>
              <span>Review →</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-page)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              padding: '12px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              textAlign: 'left'
            }}
          >
            <span>Provision Partner or Staff Account</span>
            <span style={{ color: 'var(--accent-gold)' }}>+ Create →</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('fraud')}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-page)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              padding: '12px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              textAlign: 'left'
            }}
          >
            <span>Run Watchdog Heuristic Scan</span>
            <span style={{ color: 'var(--accent-gold)' }}>Inspect →</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-page)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              padding: '12px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              textAlign: 'left'
            }}
          >
            <span>Manage System Queue &amp; Maintenance Policies</span>
            <span style={{ color: 'var(--accent-gold)' }}>Configure →</span>
          </button>
        </div>
      </div>

      <div className="admin-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12
          }}
        >
          <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
            Recent Security Audit Events
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            style={{
              background: 'transparent',
              color: 'var(--accent-gold)',
              fontSize: 12.5,
              fontWeight: 700
            }}
          >
            View Full Trail →
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {logs.slice(0, 5).map(log => (
            <div
              key={log.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--bg-page)',
                border: '1px solid var(--border-color)',
                borderRadius: 8,
                padding: '10px 14px',
                fontSize: 12.5
              }}
            >
              <div>
                <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{log.action}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  Target: {log.entity_type}{' '}
                  {log.entity_id ? `(${log.entity_id.slice(0, 8)}...)` : ''}
                </div>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', textAlign: 'right' }}>
                {new Date(log.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
