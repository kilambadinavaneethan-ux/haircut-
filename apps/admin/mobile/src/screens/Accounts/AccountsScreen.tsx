import { AccountAccess } from './AccountAccess';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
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
  FilterChips,
  Screen,
  SearchBar,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import {
  AccountRoleFilter,
  AdminBarberItem,
  AdminShopStaffItem,
  ProvisionedAccountReceipt
} from '../../constants/admin';
import { AdminMapAccountItem, AdminMapRoleFilterStats } from '../../utils/accountMapUtils';
import { generateTemporaryPassword } from '../../utils/adminUtils';
import { AccountCard } from './AccountCard';
import { AccountMapPreviewCard } from './AccountMapPreviewCard';
import { AccountOverviewDetailModal } from './AccountOverviewDetailModal';
import { AccountsDirectoryMap } from './AccountsDirectoryMap';
import { EditRoleModal } from './EditRoleModal';
import { ProvisionAccountModal } from './ProvisionAccountModal';
import { ProvisionReceiptModal } from './ProvisionReceiptModal';

export interface AccountsScreenProps {
  currentAdminId: string;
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
  bottomInset: number;
  onLoadPage: (opts: {
    roleFilter: AccountRoleFilter;
    search: string;
    reset: boolean;
  }) => Promise<void>;
  onProvisionAccount: (values: {
    role: UserRole;
    name: string;
    email: string;
    phone: string | null;
    password: string;
  }) => Promise<{ ok: boolean; error?: string; receipt?: ProvisionedAccountReceipt }>;
  onChangeRole: (profile: Profile, newRole: UserRole) => Promise<{ ok: boolean; error?: string }>;
  accountMap: {
    filteredAccounts: AdminMapAccountItem[];
    mappableAccounts: AdminMapAccountItem[];
    roleStats: AdminMapRoleFilterStats;
    missingLocationCount: number;
    loadingMapProfiles: boolean;
    mapDataError: string | null;
    roleFilter: 'all' | UserRole;
    searchInput: string;
    onlyMissingLocation: boolean;
    setRoleFilter: (next: 'all' | UserRole) => void;
    setSearchInput: (next: string) => void;
    setOnlyMissingLocation: (next: boolean) => void;
    reloadDirectoryProfiles: () => Promise<void>;
  };
}

const MISSING_PAGE_SIZE = 20;

export function AccountsScreen({
  currentAdminId,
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
  bottomInset,
  onLoadPage,
  onProvisionAccount,
  onChangeRole,
  accountMap
}: AccountsScreenProps) {
  const theme = useTheme();
  const [viewMode, setViewMode] = useState<'map' | 'list'>(Platform.OS !== 'web' ? 'map' : 'list');
  const [roleFilter, setRoleFilter] = useState<AccountRoleFilter>('all');
  const [search, setSearch] = useState('');
  const [missingListLimit, setMissingListLimit] = useState(MISSING_PAGE_SIZE);
  const [missingDetailAccount, setMissingDetailAccount] = useState<AdminMapAccountItem | null>(
    null
  );

  const [createVisible, setCreateVisible] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('staff');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState(() => generateTemporaryPassword(10));
  const [creating, setCreating] = useState(false);
  const [hasAttemptedCreate, setHasAttemptedCreate] = useState(false);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ProvisionedAccountReceipt | null>(null);

  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [targetRole, setTargetRole] = useState<UserRole>('customer');
  const [updatingRole, setUpdatingRole] = useState(false);
  const [target, setTarget] = useState<Profile | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      void onLoadPage({ roleFilter, search, reset: true });
    }, 220);
    return () => clearTimeout(timer);
  }, [onLoadPage, roleFilter, search]);

  useEffect(() => {
    setMissingListLimit(MISSING_PAGE_SIZE);
  }, [accountMap.roleFilter, accountMap.searchInput, accountMap.onlyMissingLocation]);

  const handleRoleFilterChange = (next: AccountRoleFilter) => {
    setRoleFilter(next);
    accountMap.setRoleFilter(next);
  };

  const handleSearchChange = (next: string) => {
    setSearch(next);
    accountMap.setSearchInput(next);
  };

  const handleSwitchToList = (opts?: {
    onlyMissingLocation?: boolean;
    focusSearchName?: string;
  }) => {
    if (opts?.onlyMissingLocation) {
      accountMap.setOnlyMissingLocation(true);
    } else {
      accountMap.setOnlyMissingLocation(false);
    }
    if (opts?.focusSearchName) {
      handleSearchChange(opts.focusSearchName);
    }
    setViewMode('list');
  };

  const handleOpenCreate = () => {
    setNewRole('staff');
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setNewPassword(generateTemporaryPassword(10));
    setHasAttemptedCreate(false);
    setCreateFieldErrors({});
    setCreateError(null);
    setCreateVisible(true);
  };

  const handleCreateSubmit = async () => {
    if (creating) return;
    setHasAttemptedCreate(true);
    setCreateError(null);

    const validation = validateAdminProvisionAccount({
      role: newRole,
      fullName: newName,
      email: newEmail,
      phone: newPhone,
      password: newPassword,
      confirmPassword: newPassword
    });
    setCreateFieldErrors(validation.errors as Record<string, string>);
    if (!validation.valid) {
      return;
    }

    setCreating(true);
    try {
      const normalizedPhone = newPhone.trim() ? normalizeIndianMobile(newPhone) : null;
      const res = await onProvisionAccount({
        role: newRole,
        name: newName.trim(),
        email: newEmail.trim(),
        phone: normalizedPhone,
        password: newPassword
      });

      if (!res.ok) {
        setCreateError(
          mapSupabaseAuthError(
            { message: res.error || 'Could not create account.' },
            {
              context: 'provision'
            }
          )
        );
        return;
      }

      setCreateVisible(false);
      if (res.receipt) {
        setReceipt(res.receipt);
      }
      void onLoadPage({ roleFilter, search, reset: true });
      void accountMap.reloadDirectoryProfiles();
    } finally {
      setCreating(false);
    }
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

    Alert.alert('Confirm Role Change', promptMessage, [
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
            Alert.alert('Error', res.error || 'Could not update role.');
          }
        }
      }
    ]);
  };

  const totalProfiles =
    roleCounts.customers + roleCounts.owners + roleCounts.staff + roleCounts.admins;

  const { roleStats } = accountMap;
  const filterOptions: Array<{ key: AccountRoleFilter; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'customer', label: 'Customers' },
    { key: 'owner', label: 'Owners' },
    { key: 'staff', label: 'Staff' },
    { key: 'admin', label: 'Admins' }
  ];

  const visibleMissingAccounts = useMemo(
    () => accountMap.filteredAccounts.slice(0, missingListLimit),
    [accountMap.filteredAccounts, missingListLimit]
  );

  return (
    <>
      {target && (
        <AccountAccess
          target={target}
          onClose={() => setTarget(null)}
          onUpdate={() => {
            setTarget(null);
            void onLoadPage({ roleFilter, search, reset: true });
            void accountMap.reloadDirectoryProfiles();
          }}
        />
      )}
      {viewMode === 'map' ? (
        <AccountsDirectoryMap
          mappableAccounts={accountMap.mappableAccounts}
          missingLocationCount={accountMap.missingLocationCount}
          loading={accountMap.loadingMapProfiles}
          dataError={accountMap.mapDataError || dataError}
          roleFilter={accountMap.roleFilter}
          searchQuery={accountMap.searchInput}
          bottomInset={bottomInset}
          onChangeRoleFilter={handleRoleFilterChange}
          onChangeSearchQuery={handleSearchChange}
          onSwitchToList={handleSwitchToList}
          onOpenProvision={handleOpenCreate}
          onRefresh={() => {
            void accountMap.reloadDirectoryProfiles();
            void onLoadPage({ roleFilter, search, reset: true });
          }}
        />
      ) : (
        <Screen
          scroll
          refreshing={refreshing}
          onRefresh={() => {
            void onLoadPage({ roleFilter, search, reset: true });
            void accountMap.reloadDirectoryProfiles();
          }}
          bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
          edges={['left', 'right']}
        >
          {dataError || accountMap.mapDataError ? (
            <ErrorBanner
              message={dataError || accountMap.mapDataError || 'Could not load accounts.'}
              onRetry={() => {
                void onLoadPage({ roleFilter, search, reset: true });
                void accountMap.reloadDirectoryProfiles();
              }}
              style={styles.errorBanner}
            />
          ) : null}

          <View style={styles.headerRow}>
            <View style={styles.headerCol}>
              <AppText variant="heading" weight="800" color="primary">
                Accounts Directory ({totalProfiles})
              </AppText>
              <AppText variant="micro" color="secondary" style={styles.pageSub}>
                {roleStats.accountsWithLocation} mapped • {roleStats.accountsWithoutLocation}{' '}
                without location
              </AppText>
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => {
                  accountMap.setOnlyMissingLocation(false);
                  setViewMode('map');
                }}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Switch to Map View"
                style={[
                  styles.mapPill,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderStrong
                  }
                ]}
              >
                <Ionicons name="map-outline" size={15} color={theme.colors.text} />
                <AppText variant="caption" weight="700" color="primary">
                  Map View
                </AppText>
              </TouchableOpacity>

              <Button
                label="Provision"
                icon="person-add-outline"
                variant="accent"
                size="sm"
                onPress={handleOpenCreate}
              />
            </View>
          </View>

          <SearchBar
            value={search}
            onChangeText={handleSearchChange}
            placeholder="Search by name, phone, ID, shop or city..."
            style={styles.searchBar}
          />

          <FilterChips
            options={filterOptions}
            value={roleFilter}
            onChange={handleRoleFilterChange}
            scrollable
            style={styles.filterRow}
          />

          <View style={styles.locationStripRow}>
            {accountMap.missingLocationCount > 0 ? (
              <TouchableOpacity
                onPress={() => accountMap.setOnlyMissingLocation(!accountMap.onlyMissingLocation)}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Filter accounts without location"
                style={[
                  styles.missingChip,
                  {
                    backgroundColor: accountMap.onlyMissingLocation
                      ? theme.colors.ink
                      : theme.colors.surface,
                    borderColor: accountMap.onlyMissingLocation
                      ? theme.colors.ink
                      : theme.colors.borderStrong
                  }
                ]}
              >
                <Ionicons
                  name="location-outline"
                  size={14}
                  color={
                    accountMap.onlyMissingLocation
                      ? theme.colors.onInk
                      : theme.colors.status.warning.solid
                  }
                />
                <AppText
                  variant="micro"
                  weight="700"
                  style={{
                    color: accountMap.onlyMissingLocation ? theme.colors.onInk : theme.colors.text
                  }}
                >
                  {accountMap.onlyMissingLocation
                    ? `Missing Location (${accountMap.missingLocationCount}) · Clear`
                    : `View Missing Locations (${accountMap.missingLocationCount})`}
                </AppText>
              </TouchableOpacity>
            ) : null}
          </View>

          {accountMap.onlyMissingLocation ? (
            visibleMissingAccounts.length === 0 ? (
              <EmptyState
                title="No Unmapped Accounts"
                subtitle="All matching accounts have an active shop or shared approximate location."
                icon="checkmark-circle-outline"
                actionLabel="Show All Accounts"
                onAction={() => accountMap.setOnlyMissingLocation(false)}
              />
            ) : (
              <>
                {visibleMissingAccounts.map(acc => (
                  <AccountMapPreviewCard
                    key={acc.markerKey}
                    account={acc}
                    onPress={() => setMissingDetailAccount(acc)}
                    onViewDetails={() => setMissingDetailAccount(acc)}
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
            )
          ) : loading && accounts.length === 0 ? (
            <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
          ) : accounts.length === 0 ? (
            <EmptyState
              title="No Accounts Found"
              subtitle="No profiles match the selected role filter or search query."
              icon="people-outline"
            />
          ) : (
            <>
              {accounts.map(profile => (
                <AccountCard
                  key={profile.id}
                  profile={profile}
                  isCurrentAdmin={profile.id === currentAdminId}
                  barbers={barbers}
                  shopStaff={shopStaff}
                  shops={shops}
                  referralCounts={referralCounts}
                  onEditRole={p => {
                    setEditingProfile(p);
                    setTargetRole(p.role);
                  }}
                  onManageAccess={setTarget}
                />
              ))}

              {hasMore ? (
                <Button
                  label="Load 50 more accounts"
                  variant="outline"
                  loading={loadingMore}
                  onPress={() => void onLoadPage({ roleFilter, search, reset: false })}
                  fullWidth
                />
              ) : null}
            </>
          )}
        </Screen>
      )}

      <AccountOverviewDetailModal
        account={missingDetailAccount}
        onClose={() => setMissingDetailAccount(null)}
        onOpenDirectoryForAccount={acc => {
          accountMap.setOnlyMissingLocation(false);
          handleSearchChange(acc.fullName);
        }}
      />

      <ProvisionAccountModal
        visible={createVisible}
        creating={creating}
        createError={createError}
        fieldErrors={createFieldErrors}
        newRole={newRole}
        onChangeRole={setNewRole}
        newName={newName}
        onChangeName={val => {
          setNewName(val);
          if (hasAttemptedCreate || createFieldErrors.fullName) {
            const err = validateFullName(val);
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
            const err = validateEmail(val);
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
            const err = validateMobileNumber(val, { required: false });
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
            const err = validatePassword(val);
            setCreateFieldErrors(prev => {
              const next = { ...prev };
              if (err) next.password = err;
              else delete next.password;
              return next;
            });
          }
        }}
        onRegeneratePassword={() => {
          const nextPw = generateTemporaryPassword(10);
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
        onClose={() => setCreateVisible(false)}
        onSubmit={() => void handleCreateSubmit()}
      />

      <ProvisionReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />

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
  errorBanner: {
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10
  },
  headerCol: {
    flex: 1,
    minWidth: 0
  },
  pageSub: {
    marginTop: 2
  },
  searchBar: {
    marginBottom: 10
  },
  filterRow: {
    marginBottom: 8
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  mapPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  locationStripRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12
  },
  missingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  loader: {
    marginVertical: 20
  }
});
