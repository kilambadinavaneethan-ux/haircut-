import { AccountAccess } from './AccountAccess';
import { StaffProfessionalsModal } from '../../components/StaffProfessionalsModal';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminSubrole,
  hasAdminPermission,
  mapSupabaseAuthError,
  normalizeIndianMobile,
  Profile,
  Shop,
  UserRole,
  validateAdminProvisionAccount,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validatePassword
} from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  IconButton,
  LoadingSkeleton,
  ModalSheet,
  SearchBar,
  UI_FLOATING_TAB_BAR_HEIGHT,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import {
  AccountRoleFilter,
  AdminBarberItem,
  AdminShopStaffItem,
  ProvisionedAccountReceipt
} from '../../constants/admin';
import {
  AccountDateFilter,
  AccountGenderFilter,
  AccountLocationFilter,
  AccountSortOrder,
  AccountStatusFilter
} from '../../services/adminAccountsService';
import {
  type AccountGenderCounts,
  AdminMapAccountItem,
  AdminMapRoleFilterStats,
  buildAdminMapAccounts
} from '../../utils/accountMapUtils';
import { generateTemporaryPassword } from '../../utils/adminUtils';
import { AccountCard } from './AccountCard';
import { AccountFilterSheet } from './AccountFilterSheet';
import { AccountMapPreviewCard } from './AccountMapPreviewCard';
import { AccountOverviewDetailModal } from './AccountOverviewDetailModal';
import { AccountsDirectoryMap } from './AccountsDirectoryMap';
import { EditRoleModal } from './EditRoleModal';
import { ProvisionAccountModal, type StaffDesignationKey } from './ProvisionAccountModal';
import { ProvisionReceiptModal } from './ProvisionReceiptModal';
import {
  type AccountAdvancedFilters,
  countActiveAccountFilters,
  DEFAULT_ACCOUNT_FILTERS,
  tAccounts
} from './accountFilters';

export interface AccountsScreenProps {
  currentAdminId: string;
  currentAdminScope?: AdminSubrole | null;
  accounts: Profile[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  dataError: string | null;
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
  shops: Shop[];
  referralCounts: Record<string, number>;
  roleCounts: {
    customers: number;
    owners: number;
    staff: number;
    admins: number;
  };
  initialGenderPreset?: {
    gender: AccountGenderFilter;
    token: number;
  } | null;
  bottomInset: number;
  onViewWalletDetails?: () => void;
  onLoadPage: (opts: {
    roleFilter: AccountRoleFilter;
    genderFilter?: AccountGenderFilter;
    statusFilter?: AccountStatusFilter;
    dateFilter?: AccountDateFilter;
    customDateFrom?: string;
    customDateTo?: string;
    sortOrder?: AccountSortOrder;
    search: string;
    reset: boolean;
  }) => Promise<void>;
  onProvisionAccount: (values: {
    role: UserRole;
    adminScope?: string | null;
    name: string;
    email: string;
    phone: string | null;
    password: string;
    gender?: 'male' | 'female' | null;
    shopId?: string | null;
    shopName?: string | null;
    designation?: string | null;
  }) => Promise<{ ok: boolean; error?: string; receipt?: ProvisionedAccountReceipt }>;
  onChangeRole: (profile: Profile, newRole: UserRole) => Promise<{ ok: boolean; error?: string }>;
  accountMap: {
    rawProfiles?: Profile[];
    allAccounts?: AdminMapAccountItem[];
    filteredAccounts: AdminMapAccountItem[];
    mappableAccounts: AdminMapAccountItem[];
    roleStats: AdminMapRoleFilterStats;
    genderCounts?: AccountGenderCounts;
    missingLocationCount: number;
    loadingMapProfiles: boolean;
    mapDataError: string | null;
    roleFilter: 'all' | UserRole;
    genderFilter?: AccountGenderFilter;
    statusFilter?: AccountStatusFilter;
    locationFilter?: AccountLocationFilter;
    dateFilter?: AccountDateFilter;
    customDateFrom?: string;
    customDateTo?: string;
    sortOrder?: AccountSortOrder;
    searchInput: string;
    onlyMissingLocation: boolean;
    setRoleFilter: (next: 'all' | UserRole) => void;
    setGenderFilter?: (next: AccountGenderFilter) => void;
    setStatusFilter?: (next: AccountStatusFilter) => void;
    setLocationFilter?: (next: AccountLocationFilter) => void;
    setDateFilter?: (next: AccountDateFilter) => void;
    setCustomDateFrom?: (next: string) => void;
    setCustomDateTo?: (next: string) => void;
    setSortOrder?: (next: AccountSortOrder) => void;
    setSearchInput: (next: string) => void;
    setOnlyMissingLocation: (next: boolean) => void;
    reloadDirectoryProfiles: () => Promise<void>;
  };
}

const MISSING_PAGE_SIZE = 20;

export function AccountsScreen({
  currentAdminId,
  currentAdminScope = null,
  accounts,
  hasMore,
  loading,
  loadingMore,
  refreshing,
  dataError,
  barbers,
  shopStaff,
  shops,
  referralCounts,
  roleCounts,
  initialGenderPreset = null,
  bottomInset,
  onLoadPage,
  onProvisionAccount,
  onChangeRole,
  accountMap,
  onViewWalletDetails
}: AccountsScreenProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const lang = display.language;

  const canViewLocations = hasAdminPermission(currentAdminScope, 'locations.view');
  const canCreateAdmin = hasAdminPermission(currentAdminScope, 'admins.manage');
  const canCreateAccounts = hasAdminPermission(currentAdminScope, 'accounts.create');

  const [viewMode, setViewMode] = useState<'map' | 'list'>(
    Platform.OS !== 'web' && canViewLocations ? 'map' : 'list'
  );
  const [roleFilter, setRoleFilter] = useState<AccountRoleFilter>('all');
  const [genderFilter, setGenderFilter] = useState<AccountGenderFilter>('all');
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
  const [locationFilter, setLocationFilter] = useState<AccountLocationFilter>('all');
  const [dateFilter, setDateFilter] = useState<AccountDateFilter>('all');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<AccountSortOrder>('newest');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [staffProfsOpen, setStaffProfsOpen] = useState(false);
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const [genderDropdownOpen, setGenderDropdownOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [missingListLimit, setMissingListLimit] = useState(MISSING_PAGE_SIZE);
  const [detailTarget, setDetailTarget] = useState<{
    account: AdminMapAccountItem;
    profile: Profile | null;
  } | null>(null);

  const [createVisible, setCreateVisible] = useState(false);
  const [newRole, setNewRole] = useState<UserRole | null>(null);
  const [newAdminScope, setNewAdminScope] = useState<AdminSubrole | null>(null);
  const [newGender, setNewGender] = useState<'male' | 'female' | null>(null);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newShopId, setNewShopId] = useState<string | null>(null);
  const [newDesignation, setNewDesignation] = useState<StaffDesignationKey>('barber');
  const [newPassword, setNewPassword] = useState(() => generateTemporaryPassword(16));
  const [creating, setCreating] = useState(false);
  const [hasAttemptedCreate, setHasAttemptedCreate] = useState(false);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ProvisionedAccountReceipt | null>(null);

  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [targetRole, setTargetRole] = useState<UserRole>('customer');
  const [updatingRole, setUpdatingRole] = useState(false);
  const [target, setTarget] = useState<Profile | null>(null);

  const showingMissingOnly = accountMap.onlyMissingLocation || locationFilter === 'unavailable';

  useEffect(() => {
    if (viewMode === 'map' && canViewLocations) return;
    if (showingMissingOnly) return;
    const timer = setTimeout(() => {
      void onLoadPage({
        roleFilter,
        genderFilter,
        statusFilter,
        dateFilter,
        customDateFrom,
        customDateTo,
        sortOrder,
        search,
        reset: true
      });
    }, 240);
    return () => clearTimeout(timer);
  }, [
    canViewLocations,
    customDateFrom,
    customDateTo,
    dateFilter,
    genderFilter,
    onLoadPage,
    roleFilter,
    search,
    showingMissingOnly,
    sortOrder,
    statusFilter,
    viewMode
  ]);

  useEffect(() => {
    if (!initialGenderPreset) return;
    setRoleFilter('customer');
    setGenderFilter(initialGenderPreset.gender);
    accountMap.setRoleFilter('customer');
    accountMap.setGenderFilter?.(initialGenderPreset.gender);
  }, [initialGenderPreset?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentFilters: AccountAdvancedFilters = useMemo(
    () => ({
      role: roleFilter,
      gender: genderFilter,
      status: statusFilter,
      location: accountMap.onlyMissingLocation ? 'unavailable' : locationFilter,
      date: dateFilter,
      customDateFrom,
      customDateTo,
      sort: sortOrder
    }),
    [
      accountMap.onlyMissingLocation,
      customDateFrom,
      customDateTo,
      dateFilter,
      genderFilter,
      locationFilter,
      roleFilter,
      sortOrder,
      statusFilter
    ]
  );

  const activeExtraFiltersCount = useMemo(
    () => countActiveAccountFilters(currentFilters),
    [currentFilters]
  );

  const applyAdvancedFilters = useCallback(
    (next: AccountAdvancedFilters) => {
      setRoleFilter(next.role);
      setGenderFilter(next.gender);
      setStatusFilter(next.status);
      setLocationFilter(next.location);
      setDateFilter(next.date);
      setCustomDateFrom(next.customDateFrom);
      setCustomDateTo(next.customDateTo);
      setSortOrder(next.sort);

      accountMap.setRoleFilter(next.role);
      accountMap.setGenderFilter?.(next.gender);
      accountMap.setStatusFilter?.(next.status);
      accountMap.setLocationFilter?.(next.location);
      accountMap.setOnlyMissingLocation(next.location === 'unavailable');
      accountMap.setDateFilter?.(next.date);
      accountMap.setCustomDateFrom?.(next.customDateFrom);
      accountMap.setCustomDateTo?.(next.customDateTo);
      accountMap.setSortOrder?.(next.sort);
    },
    [accountMap]
  );

  const handleRoleFilterChange = useCallback(
    (next: AccountRoleFilter) => {
      setRoleFilter(next);
      accountMap.setRoleFilter(next);
    },
    [accountMap]
  );

  const handleGenderFilterChange = useCallback(
    (next: AccountGenderFilter) => {
      setGenderFilter(next);
      accountMap.setGenderFilter?.(next);
    },
    [accountMap]
  );

  const handleSearchChange = useCallback(
    (next: string) => {
      setSearch(next);
      accountMap.setSearchInput(next);
    },
    [accountMap]
  );

  const handleSwitchToList = useCallback(
    (opts?: { onlyMissingLocation?: boolean }) => {
      if (opts?.onlyMissingLocation) {
        setLocationFilter('unavailable');
        accountMap.setLocationFilter?.('unavailable');
        accountMap.setOnlyMissingLocation(true);
      }
      setViewMode('list');
    },
    [accountMap]
  );

  const handleOpenCreate = () => {
    setNewRole(null);
    setNewAdminScope(null);
    setNewGender(null);
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setNewShopId(null);
    setNewDesignation('barber');
    setNewPassword(generateTemporaryPassword(16));
    setHasAttemptedCreate(false);
    setCreateFieldErrors({});
    setCreateError(null);
    setCreateVisible(true);
  };

  const handleCloseCreate = () => {
    setCreateVisible(false);
    setNewPassword('');
    setCreateFieldErrors({});
    setCreateError(null);
  };

  const executeCreateAccount = async (targetRoleValue: UserRole) => {
    setCreating(true);
    try {
      const normalizedPhone = newPhone.trim() ? normalizeIndianMobile(newPhone) : null;
      const assignedShop =
        targetRoleValue === 'staff' && newShopId
          ? shops.find(s => s.id === newShopId) ?? null
          : null;
      const res = await onProvisionAccount({
        role: targetRoleValue,
        adminScope: targetRoleValue === 'admin' ? newAdminScope : null,
        name: newName.trim(),
        email: newEmail.trim(),
        phone: normalizedPhone,
        password: newPassword,
        gender: newGender,
        shopId: targetRoleValue === 'staff' ? newShopId : null,
        shopName: assignedShop?.name ?? null,
        designation: targetRoleValue === 'staff' ? newDesignation : null
      });

      if (!res.ok) {
        setCreateError(
          mapSupabaseAuthError(
            { message: res.error || 'Could not create account.' },
            { context: 'provision' }
          )
        );
        return;
      }

      handleCloseCreate();
      if (res.receipt) {
        setReceipt(res.receipt);
      }
      void onLoadPage({
        roleFilter,
        genderFilter,
        statusFilter,
        dateFilter,
        customDateFrom,
        customDateTo,
        sortOrder,
        search,
        reset: true
      });
      void accountMap.reloadDirectoryProfiles();
    } finally {
      setCreating(false);
    }
  };

  const handleCreateSubmit = async () => {
    if (creating) return;
    setHasAttemptedCreate(true);
    setCreateError(null);

    const validation = validateAdminProvisionAccount({
      role: newRole,
      fullName: newName,
      gender: newGender,
      email: newEmail,
      phone: newPhone,
      password: newPassword,
      confirmPassword: newPassword,
      shopId: newRole === 'staff' ? newShopId : undefined,
      designation: newRole === 'staff' ? newDesignation : undefined,
      requireGender: true,
      lang
    });
    const nextErrors = { ...(validation.errors as Record<string, string>) };
    if (newRole === 'admin') {
      if (!canCreateAdmin) {
        setCreateError('You do not have permission to create administrator accounts.');
        return;
      }
      if (!newAdminScope) {
        nextErrors.adminScope = 'Please select an administrator role.';
      }
    }
    setCreateFieldErrors(nextErrors);
    if (!validation.valid || !newRole || Object.keys(nextErrors).length > 0) {
      return;
    }

    if (newRole === 'admin') {
      trimlyAlert(
        'Confirm Administrator Account',
        `Create a new Administrator account for "${newName.trim()}"? This account will have administrative access.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Create Admin', onPress: () => void executeCreateAccount('admin') }
        ]
      );
      return;
    }

    await executeCreateAccount(newRole);
  };

  const handleConfirmRoleSave = () => {
    if (!editingProfile) return;
    if (targetRole === editingProfile.role) {
      setEditingProfile(null);
      return;
    }

    const promptMessage =
      targetRole === 'admin'
        ? `Make ${editingProfile.full_name} an admin?`
        : `Change ${editingProfile.full_name}'s role from ${editingProfile.role.toUpperCase()} to ${targetRole.toUpperCase()}?`;

    trimlyAlert('Confirm Role Change', promptMessage, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: async () => {
          setUpdatingRole(true);
          const res = await onChangeRole(editingProfile, targetRole);
          setUpdatingRole(false);
          if (res.ok) {
            setEditingProfile(null);
          } else {
            trimlyAlert('Error', res.error || 'Could not update role.');
          }
        }
      }
    ]);
  };

  const handleInspectProfile = useCallback(
    (profile: Profile) => {
      const existing = accountMap.allAccounts?.find(a => a.id === profile.id);
      if (existing) {
        setDetailTarget({ account: existing, profile });
        return;
      }
      const built = buildAdminMapAccounts({
        profiles: [profile],
        shops,
        shopStaff,
        barbers,
        customerLocations: []
      })[0];
      if (built) {
        setDetailTarget({ account: built, profile });
      }
    },
    [accountMap.allAccounts, barbers, shopStaff, shops]
  );

  const totalProfiles =
    roleCounts.customers + roleCounts.owners + roleCounts.staff + roleCounts.admins;

  const { roleStats } = accountMap;
  const effectiveRoleStats = useMemo<AdminMapRoleFilterStats>(
    () => ({
      ...roleStats,
      all: {
        ...roleStats.all,
        total: totalProfiles > 0 ? totalProfiles : roleStats.all.total
      },
      customer: {
        ...roleStats.customer,
        total: totalProfiles > 0 ? roleCounts.customers : roleStats.customer.total
      },
      owner: {
        ...roleStats.owner,
        total: totalProfiles > 0 ? roleCounts.owners : roleStats.owner.total
      },
      staff: {
        ...roleStats.staff,
        total: totalProfiles > 0 ? roleCounts.staff : roleStats.staff.total
      },
      admin: {
        ...roleStats.admin,
        total: totalProfiles > 0 ? roleCounts.admins : roleStats.admin.total
      }
    }),
    [roleCounts, roleStats, totalProfiles]
  );

  const roleOptions: Array<{ key: 'all' | UserRole; label: string; count: number }> = [
    { key: 'all', label: tAccounts('all_accounts', lang), count: effectiveRoleStats.all.total },
    {
      key: 'customer',
      label: tAccounts('customers', lang),
      count: effectiveRoleStats.customer.total
    },
    { key: 'owner', label: tAccounts('salon_owners', lang), count: effectiveRoleStats.owner.total },
    { key: 'staff', label: tAccounts('staff', lang), count: effectiveRoleStats.staff.total },
    {
      key: 'admin',
      label: tAccounts('administrators', lang),
      count: effectiveRoleStats.admin.total
    }
  ];

  const activeRoleLabel =
    roleOptions.find(r => r.key === roleFilter)?.label ?? tAccounts('all_accounts', lang);

  const fallbackGenderCounts: AccountGenderCounts = accountMap.genderCounts ?? {
    all: effectiveRoleStats.all.total,
    male: 0,
    female: 0,
    unspecified: 0
  };

  const genderOptions: Array<{ key: AccountGenderFilter; label: string; count: number }> = [
    { key: 'all', label: tAccounts('all_genders', lang), count: fallbackGenderCounts.all },
    { key: 'male', label: tAccounts('male', lang), count: fallbackGenderCounts.male },
    { key: 'female', label: tAccounts('female', lang), count: fallbackGenderCounts.female },
    {
      key: 'unspecified',
      label: tAccounts('unspecified', lang),
      count: fallbackGenderCounts.unspecified
    }
  ];

  const activeGenderLabel =
    genderOptions.find(g => g.key === genderFilter)?.label ?? tAccounts('all_genders', lang);

  const visibleMissingAccounts = useMemo(
    () => accountMap.filteredAccounts.slice(0, missingListLimit),
    [accountMap.filteredAccounts, missingListLimit]
  );

  const reloadDirectoryProfiles = accountMap.reloadDirectoryProfiles;
  const refreshAll = useCallback(() => {
    if (viewMode === 'list' && !showingMissingOnly) {
      void onLoadPage({
        roleFilter,
        genderFilter,
        statusFilter,
        dateFilter,
        customDateFrom,
        customDateTo,
        sortOrder,
        search,
        reset: true
      });
    }
    void reloadDirectoryProfiles();
  }, [
    customDateFrom,
    customDateTo,
    dateFilter,
    genderFilter,
    onLoadPage,
    reloadDirectoryProfiles,
    roleFilter,
    search,
    showingMissingOnly,
    sortOrder,
    statusFilter,
    viewMode
  ]);

  const mapProfiles = accounts.length > 0 ? accounts : (accountMap.rawProfiles ?? []);

  return (
    <>
      {target && (
        <AccountAccess
          target={target}
          onClose={() => setTarget(null)}
          onUpdate={() => {
            setTarget(null);
            refreshAll();
          }}
        />
      )}

      {viewMode === 'map' && canViewLocations ? (
        <AccountsDirectoryMap
          mappableAccounts={accountMap.mappableAccounts}
          missingLocationCount={accountMap.missingLocationCount}
          roleStats={effectiveRoleStats}
          genderCounts={fallbackGenderCounts}
          activeExtraFiltersCount={activeExtraFiltersCount}
          loading={accountMap.loadingMapProfiles}
          dataError={accountMap.mapDataError || dataError}
          roleFilter={accountMap.roleFilter}
          genderFilter={genderFilter}
          searchQuery={accountMap.searchInput}
          bottomInset={bottomInset}
          lang={lang}
          profiles={mapProfiles}
          currentAdminId={currentAdminId}
          shops={shops}
          barbers={barbers}
          shopStaff={shopStaff}
          referralCounts={referralCounts}
          onChangeRoleFilter={handleRoleFilterChange}
          onChangeGenderFilter={handleGenderFilterChange}
          onChangeSearchQuery={handleSearchChange}
          onOpenFilters={() => setFilterSheetOpen(true)}
          onSwitchToList={handleSwitchToList}
          onOpenProvision={handleOpenCreate}
          onRefresh={refreshAll}
          onEditRole={p => {
            setEditingProfile(p);
            setTargetRole(p.role);
          }}
          onManageAccess={setTarget}
        />
      ) : (
        <FlatList<Profile>
          data={showingMissingOnly ? [] : accounts}
          keyExtractor={item => item.id}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingBottom: UI_FLOATING_TAB_BAR_HEIGHT + bottomInset + 20,
              backgroundColor: theme.colors.background
            }
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refreshAll}
              tintColor={theme.colors.accent}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeaderWrap}>
              {dataError || accountMap.mapDataError ? (
                <ErrorBanner
                  message={dataError || accountMap.mapDataError || 'Could not load accounts.'}
                  onRetry={refreshAll}
                  style={styles.errorBanner}
                />
              ) : null}

              {/* Compact Header */}
              <View style={styles.headerRow}>
                <View style={styles.headerLeft}>
                  <AppText variant="heading" weight="800" color="primary" numberOfLines={1}>
                    {tAccounts('accounts', lang)} ({effectiveRoleStats.all.total})
                  </AppText>
                  {loading ? <ActivityIndicator size="small" color={theme.colors.accent} /> : null}
                </View>
                <View style={styles.headerIconsRow}>
                  {canViewLocations ? (
                    <IconButton
                      icon="map-outline"
                      variant="surface"
                      accessibilityLabel={tAccounts('map_view', lang)}
                      onPress={() => {
                        accountMap.setOnlyMissingLocation(false);
                        if (locationFilter === 'unavailable') {
                          setLocationFilter('all');
                          accountMap.setLocationFilter?.('all');
                        }
                        setViewMode('map');
                      }}
                      style={theme.shadows.sm}
                    />
                  ) : null}
                  {canCreateAccounts ? (
                    <IconButton
                      icon="person-add-outline"
                      variant="surface"
                      accessibilityLabel="Add Account"
                      onPress={handleOpenCreate}
                      style={theme.shadows.sm}
                    />
                  ) : null}
                </View>
              </View>

              {/* Single Clean Search Bar */}
              <SearchBar
                value={search}
                onChangeText={handleSearchChange}
                placeholder={tAccounts('search_placeholder', lang)}
                accessibilityLabel={tAccounts('search_placeholder', lang)}
                style={styles.searchBar}
              />

              {/* 3 Compact Controls: [All Accounts ▼] [All Genders ▼] [Filters] */}
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  onPress={() => setRoleDropdownOpen(true)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Select role filter"
                  style={[
                    styles.controlChip,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.borderStrong
                    }
                  ]}
                >
                  <AppText
                    variant="caption"
                    weight="700"
                    color="primary"
                    numberOfLines={1}
                    style={styles.flexShrink}
                  >
                    {activeRoleLabel}
                  </AppText>
                  <Ionicons name="chevron-down" size={14} color={theme.colors.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setGenderDropdownOpen(true)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Select gender filter"
                  style={[
                    styles.controlChip,
                    {
                      backgroundColor:
                        genderFilter !== 'all' ? theme.colors.ink : theme.colors.surface,
                      borderColor:
                        genderFilter !== 'all' ? theme.colors.ink : theme.colors.borderStrong
                    }
                  ]}
                >
                  <AppText
                    variant="caption"
                    weight="700"
                    color={genderFilter !== 'all' ? 'onInk' : 'primary'}
                    numberOfLines={1}
                    style={styles.flexShrink}
                  >
                    {activeGenderLabel}
                  </AppText>
                  <Ionicons
                    name="chevron-down"
                    size={14}
                    color={genderFilter !== 'all' ? theme.colors.onInk : theme.colors.textSecondary}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setFilterSheetOpen(true)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={tAccounts('filters', lang)}
                  style={[
                    styles.controlChip,
                    styles.filtersChip,
                    {
                      backgroundColor:
                        activeExtraFiltersCount > 0 ? theme.colors.ink : theme.colors.surface,
                      borderColor:
                        activeExtraFiltersCount > 0 ? theme.colors.ink : theme.colors.borderStrong
                    }
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={14}
                    color={activeExtraFiltersCount > 0 ? theme.colors.onInk : theme.colors.text}
                  />
                  <AppText
                    variant="caption"
                    weight="700"
                    color={activeExtraFiltersCount > 0 ? 'onInk' : 'primary'}
                    numberOfLines={1}
                  >
                    {activeExtraFiltersCount > 0
                      ? `${tAccounts('filters', lang)} (${activeExtraFiltersCount})`
                      : tAccounts('filters', lang)}
                  </AppText>
                </TouchableOpacity>
              </View>

              {/* Compact Missing Location Pill */}
              {accountMap.missingLocationCount > 0 || showingMissingOnly ? (
                <TouchableOpacity
                  onPress={() => {
                    const next = !showingMissingOnly;
                    setLocationFilter(next ? 'unavailable' : 'all');
                    accountMap.setLocationFilter?.(next ? 'unavailable' : 'all');
                    accountMap.setOnlyMissingLocation(next);
                  }}
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel="Toggle accounts without location"
                  style={[
                    styles.missingChip,
                    {
                      backgroundColor: showingMissingOnly
                        ? theme.colors.ink
                        : theme.colors.surface,
                      borderColor: showingMissingOnly
                        ? theme.colors.ink
                        : theme.colors.borderStrong
                    }
                  ]}
                >
                  <Ionicons
                    name="location-outline"
                    size={13}
                    color={
                      showingMissingOnly
                        ? theme.colors.onInk
                        : theme.colors.status.warning.solid
                    }
                  />
                  <AppText
                    variant="micro"
                    weight="700"
                    color={showingMissingOnly ? 'onInk' : 'primary'}
                  >
                    {showingMissingOnly
                      ? `${accountMap.missingLocationCount} ${tAccounts('without_location', lang)} · Clear`
                      : `${accountMap.missingLocationCount} ${tAccounts('without_location', lang)}`}
                  </AppText>
                </TouchableOpacity>
              ) : null}

              {!showingMissingOnly &&
              (currentAdminScope === 'super_admin' ||
                hasAdminPermission(currentAdminScope, 'accounts.view') ||
                hasAdminPermission(currentAdminScope, 'trust.view')) ? (
                <View style={{ marginBottom: 8 }}>
                  <Button
                    label="Staff Professionals (TR-ST IDs)"
                    variant="outline"
                    size="sm"
                    icon="id-card-outline"
                    onPress={() => setStaffProfsOpen(true)}
                  />
                </View>
              ) : null}

              {showingMissingOnly ? (
                <View style={styles.missingSection}>
                  {visibleMissingAccounts.length === 0 ? (
                    <EmptyState
                      title="No Unmapped Accounts"
                      subtitle="All matching accounts have an active shop or shared approximate location."
                      icon="checkmark-circle-outline"
                      actionLabel="Show All Accounts"
                      onAction={() => {
                        setLocationFilter('all');
                        accountMap.setLocationFilter?.('all');
                        accountMap.setOnlyMissingLocation(false);
                      }}
                    />
                  ) : (
                    <>
                      {visibleMissingAccounts.map(acc => (
                        <AccountMapPreviewCard
                          key={acc.markerKey}
                          account={acc}
                          lang={lang}
                          onPress={() =>
                            setDetailTarget({
                              account: acc,
                              profile: accounts.find(p => p.id === acc.id) ?? null
                            })
                          }
                          onViewDetails={() =>
                            setDetailTarget({
                              account: acc,
                              profile: accounts.find(p => p.id === acc.id) ?? null
                            })
                          }
                        />
                      ))}
                      {accountMap.filteredAccounts.length > visibleMissingAccounts.length ? (
                        <Button
                          label={`Load more (${accountMap.filteredAccounts.length - visibleMissingAccounts.length} remaining)`}
                          variant="outline"
                          onPress={() => setMissingListLimit(prev => prev + MISSING_PAGE_SIZE)}
                          fullWidth
                        />
                      ) : null}
                    </>
                  )}
                </View>
              ) : loading && accounts.length === 0 ? (
                <View style={styles.skeletonWrap}>
                  <LoadingSkeleton lines={4} height={64} />
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            showingMissingOnly || (loading && accounts.length === 0) ? undefined : (
              <EmptyState
                title={tAccounts('no_accounts_found', lang)}
                subtitle="Try adjusting your search or clearing active filters."
                icon="people-outline"
                actionLabel={
                  activeExtraFiltersCount > 0 || search.trim() ? 'Clear Filters' : undefined
                }
                onAction={
                  activeExtraFiltersCount > 0 || search.trim()
                    ? () => {
                        handleSearchChange('');
                        applyAdvancedFilters(DEFAULT_ACCOUNT_FILTERS);
                      }
                    : undefined
                }
              />
            )
          }
          ListFooterComponent={
            !showingMissingOnly && hasMore ? (
              <Button
                label="Load 50 more accounts"
                variant="outline"
                loading={loadingMore}
                onPress={() =>
                  void onLoadPage({
                    roleFilter,
                    genderFilter,
                    statusFilter,
                    dateFilter,
                    customDateFrom,
                    customDateTo,
                    sortOrder,
                    search,
                    reset: false
                  })
                }
                fullWidth
                style={styles.loadMoreBtn}
              />
            ) : undefined
          }
          renderItem={({ item }) => (
            <AccountCard
              profile={item}
              isCurrentAdmin={item.id === currentAdminId}
              barbers={barbers}
              shopStaff={shopStaff}
              shops={shops}
              onPress={handleInspectProfile}
            />
          )}
        />
      )}

      {/* Role Dropdown Modal */}
      <ModalSheet
        visible={roleDropdownOpen}
        onClose={() => setRoleDropdownOpen(false)}
        title="Select Account Role"
      >
        <View style={styles.sheetList}>
          {roleOptions.map((opt, idx) => {
            const active = opt.key === roleFilter;
            return (
              <TouchableOpacity
                key={opt.key}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  handleRoleFilterChange(opt.key);
                  setRoleDropdownOpen(false);
                }}
                style={[
                  styles.sheetRow,
                  {
                    borderBottomColor: theme.colors.borderSubtle,
                    borderBottomWidth:
                      idx === roleOptions.length - 1 ? 0 : StyleSheet.hairlineWidth
                  }
                ]}
              >
                <AppText
                  variant="body"
                  weight={active ? '800' : '600'}
                  color={active ? 'accent' : 'primary'}
                  style={styles.flex}
                >
                  {opt.label} ({opt.count})
                </AppText>
                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>

      {/* Gender Dropdown Modal */}
      <ModalSheet
        visible={genderDropdownOpen}
        onClose={() => setGenderDropdownOpen(false)}
        title={tAccounts('gender', lang)}
      >
        <View style={styles.sheetList}>
          {genderOptions.map((opt, idx) => {
            const active = opt.key === genderFilter;
            return (
              <TouchableOpacity
                key={opt.key}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  handleGenderFilterChange(opt.key);
                  setGenderDropdownOpen(false);
                }}
                style={[
                  styles.sheetRow,
                  {
                    borderBottomColor: theme.colors.borderSubtle,
                    borderBottomWidth:
                      idx === genderOptions.length - 1 ? 0 : StyleSheet.hairlineWidth
                  }
                ]}
              >
                <AppText
                  variant="body"
                  weight={active ? '800' : '600'}
                  color={active ? 'accent' : 'primary'}
                  style={styles.flex}
                >
                  {opt.label} ({opt.count})
                </AppText>
                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>

      <AccountFilterSheet
        visible={filterSheetOpen}
        filters={currentFilters}
        lang={lang}
        onClose={() => setFilterSheetOpen(false)}
        onApply={applyAdvancedFilters}
      />

      <AccountOverviewDetailModal
        account={detailTarget?.account ?? null}
        profile={detailTarget?.profile ?? null}
        currentAdminId={currentAdminId}
        currentAdminScope={currentAdminScope}
        shops={shops}
        barbers={barbers}
        shopStaff={shopStaff}
        referralCounts={referralCounts}
        onClose={() => setDetailTarget(null)}
        onViewOnMap={() => setViewMode('map')}
        onViewWalletDetails={onViewWalletDetails}
        onEditRole={p => {
          setEditingProfile(p);
          setTargetRole(p.role);
        }}
        onManageAccess={setTarget}
      />

      <StaffProfessionalsModal
        visible={staffProfsOpen}
        adminScope={currentAdminScope}
        onClose={() => setStaffProfsOpen(false)}
      />

      <ProvisionAccountModal
        visible={createVisible}
        creating={creating}
        createError={createError}
        fieldErrors={createFieldErrors}
        newRole={newRole}
        onChangeRole={r => {
          setNewRole(r);
          setNewAdminScope(null);
          setNewShopId(null);
          setNewDesignation('barber');
          setCreateFieldErrors(prev => {
            const next = { ...prev };
            delete next.role;
            delete next.adminScope;
            delete next.shopId;
            delete next.designation;
            return next;
          });
        }}
        newAdminScope={newAdminScope}
        onChangeAdminScope={s => {
          setNewAdminScope(s);
          setCreateFieldErrors(prev => {
            const next = { ...prev };
            delete next.adminScope;
            return next;
          });
        }}
        canCreateAdmin={canCreateAdmin}
        newGender={newGender}
        onChangeGender={g => {
          setNewGender(g);
          setCreateFieldErrors(prev => {
            const next = { ...prev };
            delete next.gender;
            return next;
          });
        }}
        newName={newName}
        onChangeName={val => {
          setNewName(val);
          if (hasAttemptedCreate || createFieldErrors.fullName) {
            const err = validateFullName(val, lang);
            setCreateFieldErrors(prev => {
              const next = { ...prev };
              if (err) next.fullName = err;
              else delete next.fullName;
              return next;
            });
          }
        }}
        newEmail={newEmail}
        onChangeEmail={val => {
          setNewEmail(val);
          if (hasAttemptedCreate || createFieldErrors.email) {
            const err = validateEmail(val, lang);
            setCreateFieldErrors(prev => {
              const next = { ...prev };
              if (err) next.email = err;
              else delete next.email;
              return next;
            });
          }
        }}
        newPhone={newPhone}
        onChangePhone={val => {
          setNewPhone(val);
          if (hasAttemptedCreate || createFieldErrors.phone) {
            const err = validateMobileNumber(val, { required: false, lang });
            setCreateFieldErrors(prev => {
              const next = { ...prev };
              if (err) next.phone = err;
              else delete next.phone;
              return next;
            });
          }
        }}
        newPassword={newPassword}
        onChangePassword={val => {
          setNewPassword(val);
          if (hasAttemptedCreate || createFieldErrors.password) {
            const err = validatePassword(val, lang);
            setCreateFieldErrors(prev => {
              const next = { ...prev };
              if (err) next.password = err;
              else delete next.password;
              return next;
            });
          }
        }}
        shops={shops}
        selectedShopId={newShopId}
        onChangeShopId={id => {
          setNewShopId(id);
          setCreateFieldErrors(prev => {
            const next = { ...prev };
            delete next.shopId;
            return next;
          });
        }}
        designation={newDesignation}
        onChangeDesignation={setNewDesignation}
        onRegeneratePassword={() => {
          const nextPw = generateTemporaryPassword(16);
          setNewPassword(nextPw);
          if (createFieldErrors.password) {
            setCreateFieldErrors(prev => {
              const next = { ...prev };
              delete next.password;
              return next;
            });
          }
        }}
        onDismissError={() => setCreateError(null)}
        onClose={handleCloseCreate}
        onSubmit={() => void handleCreateSubmit()}
      />

      <ProvisionReceiptModal
        receipt={receipt}
        onClose={() => setReceipt(null)}
        onViewAccount={rec => {
          setViewMode('list');
          handleSearchChange(rec.name);
        }}
      />

      <EditRoleModal
        profile={editingProfile}
        targetRole={targetRole}
        updatingRole={updatingRole}
        onChangeTargetRole={setTargetRole}
        onClose={() => setEditingProfile(null)}
        onConfirmSave={handleConfirmRoleSave}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1
  },
  flexShrink: {
    flexShrink: 1
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    flexGrow: 1
  },
  listHeaderWrap: {
    gap: 10,
    marginBottom: 10
  },
  errorBanner: {
    marginBottom: 2
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0
  },
  headerIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  searchBar: {
    marginBottom: 0
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  controlChip: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  filtersChip: {
    flex: 0.85
  },
  missingChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  missingSection: {
    marginTop: 4
  },
  skeletonWrap: {
    marginTop: 6
  },
  loadMoreBtn: {
    marginTop: 8
  },
  sheetList: {
    paddingVertical: 4
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    minHeight: 48
  }
});
