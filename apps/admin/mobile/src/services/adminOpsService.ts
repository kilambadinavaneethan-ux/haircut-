import { AuditLog, getSupabaseClient } from '@quickcut/shared';
import { AuditDateRange, PAGE_SIZE } from '../constants/admin';
import { getLocalMidnightIso } from '../utils/adminUtils';

interface TableMutationClient {
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
  };
}

export async function fetchAuditLogsPage(params: {
  actionFilter: string;
  dateRange: AuditDateRange;
  offset: number;
}): Promise<AuditLog[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .range(params.offset, params.offset + PAGE_SIZE - 1);

  if (params.actionFilter !== 'all') {
    query = query.eq('action', params.actionFilter);
  }

  if (params.dateRange !== 'all') {
    const daysAgo = params.dateRange === 'today' ? 0 : params.dateRange === '7d' ? 6 : 29;
    query = query.gte('created_at', getLocalMidnightIso(daysAgo));
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || 'Could not load audit trail.');
  }
  return (data as unknown as AuditLog[]) || [];
}

export async function setBarberActiveStatus(barberId: string, nextActive: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const barbersTable = supabase.from('barbers') as unknown as TableMutationClient;
  const { error } = await barbersTable.update({ is_active: nextActive }).eq('id', barberId);

  if (error) {
    throw new Error(error.message || 'Could not update barber status.');
  }
}

export async function markSupportTicketResolved(ticketId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const ticketsTable = supabase.from('support_tickets') as unknown as TableMutationClient;
  const { error } = await ticketsTable
    .update({
      status: 'resolved',
      updated_at: new Date().toISOString()
    })
    .eq('id', ticketId);

  if (error) {
    throw new Error(error.message || 'Failed to resolve ticket.');
  }
}
