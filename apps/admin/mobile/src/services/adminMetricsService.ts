import { Shop, SupportTicket, getSupabaseClient } from '@quickcut/shared';
import { AdminBarberItem, AdminShopStaffItem, DashboardMetrics } from '../constants/admin';
import { getCurrentMonthYYYYMM, getLocalMidnightIso } from '../utils/adminUtils';

export interface CoreDashboardBundle {
  shops: Shop[];
  tickets: SupportTicket[];
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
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
    inQueueRes,
    completedTodayRes,
    completed7dRes,
    completed30dRes,
    signupsTodayRes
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
      .in('status', ['waiting', 'in_service']),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'completed')
      .gte('completed_at', todayIso),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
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
      .gte('created_at', todayIso)
  ]);

  const shops = (shopsRes.data as unknown as Shop[]) || [];
  const tickets = (ticketsRes.data as unknown as SupportTicket[]) || [];
  const barbers = (barbersRes.data as unknown as AdminBarberItem[]) || [];
  const shopStaff = (staffRes.data as unknown as AdminShopStaffItem[]) || [];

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

  const firstErr =
    shopsRes.error ||
    ticketsRes.error ||
    barbersRes.error ||
    staffRes.error ||
    inQueueRes.error ||
    custCountRes.error;

  return {
    shops,
    tickets,
    barbers,
    shopStaff,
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
      customersCount: custCountRes.count ?? 0,
      ownersCount: ownerCountRes.count ?? 0,
      staffCount: staffCountRes.count ?? 0,
      adminsCount: adminCountRes.count ?? 0,
      inQueueNow: inQueueRes.count ?? 0,
      completedToday: completedTodayRes.count ?? 0,
      completed7d: completed7dRes.count ?? 0,
      completed30d: completed30dRes.count ?? 0,
      newSignupsToday: signupsTodayRes.count ?? 0,
      openTicketsCount,
      currentMonth
    },
    firstError: firstErr
      ? firstErr.message || 'Some platform data failed to load. Tap Retry.'
      : null
  };
}
