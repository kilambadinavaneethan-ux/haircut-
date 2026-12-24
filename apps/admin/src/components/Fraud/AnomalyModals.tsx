import React from 'react';
import type { FlaggedAnomaly } from '../../utils/anomalyDetector';

interface InvestigateAnomalyModalProps {
  anomaly: FlaggedAnomaly;
  onClose: () => void;
  onRequestSuspendShop: (shopId: string) => void;
}

export function InvestigateAnomalyModal({
  anomaly,
  onClose,
  onRequestSuspendShop
}: InvestigateAnomalyModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 560 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: 16
          }}
        >
          <div>
            <span className={`badge badge-${anomaly.severity.toLowerCase()}`}>
              {anomaly.severity} ANOMALY DOSSIER
            </span>
            <h3 style={{ fontSize: 19, marginTop: 8 }}>{anomaly.shopName}</h3>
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
            background: 'var(--bg-page)',
            border: '1px solid var(--border-color)',
            borderRadius: 10,
            padding: 16,
            marginBottom: 18,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 12,
            fontSize: 13
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>PATTERN</div>
            <div style={{ fontWeight: 700, marginTop: 2 }}>{anomaly.patternType}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>
              TICKET #
            </div>
            <div style={{ fontWeight: 700, marginTop: 2 }}>#{anomaly.entry.queue_number}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>
              CUSTOMER
            </div>
            <div style={{ marginTop: 2 }}>{anomaly.entry.guest_name || 'App Customer'}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>CHANNEL</div>
            <div style={{ marginTop: 2 }}>{anomaly.entry.is_walkin ? 'Walk-in' : 'App Queue'}</div>
          </div>
        </div>

        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
          {anomaly.description}
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--text-secondary)'
            }}
          >
            Close Dossier
          </button>
          <button
            type="button"
            onClick={() => onRequestSuspendShop(anomaly.entry.shop_id)}
            style={{
              padding: '9px 18px',
              borderRadius: 8,
              background: 'var(--accent-rose)',
              color: 'var(--text-inverse)',
              fontSize: 13,
              fontWeight: 700
            }}
          >
            Suspend Salon for Inquiry
          </button>
        </div>
      </div>
    </div>
  );
}

interface DismissAnomalyModalProps {
  anomaly: FlaggedAnomaly;
  reason: string;
  loading: boolean;
  onReasonChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function DismissAnomalyModal({
  anomaly,
  reason,
  loading,
  onReasonChange,
  onClose,
  onConfirm
}: DismissAnomalyModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 460 }}>
        <h3 style={{ fontSize: 18, marginBottom: 8 }}>Dismiss Watchdog Alert</h3>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
          Confirm this anomaly at <strong>{anomaly.shopName}</strong> is benign or verified
          legitimate.
        </p>

        <div style={{ marginBottom: 18 }}>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text-secondary)',
              marginBottom: 6
            }}
          >
            Verification Notes
          </label>
          <textarea
            rows={3}
            placeholder="e.g. Owner confirmed rapid walk-in consultation..."
            value={reason}
            onChange={e => onReasonChange(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--text-secondary)'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            style={{
              padding: '9px 18px',
              borderRadius: 8,
              background: 'var(--accent-gold)',
              color: 'var(--text-inverse)',
              fontSize: 13,
              fontWeight: 700
            }}
          >
            {loading ? 'Saving...' : 'Confirm Dismissal'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmSuspendShopModalProps {
  shopName: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmSuspendShopModal({
  shopName,
  onCancel,
  onConfirm
}: ConfirmSuspendShopModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 440 }}>
        <h3 style={{ fontSize: 18, marginBottom: 8, color: 'var(--accent-rose)' }}>
          Confirm Salon Suspension
        </h3>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
          Immediately suspend <strong>{shopName}</strong> from public listings pending fraud
          inquiry?
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              background: 'var(--bg-subtle)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--text-secondary)'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              padding: '9px 18px',
              borderRadius: 8,
              background: 'var(--accent-rose)',
              color: 'var(--text-inverse)',
              fontSize: 13,
              fontWeight: 700
            }}
          >
            Suspend Salon
          </button>
        </div>
      </div>
    </div>
  );
}
