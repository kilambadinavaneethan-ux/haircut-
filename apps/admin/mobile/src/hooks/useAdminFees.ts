import { useCallback, useState } from 'react';
import {
  AuditLog,
  CommissionSummaryResult,
  CommissionType,
  FeeStatus,
  PlatformSettings
} from '@quickcut/shared';
import { AdminUser, FeeRecordWithShop, INITIAL_PLATFORM_SETTINGS } from '../constants/admin';
import {
  fetchFeesBundle,
  generateMonthlyStatements,
  saveCommissionRate,
  updateStatementFeeRecord
} from '../services/adminFeesService';
import { getPreviousMonthYYYYMM } from '../utils/adminUtils';

export function useAdminFees(adminUser: AdminUser | null) {
  const [platformSettings, setPlatformSettings] =
    useState<PlatformSettings>(INITIAL_PLATFORM_SETTINGS);
  const [commissionHistory, setCommissionHistory] = useState<AuditLog[]>([]);
  const [selectedStatementMonth, setSelectedStatementMonth] = useState<string>(() =>
    getPreviousMonthYYYYMM()
  );
  const [feeStatements, setFeeStatements] = useState<FeeRecordWithShop[]>([]);
  const [statementSummary, setStatementSummary] = useState<CommissionSummaryResult | null>(null);
  const [loadingFees, setLoadingFees] = useState(false);
  const [feesError, setFeesError] = useState<string | null>(null);

  const resetFees = useCallback(() => {
    setCommissionHistory([]);
    setFeeStatements([]);
    setStatementSummary(null);
    setFeesError(null);
  }, []);

  const loadFeesData = useCallback(
    async (monthOverride?: string) => {
      if (!adminUser) return;
      const targetMonth = monthOverride || selectedStatementMonth;
      setLoadingFees(true);
      setFeesError(null);

      try {
        const bundle = await fetchFeesBundle(targetMonth);
        setPlatformSettings(bundle.settings);
        setCommissionHistory(bundle.history);
        setFeeStatements(bundle.statements);
        setStatementSummary(bundle.summary);
        if (bundle.error) {
          setFeesError(bundle.error);
        }
      } catch (err: unknown) {
        setFeesError(err instanceof Error ? err.message : 'Failed to load fees data.');
      } finally {
        setLoadingFees(false);
      }
    },
    [adminUser, selectedStatementMonth]
  );

  const saveCommissionSetting = useCallback(
    (type: CommissionType, value: number, reason: string) =>
      saveCommissionRate(type, value, reason),
    []
  );

  const generateStatementsForMonth = useCallback(
    (month: string) => generateMonthlyStatements(month),
    []
  );

  const adjustStatementFee = useCallback(
    (params: {
      feeRecordId: string;
      newStatus: FeeStatus;
      adjustedAmount?: number;
      adminNote?: string;
    }) => updateStatementFeeRecord(params),
    []
  );

  return {
    platformSettings,
    setPlatformSettings,
    commissionHistory,
    selectedStatementMonth,
    setSelectedStatementMonth,
    feeStatements,
    statementSummary,
    loadingFees,
    feesError,
    loadFeesData,
    saveCommissionSetting,
    generateStatementsForMonth,
    adjustStatementFee,
    resetFees
  };
}
