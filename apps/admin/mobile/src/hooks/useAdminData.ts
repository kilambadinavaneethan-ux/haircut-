import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AuditLog,
  Barber,
  CommissionSummaryResult,
  FeeRecord,
  PlatformSettings,
  Profile,
  Shop,
  ShopStaff,
  SupportTicket,
  UserRole,
  getCommissionSummary,
  getPlatformSettings,
  getSupabaseClient
} from '@quickcut/shared';
import {
  getCurrentMonthYYYYMM,
  getLocalMidnightIso,
  getPreviousMonthYYYYMM
} from '../utils/adminUtils';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export type AdminBarberItem = Barber & {
  shop?: { name: string; address: string; owner_id: string };
};

export type AdminShopStaffItem = ShopStaff & {
  profile?: Profile;
  shop?: { name: string; address: string };
};

export type FeeRecordWithShop = FeeRecord & {
  shop?: { name: string } | null;
};

export interface ShopDetailStats {
  ownerName: string;
  ownerPhone: string | null;
  servicesTotal: number;
  servicesActive: number;
  staffCount: number;
  completed30d: number;
}

export interface DashboardMetrics {
  shopsTotal: number;
  shopsApproved: number;
  shopsPending: number;
  shopsSuspended: number;
  customersCount: number;
  ownersCount: number;
  staffCount: number;
  adminsCount: number;
  inQueueNow: number;
  completedToday: number;
  completed7d: number;
  completed30d: number;
  newSignupsToday: number;
  openTicketsCount: number;
  commissionThisMonth: number;
  currentMonth: string;
}

export type AccountRoleFilter = 'all' | UserRole;
export type AuditDateRange = 'all' | 'today' | '7d' | '30d';

const EMPTY_METRICS: DashboardMetrics = {
  shopsTotal: 0,
  shopsApproved: 0,
  shopsPending: 0,
  shopsSuspended: 0,
  customersCount: 0,
  ownersCount: 0,
  staffCount: 0,
  adminsCount: 0,
  inQueueNow: 0,
  completedToday: 0,
  completed7d: 0,
  completed30d: 0,
  newSignupsToday: 0,
  openTicketsCount: 0,
  commissionThisMonth: 0,
  currentMonth: getCurrentMonthYYYYMM()
};

const PAGE_SIZE = 50;

export function useAdminData(adminUser: AdminUser | null) {
  const supabase = getSupabaseClient();

  const [metrics, setMetrics] = useState<DashboardMetrics>(EMPTY_METRICS);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>({
    id: 1,
    commission_type: 'flat',
    commission_value: 0,
    reason: 'Initial default rate',
    updated_by: null,
    updated_by_name: null,
    updated_at: new Date().toISOString()
  });

  const [shops, setShops] = useState<Shop[]>([]);
  const [barbers, setBarbers] = useState<AdminBarberItem[]>([]);
  const [shopStaff, setShopStaff] = useState<AdminShopStaffItem[]>([]);
  const [referralCounts, setReferralCounts] = useState<Record<string, number>>(
    {}
  );
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Accounts paged 50 at a time
  const [accounts, setAccounts] = useState<Profile[]>([]);
  const [accountsHasMore, setAccountsHasMore] = useState(false);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [loadingMoreAccounts, setLoadingMoreAccounts] = useState(false);

  // Audit logs paged 50 at a time
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [loadingMoreAudit, setLoadingMoreAudit] = useState(false);

  // Commission history & Monthly fee statements
  const [commissionHistory, setCommissionHistory] = useState<AuditLog[]>([]);
  const [selectedStatementMonth, setSelectedStatementMonth] = useState<string>(
    () => getPreviousMonthYYYYMM()
  );
  const [feeStatements, setFeeStatements] = useState<FeeRecordWithShop[]>([]);
  const [statementSummary, setStatementSummary] =
    useState<CommissionSummaryResult | null>(null);
  const [loadingFees, setLoadingFees] = useState(false);
  const [feesError, setFeesError] = useState<string | null>(null);

  const [loadingCore, setLoadingCore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const coreSeqRef = useRef(0);
  const accountsOffsetRef = useRef(0);
  const auditOffsetRef = useRef(0);

  const resetAll = useCallback(() => {
    coreSeqRef.current += 1;
    setMetrics(EMPTY_METRICS);
    setShops([]);
    setBarbers([]);
    setShopStaff([]);
    setReferralCounts({});
    setTickets([]);
    setAccounts([]);
    setAccountsHasMore(false);
    setAuditLogs([]);
    setAuditHasMore(false);
    setCommissionHistory([]);
    setFeeStatements([]);
    setStatementSummary(null);
    setDataError(null);
    setFeesError(null);
  }, []);

  const loadCoreDashboardData = useCallback(async () => {
    if (!adminUser) return;
    const seq = ++coreSeqRef.current;
    const isStale = () => seq !== coreSeqRef.current;

    setLoadingCore(true);
    setDataError(null);

    try {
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
        settingsRes,
        commissionRes,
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
        supabase
          .from('shops')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('support_tickets')
          .select('*')
          .order('created_at', { ascending: false }),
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
        getPlatformSettings(),
        getCommissionSummary(currentMonth),
        supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'customer'),
        supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'owner'),
        supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'staff'),
        supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin'),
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

      if (isStale()) return;

      const loadedShops = (shopsRes.data as unknown as Shop[]) || [];
      const loadedTickets =
        (ticketsRes.data as unknown as SupportTicket[]) || [];

      if (shopsRes.data) setShops(loadedShops);
      if (ticketsRes.data) setTickets(loadedTickets);
      if (barbersRes.data) {
        setBarbers(barbersRes.data as unknown as AdminBarberItem[]);
      }
      if (staffRes.data) {
        setShopStaff(staffRes.data as unknown as AdminShopStaffItem[]);
      }

      if (referralsRes.data) {
        const counts: Record<string, number> = {};
        (
          referralsRes.data as unknown as {
            referrer_user_id?: string | null;
            barber_id?: string | null;
            referral_code?: string | null;
          }[]
        ).forEach((r) => {
          if (r.referrer_user_id) {
            counts[r.referrer_user_id] = (counts[r.referrer_user_id] || 0) + 1;
          }
          if (r.barber_id) {
            counts[r.barber_id] = (counts[r.barber_id] || 0) + 1;
          }
          if (r.referral_code) {
            const up = r.referral_code.toUpperCase();
            counts[up] = (counts[up] || 0) + 1;
          }
        });
        setReferralCounts(counts);
      }

      setPlatformSettings(settingsRes);

      const approved = loadedShops.filter((s) => s.status === 'approved').length;
      const pending = loadedShops.filter((s) => s.status === 'pending').length;
      const suspended = loadedShops.filter(
        (s) => s.status === 'suspended'
      ).length;
      const openTickets = loadedTickets.filter(
        (t) => t.status === 'open' || t.status === 'in_progress'
      ).length;

      setMetrics({
        shopsTotal: loadedShops.length,
        shopsApproved: approved,
        shopsPending: pending,
        shopsSuspended: suspended,
        customersCount: custCountRes.count ?? 0,
        ownersCount: ownerCountRes.count ?? 0,
        staffCount: staffCountRes.count ?? 0,
        adminsCount: adminCountRes.count ?? 0,
        inQueueNow: inQueueRes.count ?? 0,
        completedToday: completedTodayRes.count ?? 0,
        completed7d: completed7dRes.count ?? 0,
        completed30d: completed30dRes.count ?? 0,
        newSignupsToday: signupsTodayRes.count ?? 0,
        openTicketsCount: openTickets,
        commissionThisMonth: commissionRes.total_commission ?? 0,
        currentMonth
      });

      const firstErr =
        shopsRes.error ||
        ticketsRes.error ||
        barbersRes.error ||
        staffRes.error ||
        inQueueRes.error ||
        custCountRes.error;
      if (firstErr) {
        setDataError(
          firstErr.message || 'Some platform data failed to load. Tap Retry.'
        );
      }
    } catch (err: unknown) {
      if (isStale()) return;
      setDataError(
        err instanceof Error
          ? err.message
          : 'Failed to load platform metrics. Tap Retry.'
      );
    } finally {
      if (!isStale()) {
        setLoadingCore(false);
        setRefreshing(false);
      }
    }
  }, [adminUser, supabase]);

  const loadAccountsPage = useCallback(
    async (opts: {
      roleFilter: AccountRoleFilter;
      search: string;
      reset: boolean;
    }) => {
      if (!adminUser) return;
      const nextOffset = opts.reset ? 0 : accountsOffsetRef.current;

      if (opts.reset) {
        setLoadingAccounts(true);
      } else {
        setLoadingMoreAccounts(true);
      }
      setDataError(null);

      try {
        let query = supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false })
          .range(nextOffset, nextOffset + PAGE_SIZE - 1);

        if (opts.roleFilter !== 'all') {
          query = query.eq('role', opts.roleFilter);
        }

        const sanitizedSearch = opts.search.trim().replace(/,/g, ' ');
        if (sanitizedSearch.length > 0) {
          query = query.or(
            `full_name.ilike.%${sanitizedSearch}%,phone.ilike.%${sanitizedSearch}%`
          );
        }

        const { data, error } = await query;
        if (error) {
          throw new Error(error.message || 'Could not load user accounts.');
        }

        const rows = (data as unknown as Profile[]) || [];
        if (opts.reset) {
          setAccounts(rows);
          accountsOffsetRef.current = rows.length;
        } else {
          setAccounts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const appended = rows.filter((r) => !seen.has(r.id));
            return [...prev, ...appended];
          });
          accountsOffsetRef.current = nextOffset + rows.length;
        }
        setAccountsHasMore(rows.length === PAGE_SIZE);
      } catch (err: unknown) {
        setDataError(
          err instanceof Error ? err.message : 'Could not load accounts.'
        );
      } finally {
        setLoadingAccounts(false);
        setLoadingMoreAccounts(false);
      }
    },
    [adminUser, supabase]
  );

  const loadAuditLogsPage = useCallback(
    async (opts: {
      actionFilter: string;
      dateRange: AuditDateRange;
      reset: boolean;
    }) => {
      if (!adminUser) return;
      const nextOffset = opts.reset ? 0 : auditOffsetRef.current;

      if (opts.reset) {
        setLoadingAudit(true);
      } else {
        setLoadingMoreAudit(true);
      }
      setDataError(null);

      try {
        let query = supabase
          .from('audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .range(nextOffset, nextOffset + PAGE_SIZE - 1);

        if (opts.actionFilter !== 'all') {
          query = query.eq('action', opts.actionFilter);
        }

        if (opts.dateRange !== 'all') {
          const daysAgo =
            opts.dateRange === 'today' ? 0 : opts.dateRange === '7d' ? 6 : 29;
          query = query.gte('created_at', getLocalMidnightIso(daysAgo));
        }

        const { data, error } = await query;
        if (error) {
          throw new Error(error.message || 'Could not load audit trail.');
        }

        const rows = (data as unknown as AuditLog[]) || [];
        if (opts.reset) {
          setAuditLogs(rows);
          auditOffsetRef.current = rows.length;
        } else {
          setAuditLogs((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const appended = rows.filter((r) => !seen.has(r.id));
            return [...prev, ...appended];
          });
          auditOffsetRef.current = nextOffset + rows.length;
        }
        setAuditHasMore(rows.length === PAGE_SIZE);
      } catch (err: unknown) {
        setDataError(
          err instanceof Error ? err.message : 'Could not load audit logs.'
        );
      } finally {
        setLoadingAudit(false);
        setLoadingMoreAudit(false);
      }
    },
    [adminUser, supabase]
  );

  const loadFeesData = useCallback(
    async (monthOverride?: string) => {
      if (!adminUser) return;
      const targetMonth = monthOverride || selectedStatementMonth;
      setLoadingFees(true);
      setFeesError(null);

      try {
        const [settings, historyRes, statementsRes, summary] = await Promise.all([
          getPlatformSettings(),
          supabase
            .from('audit_logs')
            .select('*')
            .eq('action', 'PLATFORM_COMMISSION_CHANGED')
            .order('created_at', { ascending: false })
            .limit(10),
          supabase
            .from('fee_records')
            .select('*, shop:shops(name)')
            .eq('month', targetMonth)
            .order('amount', { ascending: false }),
          getCommissionSummary(targetMonth)
        ]);

        setPlatformSettings(settings);
        if (historyRes.data) {
          setCommissionHistory(historyRes.data as unknown as AuditLog[]);
        }
        if (statementsRes.data) {
          setFeeStatements(
            statementsRes.data as unknown as FeeRecordWithShop[]
          );
        }
        setStatementSummary(summary);

        if (historyRes.error || statementsRes.error) {
          setFeesError(
            historyRes.error?.message ||
              statementsRes.error?.message ||
              'Could not load full commission history or statements.'
          );
        }
      } catch (err: unknown) {
        setFeesError(
          err instanceof Error ? err.message : 'Failed to load fees data.'
        );
      } finally {
        setLoadingFees(false);
      }
    },
    [adminUser, selectedStatementMonth, supabase]
  );

  const loadShopDetail = useCallback(
    async (shop: Shop): Promise<ShopDetailStats> => {
      const thirtyDaysIso = getLocalMidnightIso(29);
      const [ownerRes, svcRes, barberRes, completedRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('full_name, phone')
          .eq('id', shop.owner_id)
          .maybeSingle(),
        supabase.from('services').select('id, is_active').eq('shop_id', shop.id),
        supabase
          .from('barbers')
          .select('id', { count: 'exact', head: true })
          .eq('shop_id', shop.id),
        supabase
          .from('queue_entries')
          .select('id', { count: 'exact', head: true })
          .eq('shop_id', shop.id)
          .eq('status', 'completed')
          .gte('completed_at', thirtyDaysIso)
      ]);

      const ownerRow = ownerRes.data as unknown as {
        full_name?: string;
        phone?: string | null;
      } | null;
      const svcs =
        (svcRes.data as unknown as { id: string; is_active: boolean }[]) || [];

      return {
        ownerName: ownerRow?.full_name || 'Shop Owner',
        ownerPhone: ownerRow?.phone ?? null,
        servicesTotal: svcs.length,
        servicesActive: svcs.filter((s) => s.is_active).length,
        staffCount: barberRes.count ?? 0,
        completed30d: completedRes.count ?? 0
      };
    },
    [supabase]
  );

  useEffect(() => {
    if (adminUser) {
      void loadCoreDashboardData();
      void loadFeesData(selectedStatementMonth);
    } else {
      resetAll();
    }
  }, [adminUser, loadCoreDashboardData, loadFeesData, resetAll, selectedStatementMonth]);

  const handleRefreshAll = useCallback(() => {
    setRefreshing(true);
    void loadCoreDashboardData();
    void loadFeesData(selectedStatementMonth);
  }, [loadCoreDashboardData, loadFeesData, selectedStatementMonth]);

  return {
    metrics,
    platformSettings,
    setPlatformSettings,
    shops,
    setShops,
    barbers,
    shopStaff,
    referralCounts,
    tickets,
    setTickets,
    accounts,
    setAccounts,
    accountsHasMore,
    loadingAccounts,
    loadingMoreAccounts,
    auditLogs,
    auditHasMore,
    loadingAudit,
    loadingMoreAudit,
    commissionHistory,
    selectedStatementMonth,
    setSelectedStatementMonth,
    feeStatements,
    statementSummary,
    loadingFees,
    feesError,
    loadingCore,
    refreshing,
    dataError,
    loadCoreDashboardData,
    loadAccountsPage,
    loadAuditLogsPage,
    loadFeesData,
    loadShopDetail,
    handleRefreshAll,
    resetAll
  };
}
