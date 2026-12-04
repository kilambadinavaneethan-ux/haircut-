import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Barber,
  PlatformSettings,
  Profile,
  QueueEntryWithDetails,
  Service,
  Shop
} from '@quickcut/shared';
import type { OwnerUser } from '../services/ownerAuthService';
import {
  fetchOwnerBaseData,
  fetchOwnerShopScopedData,
  StaffMemberWithProfile,
  subscribeToOwnerShopQueue
} from '../services/ownerDataService';

export type { OwnerUser, StaffMemberWithProfile };

export interface LoadOwnerDataOptions {
  shopIdOverride?: string;
  silent?: boolean;
}

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  id: 1,
  commission_type: 'flat',
  commission_value: 0,
  reason: null,
  updated_by: null,
  updated_by_name: null,
  updated_at: new Date().toISOString()
};

export function useOwnerData(ownerUser: OwnerUser | null) {
  const [ownerProfile, setOwnerProfile] = useState<Profile | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopIdState] = useState<string>('');
  const [services, setServices] = useState<Service[]>([]);
  const [activeQueueEntries, setActiveQueueEntries] = useState<QueueEntryWithDetails[]>([]);
  const [completedEntries30d, setCompletedEntries30d] = useState<QueueEntryWithDetails[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberWithProfile[]>([]);
  const [platformSettings, setPlatformSettings] =
    useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [commissionThisMonth, setCommissionThisMonth] = useState<number>(0);

  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);

  const requestSeqRef = useRef(0);
  const activeShopIdRef = useRef(activeShopId);
  activeShopIdRef.current = activeShopId;

  const activeShop = useMemo(
    () => shops.find(s => s.id === activeShopId) || shops[0] || null,
    [shops, activeShopId]
  );

  const resetAllData = useCallback(() => {
    requestSeqRef.current += 1;
    setOwnerProfile(null);
    setShops([]);
    setActiveShopIdState('');
    setServices([]);
    setActiveQueueEntries([]);
    setCompletedEntries30d([]);
    setBarbers([]);
    setStaffList([]);
    setCommissionThisMonth(0);
    setDataError(null);
    setIsLive(false);
    setLoadingData(false);
    setRefreshing(false);
  }, []);

  const loadOwnerData = useCallback(
    async (options?: LoadOwnerDataOptions) => {
      if (!ownerUser) return;

      const requestId = ++requestSeqRef.current;
      const isStale = () => requestId !== requestSeqRef.current;

      if (!options?.silent) {
        setLoadingData(true);
      }
      setDataError(null);

      try {
        const base = await fetchOwnerBaseData(ownerUser.id, ownerUser.email);
        if (isStale()) return;

        setPlatformSettings(base.platformSettings);
        if (base.profile) {
          setOwnerProfile(base.profile);
        }

        if (base.usedAlexFallback) {
          setShops(base.shops);
          if (base.shops[0]) setActiveShopIdState(base.shops[0].id);
          return;
        }

        setShops(base.shops);

        const requestedShopId = options?.shopIdOverride ?? activeShopIdRef.current;
        const targetId =
          requestedShopId && base.shops.some(s => s.id === requestedShopId)
            ? requestedShopId
            : base.shops[0]?.id || '';

        if (targetId !== activeShopIdRef.current) {
          setActiveShopIdState(targetId);
        }

        if (!targetId) {
          setServices([]);
          setActiveQueueEntries([]);
          setCompletedEntries30d([]);
          setBarbers([]);
          setStaffList([]);
          return;
        }

        const scoped = await fetchOwnerShopScopedData(targetId);
        if (isStale()) return;

        setServices(scoped.services);
        setActiveQueueEntries(scoped.activeQueueEntries);
        setCompletedEntries30d(scoped.completedEntries30d);
        setCommissionThisMonth(scoped.commissionThisMonth);
        setBarbers(scoped.barbers);
        setStaffList(scoped.staffList);

        if (scoped.partialError) {
          setDataError(scoped.partialError);
        }
      } catch (err: unknown) {
        if (isStale()) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to load shop data. Check your connection and retry.';
        setDataError(msg);
      } finally {
        if (!isStale()) {
          setLoadingData(false);
          setRefreshing(false);
        }
      }
    },
    [ownerUser]
  );

  useEffect(() => {
    if (ownerUser) {
      void loadOwnerData();
    } else {
      resetAllData();
    }
  }, [ownerUser, loadOwnerData, resetAllData]);

  const selectShop = useCallback(
    (shopId: string) => {
      if (!shopId || shopId === activeShopIdRef.current) return;
      setActiveShopIdState(shopId);
      setServices([]);
      setActiveQueueEntries([]);
      setCompletedEntries30d([]);
      setBarbers([]);
      setStaffList([]);
      void loadOwnerData({ shopIdOverride: shopId });
    },
    [loadOwnerData]
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void loadOwnerData();
  }, [loadOwnerData]);

  useEffect(() => {
    const shopId = activeShop?.id;
    if (!ownerUser || !shopId) {
      setIsLive(false);
      return;
    }

    return subscribeToOwnerShopQueue(
      shopId,
      () => {
        void loadOwnerData({ shopIdOverride: shopId, silent: true });
      },
      setIsLive
    );
  }, [activeShop?.id, loadOwnerData, ownerUser]);

  return {
    ownerProfile,
    setOwnerProfile,
    shops,
    setShops,
    activeShop,
    activeShopId,
    setActiveShopId: setActiveShopIdState,
    selectShop,
    services,
    setServices,
    activeQueueEntries,
    completedEntries30d,
    barbers,
    setBarbers,
    staffList,
    platformSettings,
    commissionThisMonth,
    loadingData,
    refreshing,
    dataError,
    isLive,
    loadOwnerData,
    handleRefresh,
    resetAllData
  };
}
