import React from 'react';
import type { AuditLog } from '@quickcut/shared';

interface AuditLogInspectModalProps {
  log: AuditLog;
  onClose: () => void;
}

export function AuditLogInspectModal({ log, onClose }: AuditLogInspectModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 600 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16
          }}
        >
          <div>
            <span className="badge badge-info">{log.action}</span>
            <h3 style={{ fontSize: 18, marginTop: 8 }}>Audit Entry Payload</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', color: 'var(--text-muted)', fontSize: 18 }}
          >
            ✕
          </button>
        </div>

        <div
          className="stack-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            background: 'var(--bg-page)',
            border: '1px solid var(--border-color)',
            borderRadius: 8,
            padding: 14,
            marginBottom: 16,
            fontSize: 12.5
          }}
        >
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Actor ID: </span>
            <span style={{ fontFamily: 'monospace' }}>{log.user_id}</span>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Target: </span>
            <span>
              {log.entity_type}:{log.entity_id || 'N/A'}
            </span>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Source IP: </span>
            <span>{log.ip_address || 'admin-console'}</span>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Timestamp: </span>
            <span>{new Date(log.created_at).toLocaleString()}</span>
          </div>
        </div>

        <pre
          style={{
            background: 'var(--bg-sidebar)',
            color: 'var(--accent-gold)',
            border: '1px solid var(--border-dark)',
            borderRadius: 8,
            padding: 16,
            fontSize: 12.5,
            overflowX: 'auto',
            lineHeight: 1.5,
            maxHeight: 320
          }}
        >
          {JSON.stringify(log.payload || {}, null, 2)}
        </pre>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '9px 18px',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
              fontSize: 13,
              fontWeight: 600
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
