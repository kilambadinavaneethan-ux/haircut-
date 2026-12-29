import {
  type Appointment,
  type AppointmentService,
  type Barber,
  callSupabaseRpc,
  Database,
  formatAppointmentActionError,
  getSupabaseClient,
  isAppointmentPastDue,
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
  estimateUnavailable: boolean;
}

export type QueueSyncState = 'updating' | 'live' | 'reconnecting' | 'offline';

export type QueueTicket = QueueEntryWithDetails & {
  payment_order_id?: string | null;
  booking_payment_status?: string | null;
  service_paid_online_paise?: number | null;
  amount_due_at_salon_paise?: number | null;
  salon_collected_paise?: number | null;
  payment_order?: {
    status: string;
    wallet_cash_used_paise: number;
    wallet_credits_used_paise: number;
  };
};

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

export async function fetchActiveQueueEntry(customerId: string): Promise<QueueTicket | null> {
  const supabase = getSupabaseClient();
  const runQuery = (statuses: readonly string[], barberSelect: string) =>
    supabase
      .from('queue_entries')
      .select(`*, shop:shops(*), service:services(*), barber:barbers(${barberSelect})`)
      .eq('customer_id', customerId)
      .in('status', statuses as string[])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

  let { data, error } = await runQuery(FULL_ACTIVE_STATUSES, '*');

  if (error && isMissingTableOrColumnError(error)) {
    const fallbackCols = await runQuery(FULL_ACTIVE_STATUSES, 'name');
    data = fallbackCols.data;
    error = fallbackCols.error;
  }

  // If the backend database has not yet added 'called'/'skipped' enum values via migration 20261213000001/20261213000005,
  // gracefully retry with the base enum values so My Queue still works instead of showing a fake network error.
  if (error && isQueueStatusEnumMismatch(error)) {
    logSafeDiagnostic({
      operation: 'fetchActiveQueueEntry.enumFallback',
      code: 'QUEUE_ENUM_FALLBACK',
      dbCode: '22P02',
      sanitizedMessage: sanitizeDiagnosticText(error)
    });
    const fallback = await runQuery(LEGACY_ACTIVE_STATUSES, 'name');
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
  const entry = (data as unknown as QueueTicket) || null;
  if (!entry) return null;

  await Promise.all([attachQueueEntryServices([entry]), attachWalletOrder(entry, customerId)]);
  return entry;
}

async function attachWalletOrder(entry: QueueTicket, customerId: string) {
  try {
    const query = getSupabaseClient()
      .from('payment_orders')
      .select('status,wallet_cash_used_paise,wallet_credits_used_paise')
      .eq('customer_id', customerId);
    const { data, error } = await query
      .eq(entry.payment_order_id ? 'id' : 'queue_id', entry.payment_order_id ?? entry.id)
      .maybeSingle();
    if (!error && data) {
      entry.payment_order = data as unknown as QueueTicket['payment_order'];
    }
  } catch {
    // Optional on older deployments. Never infer wallet usage from the total.
  }
}

export async function fetchQueueEntryById(entryId: string): Promise<QueueEntryWithDetails | null> {
  if (!entryId) return null;
  try {
    const { data, error } = await getSupabaseClient()
      .from('queue_entries')
      .select('*, shop:shops(*), service:services(*), barber:barbers(id,name,display_name)')
      .eq('id', entryId)
      .maybeSingle();
    if (error || !data) return null;
    const entry = data as unknown as QueueEntryWithDetails;
    await attachQueueEntryServices([entry]);
    return entry;
  } catch {
    return null;
  }
}

export async function fetchShopBarbersForQueue(shopId: string): Promise<Barber[]> {
  if (!shopId) return [];
  try {
    const { data, error } = await getSupabaseClient()
      .from('barbers')
      .select('*')
      .eq('shop_id', shopId)
      .eq('is_active', true);
    if (error || !Array.isArray(data)) return [];
    return data as unknown as Barber[];
  } catch {
    return [];
  }
}

type BookingImages = {
  logo_url?: string | null;
  logo_path?: string | null;
  logo_status?: string | null;
  cover_photo_url?: string | null;
  cover_photo_path?: string | null;
  cover_photo_status?: string | null;
};
const SHOP_IMAGES =
  'logo_url,logo_path,logo_status,cover_photo_url,cover_photo_path,cover_photo_status';

export interface CustomerAppointmentItem extends Appointment {
  shop?: ({ name: string; address: string; timezone?: string | null } & BookingImages) | null;
  barber?: { name: string; display_name?: string | null } | null;
  appointment_services?: AppointmentService[];
}

function isMissingTableOrColumnError(err: unknown): boolean {
  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const code = typeof obj.code === 'string' ? obj.code : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST200'
  );
}

export async function fetchCustomerAppointments(
  customerId: string,
  strict = false
): Promise<CustomerAppointmentItem[]> {
  const supabase = getSupabaseClient();
  const selects = [
    `*, shop:shops(name,address,timezone,${SHOP_IMAGES}), barber:barbers(name,display_name)`,
    '*, shop:shops(name,address,timezone), barber:barbers(name,display_name)',
    '*, shop:shops(name,address), barber:barbers(name)',
    '*'
  ];

  let items: CustomerAppointmentItem[] | null = null;
  let lastError: unknown = null;

  for (const selectFields of selects) {
    const { data, error } = await supabase
      .from('appointments')
      .select(selectFields)
      .eq('customer_id', customerId)
      .order('appointment_start', { ascending: false })
      .limit(50);

    if (!error && Array.isArray(data)) {
      items = data as unknown as CustomerAppointmentItem[];
      break;
    }
    lastError = error;
    if (error && !isMissingTableOrColumnError(error)) {
      break;
    }
  }

  if (!items) {
    if (lastError) {
      const obj =
        typeof lastError === 'object' && lastError !== null
          ? (lastError as Record<string, unknown>)
          : {};
      const code = typeof obj.code === 'string' ? obj.code : '';
      if (code === '42P01' || code === 'PGRST205') {
        return [];
      }
      logSafeDiagnostic({
        operation: 'fetchCustomerAppointments',
        dbCode: code || undefined,
        sanitizedMessage: sanitizeDiagnosticText(lastError)
      });
      if (strict) throw lastError;
    }
    return [];
  }

  const apptIds = items.map(a => a.id).filter(Boolean);
  if (apptIds.length > 0) {
    try {
      const { data: svcRows } = await supabase
        .from('appointment_services')
        .select('*')
        .in('appointment_id', apptIds)
        .order('sequence_number', { ascending: true });
      if (Array.isArray(svcRows)) {
        const byAppt = new Map<string, AppointmentService[]>();
        for (const row of svcRows as unknown as AppointmentService[]) {
          const list = byAppt.get(row.appointment_id) ?? [];
          list.push(row);
          byAppt.set(row.appointment_id, list);
        }
        for (const item of items) {
          const lines = byAppt.get(item.id);
          if (lines && lines.length > 0) {
            item.appointment_services = lines;
          }
        }
      }
    } catch {
      // Optional multi-service breakdown unavailable
    }
  }

  return items;
}

export async function fetchNextUpcomingAppointment(
  customerId: string
): Promise<CustomerAppointmentItem | null> {
  return (await fetchUpcomingAppointments(customerId))[0] ?? null;
}

export async function fetchUpcomingAppointments(customerId: string) {
  const appointments = await fetchCustomerAppointments(customerId, true);
  return appointments
    .filter(appt => {
      if (
        appt.appointment_status !== 'confirmed' &&
        appt.appointment_status !== 'pending_payment' &&
        appt.appointment_status !== 'checked_in' &&
        appt.appointment_status !== 'in_service'
      ) {
        return false;
      }
      return !isAppointmentPastDue(appt, appt.shop?.timezone || 'Asia/Kolkata');
    })
    .sort(
      (a, b) => (Date.parse(a.appointment_start) || 0) - (Date.parse(b.appointment_start) || 0)
    );
}

export async function cancelCustomerAppointment(appointmentId: string): Promise<void> {
  const { error } = await callSupabaseRpc('cancel_salon_appointment', {
    p_appointment_id: appointmentId,
    p_reason: 'Cancelled by customer'
  });
  if (error) {
    throw new Error(formatAppointmentActionError(error, 'cancelled'));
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

  if (rpcError) throw rpcError;
  if (
    !rpcData ||
    !['waiting', 'called', 'no_active_barbers'].includes(rpcData.status ?? '') ||
    rpcData.people_ahead == null ||
    !Number.isSafeInteger(rpcData.people_ahead) ||
    rpcData.people_ahead < 0 ||
    rpcData.estimated_minutes == null ||
    !Number.isFinite(rpcData.estimated_minutes)
  )
    throw new Error('Live wait unavailable');
  return {
    peopleAhead: rpcData.people_ahead,
    estimatedMinutes: rpcData.estimated_minutes,
    estimateUnavailable: rpcData.status === 'no_active_barbers'
  };
}

export function subscribeToShopQueue(
  shopId: string,
  onQueueChange: (servicesChanged: boolean) => void,
  onConnected?: (connected: boolean) => void
): () => void {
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
        onQueueChange(false);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'queue_entry_services',
        filter: `shop_id=eq.${shopId}`
      },
      () => {
        onQueueChange(true);
      }
    )
    .subscribe(status => onConnected?.(status === 'SUBSCRIBED'));

  return () => {
    supabase.removeChannel(channel);
  };
}

export function subscribeToCustomerQueue(
  customerId: string,
  onQueueChange: () => void,
  onConnected?: (connected: boolean) => void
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
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'appointments',
        filter: `customer_id=eq.${customerId}`
      },
      () => {
        onQueueChange();
      }
    )
    .subscribe(status => onConnected?.(status === 'SUBSCRIBED'));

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

export interface HistoryPaymentOrderItem {
  id: string;
  shop_id: string;
  service_id: string | null;
  barber_id: string | null;
  amount_paise: number;
  status: string;
  created_at: string;
  checkout_url: string | null;
  expires_at: string;
  appointment_id: string | null;
  queue_id: string | null;
  shop: { name: string; address?: string | null; timezone?: string | null } | null;
  service: { name: string; avg_minutes?: number | null } | null;
}

export async function fetchCustomerPaymentOrders(
  customerId: string
): Promise<HistoryPaymentOrderItem[]> {
  const supabase = getSupabaseClient();
  const selects = [
    'id,shop_id,service_id,barber_id,amount_paise,status,created_at,checkout_url,expires_at,appointment_id,queue_id,shop:shops(name,address,timezone),service:services(name,avg_minutes)',
    'id,shop_id,service_id,barber_id,amount_paise,status,created_at,checkout_url,expires_at,shop:shops(name),service:services(name)'
  ];

  for (const selectFields of selects) {
    try {
      const { data, error } = await supabase
        .from('payment_orders')
        .select(selectFields)
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false })
        .limit(25);
      if (!error && Array.isArray(data)) {
        return data as unknown as HistoryPaymentOrderItem[];
      }
      if (error && !isMissingTableOrColumnError(error)) {
        break;
      }
    } catch {
      break;
    }
  }
  return [];
}

async function attachQueueEntryServices(entries: QueueEntryWithDetails[]): Promise<void> {
  const entryIds = entries.map(e => e.id).filter(Boolean);
  if (entryIds.length === 0) return;
  try {
    const { data: svcRows } = await getSupabaseClient()
      .from('queue_entry_services')
      .select('*')
      .in('queue_entry_id', entryIds)
      .order('sequence_number', { ascending: true });
    if (Array.isArray(svcRows)) {
      const byEntry = new Map<string, QueueEntryService[]>();
      for (const row of svcRows as unknown as QueueEntryService[]) {
        const list = byEntry.get(row.queue_entry_id) ?? [];
        list.push(row);
        byEntry.set(row.queue_entry_id, list);
      }
      for (const entry of entries) {
        const list = byEntry.get(entry.id);
        if (list && list.length > 0) {
          entry.services_list = list;
        }
      }
    }
  } catch {
    // Optional multi-service details unavailable in legacy snapshot
  }
}

const QUEUE_RICH_SELECT = `
  id,
  queue_number,
  status,
  qr_code_token,
  checked_in_at,
  completed_at,
  created_at,
  service_id,
  barber_id,
  shop_id,
  customer_id,
  original_price_paise,
  discount_paise,
  final_price_paise,
  fee_paise,
  payment_method,
  payment_status,
  shop:shops(name, address, timezone),
  barber:barbers(name, display_name),
  shop_reviews(rating, comment),
  service:services(name, avg_minutes)
`;

const QUEUE_WITH_IMAGES = QUEUE_RICH_SELECT.replace(
  'shops(name, address, timezone)',
  `shops(name,address,timezone,${SHOP_IMAGES})`
);

const QUEUE_CORE_SELECT = `
  id,
  queue_number,
  status,
  qr_code_token,
  checked_in_at,
  completed_at,
  created_at,
  service_id,
  barber_id,
  shop_id,
  customer_id,
  final_price_paise,
  fee_paise,
  shop:shops(name, address),
  barber:barbers(name),
  shop_reviews(rating, comment),
  service:services(name)
`;

export async function fetchActiveQueueBookingsForHistory(
  customerId: string
): Promise<QueueEntryWithDetails[]> {
  const supabase = getSupabaseClient();
  const statusSets = [FULL_ACTIVE_STATUSES, LEGACY_ACTIVE_STATUSES] as const;
  const selectSets = [QUEUE_WITH_IMAGES, QUEUE_RICH_SELECT, QUEUE_CORE_SELECT] as const;

  for (const statuses of statusSets) {
    for (const selectClause of selectSets) {
      const { data, error } = await supabase
        .from('queue_entries')
        .select(selectClause)
        .eq('customer_id', customerId)
        .in('status', statuses as unknown as string[])
        .order('created_at', { ascending: true })
        .limit(10);

      if (!error && Array.isArray(data)) {
        const entries = data as unknown as QueueEntryWithDetails[];
        await attachQueueEntryServices(entries);
        return entries;
      }
      if (error && isQueueStatusEnumMismatch(error)) {
        break;
      }
      if (error && !isMissingTableOrColumnError(error)) {
        return [];
      }
    }
  }
  return [];
}

export async function saveVisitReview(params: {
  queueId: string;
  shopId: string;
  rating: number;
  comment: string;
  isUpdate: boolean;
}): Promise<{ rating: number; comment: string }> {
  const cleanRating = Math.round(params.rating);
  if (cleanRating < 1 || cleanRating > 5) {
    throw new Error('Please choose a rating between 1 and 5 stars.');
  }
  const cleanComment = params.comment.trim();
  const supabase = getSupabaseClient();

  if (params.isUpdate) {
    const { error } = await supabase
      .from('shop_reviews')
      .update({
        rating: cleanRating,
        comment: cleanComment || null,
        updated_at: new Date().toISOString()
      } as never)
      .eq('queue_id', params.queueId);
    if (error) {
      throw new Error(sanitizeDiagnosticText(error));
    }
  } else {
    const { error } = await supabase.from('shop_reviews').insert({
      queue_id: params.queueId,
      shop_id: params.shopId,
      rating: cleanRating,
      comment: cleanComment || null
    } as never);
    if (error) {
      throw new Error(sanitizeDiagnosticText(error));
    }
  }

  return { rating: cleanRating, comment: cleanComment };
}

export async function fetchVisitHistory(
  customerId: string,
  options: { offset?: number; limit?: number } = {}
): Promise<QueueEntryWithDetails[]> {
  const { offset = 0, limit = 25 } = options;
  const supabase = getSupabaseClient();
  const selectSets = [QUEUE_WITH_IMAGES, QUEUE_RICH_SELECT, QUEUE_CORE_SELECT] as const;
  let lastError: unknown = null;

  for (const selectClause of selectSets) {
    const { data, error } = await supabase
      .from('queue_entries')
      .select(selectClause)
      .eq('customer_id', customerId)
      .in('status', ['completed', 'cancelled', 'no_show'])
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (!error && Array.isArray(data)) {
      const entries = data as unknown as QueueEntryWithDetails[];
      await attachQueueEntryServices(entries);
      return entries;
    }
    lastError = error;
    if (error && !isMissingTableOrColumnError(error)) {
      throw error;
    }
  }

  if (lastError) throw lastError;
  return [];
}
