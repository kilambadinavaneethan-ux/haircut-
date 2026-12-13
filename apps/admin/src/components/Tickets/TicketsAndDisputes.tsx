import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabaseClient, type Shop, type SupportTicket } from '@quickcut/shared';
import { updateWebSupportTicketStatus } from '../../services/adminWebOpsService';
import { ResolveTicketModal } from './ResolveTicketModal';
import { TicketItemCard } from './TicketItemCard';

interface TicketsAndDisputesProps {
  adminId: string;
  shops: Shop[];
  tickets: SupportTicket[];
  onTicketUpdated: (updatedTicket: SupportTicket) => void;
}

interface ReportedReview {
  queue_id: string;
  shop_id: string;
  shop_name: string;
  rating: number;
  comment: string | null;
  report_reason: string | null;
  moderation_status: 'visible' | 'flagged' | 'hidden';
  updated_at: string;
}

const TICKET_FILTERS: Array<'all' | 'open' | 'in_progress' | 'resolved'> = [
  'all',
  'open',
  'in_progress',
  'resolved'
];

export function TicketsAndDisputes({
  adminId,
  shops,
  tickets,
  onTicketUpdated
}: TicketsAndDisputesProps) {
  const [filter, setFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [expandedTicketIds, setExpandedTicketIds] = useState<Record<string, boolean>>({});
  const [resolveTarget, setResolveTarget] = useState<{
    ticket: SupportTicket;
    nextStatus: 'resolved' | 'closed';
  } | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [reportedReviews, setReportedReviews] = useState<ReportedReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadReportedReviews = useCallback(async () => {
    setLoadingReviews(true);
    try {
      const client = getSupabaseClient() as unknown as {
        rpc: (
          name: string,
          args?: Record<string, unknown>
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
      const { data, error } = await client.rpc('admin_list_reported_reviews');
      if (!error && Array.isArray(data)) {
        setReportedReviews(data as ReportedReview[]);
      }
    } finally {
      setLoadingReviews(false);
    }
  }, []);

  useEffect(() => {
    void loadReportedReviews();
  }, [loadReportedReviews]);

  const handleModerateReview = async (queueId: string, status: 'visible' | 'hidden') => {
    setLoading(true);
    setFeedback(null);
    try {
      const client = getSupabaseClient() as unknown as {
        rpc: (
          name: string,
          args: Record<string, unknown>
        ) => Promise<{ error: { message: string } | null }>;
      };
      const { error } = await client.rpc('moderate_shop_review', {
        p_queue_id: queueId,
        p_status: status
      });
      if (error) throw new Error(error.message);
      await loadReportedReviews();
      setFeedback({
        type: 'success',
        text: `Review moderation updated to ${status.toUpperCase()}.`
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to moderate review'
      });
    } finally {
      setLoading(false);
    }
  };

  const getShopName = (shopId: string | null) => {
    if (!shopId) return 'Platform General';
    return shops.find(s => s.id === shopId)?.name || 'Shop Reference';
  };

  const toggleExpand = (id: string) => {
    setExpandedTicketIds(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const filteredTickets = useMemo(() => {
    return tickets.filter(ticket => {
      if (filter === 'all') return true;
      if (filter === 'resolved') return ticket.status === 'resolved' || ticket.status === 'closed';
      return ticket.status === filter;
    });
  }, [filter, tickets]);

  const handleStatusChange = async (
    ticket: SupportTicket,
    nextStatus: SupportTicket['status'],
    note?: string
  ) => {
    setLoading(true);
    setFeedback(null);

    try {
      const updatedTicket = await updateWebSupportTicketStatus({
        adminId,
        ticket,
        nextStatus,
        note
      });

      onTicketUpdated(updatedTicket);
      setFeedback({
        type: 'success',
        text: `Ticket "${ticket.subject}" updated to ${nextStatus.toUpperCase()}.`
      });
      setResolveTarget(null);
      setResolutionNote('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to update ticket';
      setFeedback({
        type: 'error',
        text: `Failed to update ticket: ${msg}`
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {feedback && (
        <div
          className={`inline-alert inline-alert-${feedback.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: 20 }}
        >
          <span style={{ fontWeight: 800 }}>{feedback.type === 'success' ? '✓' : '•'}</span>
          <div style={{ flex: 1 }}>{feedback.text}</div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: 'transparent', color: 'inherit', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 24
        }}
      >
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>Support Tickets &amp; Disputes</h1>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            Manage escalated barbershop disputes, compliance inquiries, and owner tickets
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {TICKET_FILTERS.map(tf => {
            const count =
              tf === 'all'
                ? tickets.length
                : tf === 'resolved'
                  ? tickets.filter(t => t.status === 'resolved' || t.status === 'closed').length
                  : tickets.filter(t => t.status === tf).length;
            const active = filter === tf;

            return (
              <button
                key={tf}
                type="button"
                onClick={() => setFilter(tf)}
                style={{
                  padding: '7px 14px',
                  borderRadius: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  textTransform: 'capitalize',
                  background: active ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                  border: active ? '1px solid var(--accent-gold-border)' : '1px solid transparent',
                  color: active ? 'var(--accent-gold-text)' : 'var(--text-secondary)'
                }}
              >
                {tf.replace('_', ' ')} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {filteredTickets.length === 0 ? (
        <div
          className="admin-card"
          style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}
        >
          No support tickets matching the active status filter.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredTickets.map(ticket => (
            <TicketItemCard
              key={ticket.id}
              ticket={ticket}
              shopName={getShopName(ticket.shop_id)}
              isExpanded={Boolean(expandedTicketIds[ticket.id])}
              loading={loading}
              onToggleExpand={() => toggleExpand(ticket.id)}
              onStartProgress={item => void handleStatusChange(item, 'in_progress')}
              onOpenResolveModal={item => {
                setResolveTarget({ ticket: item, nextStatus: 'resolved' });
                setResolutionNote('');
              }}
            />
          ))}
        </div>
      )}

      <div className="admin-card" style={{ marginTop: 24, display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
              Reported Reviews Moderation ({reportedReviews.length})
            </h3>
            <p style={{ margin: '2px 0 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Customer-flagged reviews awaiting visibility decision.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingReviews || loading}
            onClick={() => void loadReportedReviews()}
          >
            Refresh Reviews
          </button>
        </div>
        {reportedReviews.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            No reported or moderated reviews.
          </p>
        ) : (
          reportedReviews.map(rev => (
            <div
              key={rev.queue_id}
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'var(--bg-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10
              }}
            >
              <div style={{ display: 'grid', gap: 2 }}>
                <strong style={{ fontSize: 13 }}>
                  {rev.shop_name} · {rev.rating}/5 · [{rev.moderation_status}]
                </strong>
                {rev.comment ? <small>{rev.comment}</small> : null}
                {rev.report_reason ? (
                  <small style={{ color: 'var(--status-danger)' }}>
                    Reason: {rev.report_reason}
                  </small>
                ) : null}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleModerateReview(rev.queue_id, 'visible')}
                >
                  Restore Visible
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleModerateReview(rev.queue_id, 'hidden')}
                >
                  Hide Review
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {resolveTarget && (
        <ResolveTicketModal
          ticket={resolveTarget.ticket}
          nextStatus={resolveTarget.nextStatus}
          resolutionNote={resolutionNote}
          loading={loading}
          onSelectStatus={status =>
            setResolveTarget(prev => (prev ? { ...prev, nextStatus: status } : null))
          }
          onNoteChange={setResolutionNote}
          onClose={() => setResolveTarget(null)}
          onConfirm={() =>
            void handleStatusChange(resolveTarget.ticket, resolveTarget.nextStatus, resolutionNote)
          }
        />
      )}
    </div>
  );
}
