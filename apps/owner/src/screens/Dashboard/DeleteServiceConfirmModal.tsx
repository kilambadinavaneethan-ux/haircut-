import React from 'react';
import { Service } from '@quickcut/shared';
import { THEME } from '../../theme';

interface DeleteServiceConfirmModalProps {
  service: Service | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteServiceConfirmModal({
  service,
  onCancel,
  onConfirm
}: DeleteServiceConfirmModalProps) {
  if (!service) return null;

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 420 }}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: THEME.colors.textPrimary, margin: 0 }}>
          Delete Service?
        </h3>
        <p
          style={{
            fontSize: 13,
            color: THEME.colors.textSecondary,
            margin: '8px 0 20px 0',
            lineHeight: 1.5
          }}
        >
          Are you sure you want to remove &quot;<strong>{service.name}</strong>&quot; from your shop
          catalog?
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              backgroundColor: THEME.colors.card,
              border: `1px solid ${THEME.colors.border}`,
              color: THEME.colors.textSecondary,
              padding: '8px 16px',
              borderRadius: THEME.radii.md,
              fontSize: 13,
              fontWeight: 600
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              backgroundColor: THEME.colors.status.error,
              color: THEME.colors.textInverse,
              padding: '8px 18px',
              borderRadius: THEME.radii.md,
              fontSize: 13,
              fontWeight: 700
            }}
          >
            Yes, Delete
          </button>
        </div>
      </div>
    </div>
  );
}
