import React from 'react';
import type { SupportTicket } from '@quickcut/shared';

interface ResolveTicketModalProps {
  ticket: SupportTicket;
  nextStatus: 'resolved' | 'closed';
  resolutionNote: string;
  loading: boolean;
  onSelectStatus: (status: 'resolved' | 'closed') => void;
  onNoteChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function ResolveTicketModal({
  ticket,
  nextStatus,
  resolutionNote,
  loading,
  onSelectStatus,
  onNoteChange,
  onClose,
  onConfirm
}: ResolveTicketModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 480 }}>
        <h3 style={{ fontSize: 18, marginBottom: 8 }}>Resolve Support Case</h3>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 18 }}>
          Finalize disposition for <strong>{ticket.subject}</strong>.
        </p>

        <div style={{ marginBottom: 16 }}>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text-secondary)',
              marginBottom: 8
            }}
          >
            Final Case Outcome
          </label>
          <div
            className="stack-grid"
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}
          >
            <button
              type="button"
              onClick={() => onSelectStatus('resolved')}
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                background:
                  nextStatus === 'resolved' ? 'var(--accent-green-bg)' : 'var(--bg-subtle)',
                border: `1.5px solid ${
                  nextStatus === 'resolved' ? 'var(--accent-green)' : 'var(--border-color)'
                }`,
                color:
                  nextStatus === 'resolved' ? 'var(--accent-green-text)' : 'var(--text-secondary)'
              }}
            >
              Resolved (Satisfied)
            </button>
            <button
              type="button"
              onClick={() => onSelectStatus('closed')}
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                background: nextStatus === 'closed' ? 'var(--bg-sidebar)' : 'var(--bg-subtle)',
                border: `1.5px solid ${
                  nextStatus === 'closed' ? 'var(--bg-sidebar)' : 'var(--border-color)'
                }`,
                color: nextStatus === 'closed' ? 'var(--text-inverse)' : 'var(--text-secondary)'
              }}
            >
              Closed (Archived)
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text-secondary)',
              marginBottom: 6
            }}
          >
            Resolution Notes / Audit Summary
          </label>
          <textarea
            rows={3}
            placeholder="Document steps taken to resolve dispute..."
            value={resolutionNote}
            onChange={e => onNoteChange(e.target.value)}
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
              background: 'var(--accent-green)',
              color: 'var(--text-inverse)',
              fontSize: 13,
              fontWeight: 700
            }}
          >
            {loading ? 'Updating...' : 'Confirm Resolution'}
          </button>
        </div>
      </div>
    </div>
  );
}
