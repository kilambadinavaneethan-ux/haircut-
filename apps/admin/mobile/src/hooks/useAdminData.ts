import { useCallback, useEffect } from 'react';
import { AdminUser } from '../constants/admin';
import { useAdminAccounts } from './useAdminAccounts';
import { useAdminAudit } from './useAdminAudit';
import { useAdminCoreData } from './useAdminCoreData';
import { useAdminFees } from './useAdminFees';

export type { AdminUser } from '../constants/admin';

export function useAdminData(adminUser: AdminUser | null) {
  const fees = useAdminFees(adminUser);
  const core = useAdminCoreData(adminUser, fees.setPlatformSettings);
  const { loadCoreDashboardData, setDataError, setRefreshing, resetCore } = core;
  const { loadFeesData, selectedStatementMonth, resetFees } = fees;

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
    resetFees();
  }, [resetAccounts, resetAudit, resetCore, resetFees]);

  useEffect(() => {
    if (adminUser) {
      void loadCoreDashboardData();
      void loadFeesData(selectedStatementMonth);
    } else {
      resetAll();
    }
  }, [adminUser, loadCoreDashboardData, loadFeesData, resetAll, selectedStatementMonth]);

  const handleRefreshAll = useCallback(() => {
    setRefreshing(true);
    void loadCoreDashboardData();
    void loadFeesData(selectedStatementMonth);
  }, [loadCoreDashboardData, loadFeesData, selectedStatementMonth, setRefreshing]);

  return {
    ...core,
    ...accountsDomain,
    ...auditDomain,
    ...fees,
    handleRefreshAll,
    resetAll
  };
}
