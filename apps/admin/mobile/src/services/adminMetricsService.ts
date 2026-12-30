import {
  computeCustomerDemographics,
  type CustomerDemographicsSummary,
  type Profile,
  Shop,
  SupportTicket,
  getSupabaseClient
} from '@quickcut/shared';
import {
  AdminBarberItem,
  AdminShopStaffItem,
  DashboardMetrics,
  OwnerSummary
} from '../constants/admin';
import { getCurrentMonthYYYYMM, getLocalMidnightIso } from '../utils/adminUtils';

export interface CoreDashboardBundle {
  shops: Shop[];
  tickets: SupportTicket[];
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
  ownerMap: Record<string, OwnerSummary>;
  referralCounts: Record<string, number>;
  metrics: DashboardMetrics;
  firstError: string | null;
}

export async function fetchCoreDashboardData(): Promise<CoreDashboardBundle> {
  const supabase = getSupabaseClient();
  const todayIso = getLocalMidnightIso(0);
  const sevenDaysIso = getLocalMidnightIso(6);
  const thirtyDaysIso = getLocalMidnightIso(29);
  const currentMonth = getCurrentMonthYYYYMM();

  const [
    shopsRes,
    ticketsRes,
    barbersRes,
    staffRes,
    referralsRes,
    custCountRes,
    ownerCountRes,
    staffCountRes,
    adminCountRes,
    waitingRes,
    inServiceRes,
    completedTodayRes,
    completed7dRowsRes,
    completed30dRes,
    signupsTodayRes,
    feePolicyRes,
    settlementOverviewRes,
    demographicsRpcRes,
    customerGenderRowsRes,
    ownerProfilesRes
  ] = await Promise.all([
    supabase.from('shops').select('*').order('created_at', { ascending: false }),
    supabase.from('support_tickets').select('*').order('created_at', { ascending: false }),
    supabase
      .from('barbers')
      .select('*, shop:shops(name, address, owner_id)')
      .order('created_at', { ascending: false }),
    supabase
      .from('shop_staff')
      .select(
        '*, profile:profiles(full_name, phone, role, referral_code), shop:shops(name, address)'
      )
      .order('created_at', { ascending: false }),
    supabase.from('referrals').select('referrer_user_id, barber_id, referral_code'),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'customer'),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'owner'),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'staff'),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin'),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'waiting'),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'in_service'),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'completed')
      .gte('completed_at', todayIso),
    supabase
      .from('queue_entries')
      .select('completed_at')
      .eq('status', 'completed')
      .gte('completed_at', sevenDaysIso),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'completed')
      .gte('completed_at', thirtyDaysIso),
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', todayIso),
    Promise.resolve(
      (
        supabase as unknown as {
          rpc: (name: string) => Promise<{
            data: { fees_enabled?: boolean } | null;
            error: unknown;
          }>;
        }
      ).rpc('get_fee_policy')
    ).catch(() => ({ data: null, error: true })),
    Promise.resolve(
      (
        supabase as unknown as {
          rpc: (name: string) => Promise<{
            data: {
              total_pending_paise?: number;
              total_collected_paise?: number;
              total_settled_paise?: number;
              total_online_paise?: number;
              open_disputes_count?: number;
            } | null;
            error: unknown;
          }>;
        }
      ).rpc('admin_settlement_overview')
    ).catch(() => ({ data: null, error: true })),
    Promise.resolve(
      (
        supabase as unknown as {
          rpc: (name: string) => Promise<{
            data: {
              total_customers?: number;
              male_count?: number;
              female_count?: number;
              unspecified_count?: number;
            } | null;
            error: unknown;
          }>;
        }
      ).rpc('get_admin_customer_demographics')
    ).catch(() => ({ data: null, error: true })),
    supabase.from('profiles').select('id, role, gender').eq('role', 'customer'),
    supabase.from('profiles').select('id, full_name, phone').eq('role', 'owner')
  ]);

  const shops = (shopsRes.data as unknown as Shop[]) || [];
  const tickets = (ticketsRes.data as unknown as SupportTicket[]) || [];
  const barbers = (barbersRes.data as unknown as AdminBarberItem[]) || [];
  const shopStaff = (staffRes.data as unknown as AdminShopStaffItem[]) || [];
  const ownerMap: Record<string, OwnerSummary> = {};
  if (ownerProfilesRes.data) {
    (
      ownerProfilesRes.data as unknown as {
        id: string;
        full_name?: string | null;
        phone?: string | null;
      }[]
    ).forEach(row => {
      if (row.id) {
        ownerMap[row.id] = {
          full_name: row.full_name ?? null,
          phone: row.phone ?? null
        };
      }
    });
  }

  const referralCounts: Record<string, number> = {};
  if (referralsRes.data) {
    (
      referralsRes.data as unknown as {
        referrer_user_id?: string | null;
        barber_id?: string | null;
        referral_code?: string | null;
      }[]
    ).forEach(row => {
      if (row.referrer_user_id) {
        referralCounts[row.referrer_user_id] = (referralCounts[row.referrer_user_id] || 0) + 1;
      }
      if (row.barber_id) {
        referralCounts[row.barber_id] = (referralCounts[row.barber_id] || 0) + 1;
      }
      if (row.referral_code) {
        const up = row.referral_code.toUpperCase();
        referralCounts[up] = (referralCounts[up] || 0) + 1;
      }
    });
  }

  const approved = shops.filter(s => s.status === 'approved').length;
  const pending = shops.filter(s => s.status === 'pending').length;
  const suspended = shops.filter(s => s.status === 'suspended').length;
  const shopsMen = shops.filter(s => s.salon_type === 'men').length;
  const shopsWomen = shops.filter(s => s.salon_type === 'women').length;
  const shopsUnisex = shops.filter(s => s.salon_type === 'unisex').length;
  const shopsUnclassified = shops.filter(s => !s.salon_type).length;
  const openTicketsCount = tickets.filter(
    t => t.status === 'open' || t.status === 'in_progress'
  ).length;

  const completed7dRows =
    (completed7dRowsRes.data as unknown as { completed_at?: string | null }[] | null) ?? [];

  const dailyBuckets: { dateKey: string; label: string; count: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2);
    dailyBuckets.push({ dateKey, label, count: 0 });
  }
  const bucketMap = new Map(dailyBuckets.map(b => [b.dateKey, b]));
  for (const row of completed7dRows) {
    if (!row.completed_at) continue;
    const d = new Date(row.completed_at);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const bucket = bucketMap.get(key);
    if (bucket) bucket.count += 1;
  }

  const waitingNow = waitingRes.count ?? 0;
  const inServiceNow = inServiceRes.count ?? 0;
  const ov = settlementOverviewRes.data;
  const feesAvailable = Boolean(ov && !settlementOverviewRes.error);
  const feesEnabled = Boolean(feePolicyRes.data?.fees_enabled);

  let customerDemographics: CustomerDemographicsSummary;
  if (demographicsRpcRes.data && !demographicsRpcRes.error) {
    const d = demographicsRpcRes.data;
    const total = Number(d.total_customers ?? 0);
    const male = Number(d.male_count ?? 0);
    const female = Number(d.female_count ?? 0);
    const unspecified = Number(d.unspecified_count ?? 0);
    customerDemographics =
      total > 0
        ? {
            total,
            male,
            female,
            unspecified,
            malePct: Math.round((male / total) * 100),
            femalePct: Math.round((female / total) * 100),
            unspecifiedPct: Math.round((unspecified / total) * 100)
          }
        : {
            total: 0,
            male: 0,
            female: 0,
            unspecified: 0,
            malePct: 0,
            femalePct: 0,
            unspecifiedPct: 0
          };
  } else {
    customerDemographics = computeCustomerDemographics(
      (customerGenderRowsRes.data as unknown as Pick<Profile, 'id' | 'role' | 'gender'>[]) || []
    );
  }

  const firstErr =
    shopsRes.error ||
    ticketsRes.error ||
    barbersRes.error ||
    staffRes.error ||
    waitingRes.error ||
    inServiceRes.error ||
    custCountRes.error;

  return {
    shops,
    tickets,
    barbers,
    shopStaff,
    ownerMap,
    referralCounts,
    metrics: {
      shopsTotal: shops.length,
      shopsApproved: approved,
      shopsPending: pending,
      shopsSuspended: suspended,
      shopsMen,
      shopsWomen,
      shopsUnisex,
      shopsUnclassified,
      customersCount: custCountRes.count ?? customerDemographics.total,
      customerDemographics,
      ownersCount: ownerCountRes.count ?? 0,
      staffCount: staffCountRes.count ?? 0,
      adminsCount: adminCountRes.count ?? 0,
      inQueueNow: waitingNow + inServiceNow,
      waitingNow,
      inServiceNow,
      completedToday: completedTodayRes.count ?? 0,
      completed7d: completed7dRows.length,
      completed30d: completed30dRes.count ?? 0,
      newSignupsToday: signupsTodayRes.count ?? 0,
      openTicketsCount,
      openDisputesCount: Number(ov?.open_disputes_count ?? 0),
      feesAvailable,
      feesEnabled,
      onlineFeesPaise: Number(ov?.total_online_paise ?? 0),
      walkinFeesPaise: Number(ov?.total_collected_paise ?? 0),
      pendingSettlementPaise: Number(ov?.total_pending_paise ?? 0),
      settledPaise: Number(ov?.total_settled_paise ?? 0),
      dailyCompleted7d: dailyBuckets.map(b => ({ label: b.label, count: b.count })),
      lastSyncedAt: Date.now(),
      currentMonth
    },
    firstError: firstErr
      ? firstErr.message || 'Some platform data failed to load. Tap Retry.'
      : null
  };
}
