import {
  AuditLog,
  CommissionType,
  FeeStatus,
  PlatformSettings,
  adjustFeeRecord,
  generateFeeStatements,
  getCommissionSummary,
  getPlatformSettings,
  getSupabaseClient,
  updatePlatformSettings
} from '@quickcut/shared';
import { AdminFeesBundle, FeeRecordWithShop } from '../constants/admin';

export async function fetchFeesBundle(targetMonth: string): Promise<AdminFeesBundle> {
  const supabase = getSupabaseClient();

  const [settings, historyRes, statementsRes, summary] = await Promise.all([
    getPlatformSettings(),
    supabase
      .from('audit_logs')
      .select('*')
      .eq('action', 'PLATFORM_COMMISSION_CHANGED')
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('fee_records')
      .select('*, shop:shops(name)')
      .eq('month', targetMonth)
      .order('amount', { ascending: false }),
    getCommissionSummary(targetMonth)
  ]);

  const error = historyRes.error?.message || statementsRes.error?.message || null;

  return {
    settings,
    history: (historyRes.data as unknown as AuditLog[]) || [],
    statements: (statementsRes.data as unknown as FeeRecordWithShop[]) || [],
    summary,
    error
  };
}

export async function saveCommissionRate(
  type: CommissionType,
  value: number,
  reason: string
): Promise<{ success: boolean; settings?: PlatformSettings; message?: string }> {
  return updatePlatformSettings(type, value, reason);
}

export async function generateMonthlyStatements(
  month: string
): Promise<{ success: boolean; generated_count?: number; message?: string }> {
  return generateFeeStatements(month);
}

export async function updateStatementFeeRecord(params: {
  feeRecordId: string;
  newStatus: FeeStatus;
  adjustedAmount?: number;
  adminNote?: string;
}): Promise<{ success: boolean; message?: string }> {
  return adjustFeeRecord(params);
}
