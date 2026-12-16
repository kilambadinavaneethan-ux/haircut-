import { useCallback, useEffect } from 'react';
import { AdminUser } from '../constants/admin';
import { useAdminAccounts } from './useAdminAccounts';
import { useAdminAccountMap } from './useAdminAccountMap';
import { useAdminAudit } from './useAdminAudit';
import { useAdminCoreData } from './useAdminCoreData';

export function useAdminData(adminUser: AdminUser | null, accountMapEnabled = false) {
  const core = useAdminCoreData(adminUser);
  const { loadCoreDashboardData, setDataError, setRefreshing, resetCore } = core;

  const refreshCoreAsync = useCallback(() => {
    void loadCoreDashboardData();
  }, [loadCoreDashboardData]);

  const accountsDomain = useAdminAccounts(adminUser, refreshCoreAsync, setDataError);
  const auditDomain = useAdminAudit(adminUser, setDataError);
  const accountMapDomain = useAdminAccountMap({
    adminUser,
    enabled: accountMapEnabled,
    loadingCore: core.loadingCore,
    shops: core.shops,
    shopStaff: core.shopStaff,
    barbers: core.barbers,
    onRealtimeShopsOrStaffChanged: refreshCoreAsync
  });
  const { reloadDirectoryProfiles } = accountMapDomain;
  const { resetAccounts } = accountsDomain;
  const { resetAudit } = auditDomain;

  const resetAll = useCallback(() => {
    resetCore();
    resetAccounts();
    resetAudit();
  }, [resetAccounts, resetAudit, resetCore]);

  useEffect(() => {
    if (adminUser) {
      void loadCoreDashboardData();
    } else {
      resetAll();
    }
  }, [adminUser, loadCoreDashboardData, resetAll]);

  const handleRefreshAll = useCallback(() => {
    setRefreshing(true);
    void Promise.all([
      loadCoreDashboardData(),
      accountMapEnabled ? reloadDirectoryProfiles() : Promise.resolve()
    ]);
  }, [accountMapEnabled, loadCoreDashboardData, reloadDirectoryProfiles, setRefreshing]);

  return {
    ...core,
    ...accountsDomain,
    ...auditDomain,
    accountMap: accountMapDomain,
    handleRefreshAll,
    resetAll
  };
}
