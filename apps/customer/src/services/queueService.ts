import {
  type Appointment,
  callSupabaseRpc,
  Database,
  getSupabaseClient,
  logSafeDiagnostic,
  QueueEntryService,
  QueueEntryWithDetails,
  sanitizeDiagnosticText
} from '@quickcut/shared';

interface EstimatedWaitRpcResponse {
  status?: string;
  people_ahead?: number;
  estimated_minutes?: number;
}

export interface EstimatedWaitStatus {
  peopleAhead: number;
  estimatedMinutes: number;
}

export interface PendingPaymentOrder {
  id: string;
  shop_id: string;
  service_id: string | null;
  barber_id: string | null;
  amount_paise: number;
  status: 'pending' | 'refund_pending' | 'refunding' | 'paid' | 'expired' | 'refunded';
  checkout_url: string | null;
  created_at: string;
  expires_at: string;
  shop?: { name: string } | null;
}

type QueueEntryUpdate = Database['public']['Tables']['queue_entries']['Update'];

const FULL_ACTIVE_STATUSES = ['waiting', 'called', 'in_service', 'skipped'] as const;
const LEGACY_ACTIVE_STATUSES = ['waiting', 'in_service'] as const;

function isQueueStatusEnumMismatch(err: unknown): boolean {
  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const code = typeof obj.code === 'string' ? obj.code : '';
  const msg = sanitizeDiagnosticText(err);
  return code === '22P02' || /invalid input value for enum queue_status/i.test(msg);
}

export async function fetchActiveQueueEntry(
  customerId: string
): Promise<QueueEntryWithDetails | null> {
  const supabase = getSupabaseClient();
  const runQuery = (statuses: readonly string[]) =>
    supabase
      .from('queue_entries')
      .select('*, shop:shops(*), service:services(*), barber:barbers(name)')
      .eq('customer_id', customerId)
      .in('status', statuses as string[])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

  let { data, error } = await runQuery(FULL_ACTIVE_STATUSES);

  // If the backend database has not yet added 'called'/'skipped' enum values via migration 20261213000001/20261213000005,
  // gracefully retry with the base enum values so My Queue still works instead of showing a fake network error.
  if (error && isQueueStatusEnumMismatch(error)) {
    logSafeDiagnostic({
      operation: 'fetchActiveQueueEntry.enumFallback',
      code: 'QUEUE_ENUM_FALLBACK',
      dbCode: '22P02',
      sanitizedMessage: sanitizeDiagnosticText(error)
    });
    const fallback = await runQuery(LEGACY_ACTIVE_STATUSES);
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    logSafeDiagnostic({
      operation: 'fetchActiveQueueEntry',
      dbCode:
        typeof error === 'object' && error && 'code' in error
          ? String((error as { code: unknown }).code)
          : undefined,
      sanitizedMessage: sanitizeDiagnosticText(error)
    });
    throw error;
  }
  const entry = (data as unknown as QueueEntryWithDetails) || null;
  if (!entry) return null;

  try {
    const { data: svcRows } = await supabase
      .from('queue_entry_services')
      .select('*')
      .eq('queue_entry_id', entry.id)
      .order('sequence_number', { ascending: true });
    if (Array.isArray(svcRows) && svcRows.length > 0) {
      entry.services_list = svcRows as QueueEntryService[];
    }
  } catch {
    // Optional multi-service stage details unavailable in legacy snapshot
  }

  return entry;
}

export interface CustomerAppointmentItem extends Appointment {
  shop?: { name: string; address: string } | null;
  barber?: { name: string; display_name?: string | null } | null;
}

export async function fetchCustomerAppointments(
  customerId: string
): Promise<CustomerAppointmentItem[]> {
  try {
    const { data, error } = await getSupabaseClient()
      .from('appointments')
      .select('*, shop:shops(name,address), barber:barbers(name,display_name)')
      .eq('customer_id', customerId)
      .order('appointment_start', { ascending: false })
      .limit(20);
    if (error || !Array.isArray(data)) return [];
    return data as unknown as CustomerAppointmentItem[];
  } catch {
    return [];
  }
}

export async function cancelCustomerAppointment(appointmentId: string): Promise<void> {
  const { error } = await callSupabaseRpc('cancel_salon_appointment', {
    p_appointment_id: appointmentId,
    p_reason: 'Cancelled by customer'
  });
  if (error) {
    throw new Error(sanitizeDiagnosticText(error));
  }
}

export async function fetchPendingCheckoutOrder(
  customerId: string
): Promise<PendingPaymentOrder | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('payment_orders')
    .select(
      'id,shop_id,service_id,barber_id,amount_paise,status,checkout_url,created_at,expires_at,shop:shops(name)'
    )
    .eq('customer_id', customerId)
    .in('status', ['pending', 'refund_pending', 'refunding'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logSafeDiagnostic({
      operation: 'fetchPendingCheckoutOrder',
      dbCode:
        typeof error === 'object' && error && 'code' in error
          ? String((error as { code: unknown }).code)
          : undefined,
      sanitizedMessage: sanitizeDiagnosticText(error)
    });
    return null;
  }

  const row = (data as unknown as PendingPaymentOrder) || null;
  if (!row) return null;
  if (row.status === 'pending' && Date.parse(row.expires_at) <= Date.now()) {
    return null;
  }
  return row;
}

export async function tryRefreshCustomerSession(): Promise<boolean> {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.refreshSession();
    return !error && Boolean(data.session?.user);
  } catch {
    return false;
  }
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
    !['waiting', 'called', 'no_active_barbers'].includes(rpcData.status ?? '') ||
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
      shop_reviews(rating, comment),service:services(name), final_price_paise, fee_paise, shop_id, customer_id
    `
    )
    .eq('customer_id', customerId)
    .in('status', ['completed', 'cancelled', 'no_show'])
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as unknown as QueueEntryWithDetails[]) || [];
}
