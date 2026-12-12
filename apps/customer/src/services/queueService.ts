import {
  calculateEstimatedWaitTime,
  Database,
  getSupabaseClient,
  QueueEntry,
  QueueEntryWithDetails,
  Service
} from '@quickcut/shared';

interface EstimatedWaitRpcResponse {
  people_ahead?: number;
  estimated_minutes?: number;
}

export interface EstimatedWaitStatus {
  peopleAhead: number;
  estimatedMinutes: number;
}

type QueueEntryUpdate = Database['public']['Tables']['queue_entries']['Update'];

export async function fetchActiveQueueEntry(
  customerId: string
): Promise<QueueEntryWithDetails | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('queue_entries')
    .select('*, shop:shops(*), service:services(*)')
    .eq('customer_id', customerId)
    .in('status', ['waiting', 'in_service'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return (data as unknown as QueueEntryWithDetails) || null;
}

export async function fetchEstimatedWait(
  activeEntry: QueueEntryWithDetails
): Promise<EstimatedWaitStatus> {
  const supabase = getSupabaseClient();

  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: { target_queue_entry_id: string }
    ) => Promise<{ data: EstimatedWaitRpcResponse | null; error: unknown }>;
  };

  const { data: rpcData, error: rpcError } = await rpcClient.rpc('get_estimated_wait_time', {
    target_queue_entry_id: activeEntry.id
  });

  if (!rpcError && rpcData) {
    return {
      peopleAhead: rpcData.people_ahead || 0,
      estimatedMinutes: rpcData.estimated_minutes ?? 0
    };
  }

  const [{ data: queueData }, { data: servicesData }] = await Promise.all([
    supabase
      .from('queue_entries')
      .select('*')
      .eq('shop_id', activeEntry.shop_id)
      .in('status', ['waiting', 'in_service']),
    supabase.from('services').select('id, avg_minutes').eq('shop_id', activeEntry.shop_id)
  ]);

  const servicesMap: Record<string, Pick<Service, 'id' | 'avg_minutes'>> = {};
  ((servicesData as Pick<Service, 'id' | 'avg_minutes'>[] | null) || []).forEach(service => {
    servicesMap[service.id] = service;
  });

  const shopWithBarbers = activeEntry.shop as
    (typeof activeEntry.shop & { active_barbers_count?: number }) | undefined;
  const barberCount = shopWithBarbers?.active_barbers_count || 1;
  const calc = calculateEstimatedWaitTime({
    targetEntryId: activeEntry.id,
    queueEntries: (queueData as unknown as QueueEntry[]) || [activeEntry],
    servicesMap,
    activeBarberCount: barberCount
  });

  return {
    peopleAhead: calc.peopleAhead,
    estimatedMinutes: calc.estimatedMinutes
  };
}

export function subscribeToShopQueue(shopId: string, onQueueChange: () => void): () => void {
  const supabase = getSupabaseClient();
  const channel = supabase
    .channel(`shop-queue-${shopId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'queue_entries',
        filter: `shop_id=eq.${shopId}`
      },
      () => {
        onQueueChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export function subscribeToCustomerQueue(
  customerId: string,
  onQueueChange: () => void
): () => void {
  const supabase = getSupabaseClient();
  const channel = supabase
    .channel(`customer-queue-${customerId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'queue_entries',
        filter: `customer_id=eq.${customerId}`
      },
      () => {
        onQueueChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function cancelQueueEntry(entryId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const updateClient = supabase as unknown as {
    from: (table: 'queue_entries') => {
      update: (values: QueueEntryUpdate) => {
        eq: (column: string, value: string) => Promise<{ error: Error | null }>;
      };
    };
  };

  const { error } = await updateClient
    .from('queue_entries')
    .update({ status: 'cancelled' })
    .eq('id', entryId);

  if (error) throw error;
}

export async function fetchVisitHistory(customerId: string): Promise<QueueEntryWithDetails[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('queue_entries')
    .select(
      `
      id,
      queue_number,
      status,
      checked_in_at,
      completed_at,
      created_at,
      shop:shops(name, address),
      service:services(name, price)
    `
    )
    .eq('customer_id', customerId)
    .in('status', ['completed', 'cancelled', 'no_show'])
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as unknown as QueueEntryWithDetails[]) || [];
}
