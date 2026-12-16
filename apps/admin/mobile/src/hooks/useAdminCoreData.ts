import { useCallback, useRef, useState } from 'react';
import { Shop, SupportTicket } from '@quickcut/shared';
import {
  AdminBarberItem,
  AdminShopStaffItem,
  AdminUser,
  DashboardMetrics,
  EMPTY_METRICS,
  OwnerSummary
} from '../constants/admin';
import { fetchCoreDashboardData } from '../services/adminMetricsService';

export function useAdminCoreData(adminUser: AdminUser | null) {
  const [metrics, setMetrics] = useState<DashboardMetrics>(EMPTY_METRICS);
  const [shops, setShops] = useState<Shop[]>([]);
  const [barbers, setBarbers] = useState<AdminBarberItem[]>([]);
  const [shopStaff, setShopStaff] = useState<AdminShopStaffItem[]>([]);
  const [ownerMap, setOwnerMap] = useState<Record<string, OwnerSummary>>({});
  const [referralCounts, setReferralCounts] = useState<Record<string, number>>({});
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingCore, setLoadingCore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const coreSeqRef = useRef(0);

  const resetCore = useCallback(() => {
    coreSeqRef.current += 1;
    setMetrics(EMPTY_METRICS);
    setShops([]);
    setBarbers([]);
    setShopStaff([]);
    setOwnerMap({});
    setReferralCounts({});
    setTickets([]);
    setDataError(null);
  }, []);

  const loadCoreDashboardData = useCallback(async () => {
    if (!adminUser) return;
    const seq = ++coreSeqRef.current;
    const isStale = () => seq !== coreSeqRef.current;

    setLoadingCore(true);
    setDataError(null);

    try {
      const bundle = await fetchCoreDashboardData();
      if (isStale()) return;

      setShops(bundle.shops);
      setTickets(bundle.tickets);
      setBarbers(bundle.barbers);
      setShopStaff(bundle.shopStaff);
      setOwnerMap(bundle.ownerMap);
      setReferralCounts(bundle.referralCounts);
      setMetrics(bundle.metrics);
      if (bundle.firstError) {
        setDataError(bundle.firstError);
      }
    } catch (err: unknown) {
      if (isStale()) return;
      setDataError(
        err instanceof Error ? err.message : 'Failed to load platform metrics. Tap Retry.'
      );
    } finally {
      if (!isStale()) {
        setLoadingCore(false);
        setRefreshing(false);
      }
    }
  }, [adminUser]);

  return {
    metrics,
    shops,
    setShops,
    barbers,
    shopStaff,
    ownerMap,
    referralCounts,
    tickets,
    setTickets,
    loadingCore,
    refreshing,
    setRefreshing,
    dataError,
    setDataError,
    loadCoreDashboardData,
    resetCore
  };
}
