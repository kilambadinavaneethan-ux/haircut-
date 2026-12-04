import { SupportTicket, getSupabaseClient } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';

type TicketTableOps = {
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: Error | null }>;
  };
};

export async function updateWebSupportTicketStatus(params: {
  adminId: string;
  ticket: SupportTicket;
  nextStatus: SupportTicket['status'];
  note?: string;
}): Promise<SupportTicket> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const ticketsTable = supabase.from('support_tickets') as unknown as TicketTableOps;

  const { error } = await ticketsTable
    .update({
      status: params.nextStatus,
      updated_at: now
    })
    .eq('id', params.ticket.id);

  if (error) throw error;

  await logAdminAction(
    params.adminId,
    `SUPPORT_TICKET_${params.nextStatus.toUpperCase()}`,
    'support_tickets',
    params.ticket.id,
    {
      ticket_subject: params.ticket.subject,
      previous_status: params.ticket.status,
      new_status: params.nextStatus,
      resolution_notes: params.note || 'Status updated via ticket management'
    }
  );

  return {
    ...params.ticket,
    status: params.nextStatus,
    updated_at: now
  };
}
