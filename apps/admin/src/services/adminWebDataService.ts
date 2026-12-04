import {
  AuditLog,
  Profile,
  QueueEntry,
  Service,
  Shop,
  SupportTicket,
  getSupabaseClient
} from '@quickcut/shared';

export interface AdminWebDataBundle {
  shops: Shop[];
  profiles: Profile[];
  services: Service[];
  queueEntries: QueueEntry[];
  tickets: SupportTicket[];
  logs: AuditLog[];
}

export async function fetchAdminWebPlatformData(): Promise<AdminWebDataBundle> {
  const supabase = getSupabaseClient();
  const [shopsRes, profilesRes, servicesRes, queueRes, ticketsRes, logsRes] = await Promise.all([
    supabase.from('shops').select('*').order('created_at', { ascending: false }),
    supabase.from('profiles').select('*').order('created_at', { ascending: false }),
    supabase.from('services').select('*').order('created_at', { ascending: false }),
    supabase.from('queue_entries').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('support_tickets').select('*').order('created_at', { ascending: false }),
    supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200)
  ]);

  return {
    shops: (shopsRes.data as unknown as Shop[]) || [],
    profiles: (profilesRes.data as unknown as Profile[]) || [],
    services: (servicesRes.data as unknown as Service[]) || [],
    queueEntries: (queueRes.data as unknown as QueueEntry[]) || [],
    tickets: (ticketsRes.data as unknown as SupportTicket[]) || [],
    logs: (logsRes.data as unknown as AuditLog[]) || []
  };
}

export function subscribeToAdminPlatformRealtime(callbacks: {
  onQueueInsert: (entry: QueueEntry) => void;
  onQueueUpdate: (entry: QueueEntry) => void;
  onShopUpdate: (shop: Shop) => void;
  onAuditInsert: (log: AuditLog) => void;
  onConnectionChange: (connected: boolean) => void;
}): () => void {
  const supabase = getSupabaseClient();

  const channel = supabase
    .channel('admin-platform-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'queue_entries' }, payload => {
      if (payload.eventType === 'INSERT') {
        callbacks.onQueueInsert(payload.new as QueueEntry);
      } else if (payload.eventType === 'UPDATE') {
        callbacks.onQueueUpdate(payload.new as QueueEntry);
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shops' }, payload => {
      if (payload.eventType === 'UPDATE') {
        callbacks.onShopUpdate(payload.new as Shop);
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_logs' }, payload => {
      callbacks.onAuditInsert(payload.new as AuditLog);
    })
    .subscribe(status => {
      if (status === 'SUBSCRIBED') {
        callbacks.onConnectionChange(true);
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        callbacks.onConnectionChange(false);
      }
    });

  return () => {
    supabase.removeChannel(channel);
  };
}
