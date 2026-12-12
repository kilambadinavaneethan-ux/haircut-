import { useCallback, useEffect } from 'react';
import { AdminUser } from '../constants/admin';
import { useAdminAccounts } from './useAdminAccounts';
import { useAdminAudit } from './useAdminAudit';
import { useAdminCoreData } from './useAdminCoreData';

export function useAdminData(adminUser: AdminUser | null) {
  const core = useAdminCoreData(adminUser);
  const { loadCoreDashboardData, setDataError, setRefreshing, resetCore } = core;

  const refreshCoreAsync = useCallback(() => {
    void loadCoreDashboardData();
  }, [loadCoreDashboardData]);

  const accountsDomain = useAdminAccounts(adminUser, refreshCoreAsync, setDataError);
  const auditDomain = useAdminAudit(adminUser, setDataError);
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
    void loadCoreDashboardData();
  }, [loadCoreDashboardData, setRefreshing]);

  return {
    ...core,
    ...accountsDomain,
    ...auditDomain,
    handleRefreshAll,
    resetAll
  };
}
