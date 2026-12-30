import {
  SALON_FACILITY_DEFS,
  Shop,
  type SalonFacilities,
  getSupabaseClient
} from '@quickcut/shared';
import { ShopDetailStats } from '../constants/admin';
import { getLocalMidnightIso } from '../utils/adminUtils';

interface TableMutationClient {
  insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
  };
}

export async function fetchShopDetailStats(
  shop: Shop,
  ownedSalonsCount = 1
): Promise<ShopDetailStats> {
  const supabase = getSupabaseClient();
  const todayIso = getLocalMidnightIso(0);
  const thirtyDaysIso = getLocalMidnightIso(29);

  const [
    ownerRes,
    svcRes,
    barberRes,
    activeQueueRes,
    completedTodayRes,
    completed30dRes,
    appointmentsRes,
    facilitiesRes,
    feeRecordsRes
  ] = await Promise.all([
    supabase.from('profiles').select('full_name, phone').eq('id', shop.owner_id).maybeSingle(),
    supabase.from('services').select('id, is_active').eq('shop_id', shop.id),
    supabase.from('barbers').select('id, is_active').eq('shop_id', shop.id),
    supabase
      .from('queue_entries')
      .select(
        'id, status, barber_id, customer_id, payment_method, checked_in_at, service_started_at'
      )
      .eq('shop_id', shop.id)
      .in('status', ['waiting', 'called', 'in_service']),
    supabase
      .from('queue_entries')
      .select('id, customer_id, payment_method, checked_in_at, service_started_at')
      .eq('shop_id', shop.id)
      .eq('status', 'completed')
      .gte('completed_at', todayIso),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', shop.id)
      .eq('status', 'completed')
      .gte('completed_at', thirtyDaysIso),
    supabase
      .from('appointments')
      .select('id, status')
      .eq('shop_id', shop.id)
      .in('status', ['pending', 'confirmed', 'checked_in']),
    supabase.from('salon_facilities').select('*').eq('shop_id', shop.id).maybeSingle(),
    supabase.from('fee_records').select('amount, status, dispute_reason').eq('shop_id', shop.id)
  ]);

  const ownerRow = ownerRes.data as unknown as {
    full_name?: string;
    phone?: string | null;
  } | null;
  const svcs = (svcRes.data as unknown as { id: string; is_active: boolean }[]) || [];
  const barbers = (barberRes.data as unknown as { id: string; is_active: boolean }[]) || [];
  const activeQueue =
    (activeQueueRes.data as unknown as {
      id: string;
      status: string;
      barber_id?: string | null;
      customer_id?: string | null;
      payment_method?: string | null;
      checked_in_at?: string | null;
      service_started_at?: string | null;
    }[]) || [];
  const completedToday =
    (completedTodayRes.data as unknown as {
      id: string;
      customer_id?: string | null;
      payment_method?: string | null;
      checked_in_at?: string | null;
      service_started_at?: string | null;
    }[]) || [];
  const appointments = (appointmentsRes.data as unknown as { id: string; status: string }[]) || [];
  const facilitiesRow = (facilitiesRes.data as unknown as SalonFacilities | null) ?? null;
  const feeRecords =
    (feeRecordsRes.data as unknown as {
      amount: number;
      status: 'pending' | 'paid' | 'disputed' | 'waived';
      dispute_reason?: string | null;
    }[]) || [];

  const availableStaffCount = barbers.filter(b => b.is_active).length;
  const onBreakStaffCount = barbers.length - availableStaffCount;
  const servingBarberIds = new Set(
    activeQueue
      .filter(q => q.status === 'in_service' && q.barber_id)
      .map(q => q.barber_id as string)
  );

  const waitingCount = activeQueue.filter(
    q => q.status === 'waiting' || q.status === 'called'
  ).length;
  const inServiceCount = activeQueue.filter(q => q.status === 'in_service').length;

  const todayAndActive = [...activeQueue, ...completedToday];
  const onlineBookingsCount = todayAndActive.filter(
    q => q.customer_id && q.payment_method !== 'walkin_cash'
  ).length;
  const walkInCount = todayAndActive.length - onlineBookingsCount;

  const waitDurations: number[] = [];
  for (const q of todayAndActive) {
    if (q.checked_in_at && q.service_started_at) {
      const diffMs = new Date(q.service_started_at).getTime() - new Date(q.checked_in_at).getTime();
      if (Number.isFinite(diffMs) && diffMs >= 0) {
        waitDurations.push(Math.round(diffMs / 60000));
      }
    }
  }
  const avgWaitMinutes =
    waitDurations.length > 0
      ? Math.round(waitDurations.reduce((acc, v) => acc + v, 0) / waitDurations.length)
      : null;

  const facilities: string[] = [];
  if (facilitiesRow) {
    for (const def of SALON_FACILITY_DEFS) {
      if (facilitiesRow[def.key]) {
        facilities.push(def.label);
      }
    }
  }

  let pendingSettlementPaise = 0;
  let settledPaise = 0;
  let disputedCount = 0;
  for (const rec of feeRecords) {
    const amtPaise = Math.round(Number(rec.amount || 0) * 100);
    if (rec.status === 'pending' || rec.status === 'disputed') {
      pendingSettlementPaise += amtPaise;
    } else if (rec.status === 'paid') {
      settledPaise += amtPaise;
    }
    if (rec.status === 'disputed') {
      disputedCount += 1;
    }
  }

  return {
    ownerName: ownerRow?.full_name || 'Shop Owner',
    ownerPhone: ownerRow?.phone ?? null,
    ownedSalonsCount,
    servicesTotal: svcs.length,
    servicesActive: svcs.filter(s => s.is_active).length,
    staffCount: barbers.length,
    availableStaffCount,
    onBreakStaffCount,
    servingStaffCount: servingBarberIds.size,
    waitingCount,
    inServiceCount,
    completedTodayCount: completedToday.length,
    completed30d: completed30dRes.count ?? 0,
    onlineBookingsCount,
    walkInCount,
    appointmentsCount: appointments.length,
    avgWaitMinutes,
    facilities,
    onlineFeesPaise: 0,
    walkinFeesPaise: 0,
    pendingSettlementPaise,
    settledPaise,
    disputeStatus:
      disputedCount > 0 ? `${disputedCount} Disputed` : feeRecords.length > 0 ? 'None' : null
  };
}

export async function updateShopStatusWithAudit(params: {
  shop: Shop;
  status: 'approved' | 'suspended';
  adminId?: string;
  reason?: string;
  action?: 'SHOP_APPROVED' | 'SHOP_SUSPENDED' | 'SHOP_REJECTED';
}): Promise<void> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as TableMutationClient;

  const { error } = await shopsTable
    .update({
      status: params.status,
      updated_at: new Date().toISOString()
    })
    .eq('id', params.shop.id);

  if (error) {
    throw new Error(
      error.message || `Failed to ${params.status === 'approved' ? 'approve' : 'suspend'} shop.`
    );
  }

  const auditTable = supabase.from('audit_logs') as unknown as TableMutationClient;
  await auditTable.insert({
    user_id: params.adminId,
    action: params.action || (params.status === 'approved' ? 'SHOP_APPROVED' : 'SHOP_SUSPENDED'),
    entity_type: 'shops',
    entity_id: params.shop.id,
    payload: {
      shop_name: params.shop.name,
      status: params.status,
      ...(params.reason ? { reason: params.reason } : {})
    }
  });
}

export async function setShopQueuePaused(shopId: string, nextPaused: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as TableMutationClient;
  const { error } = await shopsTable
    .update({
      is_queue_paused: nextPaused,
      updated_at: new Date().toISOString()
    })
    .eq('id', shopId);

  if (error) {
    throw new Error(error.message || 'Failed to toggle queue.');
  }
}
