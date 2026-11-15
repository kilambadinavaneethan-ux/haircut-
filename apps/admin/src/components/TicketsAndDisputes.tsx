import React, { useState } from 'react';
import type { SupportTicket, Shop } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';
import { getSupabaseClient } from '@quickcut/shared';

interface TicketsAndDisputesProps {
  adminId: string;
  shops: Shop[];
  tickets: SupportTicket[];
  onTicketUpdated: (updatedTicket: SupportTicket) => void;
}

export default function TicketsAndDisputes({
  adminId,
  shops,
  tickets,
  onTicketUpdated
}: TicketsAndDisputesProps) {
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [expandedTicketIds, setExpandedTicketIds] = useState<Record<string, boolean>>({});
  const [resolvingTicket, setResolvingTicket] = useState<SupportTicket | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [targetStatus, setTargetStatus] = useState<'resolved' | 'closed'>('resolved');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const supabase = getSupabaseClient();

  const getShopName = (shopId: string | null) => {
    if (!shopId) return 'General Platform Inquiry';
    const s = shops.find((item) => item.id === shopId);
    return s ? s.name : 'Unknown Shop';
  };

  const toggleExpand = (id: string) => {
    setExpandedTicketIds((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const filteredTickets = tickets.filter((t) => {
    if (ticketFilter === 'all') return true;
    return t.status === ticketFilter;
  });

  const handleUpdateStatus = async (ticket: SupportTicket, nextStatus: SupportTicket['status'], note?: string) => {
    setLoadingId(ticket.id);
    setFeedback(null);

    try {
      const { error } = await (supabase.from('support_tickets') as any)
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString()
        })
        .eq('id', ticket.id);

      if (error) throw error;

      await logAdminAction(adminId, `SUPPORT_TICKET_${nextStatus.toUpperCase()}`, 'support_tickets', ticket.id, {
        ticket_subject: ticket.subject,
        previous_status: ticket.status,
        new_status: nextStatus,
        resolution_notes: note || 'Status updated via ticket management'
      });

      const updated: SupportTicket = {
        ...ticket,
        status: nextStatus,
        updated_at: new Date().toISOString()
      };

      onTicketUpdated(updated);
      setFeedback({
        type: 'success',
        text: `Ticket "${ticket.subject}" marked as ${nextStatus.replace(/_/g, ' ').toUpperCase()}.`
      });

      setResolvingTicket(null);
      setResolutionNote('');
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: `Ticket update failed: ${err.message || 'Database error'}`
      });
    } finally {
      setLoadingId(null);
    }
  };

  const handleCloseWithResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTicket) return;
    if (!resolutionNote.trim()) {
      setFeedback({
        type: 'error',
        text: 'Please enter resolution notes before closing the ticket.'
      });
      return;
    }
    await handleUpdateStatus(resolvingTicket, targetStatus, resolutionNote.trim());
  };

  return (
    <div>
      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`inline-alert inline-alert-${feedback.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: 20 }}
        >
          <span style={{ fontWeight: 800 }}>{feedback.type === 'success' ? '✓' : '•'}</span>
          <div style={{ flex: 1 }}>{feedback.text}</div>
          <button
            onClick={() => setFeedback(null)}
            style={{ background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>
            Support Tickets & Partner Inquiries
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Manage merchant hardware questions, customer billing inquiries, and technical support requests.
          </p>
        </div>

        {/* Status Tabs: All | Open | In Progress | Resolved */}
        <div
          style={{
            display: 'flex',
            background: '#FFFFFF',
            borderRadius: 8,
            padding: 3,
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)'
          }}
        >
          {(['all', 'open', 'in_progress', 'resolved'] as const).map((status) => {
            const count = status === 'all' ? tickets.length : tickets.filter((t) => t.status === status).length;
            const isActive = ticketFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setTicketFilter(status)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'capitalize',
                  background: isActive ? 'var(--accent-gold)' : 'transparent',
                  color: isActive ? '#FFFFFF' : 'var(--text-secondary)'
                }}
              >
                {status.replace(/_/g, ' ')} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Ticket Cards List */}
      {filteredTickets.length === 0 ? (
        <div className="admin-card" style={{ textAlign: 'center', padding: '52px 20px' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
            No tickets found
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6 }}>
            There are currently no support inquiries matching the &ldquo;{ticketFilter.replace(/_/g, ' ')}&rdquo; filter.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredTickets.map((ticket) => {
            const isExpanded = !!expandedTicketIds[ticket.id];
            const shopName = getShopName(ticket.shop_id);

            return (
              <div key={ticket.id} className="admin-card admin-card-hover" style={{ padding: '20px 24px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: 16
                  }}
                >
                  {/* Left Ticket Summary */}
                  <div style={{ flex: 1, minWidth: 280 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
                      <span className={`badge badge-${ticket.status}`}>
                        {ticket.status.replace(/_/g, ' ')}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: ticket.priority === 'urgent' ? 'var(--accent-rose-bg)' : '#F1F1EE',
                          color: ticket.priority === 'urgent' ? 'var(--accent-rose)' : 'var(--text-secondary)',
                          border: `1px solid ${ticket.priority === 'urgent' ? 'var(--accent-rose-border)' : 'var(--border-color)'}`,
                          textTransform: 'uppercase'
                        }}
                      >
                        {ticket.priority} priority
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>•</span>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Reporter: <strong>{shopName}</strong>
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>•</span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {new Date(ticket.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </span>
                    </div>

                    <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
                      {ticket.subject}
                    </h3>

                    <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.5 }}>
                      {ticket.message}
                    </p>
                  </div>

                  {/* Right Actions */}
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {ticket.status === 'open' && (
                      <button
                        type="button"
                        disabled={loadingId === ticket.id}
                        onClick={() => handleUpdateStatus(ticket, 'in_progress')}
                        style={{
                          background: '#FFFFFF',
                          border: '1px solid var(--border-color)',
                          color: 'var(--accent-amber)',
                          padding: '7px 14px',
                          borderRadius: 6,
                          fontWeight: 700,
                          fontSize: 12
                        }}
                      >
                        Start Progress
                      </button>
                    )}

                    {ticket.status !== 'resolved' && ticket.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolvingTicket(ticket);
                          setResolutionNote('');
                          setTargetStatus('resolved');
                        }}
                        style={{
                          background: 'var(--accent-gold)',
                          color: '#FFFFFF',
                          padding: '7px 14px',
                          borderRadius: 6,
                          fontWeight: 700,
                          fontSize: 12
                        }}
                      >
                        Close with Resolution
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleExpand(ticket.id)}
                      style={{
                        background: '#FFFFFF',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-secondary)',
                        padding: '7px 12px',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 600
                      }}
                    >
                      {isExpanded ? 'Hide Notes' : 'Resolution Notes'}
                    </button>
                  </div>
                </div>

                {/* Expandable Resolution Details */}
                {isExpanded && (
                  <div
                    style={{
                      marginTop: 16,
                      paddingTop: 16,
                      borderTop: '1px solid var(--border-color)',
                      background: '#FAF9F6',
                      borderRadius: 8,
                      padding: 16
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: 6 }}>
                      Resolution History & Investigation Notes
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                      Ticket ID: <span style={{ fontFamily: 'monospace', color: 'var(--text-muted)' }}>{ticket.id}</span>
                      <br />
                      Registered Owner ID: <span style={{ fontFamily: 'monospace', color: 'var(--text-muted)' }}>{ticket.user_id}</span>
                      <br />
                      Last Updated: {new Date(ticket.updated_at).toLocaleString()}
                    </p>
                    <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      Support tier policy: Standard SLA response target is 4 hours for urgent tickets, 24 hours for general inquiries.
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* "Close with Resolution" Form Modal */}
      {resolvingTicket && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6 }}>
              Close Ticket with Resolution
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 18 }}>
              Resolve <strong>&ldquo;{resolvingTicket.subject}&rdquo;</strong> and record customer-facing resolution guidance.
            </p>

            <form onSubmit={handleCloseWithResolution} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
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
                  Resolution State
                </label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setTargetStatus('resolved')}
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: 6,
                      fontSize: 12.5,
                      fontWeight: 700,
                      background: targetStatus === 'resolved' ? 'var(--accent-green)' : '#FFFFFF',
                      color: targetStatus === 'resolved' ? '#FFFFFF' : 'var(--text-secondary)',
                      border: targetStatus === 'resolved' ? '1px solid var(--accent-green)' : '1px solid var(--border-color)'
                    }}
                  >
                    Resolved (Satisfied)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetStatus('closed')}
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: 6,
                      fontSize: 12.5,
                      fontWeight: 700,
                      background: targetStatus === 'closed' ? '#1A1A1A' : '#FFFFFF',
                      color: targetStatus === 'closed' ? '#FFFFFF' : 'var(--text-secondary)',
                      border: targetStatus === 'closed' ? '1px solid #1A1A1A' : '1px solid var(--border-color)'
                    }}
                  >
                    Closed (Archived)
                  </button>
                </div>
              </div>

              <div>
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
                  Administrative Resolution Notes
                </label>
                <textarea
                  rows={4}
                  required
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Summarize the action taken, troubleshooting steps performed, or hardware recommendation provided..."
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => {
                    setResolvingTicket(null);
                    setResolutionNote('');
                  }}
                  style={{
                    background: '#FFFFFF',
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
                  type="submit"
                  disabled={loadingId === resolvingTicket.id}
                  style={{
                    background: 'var(--accent-gold)',
                    color: '#FFFFFF',
                    padding: '9px 18px',
                    borderRadius: 8,
                    fontWeight: 700,
                    fontSize: 13
                  }}
                >
                  {loadingId === resolvingTicket.id ? 'Saving...' : 'Submit & Close Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
