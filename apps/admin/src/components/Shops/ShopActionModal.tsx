import React from 'react';
import type { Shop } from '@quickcut/shared';

interface ShopActionModalProps {
  actionTarget: { shop: Shop; nextStatus: Shop['status'] } | null;
  actionReason: string;
  loading: boolean;
  onChangeReason: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ShopActionModal({
  actionTarget,
  actionReason,
  loading,
  onChangeReason,
  onCancel,
  onConfirm
}: ShopActionModalProps) {
  if (!actionTarget) return null;

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        <h3
          style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8 }}
        >
          Confirm Status Change: {actionTarget.nextStatus.toUpperCase()}
        </h3>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
          You are updating <strong>{actionTarget.shop.name}</strong> from{' '}
          <span className={`badge badge-${actionTarget.shop.status}`}>
            {actionTarget.shop.status}
          </span>{' '}
          to{' '}
          <span className={`badge badge-${actionTarget.nextStatus}`}>
            {actionTarget.nextStatus}
          </span>
          .
        </p>

        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: 'block',
              fontSize: 11,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--text-secondary)',
              marginBottom: 6
            }}
          >
            Administrative Reason (Logged to Audit Trail)
          </label>
          <textarea
            rows={3}
            value={actionReason}
            onChange={e => onChangeReason(e.target.value)}
            placeholder="e.g. Verified trade license, location inspection passed, or compliance notice..."
            style={{ width: '100%', resize: 'vertical' }}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              padding: '9px 16px',
              borderRadius: 8,
              fontWeight: 600,
              fontSize: 13
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            style={{
              background:
                actionTarget.nextStatus === 'approved'
                  ? 'var(--accent-green)'
                  : 'var(--accent-rose)',
              color: 'var(--text-inverse)',
              padding: '9px 18px',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 13
            }}
          >
            {loading ? 'Processing...' : `Confirm ${actionTarget.nextStatus.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
}
