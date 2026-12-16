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
  computeAdminAccountGenderCounts,
  computeAdminMapDiagnostics,
  computeAdminMapRoleStats,
  filterAndSortAdminMapAccounts
} from '../utils/accountMapUtils';
import type {
  AccountDateFilter,
  AccountGenderFilter,
  AccountLocationFilter,
  AccountSortOrder,
  AccountStatusFilter
} from '../services/adminAccountsService';

declare const __DEV__: boolean | undefined;

export interface UseAdminAccountMapParams {
  adminUser: AdminUser | null;
  enabled?: boolean;
  loadingCore?: boolean;
  shops: Shop[];
  shopStaff: AdminShopStaffItem[];
  barbers: AdminBarberItem[];
  onRealtimeShopsOrStaffChanged?: () => void;
}

const DIRECTORY_STALE_MS = 5000;

export function useAdminAccountMap({
  adminUser,
  enabled = true,
  loadingCore = false,
  shops,
  shopStaff,
  barbers,
  onRealtimeShopsOrStaffChanged
}: UseAdminAccountMapParams) {
  const [rawProfiles, setRawProfiles] = useState<Profile[]>([]);
  const [customerLocations, setCustomerLocations] = useState<CustomerLocationPreference[]>([]);
  const [loadingMapProfiles, setLoadingMapProfiles] = useState(false);
  const [hasLoadedDirectory, setHasLoadedDirectory] = useState(false);
  const [mapDataError, setMapDataError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [genderFilter, setGenderFilter] = useState<AccountGenderFilter>('all');
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
  const [locationFilter, setLocationFilter] = useState<AccountLocationFilter>('all');
  const [dateFilter, setDateFilter] = useState<AccountDateFilter>('all');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<AccountSortOrder>('newest');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [onlyMissingLocation, setOnlyMissingLocation] = useState(false);

  const reqSeqRef = useRef(0);
  const hasLoadedDirectoryRef = useRef(false);
  const lastFetchedAtRef = useRef(0);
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
      if (!adminUser || !enabled) {
        if (!adminUser) {
          hasLoadedDirectoryRef.current = false;
          lastFetchedAtRef.current = 0;
          lastLoggedDiagKeyRef.current = '';
          setHasLoadedDirectory(false);
          setRawProfiles([]);
          setCustomerLocations([]);
          setMapDataError(null);
        }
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
          hasLoadedDirectoryRef.current = true;
          lastFetchedAtRef.current = Date.now();
          setHasLoadedDirectory(true);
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
    [adminUser, enabled]
  );

  useEffect(() => {
    if (!enabled || !adminUser) return;
    if (!hasLoadedDirectoryRef.current) {
      void loadDirectoryData(false);
      return;
    }
    if (Date.now() - lastFetchedAtRef.current > DIRECTORY_STALE_MS) {
      void loadDirectoryData(true);
    }
  }, [adminUser, enabled, loadDirectoryData]);

  // Realtime sync for shop coordinate updates, staff shop transfers, profile changes,
  // and customer opt-in approximate location toggles (without reloading WebView HTML).
  useEffect(() => {
    if (!adminUser || !enabled) return;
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
  }, [adminUser, enabled, loadDirectoryData]);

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

  const genderCounts = useMemo(
    () => computeAdminAccountGenderCounts(allAccounts, roleFilter),
    [allAccounts, roleFilter]
  );

  const effectiveLocationFilter: AccountLocationFilter = onlyMissingLocation
    ? 'unavailable'
    : locationFilter;

  const filteredAccounts = useMemo<AdminMapAccountItem[]>(
    () =>
      filterAndSortAdminMapAccounts(allAccounts, {
        roleFilter,
        genderFilter,
        statusFilter,
        locationFilter: effectiveLocationFilter,
        dateFilter,
        customDateFrom,
        customDateTo,
        sortOrder,
        searchQuery: debouncedSearch
      }),
    [
      allAccounts,
      customDateFrom,
      customDateTo,
      dateFilter,
      debouncedSearch,
      effectiveLocationFilter,
      genderFilter,
      roleFilter,
      sortOrder,
      statusFilter
    ]
  );

  const mappableAccounts = useMemo<AdminMapAccountItem[]>(
    () => filteredAccounts.filter(item => item.hasLocation),
    [filteredAccounts]
  );

  const roleAndSearchMatched = useMemo(
    () =>
      filterAndSortAdminMapAccounts(allAccounts, {
        roleFilter,
        genderFilter,
        statusFilter,
        locationFilter: 'all',
        dateFilter,
        customDateFrom,
        customDateTo,
        sortOrder,
        searchQuery: debouncedSearch
      }),
    [
      allAccounts,
      customDateFrom,
      customDateTo,
      dateFilter,
      debouncedSearch,
      genderFilter,
      roleFilter,
      sortOrder,
      statusFilter
    ]
  );

  const missingLocationCount = useMemo(
    () => roleAndSearchMatched.filter(item => !item.hasLocation).length,
    [roleAndSearchMatched]
  );

  const totalMappableCount = useMemo(
    () => allAccounts.filter(item => item.hasLocation).length,
    [allAccounts]
  );

  const isMapDataLoading =
    loadingMapProfiles ||
    (enabled && !hasLoadedDirectory && !mapDataError) ||
    Boolean(loadingCore && shops.length === 0);

  // Safe development-only diagnostics emitted once per loaded dataset after both
  // directory profiles and core salon/staff records have finished loading.
  useEffect(() => {
    if (
      !__DEV__ ||
      !adminUser ||
      !enabled ||
      !hasLoadedDirectory ||
      loadingMapProfiles ||
      loadingCore ||
      mapDataError
    ) {
      return;
    }
    const diag = computeAdminMapDiagnostics({
      profiles: rawProfiles,
      shops,
      customerLocations,
      allItems: allAccounts,
      renderedMarkerCount: totalMappableCount
    });
    const diagKey = JSON.stringify(diag);
    if (lastLoggedDiagKeyRef.current !== diagKey) {
      lastLoggedDiagKeyRef.current = diagKey;
      console.info('[AdminAccountMapDiagnostics]', diag);
    }
  }, [
    adminUser,
    allAccounts,
    customerLocations,
    enabled,
    hasLoadedDirectory,
    loadingCore,
    loadingMapProfiles,
    mapDataError,
    rawProfiles,
    shops,
    totalMappableCount
  ]);

  const reloadDirectoryProfiles = useCallback(() => loadDirectoryData(false), [loadDirectoryData]);

  return useMemo(
    () => ({
      rawProfiles,
      allAccounts,
      filteredAccounts,
      mappableAccounts,
      roleStats,
      genderCounts,
      missingLocationCount,
      hasLoadedDirectory,
      loadingMapProfiles: isMapDataLoading,
      mapDataError,
      roleFilter,
      setRoleFilter,
      genderFilter,
      setGenderFilter,
      statusFilter,
      setStatusFilter,
      locationFilter,
      setLocationFilter,
      dateFilter,
      setDateFilter,
      customDateFrom,
      setCustomDateFrom,
      customDateTo,
      setCustomDateTo,
      sortOrder,
      setSortOrder,
      searchInput,
      setSearchInput,
      debouncedSearch,
      onlyMissingLocation,
      setOnlyMissingLocation,
      reloadDirectoryProfiles
    }),
    [
      rawProfiles,
      allAccounts,
      filteredAccounts,
      mappableAccounts,
      roleStats,
      genderCounts,
      missingLocationCount,
      hasLoadedDirectory,
      isMapDataLoading,
      mapDataError,
      roleFilter,
      genderFilter,
      statusFilter,
      locationFilter,
      dateFilter,
      customDateFrom,
      customDateTo,
      sortOrder,
      searchInput,
      debouncedSearch,
      onlyMissingLocation,
      reloadDirectoryProfiles
    ]
  );
}
