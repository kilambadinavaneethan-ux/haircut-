import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Appointment,
  Barber,
  Profile,
  QueueEntryWithDetails,
  Service,
  Shop,
  type StaffService,
  splitShopAppointments
} from '@quickcut/shared';
import type { OwnerUser } from '../services/ownerAuthService';
import {
  fetchOwnerBaseData,
  fetchOwnerShopScopedData,
  StaffMemberWithProfile,
  subscribeToOwnerShopQueue
} from '../services/ownerDataService';

export type { StaffMemberWithProfile };

export interface LoadOwnerDataOptions {
  shopIdOverride?: string;
  silent?: boolean;
}

export function useOwnerData(ownerUser: OwnerUser | null) {
  const [ownerProfile, setOwnerProfile] = useState<Profile | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopIdState] = useState<string>('');
  const [services, setServices] = useState<Service[]>([]);
  const [activeQueueEntries, setActiveQueueEntries] = useState<QueueEntryWithDetails[]>([]);
  const [completedEntries30d, setCompletedEntries30d] = useState<QueueEntryWithDetails[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberWithProfile[]>([]);
  const [staffServices, setStaffServices] = useState<StaffService[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [loadedOwnerId, setLoadedOwnerId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [clockTick, setClockTick] = useState(() => Date.now());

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
    setStaffServices([]);
    setAppointments([]);
    setDataError(null);
    setIsLive(false);
    setLoadingData(false);
    setLoadedOwnerId(null);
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
        const base = await fetchOwnerBaseData(ownerUser.id);
        if (isStale()) return;

        if (base.profile) {
          setOwnerProfile(base.profile);
        }

        setShops(base.shops);
        setLoadedOwnerId(ownerUser.id);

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
          setStaffServices([]);
          setAppointments([]);
          return;
        }

        const scoped = await fetchOwnerShopScopedData(targetId);
        if (isStale()) return;

        setServices(scoped.services);
        setActiveQueueEntries(scoped.activeQueueEntries);
        setCompletedEntries30d(scoped.completedEntries30d);
        setBarbers(scoped.barbers);
        setStaffList(scoped.staffList);
        setStaffServices(scoped.staffServices);
        setAppointments(scoped.appointments);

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
      setStaffServices([]);
      setAppointments([]);
      void loadOwnerData({ shopIdOverride: shopId });
    },
    [loadOwnerData]
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void loadOwnerData();
  }, [loadOwnerData]);

  useEffect(() => {
    const timer = setInterval(() => setClockTick(Date.now()), 30_000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const shopId = activeShop?.id;
    if (!ownerUser || !shopId) {
      setIsLive(false);
      return;
    }

    return subscribeToOwnerShopQueue(
      shopId,
      () => {
        setClockTick(Date.now());
        void loadOwnerData({ shopIdOverride: shopId, silent: true });
      },
      setIsLive
    );
  }, [activeShop?.id, loadOwnerData, ownerUser]);

  const { upcoming: upcomingAppointments, overdue: overdueAppointments } = useMemo(
    () =>
      splitShopAppointments(
        appointments,
        activeShop?.timezone || 'Asia/Kolkata',
        clockTick,
        activeShop?.arrival_grace_minutes ?? 15
      ),
    [activeShop?.arrival_grace_minutes, activeShop?.timezone, appointments, clockTick]
  );

  return {
    ownerProfile,
    setOwnerProfile,
    shops,
    setShops,
    activeShop,
    setActiveShopId: setActiveShopIdState,
    selectShop,
    services,
    setServices,
    activeQueueEntries,
    completedEntries30d,
    barbers,
    setBarbers,
    staffList,
    setStaffList,
    staffServices,
    appointments: upcomingAppointments,
    overdueAppointments,
    loadingData,
    hasLoadedShops: Boolean(ownerUser && (loadedOwnerId === ownerUser.id || shops.length > 0)),
    refreshing,
    dataError,
    isLive,
    loadOwnerData,
    handleRefresh,
    resetAllData
  };
}
