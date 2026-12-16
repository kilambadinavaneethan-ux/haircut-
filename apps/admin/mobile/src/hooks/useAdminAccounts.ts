import { useCallback, useRef, useState } from 'react';
import { Profile, UserRole } from '@quickcut/shared';
import {
  AccountRoleFilter,
  AdminUser,
  PAGE_SIZE,
  ProvisionedAccountReceipt
} from '../constants/admin';
import {
  type AccountDateFilter,
  type AccountGenderFilter,
  type AccountSortOrder,
  type AccountStatusFilter,
  changeUserRoleByAdmin,
  fetchAccountsPage,
  provisionAccountByAdmin
} from '../services/adminAccountsService';

export function useAdminAccounts(
  adminUser: AdminUser | null,
  onDataMutated: () => void,
  onError: (msg: string | null) => void
) {
  const [accounts, setAccounts] = useState<Profile[]>([]);
  const [accountsHasMore, setAccountsHasMore] = useState(false);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [loadingMoreAccounts, setLoadingMoreAccounts] = useState(false);
  const offsetRef = useRef(0);

  const resetAccounts = useCallback(() => {
    setAccounts([]);
    setAccountsHasMore(false);
    offsetRef.current = 0;
  }, []);

  const loadAccountsPage = useCallback(
    async (opts: {
      roleFilter: AccountRoleFilter;
      genderFilter?: AccountGenderFilter;
      statusFilter?: AccountStatusFilter;
      dateFilter?: AccountDateFilter;
      customDateFrom?: string;
      customDateTo?: string;
      sortOrder?: AccountSortOrder;
      search: string;
      reset: boolean;
    }) => {
      if (!adminUser) return;
      const nextOffset = opts.reset ? 0 : offsetRef.current;

      if (opts.reset) {
        setLoadingAccounts(true);
      } else {
        setLoadingMoreAccounts(true);
      }
      onError(null);

      try {
        const rows = await fetchAccountsPage({
          roleFilter: opts.roleFilter,
          genderFilter: opts.genderFilter,
          statusFilter: opts.statusFilter,
          dateFilter: opts.dateFilter,
          customDateFrom: opts.customDateFrom,
          customDateTo: opts.customDateTo,
          sortOrder: opts.sortOrder,
          search: opts.search,
          offset: nextOffset
        });

        if (opts.reset) {
          setAccounts(rows);
          offsetRef.current = rows.length;
        } else {
          setAccounts(prev => {
            const seen = new Set(prev.map(p => p.id));
            return [...prev, ...rows.filter(r => !seen.has(r.id))];
          });
          offsetRef.current = nextOffset + rows.length;
        }
        setAccountsHasMore(rows.length === PAGE_SIZE);
      } catch (err: unknown) {
        onError(err instanceof Error ? err.message : 'Could not load accounts.');
      } finally {
        setLoadingAccounts(false);
        setLoadingMoreAccounts(false);
      }
    },
    [adminUser, onError]
  );

  const provisionAccount = useCallback(
    async (values: {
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
    }): Promise<{
      ok: boolean;
      error?: string;
      receipt?: ProvisionedAccountReceipt;
    }> => {
      try {
        const res = await provisionAccountByAdmin({
          adminId: adminUser?.id,
          ...values
        });
        if (res.ok) {
          onDataMutated();
        }
        return res;
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to create account.'
        };
      }
    },
    [adminUser?.id, onDataMutated]
  );

  const changeUserRole = useCallback(
    async (profile: Profile, newRole: UserRole): Promise<{ ok: boolean; error?: string }> => {
      const res = await changeUserRoleByAdmin(profile.id, newRole);
      if (!res.ok) return res;

      setAccounts(prev => prev.map(p => (p.id === profile.id ? { ...p, role: newRole } : p)));
      onDataMutated();
      return { ok: true };
    },
    [onDataMutated]
  );

  return {
    accounts,
    accountsHasMore,
    loadingAccounts,
    loadingMoreAccounts,
    loadAccountsPage,
    provisionAccount,
    changeUserRole,

    resetAccounts
  };
}
