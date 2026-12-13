import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type CustomerLocationPreference,
  getSupabaseClient,
  type Profile,
  type Shop,
  type UserRole
} from '@quickcut/shared';
import { AdminBarberItem, AdminShopStaffItem, AdminUser } from '../constants/admin';
import { fetchAdminMapDirectoryData } from '../services/adminAccountMapService';
import {
  type AdminMapAccountItem,
  type AdminMapRoleFilterStats,
  buildAdminMapAccounts,
  computeAdminMapDiagnostics,
  computeAdminMapRoleStats,
  filterAdminMapAccounts
} from '../utils/accountMapUtils';

declare const __DEV__: boolean | undefined;

export interface UseAdminAccountMapParams {
  adminUser: AdminUser | null;
  shops: Shop[];
  shopStaff: AdminShopStaffItem[];
  barbers: AdminBarberItem[];
  onRealtimeShopsOrStaffChanged?: () => void;
}

export function useAdminAccountMap({
  adminUser,
  shops,
  shopStaff,
  barbers,
  onRealtimeShopsOrStaffChanged
}: UseAdminAccountMapParams) {
  const [rawProfiles, setRawProfiles] = useState<Profile[]>([]);
  const [customerLocations, setCustomerLocations] = useState<CustomerLocationPreference[]>([]);
  const [loadingMapProfiles, setLoadingMapProfiles] = useState(false);
  const [mapDataError, setMapDataError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [onlyMissingLocation, setOnlyMissingLocation] = useState(false);

  const reqSeqRef = useRef(0);
  const lastLoggedDiagKeyRef = useRef('');
  const realtimeCoreCbRef = useRef(onRealtimeShopsOrStaffChanged);
  realtimeCoreCbRef.current = onRealtimeShopsOrStaffChanged;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
    }, 240);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadDirectoryData = useCallback(
    async (silent = false) => {
      if (!adminUser) {
        setRawProfiles([]);
        setCustomerLocations([]);
        setMapDataError(null);
        return;
      }

      const seq = ++reqSeqRef.current;
      if (!silent) {
        setLoadingMapProfiles(true);
      }
      setMapDataError(null);

      try {
        const payload = await fetchAdminMapDirectoryData();
        if (seq === reqSeqRef.current) {
          setRawProfiles(payload.profiles);
          setCustomerLocations(payload.customerLocations);
        }
      } catch (err: unknown) {
        if (seq === reqSeqRef.current) {
          setMapDataError(
            err instanceof Error ? err.message : 'Unable to load account map data. Tap Retry.'
          );
        }
      } finally {
        if (seq === reqSeqRef.current && !silent) {
          setLoadingMapProfiles(false);
        }
      }
    },
    [adminUser]
  );

  useEffect(() => {
    void loadDirectoryData(false);
  }, [loadDirectoryData]);

  // Realtime sync for shop coordinate updates, staff shop transfers, profile changes,
  // and customer opt-in approximate location toggles (without reloading WebView HTML).
  useEffect(() => {
    if (!adminUser) return;
    const supabase = getSupabaseClient();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingCoreReload = false;

    const scheduleSync = (reloadCore: boolean) => {
      if (reloadCore) pendingCoreReload = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const shouldReloadCore = pendingCoreReload;
        pendingCoreReload = false;
        void loadDirectoryData(true);
        if (shouldReloadCore) {
          realtimeCoreCbRef.current?.();
        }
      }, 450);
    };

    const channel = supabase
      .channel('admin-home-account-map-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customer_location_preferences' },
        () => scheduleSync(false)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shops' }, () =>
        scheduleSync(true)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shop_staff' }, () =>
        scheduleSync(true)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () =>
        scheduleSync(false)
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      void supabase.removeChannel(channel);
    };
  }, [adminUser, loadDirectoryData]);

  const allAccounts = useMemo<AdminMapAccountItem[]>(
    () =>
      buildAdminMapAccounts({
        profiles: rawProfiles,
        shops,
        shopStaff,
        barbers,
        customerLocations
      }),
    [rawProfiles, shops, shopStaff, barbers, customerLocations]
  );

  const roleStats = useMemo<AdminMapRoleFilterStats>(
    () => computeAdminMapRoleStats(allAccounts),
    [allAccounts]
  );

  const filteredAccounts = useMemo<AdminMapAccountItem[]>(
    () => filterAdminMapAccounts(allAccounts, roleFilter, debouncedSearch, onlyMissingLocation),
    [allAccounts, roleFilter, debouncedSearch, onlyMissingLocation]
  );

  const mappableAccounts = useMemo<AdminMapAccountItem[]>(
    () => filteredAccounts.filter(item => item.hasLocation),
    [filteredAccounts]
  );

  const roleAndSearchMatched = useMemo(
    () => filterAdminMapAccounts(allAccounts, roleFilter, debouncedSearch, false),
    [allAccounts, roleFilter, debouncedSearch]
  );

  const missingLocationCount = useMemo(
    () => roleAndSearchMatched.filter(item => !item.hasLocation).length,
    [roleAndSearchMatched]
  );

  // Safe development-only diagnostics (aggregate counts only, never PII or coordinates)
  useEffect(() => {
    if (!__DEV__ || !adminUser) return;
    const diag = computeAdminMapDiagnostics({
      profiles: rawProfiles,
      shops,
      customerLocations,
      allItems: allAccounts,
      renderedMarkerCount: mappableAccounts.length
    });
    const diagKey = JSON.stringify(diag);
    if (lastLoggedDiagKeyRef.current !== diagKey) {
      lastLoggedDiagKeyRef.current = diagKey;
      console.info('[AdminAccountMapDiagnostics]', diag);
    }
  }, [adminUser, allAccounts, customerLocations, mappableAccounts.length, rawProfiles, shops]);

  return {
    allAccounts,
    filteredAccounts,
    mappableAccounts,
    roleStats,
    missingLocationCount,
    loadingMapProfiles,
    mapDataError,
    roleFilter,
    setRoleFilter,
    searchInput,
    setSearchInput,
    debouncedSearch,
    onlyMissingLocation,
    setOnlyMissingLocation,
    reloadDirectoryProfiles: () => loadDirectoryData(false)
  };
}
