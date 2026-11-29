import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Barber,
  PlatformSettings,
  Profile,
  QueueEntryWithDetails,
  Service,
  Shop,
  ShopStaff,
  getCommissionSummary,
  getPlatformSettings,
  getSupabaseClient
} from '@quickcut/shared';

export interface OwnerUser {
  id: string;
  email: string;
  name: string;
}

export type StaffMemberWithProfile = ShopStaff & { profile?: Profile };

// Seed shop for Alex Rivera (used only if logging in as demo seed owner offline)
export const SEED_ALEX_SHOP: Shop = {
  id: '10000000-0000-0000-0000-000000000001',
  owner_id: '00000000-0000-0000-0000-000000000002',
  name: 'Crown & Blade Barbershop',
  address: '42 Brigade Road, Indiranagar, Bengaluru',
  phone: '+91 80 4123 4567',
  latitude: 12.9716,
  longitude: 77.5946,
  status: 'approved',
  is_queue_paused: false,
  opening_time: '09:00:00',
  closing_time: '21:00:00',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};

function getThirtyDaysStartIso(): string {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 29
  ).toISOString();
}

export interface LoadOwnerDataOptions {
  shopIdOverride?: string;
  silent?: boolean;
}

export function useOwnerData(ownerUser: OwnerUser | null) {
  const supabase = getSupabaseClient();

  const [ownerProfile, setOwnerProfile] = useState<Profile | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopIdState] = useState<string>('');
  const [services, setServices] = useState<Service[]>([]);
  const [activeQueueEntries, setActiveQueueEntries] = useState<
    QueueEntryWithDetails[]
  >([]);
  const [completedEntries30d, setCompletedEntries30d] = useState<
    QueueEntryWithDetails[]
  >([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberWithProfile[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>({
    id: 1,
    commission_type: 'flat',
    commission_value: 0,
    reason: null,
    updated_by: null,
    updated_by_name: null,
    updated_at: new Date().toISOString()
  });
  const [commissionThisMonth, setCommissionThisMonth] = useState<number>(0);

  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);

  const requestSeqRef = useRef(0);
  const activeShopIdRef = useRef(activeShopId);
  activeShopIdRef.current = activeShopId;

  const activeShop = useMemo(
    () => shops.find((s) => s.id === activeShopId) || shops[0] || null,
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
        const [shopsRes, profileRes, settingsRes] = await Promise.all([
          supabase
            .from('shops')
            .select('*')
            .eq('owner_id', ownerUser.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('profiles')
            .select('*')
            .eq('id', ownerUser.id)
            .maybeSingle(),
          getPlatformSettings()
        ]);

        if (isStale()) return;

        setPlatformSettings(settingsRes);
        if (profileRes.data) {
          setOwnerProfile(profileRes.data as Profile);
        }

        if (shopsRes.error) {
          if (ownerUser.email === 'owner.alex@quickcut.com') {
            setShops([SEED_ALEX_SHOP]);
            setActiveShopIdState(SEED_ALEX_SHOP.id);
            return;
          }
          throw new Error(shopsRes.error.message || 'Could not load your shops.');
        }

        const loadedShops = (shopsRes.data as unknown as Shop[]) || [];

        // Keep existing demo offline fallback for seed Alex account
        if (
          loadedShops.length === 0 &&
          ownerUser.email === 'owner.alex@quickcut.com'
        ) {
          setShops([SEED_ALEX_SHOP]);
          setActiveShopIdState(SEED_ALEX_SHOP.id);
          return;
        }

        setShops(loadedShops);

        const requestedShopId =
          options?.shopIdOverride ?? activeShopIdRef.current;
        const targetId =
          requestedShopId && loadedShops.some((s) => s.id === requestedShopId)
            ? requestedShopId
            : loadedShops[0]?.id || '';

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

        const thirtyDaysAgoIso = getThirtyDaysStartIso();
        const now = new Date();
        const currentMonthStr = `${now.getFullYear()}-${String(
          now.getMonth() + 1
        ).padStart(2, '0')}`;

        const [
          servicesRes,
          activeQueueRes,
          completedQueueRes,
          barbersRes,
          staffRes,
          commissionRes
        ] = await Promise.all([
          supabase
            .from('services')
            .select('*')
            .eq('shop_id', targetId)
            .order('name'),
          supabase
            .from('queue_entries')
            .select(
              '*, service:services(*), customer:profiles!queue_entries_customer_id_fkey(*)'
            )
            .eq('shop_id', targetId)
            .in('status', ['waiting', 'in_service'])
            .order('queue_number', { ascending: true }),
          supabase
            .from('queue_entries')
            .select(
              '*, service:services(*), customer:profiles!queue_entries_customer_id_fkey(*)'
            )
            .eq('shop_id', targetId)
            .eq('status', 'completed')
            .or(
              `completed_at.gte.${thirtyDaysAgoIso},and(completed_at.is.null,created_at.gte.${thirtyDaysAgoIso})`
            )
            .order('completed_at', { ascending: false }),
          supabase
            .from('barbers')
            .select('*')
            .eq('shop_id', targetId)
            .order('name'),
          supabase
            .from('shop_staff')
            .select('*, profile:profiles(*)')
            .eq('shop_id', targetId),
          getCommissionSummary(currentMonthStr, targetId)
        ]);

        if (isStale()) return;

        const firstQueryErr =
          servicesRes.error ||
          activeQueueRes.error ||
          completedQueueRes.error ||
          barbersRes.error ||
          staffRes.error;

        if (servicesRes.data) setServices(servicesRes.data as Service[]);
        if (activeQueueRes.data) {
          setActiveQueueEntries(
            activeQueueRes.data as unknown as QueueEntryWithDetails[]
          );
        }
        const completedRows =
          (completedQueueRes.data as unknown as QueueEntryWithDetails[]) || [];
        if (completedQueueRes.data) {
          setCompletedEntries30d(completedRows);
        }

        if (commissionRes.success) {
          setCommissionThisMonth(commissionRes.total_commission);
        } else {
          const monthStartMs = new Date(
            now.getFullYear(),
            now.getMonth(),
            1
          ).getTime();
          const fallbackTotal = completedRows
            .filter((row) => {
              const ts = new Date(
                row.completed_at || row.updated_at || row.created_at
              ).getTime();
              return !Number.isNaN(ts) && ts >= monthStartMs;
            })
            .reduce((sum, row) => sum + Number(row.platform_fee_inr || 0), 0);
          setCommissionThisMonth(Math.round(fallbackTotal * 100) / 100);
        }

        if (barbersRes.data) setBarbers(barbersRes.data as Barber[]);
        if (staffRes.data) {
          setStaffList(staffRes.data as unknown as StaffMemberWithProfile[]);
        }

        if (firstQueryErr) {
          setDataError(
            firstQueryErr.message ||
              'Some shop data failed to load. Tap Retry to refresh.'
          );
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
    [ownerUser, supabase]
  );

  // Load whenever ownerUser changes
  useEffect(() => {
    if (ownerUser) {
      void loadOwnerData();
    } else {
      resetAllData();
    }
  }, [ownerUser, loadOwnerData, resetAllData]);

  // Fast shop switching: update active shop immediately and load data cleanly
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

  // Debounced realtime subscription for queue_entries on the active shop (~500ms)
  useEffect(() => {
    const shopId = activeShop?.id;
    if (!ownerUser || !shopId) {
      setIsLive(false);
      return;
    }

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`owner-queue-${shopId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_entries',
          filter: `shop_id=eq.${shopId}`
        },
        () => {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => {
            void loadOwnerData({ shopIdOverride: shopId, silent: true });
          }, 500);
        }
      )
      .subscribe((status) => {
        setIsLive(status === 'SUBSCRIBED');
      });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      setIsLive(false);
      void supabase.removeChannel(channel);
    };
  }, [activeShop?.id, loadOwnerData, ownerUser, supabase]);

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
