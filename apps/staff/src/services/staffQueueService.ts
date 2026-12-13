import {
  addShopWalkinCustomer,
  fetchShopQueueEntries,
  getSupabaseClient,
  parseQueueQRPayload,
  QueueEntryWithDetails
} from '@quickcut/shared';

interface RpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

export async function logStaffAuditEvent(
  userId: string,
  action: string,
  entityId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;
  try {
    const { error: rpcError } = await rpcClient.rpc('log_staff_audit_event', {
      p_action: action,
      p_entity_id: entityId,
      p_payload: payload
    });
    if (!rpcError) return;

    const { error } = await (
      supabase.from('audit_logs') as unknown as {
        insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
      }
    ).insert({
      user_id: userId,
      action,
      entity_type: 'queue_entries',
      entity_id: entityId,
      payload
    });

    if (error) {
      console.warn('Audit logging failed:', error.message || error);
    }
  } catch (err) {
    console.warn('Audit logging exception:', err);
  }
}

export async function fetchTodayQueue(shopId: string): Promise<QueueEntryWithDetails[]> {
  return fetchShopQueueEntries({
    shopId,
    statuses: ['waiting', 'called', 'skipped', 'in_service']
  });
}

export async function callQueueEntry(
  userId: string,
  entry: QueueEntryWithDetails,
  barberId?: string | null
): Promise<void> {
  const rpcClient = getSupabaseClient() as unknown as RpcClient;
  const { error } = await rpcClient.rpc('call_queue_entry', {
    p_entry_id: entry.id,
    p_barber_id: barberId ?? entry.barber_id ?? null
  });
  if (error) throw new Error(error.message || 'Could not call customer');
  await logStaffAuditEvent(userId, 'CUSTOMER_CALLED', entry.id, {
    queue_number: entry.queue_number
  });
}

export async function skipQueueEntry(userId: string, entry: QueueEntryWithDetails): Promise<void> {
  const rpcClient = getSupabaseClient() as unknown as RpcClient;
  const { error } = await rpcClient.rpc('skip_queue_entry', { p_entry_id: entry.id });
  if (error) throw new Error(error.message || 'Could not skip customer');
  await logStaffAuditEvent(userId, 'CUSTOMER_SKIPPED', entry.id, {
    queue_number: entry.queue_number
  });
}

export async function recallSkippedEntry(
  userId: string,
  entry: QueueEntryWithDetails
): Promise<void> {
  const rpcClient = getSupabaseClient() as unknown as RpcClient;
  const { error } = await rpcClient.rpc('recall_skipped_entry', { p_entry_id: entry.id });
  if (error) throw new Error(error.message || 'Could not recall customer');
  await logStaffAuditEvent(userId, 'CUSTOMER_RECALLED', entry.id, {
    queue_number: entry.queue_number
  });
}

export async function fetchStaffBreakHistory(userId: string, shopId: string) {
  const { data, error } = await getSupabaseClient()
    .from('staff_breaks')
    .select('id,kind,started_at,ended_at')
    .eq('user_id', userId)
    .eq('shop_id', shopId)
    .order('started_at', { ascending: false })
    .limit(15);
  if (error || !data) return [];
  return data as { id: string; kind: string; started_at: string; ended_at: string | null }[];
}

export function subscribeToStaffShopQueue(shopId: string, onChange: () => void): () => void {
  const supabase = getSupabaseClient();
  const channel = supabase
    .channel(`staff-realtime-${shopId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'queue_entries',
        filter: `shop_id=eq.${shopId}`
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function startQueueService(
  userId: string,
  entry: QueueEntryWithDetails
): Promise<void> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;

  const { error } = await rpcClient.rpc('start_service_atomic', {
    p_entry_id: entry.id,
    p_barber_id: entry.barber_id || null
  });

  if (error) {
    throw new Error(error.message || 'Could not start service');
  }

  await logStaffAuditEvent(userId, 'SERVICE_STARTED', entry.id, {
    queue_number: entry.queue_number,
    previous_status: entry.status,
    new_status: 'in_service'
  });
}

export async function completeQueueService(
  userId: string,
  entry: QueueEntryWithDetails,
  method: 'cash' | 'upi' | 'unpaid',
  feeCollected: boolean
): Promise<void> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;

  const { error } = await rpcClient.rpc('complete_with_collection', {
    p_entry_id: entry.id,
    p_method: method,
    p_fee_collected: feeCollected
  });
  if (error) throw new Error(error.message || 'Collection failed');
  await logStaffAuditEvent(userId, 'SERVICE_COMPLETED', entry.id, {
    queue_number: entry.queue_number,
    is_walkin: entry.is_walkin,
    has_checked_in: !!entry.checked_in_at
  });
}

export async function updateQueueEntryStatus(
  userId: string,
  entry: QueueEntryWithDetails,
  nextStatus: 'cancelled' | 'no_show',
  auditAction: 'QUEUE_ENTRY_CANCELLED_BY_STAFF' | 'CUSTOMER_MARKED_NO_SHOW'
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await (
    supabase.from('queue_entries') as unknown as {
      update: (values: Record<string, unknown>) => {
        eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
      };
    }
  )
    .update({ status: nextStatus })
    .eq('id', entry.id);

  if (error) {
    throw new Error(error.message || `Could not mark ${nextStatus}`);
  }

  await logStaffAuditEvent(userId, auditAction, entry.id, {
    queue_number: entry.queue_number
  });
}

export async function addWalkinCustomer(
  userId: string,
  shopId: string,
  guestName: string,
  serviceId: string,
  customerId?: string | null
): Promise<void> {
  const data = await addShopWalkinCustomer({
    shopId,
    serviceId,
    guestName,
    customerId: customerId || null
  });

  await logStaffAuditEvent(userId, 'WALKIN_CUSTOMER_ADDED', data.id, {
    queue_number: data.queue_number,

    customer_id: data.customer_id,
    is_walkin: true,
    is_billable: false
  });
}

export async function verifyQueueQRCheckin(
  userId: string,
  shopId: string,
  queue: QueueEntryWithDetails[],
  targetEntryForQR: QueueEntryWithDetails | null,
  codeOrToken: string
): Promise<void> {
  const trimmed = codeOrToken.trim();
  const parsedQR = parseQueueQRPayload(trimmed);

  if (parsedQR && parsedQR.shopId !== shopId) {
    throw new Error('This QR pass belongs to another barber shop.');
  }

  const target =
    targetEntryForQR ||
    (parsedQR
      ? queue.find(e => e.id === parsedQR.entryId)
      : queue.find(e => e.qr_code_token.toLowerCase() === trimmed.toLowerCase()));

  if (!target) {
    throw new Error('No waiting ticket matched the provided QR pass.');
  }

  if (target.shop_id !== shopId) {
    throw new Error('Ticket does not belong to your shop.');
  }

  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;
  const { error } = await rpcClient.rpc('verify_qr_checkin', {
    p_entry_id: target.id,
    p_qr_token: trimmed
  });

  if (error) {
    throw new Error(error.message || 'Could not verify check-in');
  }

  await logStaffAuditEvent(userId, 'CUSTOMER_QR_CHECKED_IN', target.id, {
    queue_number: target.queue_number,
    verified_by_staff: true
  });
}
