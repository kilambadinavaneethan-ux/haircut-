import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { Profile, Shop, UserRole } from '@quickcut/shared';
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
import { generateTemporaryPassword } from '../../utils/adminUtils';
import { AccountCard } from './AccountCard';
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
  onDeleteAccount: (profile: Profile) => Promise<{ ok: boolean; error?: string }>;
}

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
  onDeleteAccount
}: AccountsScreenProps) {
  const theme = useTheme();
  const [roleFilter, setRoleFilter] = useState<AccountRoleFilter>('all');
  const [search, setSearch] = useState('');

  const [createVisible, setCreateVisible] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('staff');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState(() => generateTemporaryPassword(10));
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ProvisionedAccountReceipt | null>(null);

  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [targetRole, setTargetRole] = useState<UserRole>('customer');
  const [updatingRole, setUpdatingRole] = useState(false);
  const [deletingAccountId, setDeletingAccountId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      void onLoadPage({ roleFilter, search, reset: true });
    }, 220);
    return () => clearTimeout(timer);
  }, [onLoadPage, roleFilter, search]);

  const handleOpenCreate = () => {
    setNewRole('staff');
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setNewPassword(generateTemporaryPassword(10));
    setCreateError(null);
    setCreateVisible(true);
  };

  const handleCreateSubmit = async () => {
    if (!newName.trim() || !newEmail.trim() || !newPassword.trim()) {
      setCreateError('Please fill in Name, Email, and Password.');
      return;
    }
    if (newPassword.length < 6) {
      setCreateError('Temporary password must be at least 6 characters.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    const res = await onProvisionAccount({
      role: newRole,
      name: newName.trim(),
      email: newEmail.trim(),
      phone: newPhone.trim() || null,
      password: newPassword
    });
    setCreating(false);

    if (!res.ok) {
      setCreateError(res.error || 'Could not create account.');
      return;
    }

    setCreateVisible(false);
    if (res.receipt) {
      setReceipt(res.receipt);
    }
    void onLoadPage({ roleFilter, search, reset: true });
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

  const handleConfirmDeleteAccount = (profile: Profile) => {
    const label = profile.full_name || 'this user';
    Alert.alert(
      'Delete Account',
      `Permanently delete "${label}" (${profile.role.toUpperCase()})? Their login and profile will be removed and cannot be recovered.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: async () => {
            setDeletingAccountId(profile.id);
            const res = await onDeleteAccount(profile);
            setDeletingAccountId(null);
            if (res.ok) {
              Alert.alert('Account Deleted', `"${label}" has been deleted.`);
            } else {
              Alert.alert('Delete Failed', res.error || 'Could not delete account.');
            }
          }
        }
      ]
    );
  };

  const totalProfiles =
    roleCounts.customers + roleCounts.owners + roleCounts.staff + roleCounts.admins;

  const filterOptions = [
    { key: 'all' as const, label: 'All', count: totalProfiles },
    { key: 'customer' as const, label: 'Customer', count: roleCounts.customers },
    { key: 'owner' as const, label: 'Owner', count: roleCounts.owners },
    { key: 'staff' as const, label: 'Staff', count: roleCounts.staff },
    { key: 'admin' as const, label: 'Admin', count: roleCounts.admins }
  ];

  return (
    <>
      <Screen
        scroll
        refreshing={refreshing}
        onRefresh={() => void onLoadPage({ roleFilter, search, reset: true })}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
        edges={['left', 'right']}
      >
        {dataError ? (
          <ErrorBanner
            message={dataError}
            onRetry={() => void onLoadPage({ roleFilter, search, reset: true })}
            style={styles.errorBanner}
          />
        ) : null}

        <View style={styles.headerRow}>
          <View style={styles.headerCol}>
            <AppText variant="heading" weight="800" color="primary">
              Accounts Directory ({totalProfiles})
            </AppText>
            <AppText variant="micro" color="secondary" style={styles.pageSub}>
              {roleCounts.customers} Customers • {roleCounts.owners} Owners • {roleCounts.staff}{' '}
              Staff • {roleCounts.admins} Admins
            </AppText>
          </View>

          <Button
            label="Provision"
            icon="person-add-outline"
            variant="accent"
            size="sm"
            onPress={handleOpenCreate}
          />
        </View>

        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search by full name or phone..."
          style={styles.searchBar}
        />

        <FilterChips
          options={filterOptions}
          value={roleFilter}
          onChange={setRoleFilter}
          scrollable
          style={styles.filterRow}
        />

        {loading && accounts.length === 0 ? (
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
                deletingAccountId={deletingAccountId}
                onEditRole={p => {
                  setEditingProfile(p);
                  setTargetRole(p.role);
                }}
                onDeleteAccount={handleConfirmDeleteAccount}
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

      <ProvisionAccountModal
        visible={createVisible}
        creating={creating}
        createError={createError}
        newRole={newRole}
        onChangeRole={setNewRole}
        newName={newName}
        onChangeName={setNewName}
        newEmail={newEmail}
        onChangeEmail={setNewEmail}
        newPhone={newPhone}
        onChangePhone={setNewPhone}
        newPassword={newPassword}
        onChangePassword={setNewPassword}
        onRegeneratePassword={() => setNewPassword(generateTemporaryPassword(10))}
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
    marginBottom: 14
  },
  loader: {
    marginVertical: 20
  }
});
