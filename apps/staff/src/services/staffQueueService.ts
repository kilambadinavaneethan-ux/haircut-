import {
  addShopWalkinCustomer,
  type Appointment,
  type AppointmentService,
  type Barber,
  callSupabaseRpc,
  fetchShopQueueEntries,
  filterUpcomingShopAppointments,
  formatAppointmentActionError,
  getSupabaseClient,
  parseQueueQRPayload,
  type QueueEntryService,
  QueueEntryWithDetails,
  splitShopAppointments
} from '@quickcut/shared';

export interface StaffAppointmentItem extends Appointment {
  customer?: {
    full_name?: string | null;
    customer_code?: string | null;
    hide_name_from_shop?: boolean | null;
  } | null;
  barber?: { name?: string | null; display_name?: string | null } | null;
  appointment_services?: AppointmentService[];
}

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
  const entries = await fetchShopQueueEntries({
    shopId,
    statuses: ['waiting', 'called', 'skipped', 'in_service']
  });

  if (entries.length === 0) return entries;
  try {
    const ids = entries.map(e => e.id);
    const { data, error } = await getSupabaseClient()
      .from('queue_entry_services')
      .select('*')
      .in('queue_entry_id', ids)
      .order('sequence_number', { ascending: true });
    if (!error && Array.isArray(data)) {
      const grouped = new Map<string, QueueEntryService[]>();
      for (const row of data as QueueEntryService[]) {
        const list = grouped.get(row.queue_entry_id) ?? [];
        list.push(row);
        grouped.set(row.queue_entry_id, list);
      }
      return entries.map(e => ({
        ...e,
        services_list: grouped.get(e.id) ?? e.services_list
      }));
    }
  } catch {
    // Legacy schema fallback
  }
  return entries;
}

export async function fetchRawShopAppointments(shopId: string): Promise<StaffAppointmentItem[]> {
  const supabase = getSupabaseClient();
  const minWindowIso = new Date(Date.now() - 24 * 3600_000).toISOString();
  const selects = [
    '*, customer:profiles(full_name,customer_code,hide_name_from_shop), barber:barbers(name,display_name)',
    '*, barber:barbers(name)',
    '*'
  ];

  let items: StaffAppointmentItem[] | null = null;
  for (const selectFields of selects) {
    try {
      const { data, error } = await supabase
        .from('appointments')
        .select(selectFields)
        .eq('shop_id', shopId)
        .in('appointment_status', ['confirmed', 'checked_in', 'in_service'])
        .gte('appointment_end', minWindowIso)
        .order('appointment_start', { ascending: true })
        .limit(60);
      if (!error && Array.isArray(data)) {
        items = data as unknown as StaffAppointmentItem[];
        break;
      }
    } catch {
      // Retry simpler select
    }
  }

  if (!items) return [];

  const apptIds = items.map(a => a.id).filter(Boolean);
  if (apptIds.length > 0) {
    try {
      const { data: svcRows } = await supabase
        .from('appointment_services')
        .select('*')
        .in('appointment_id', apptIds)
        .order('sequence_number', { ascending: true });
      if (Array.isArray(svcRows)) {
        const grouped = new Map<string, AppointmentService[]>();
        for (const row of svcRows as unknown as AppointmentService[]) {
          const list = grouped.get(row.appointment_id) ?? [];
          list.push(row);
          grouped.set(row.appointment_id, list);
        }
        items = items.map(appt => ({
          ...appt,
          appointment_services: grouped.get(appt.id) ?? appt.appointment_services
        }));
      }
    } catch {
      // Optional multi-service breakdown unavailable
    }
  }

  return items;
}

export async function fetchTodayShopAppointments(
  shopId: string,
  shopTimezone: string = 'Asia/Kolkata',
  graceMinutes: number = 15
): Promise<StaffAppointmentItem[]> {
  const items = await fetchRawShopAppointments(shopId);
  return filterUpcomingShopAppointments(items, shopTimezone, Date.now(), graceMinutes);
}

export async function fetchShopAppointmentsGrouped(
  shopId: string,
  shopTimezone: string = 'Asia/Kolkata',
  graceMinutes: number = 15
): Promise<{ upcoming: StaffAppointmentItem[]; overdue: StaffAppointmentItem[] }> {
  const items = await fetchRawShopAppointments(shopId);
  return splitShopAppointments(items, shopTimezone, Date.now(), graceMinutes);
}

export async function updateStaffAppointmentStatus(
  userId: string,
  appointmentId: string,
  nextStatus: 'checked_in' | 'in_service' | 'completed' | 'no_show' | 'cancelled',
  barberId?: string | null
): Promise<void> {
  const { error } = await callSupabaseRpc('owner_update_appointment_status', {
    p_appointment_id: appointmentId,
    p_next_status: nextStatus,
    p_barber_id: barberId ?? null
  });
  if (error) {
    throw new Error(formatAppointmentActionError(error, nextStatus));
  }
  await logStaffAuditEvent(userId, 'APPOINTMENT_STATUS_UPDATED', appointmentId, {
    next_status: nextStatus,
    barber_id: barberId ?? null
  });
}

export async function fetchShopStylists(shopId: string): Promise<Barber[]> {
  try {
    const { data, error } = await getSupabaseClient()
      .from('barbers')
      .select('*')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .order('name');
    if (error || !Array.isArray(data)) return [];
    return data as Barber[];
  } catch {
    return [];
  }
}

export async function advanceServiceStage(
  userId: string,
  entryServiceId: string,
  status: 'in_progress' | 'completed',
  nextStylistId?: string | null
): Promise<{ remaining_stages: number; ready_to_complete_booking: boolean }> {
  const { data, error } = await callSupabaseRpc<{
    remaining_stages?: number;
    ready_to_complete_booking?: boolean;
  }>('update_booking_service_stage', {
    p_entry_service_id: entryServiceId,
    p_status: status,
    p_next_stylist_id: nextStylistId ?? null
  });
  if (error) {
    const msg =
      typeof error === 'object' && error && 'message' in error
        ? String((error as { message?: string }).message)
        : 'Could not update service stage';
    throw new Error(msg);
  }
  await logStaffAuditEvent(userId, 'SERVICE_STAGE_UPDATED', entryServiceId, {
    status,
    next_stylist_id: nextStylistId ?? null
  });
  return {
    remaining_stages: Number(data?.remaining_stages ?? 0),
    ready_to_complete_booking: Boolean(data?.ready_to_complete_booking)
  };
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
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'appointments',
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

export async function reassignQueueEntryStylist(
  userId: string,
  entry: QueueEntryWithDetails,
  barberId: string | null
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await (
    supabase.from('queue_entries') as unknown as {
      update: (values: Record<string, unknown>) => {
        eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
      };
    }
  )
    .update({ barber_id: barberId })
    .eq('id', entry.id);

  if (error) {
    throw new Error(error.message || 'Could not reassign stylist');
  }

  await logStaffAuditEvent(userId, 'QUEUE_STYLIST_REASSIGNED', entry.id, {
    queue_number: entry.queue_number,
    barber_id: barberId
  });
}

export async function reportQueueIssue(
  userId: string,
  entry: QueueEntryWithDetails,
  reason: string
): Promise<void> {
  await logStaffAuditEvent(userId, 'STAFF_REPORTED_ISSUE', entry.id, {
    queue_number: entry.queue_number,
    reason
  });
}

export async function addWalkinCustomer(
  userId: string,
  shopId: string,
  guestName: string,
  serviceId: string,
  customerId?: string | null,
  serviceIds?: string[],
  barberId?: string | null
): Promise<void> {
  if ((Array.isArray(serviceIds) && serviceIds.length > 1) || barberId) {
    const resolvedIds =
      Array.isArray(serviceIds) && serviceIds.length > 0 ? serviceIds : [serviceId];
    const { data, error } = await callSupabaseRpc<{ id?: string; queue_number?: number }>(
      'add_walkin_multi_service_customer',
      {
        p_shop_id: shopId,
        p_service_ids: resolvedIds,
        p_guest_name: guestName,
        p_customer_id: customerId || null,
        p_barber_id: barberId || null
      }
    );
    if (error) {
      const msg =
        typeof error === 'object' && error && 'message' in error
          ? String((error as { message?: string }).message)
          : 'Could not add walk-in customer';
      throw new Error(msg);
    }
    if (data?.id) {
      await logStaffAuditEvent(userId, 'WALKIN_CUSTOMER_ADDED', data.id, {
        queue_number: data.queue_number,
        service_count: resolvedIds.length,
        customer_id: customerId || null,
        barber_id: barberId || null,
        is_walkin: true,
        is_billable: false
      });
    }
    return;
  }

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
  codeOrToken: string,
  appointments: StaffAppointmentItem[] = []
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

  const matchedAppointment = !target
    ? parsedQR
      ? appointments.find(a => a.id === parsedQR.entryId)
      : appointments.find(a => (a.qr_code_token || '').toLowerCase() === trimmed.toLowerCase())
    : undefined;

  const targetId = target?.id || matchedAppointment?.id;
  const targetShopId = target?.shop_id || matchedAppointment?.shop_id;

  if (!targetId || !targetShopId) {
    throw new Error('No waiting ticket or confirmed appointment matched the provided QR pass.');
  }

  if (targetShopId !== shopId) {
    throw new Error('Pass does not belong to your shop.');
  }

  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;
  const { error } = await rpcClient.rpc('verify_qr_checkin', {
    p_entry_id: targetId,
    p_qr_token: trimmed
  });

  if (error) {
    if (matchedAppointment) {
      throw new Error(formatAppointmentActionError(error, 'checked_in'));
    }
    throw new Error(error.message || 'Could not verify check-in');
  }

  await logStaffAuditEvent(userId, 'CUSTOMER_QR_CHECKED_IN', targetId, {
    queue_number: target?.queue_number ?? null,
    appointment_id: matchedAppointment?.id ?? target?.appointment_id ?? null,
    verified_by_staff: true
  });
}
