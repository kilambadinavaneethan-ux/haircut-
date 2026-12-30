import {
  getSupabaseClient,
  Profile,
  redeemShopJoinCode,
  RedeemShopJoinCodeResult,
  Service,
  Shop,
  staffLeaveShop
} from '@quickcut/shared';
import {
  getLocalMidnightIso,
  getLocalMonthStartIso,
  getLocalWeekStartIso
} from '../utils/staffFormat';
import { logStaffAuditEvent } from './staffQueueService';

export interface StaffNumbers {
  servedToday: number;
  servedThisWeek: number;
  servedThisMonth: number;
  avgServiceMinutes: number | null;
  isShopTotal: boolean;
}

export interface ShopStatsSnapshot {
  activeBarbersCount: number;
  servedTodayCount: number;
  staffNumbers: StaffNumbers;
}

export interface StaffShopContext {
  assignedShop: Shop | null;
  staffRole: string;
  myBarberId: string | null;
  myBarberName: string | null;
  myBarberIsActive: boolean;
  activeBreakKind: 'break' | 'shift_end' | null;
  shopStaffCreatedAt: string | null;
  profile: Profile | null;
  services: Service[];
  staffReferralCode: string | null;
  referralCount: number;
  stats: ShopStatsSnapshot;
}

interface StaffMembershipRow {
  shop_id: string;
  role: string;
  created_at?: string | null;
  shop: Shop | null;
}

interface BarberMembershipRow {
  id: string;
  shop_id: string;
  name: string;
  referral_code?: string | null;
  is_active?: boolean | null;
  created_at?: string | null;
  shop?: Shop | null;
}

export async function loadShopServices(shopId: string): Promise<Service[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('services')
    .select('*')
    .eq('shop_id', shopId)
    .eq('is_active', true);

  if (error) throw error;
  return (data as unknown as Service[]) || [];
}

export async function loadShopStats(
  shopId: string,
  barberId: string | null
): Promise<ShopStatsSnapshot> {
  const supabase = getSupabaseClient();
  const todayIso = getLocalMidnightIso();
  const weekIso = getLocalWeekStartIso();
  const monthIso = getLocalMonthStartIso();

  const [barbersRes, shopTodayRes, shopWeekRes, shopMonthRes] = await Promise.all([
    supabase
      .from('barbers')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', shopId)
      .eq('is_active', true),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', shopId)
      .eq('status', 'completed')
      .gte('completed_at', todayIso),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', shopId)
      .eq('status', 'completed')
      .gte('completed_at', weekIso),
    supabase
      .from('queue_entries')
      .select('started_at, completed_at, total_duration_minutes')
      .eq('shop_id', shopId)
      .eq('status', 'completed')
      .gte('completed_at', monthIso)
      .limit(200)
  ]);

  const computeAvgMinutes = (
    rows:
      | {
          started_at?: string | null;
          completed_at?: string | null;
          total_duration_minutes?: number | null;
        }[]
      | null
  ): number | null => {
    if (!rows || rows.length === 0) return null;
    const durations: number[] = [];
    for (const r of rows) {
      if (r.started_at && r.completed_at) {
        const mins = Math.round(
          (new Date(r.completed_at).getTime() - new Date(r.started_at).getTime()) / 60000
        );
        if (mins > 0 && mins <= 240) {
          durations.push(mins);
          continue;
        }
      }
      if (typeof r.total_duration_minutes === 'number' && r.total_duration_minutes > 0) {
        durations.push(r.total_duration_minutes);
      }
    }
    if (durations.length === 0) return null;
    return Math.round(durations.reduce((a, b) => a + b, 0) / durations.length);
  };

  const shopTodayCount = shopTodayRes.count ?? 0;
  const shopWeekCount = shopWeekRes.count ?? 0;
  const shopMonthRows =
    (shopMonthRes.data as unknown as
      | {
          started_at?: string | null;
          completed_at?: string | null;
          total_duration_minutes?: number | null;
        }[]
      | null) ?? [];
  const shopMonthCount = shopMonthRows.length;
  const shopAvgMinutes = computeAvgMinutes(shopMonthRows);

  if (barberId) {
    const [barberTodayRes, barberWeekRes, barberMonthRes] = await Promise.all([
      supabase
        .from('queue_entries')
        .select('id', { count: 'exact', head: true })
        .eq('shop_id', shopId)
        .eq('barber_id', barberId)
        .eq('status', 'completed')
        .gte('completed_at', todayIso),
      supabase
        .from('queue_entries')
        .select('id', { count: 'exact', head: true })
        .eq('shop_id', shopId)
        .eq('barber_id', barberId)
        .eq('status', 'completed')
        .gte('completed_at', weekIso),
      supabase
        .from('queue_entries')
        .select('started_at, completed_at, total_duration_minutes')
        .eq('shop_id', shopId)
        .eq('barber_id', barberId)
        .eq('status', 'completed')
        .gte('completed_at', monthIso)
        .limit(200)
    ]);

    const barberToday = barberTodayRes.count ?? 0;
    const barberWeek = barberWeekRes.count ?? 0;
    const barberMonthRows =
      (barberMonthRes.data as unknown as
        | {
            started_at?: string | null;
            completed_at?: string | null;
            total_duration_minutes?: number | null;
          }[]
        | null) ?? [];
    if (barberWeek > 0 || barberMonthRows.length > 0) {
      return {
        activeBarbersCount: barbersRes.count ?? 0,
        servedTodayCount: shopTodayCount,
        staffNumbers: {
          servedToday: barberToday,
          servedThisWeek: barberWeek,
          servedThisMonth: barberMonthRows.length,
          avgServiceMinutes: computeAvgMinutes(barberMonthRows),
          isShopTotal: false
        }
      };
    }
  }

  return {
    activeBarbersCount: barbersRes.count ?? 0,
    servedTodayCount: shopTodayCount,
    staffNumbers: {
      servedToday: shopTodayCount,
      servedThisWeek: shopWeekCount,
      servedThisMonth: shopMonthCount,
      avgServiceMinutes: shopAvgMinutes,
      isShopTotal: true
    }
  };
}

export async function loadStaffShopContext(userId: string): Promise<StaffShopContext> {
  const supabase = getSupabaseClient();

  const { data: staffRows, error } = await supabase
    .from('shop_staff')
    .select('shop_id, role, created_at, shop:shops(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) throw error;

  const membership = ((staffRows as unknown as StaffMembershipRow[] | null) ?? [])[0] ?? null;
  let resolvedShop: Shop | null = membership?.shop ?? null;
  const resolvedRole = membership?.role || 'barber';
  let resolvedSince: string | null = membership?.created_at ?? null;

  if (!resolvedShop) {
    const { data: barberRows } = await supabase
      .from('barbers')
      .select('id, shop_id, name, created_at, shop:shops(*)')
      .eq('user_id', userId)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1);

    const barberRow = ((barberRows as unknown as BarberMembershipRow[] | null) ?? [])[0] ?? null;
    if (barberRow?.shop) {
      resolvedShop = barberRow.shop;
      if (!resolvedSince) {
        resolvedSince = barberRow.created_at ?? null;
      }
    }
  }

  let bData: BarberMembershipRow | null = null;
  let profData: Profile | null = null;
  let referralCount = 0;

  try {
    const barberQuery = resolvedShop
      ? supabase
          .from('barbers')
          .select('id, shop_id, name, referral_code, is_active, created_at')
          .eq('user_id', userId)
          .eq('shop_id', resolvedShop.id)
          .order('created_at', { ascending: false })
          .limit(1)
      : supabase
          .from('barbers')
          .select('id, shop_id, name, referral_code, is_active, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1);

    const [bRes, profRes] = await Promise.all([
      barberQuery,
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    ]);

    bData = ((bRes.data as unknown as BarberMembershipRow[] | null) ?? [])[0] ?? null;
    profData = (profRes.data as unknown as Profile | null) ?? null;

    const code = bData?.referral_code || profData?.referral_code || null;
    const refQuery = supabase.from('referrals').select('*', { count: 'exact', head: true });
    const { count } = code
      ? await refQuery.or(`referrer_user_id.eq.${userId},referral_code.eq.${code}`)
      : await refQuery.eq('referrer_user_id', userId);
    referralCount = count || 0;
  } catch (refErr) {
    console.warn('Error loading staff profile/referrals:', refErr);
  }

  const myBarberId = bData?.id ?? null;
  const myBarberName = bData?.name ?? null;
  const staffReferralCode = bData?.referral_code || profData?.referral_code || null;

  let activeBreakKind: 'break' | 'shift_end' | null = null;
  if (myBarberId && bData?.is_active === false) {
    try {
      const { data: openBreaks } = await supabase
        .from('staff_breaks')
        .select('kind')
        .eq('barber_id', myBarberId)
        .eq('user_id', userId)
        .is('ended_at', null)
        .order('started_at', { ascending: false })
        .limit(1);
      const kind = ((openBreaks as unknown as { kind?: string }[] | null) ?? [])[0]?.kind;
      if (kind === 'break' || kind === 'shift_end') {
        activeBreakKind = kind;
      }
    } catch {
      // ignore
    }
  }

  if (!resolvedShop) {
    return {
      assignedShop: null,
      staffRole: resolvedRole,
      myBarberId,
      myBarberName,
      myBarberIsActive: bData ? bData.is_active !== false : true,
      activeBreakKind,
      shopStaffCreatedAt: resolvedSince,
      profile: profData,
      services: [],
      staffReferralCode,
      referralCount,
      stats: {
        activeBarbersCount: 1,
        servedTodayCount: 0,
        staffNumbers: {
          servedToday: 0,
          servedThisWeek: 0,
          servedThisMonth: 0,
          avgServiceMinutes: null,
          isShopTotal: true
        }
      }
    };
  }

  const [services, stats] = await Promise.all([
    loadShopServices(resolvedShop.id).catch(() => []),
    loadShopStats(resolvedShop.id, myBarberId)
  ]);

  return {
    assignedShop: resolvedShop,
    staffRole: resolvedRole,
    myBarberId,
    myBarberName,
    myBarberIsActive: bData ? bData.is_active !== false : true,
    activeBreakKind,
    shopStaffCreatedAt: resolvedSince,
    profile: profData,
    services,
    staffReferralCode,
    referralCount,
    stats
  };
}

export async function toggleShopQueuePaused(
  userId: string,
  shopId: string,
  nextState: boolean
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await (
    supabase.from('shops') as unknown as {
      update: (values: Record<string, unknown>) => {
        eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
      };
    }
  )
    .update({ is_queue_paused: nextState, updated_at: new Date().toISOString() })
    .eq('id', shopId);

  if (error) {
    throw new Error(error.message || 'Failed to update pause state');
  }

  await logStaffAuditEvent(userId, nextState ? 'QUEUE_PAUSED' : 'QUEUE_RESUMED', shopId, {
    paused: nextState,
    timestamp: new Date().toISOString()
  });
}

export async function updateStaffProfile(
  userId: string,
  updates: { full_name: string; phone: string | null }
): Promise<Profile | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await (
    supabase.from('profiles') as unknown as {
      update: (values: Record<string, unknown>) => {
        eq: (
          col: string,
          val: string
        ) => {
          select: () => {
            single: () => Promise<{ data: Profile | null; error: { message?: string } | null }>;
          };
        };
      };
    }
  )
    .update({
      full_name: updates.full_name,
      phone: updates.phone,
      updated_at: new Date().toISOString()
    })
    .eq('id', userId)
    .select()
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}

export async function redeemStaffShopCode(
  normalizedCode: string
): Promise<RedeemShopJoinCodeResult> {
  return redeemShopJoinCode(normalizedCode);
}

export async function leaveStaffShop(shopId: string): Promise<void> {
  await staffLeaveShop(shopId);
}
