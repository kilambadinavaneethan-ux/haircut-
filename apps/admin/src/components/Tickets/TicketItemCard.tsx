import React from 'react';
import type { SupportTicket } from '@quickcut/shared';

interface TicketItemCardProps {
  ticket: SupportTicket;
  shopName: string;
  isExpanded: boolean;
  loading: boolean;
  onToggleExpand: () => void;
  onStartProgress: (ticket: SupportTicket) => void;
  onOpenResolveModal: (ticket: SupportTicket) => void;
}

export function TicketItemCard({
  ticket,
  shopName,
  isExpanded,
  loading,
  onToggleExpand,
  onStartProgress,
  onOpenResolveModal
}: TicketItemCardProps) {
  return (
    <div className="admin-card" style={{ padding: 20 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div style={{ flex: '1 1 400px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <span className={`badge badge-${ticket.status}`}>
              {ticket.status.replace('_', ' ')}
            </span>
            <span
              className={`badge ${ticket.priority === 'urgent' ? 'badge-urgent' : ''}`}
              style={
                ticket.priority !== 'urgent'
                  ? { background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }
                  : undefined
              }
            >
              {ticket.priority} Priority
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>• {shopName}</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              • {new Date(ticket.created_at).toLocaleDateString()}
            </span>
          </div>

          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{ticket.subject}</h3>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            {ticket.message}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {ticket.status === 'open' && (
            <button
              type="button"
              disabled={loading}
              onClick={() => onStartProgress(ticket)}
              style={{
                padding: '7px 14px',
                borderRadius: 6,
                background: 'var(--accent-gold-light)',
                border: '1px solid var(--accent-gold-border)',
                color: 'var(--accent-gold-text)',
                fontSize: 12.5,
                fontWeight: 600
              }}
            >
              Start Progress
            </button>
          )}

          {(ticket.status === 'open' || ticket.status === 'in_progress') && (
            <button
              type="button"
              disabled={loading}
              onClick={() => onOpenResolveModal(ticket)}
              style={{
                padding: '7px 14px',
                borderRadius: 6,
                background: 'var(--accent-green)',
                color: 'var(--text-inverse)',
                fontSize: 12.5,
                fontWeight: 700
              }}
            >
              Close with Resolution
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpand}
            style={{
              padding: '7px 12px',
              borderRadius: 6,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              fontSize: 12.5,
              fontWeight: 600
            }}
          >
            {isExpanded ? 'Hide Notes' : 'Resolution Notes'}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div
          className="stack-grid"
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--border-color)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12,
            fontSize: 12.5,
            color: 'var(--text-secondary)'
          }}
        >
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Ticket ID: </span>
            <span style={{ fontFamily: 'monospace' }}>{ticket.id.slice(0, 12)}...</span>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Reporter ID: </span>
            <span style={{ fontFamily: 'monospace' }}>{ticket.user_id.slice(0, 12)}...</span>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Last Updated: </span>
            <span>{new Date(ticket.updated_at).toLocaleString()}</span>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>SLA Target: </span>
            <span>{ticket.priority === 'urgent' ? '2 Hours' : '24 Hours'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
