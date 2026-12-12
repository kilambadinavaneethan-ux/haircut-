import { Database, getSupabaseClient, QueueEntryWithDetails } from '@quickcut/shared';

interface EstimatedWaitRpcResponse {
  status?: string;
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
    .select('*, shop:shops(*), service:services(*), barber:barbers(name)')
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

  if (
    rpcError ||
    !rpcData ||
    !['waiting', 'no_active_barbers'].includes(rpcData.status ?? '') ||
    rpcData.people_ahead == null ||
    !Number.isSafeInteger(rpcData.people_ahead) ||
    rpcData.people_ahead < 0 ||
    rpcData.estimated_minutes == null ||
    !Number.isFinite(rpcData.estimated_minutes)
  )
    throw new Error('Live wait unavailable');
  return { peopleAhead: rpcData.people_ahead, estimatedMinutes: rpcData.estimated_minutes };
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
      shop_reviews(rating),service:services(name), final_price_paise, fee_paise, shop_id, customer_id
    `
    )
    .eq('customer_id', customerId)
    .in('status', ['completed', 'cancelled', 'no_show'])
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as unknown as QueueEntryWithDetails[]) || [];
}
