import { getSupabaseClient } from '../supabase/client';
import { FeeStatus, UserRole } from '../constants/config';

export type CommissionType = 'flat' | 'percent';

export const COMMISSION_CAPS = {
  FLAT_MAX: 100,
  PERCENT_MAX: 25
} as const;

export interface PlatformSettings {
  id: number;
  commission_type: CommissionType;
  commission_value: number;
  reason: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
  updated_at: string;
}

export interface CommissionCalculation {
  commissionAmount: number;
  shopKeepsAmount: number;
  commissionType: CommissionType;
  commissionValue: number;
}

export interface UpdatePlatformSettingsResult {
  success: boolean;
  error?: string;
  message?: string;
  settings?: PlatformSettings;
}

export interface CommissionSummaryResult {
  success: boolean;
  error?: string;
  message?: string;
  month: string;
  total_commission: number;
  completed_billable_count: number;
  completed_total_count: number;
  collected_amount: number;
  pending_amount: number;
  waived_amount: number;
  disputed_amount: number;
}

export interface GenerateFeeStatementsResult {
  success: boolean;
  error?: string;
  message?: string;
  month?: string;
  generated_count?: number;
  skipped_count?: number;
}

export interface AdjustFeeRecordInput {
  feeRecordId: string;
  newStatus: FeeStatus;
  adjustedAmount?: number | null;
  adminNote?: string | null;
}

export interface AdjustFeeRecordResult {
  success: boolean;
  error?: string;
  message?: string;
  fee_record_id?: string;
  status?: FeeStatus;
  amount?: number;
  admin_note?: string | null;
}

export interface AdminSetUserRoleResult {
  success: boolean;
  error?: string;
  message?: string;
  user_id?: string;
  old_role?: UserRole;
  new_role?: UserRole;
}

export interface AdminDeleteUserAccountResult {
  success: boolean;
  error?: string;
  message?: string;
  deleted_user_id?: string;
  full_name?: string;
  role?: UserRole;
}

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  id: 1,
  commission_type: 'flat',
  commission_value: 0,
  reason: 'Initial default rate',
  updated_by: null,
  updated_by_name: null,
  updated_at: new Date(0).toISOString()
};

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatCompactNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/**
 * Pure commission calculator matching Postgres `_calculate_commission_amount`.
 */
export function calculateCommission(
  servicePrice: number,
  commissionType: CommissionType,
  commissionValue: number
): CommissionCalculation {
  const safePrice = Number.isFinite(servicePrice) ? Math.max(0, servicePrice) : 0;
  const safeVal = Number.isFinite(commissionValue) ? Math.max(0, commissionValue) : 0;

  if (safeVal <= 0) {
    return {
      commissionAmount: 0,
      shopKeepsAmount: roundCurrency(safePrice),
      commissionType,
      commissionValue: 0
    };
  }

  const rawCommission = commissionType === 'percent' ? (safePrice * safeVal) / 100 : safeVal;

  const commissionAmount = roundCurrency(rawCommission);
  const shopKeepsAmount = roundCurrency(Math.max(0, safePrice - commissionAmount));

  return {
    commissionAmount,
    shopKeepsAmount,
    commissionType,
    commissionValue: roundCurrency(safeVal)
  };
}

/**
 * Formats platform commission rules in plain language for Admin & Owner screens.
 */
export function formatCommissionRule(
  settings: Pick<PlatformSettings, 'commission_type' | 'commission_value'>
): string {
  const val = Number(settings.commission_value || 0);
  if (!Number.isFinite(val) || val <= 0) {
    return 'Zero fee';
  }
  const formatted = formatCompactNumber(val);
  if (settings.commission_type === 'percent') {
    return `${formatted}% of the service price`;
  }
  return `Rs ${formatted} per app-booked service`;
}

export function formatCommissionNoticeForApp(
  settings: Pick<PlatformSettings, 'commission_type' | 'commission_value'>
): string {
  const val = Number(settings.commission_value || 0);
  if (!Number.isFinite(val) || val <= 0) {
    return 'Rs 0 platform fee. You keep 100%.';
  }
  const formatted = formatCompactNumber(val);
  if (settings.commission_type === 'percent') {
    return `Platform commission: ${formatted}% per app-booked service. Walk-ins are free.`;
  }
  return `Platform commission: Rs ${formatted} per app-booked service. Walk-ins are free.`;
}

function normalizeSettingsPayload(raw: unknown): PlatformSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
  const row = raw as Record<string, unknown>;
  const type: CommissionType = row.commission_type === 'percent' ? 'percent' : 'flat';
  const value = Number(row.commission_value ?? 0);
  return {
    id: Number(row.id ?? 1),
    commission_type: type,
    commission_value: Number.isFinite(value) ? value : 0,
    reason: typeof row.reason === 'string' ? row.reason : null,
    updated_by: typeof row.updated_by === 'string' ? row.updated_by : null,
    updated_by_name: typeof row.updated_by_name === 'string' ? row.updated_by_name : null,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString()
  };
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (
      supabase.rpc as unknown as (
        fn: string
      ) => Promise<{ data: unknown; error: { message?: string } | null }>
    )('get_platform_settings');

    if (!error && data) {
      return normalizeSettingsPayload(data);
    }

    const { data: tableRow } = await supabase
      .from('platform_settings' as never)
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (tableRow) {
      return normalizeSettingsPayload(tableRow);
    }
  } catch {
    // Fallback cleanly to zero-fee default if offline or migration pending
  }
  return { ...DEFAULT_PLATFORM_SETTINGS };
}

export async function updatePlatformSettings(
  commissionType: CommissionType,
  commissionValue: number,
  reason: string
): Promise<UpdatePlatformSettingsResult> {
  const supabase = getSupabaseClient();
  const trimmedReason = (reason || '').trim();

  if (
    !Number.isFinite(commissionValue) ||
    commissionValue < 0 ||
    (commissionType === 'flat' && commissionValue > COMMISSION_CAPS.FLAT_MAX) ||
    (commissionType === 'percent' && commissionValue > COMMISSION_CAPS.PERCENT_MAX)
  ) {
    return {
      success: false,
      error: 'VALUE_OUT_OF_RANGE',
      message:
        commissionType === 'flat'
          ? `Flat commission must be between Rs 0 and Rs ${COMMISSION_CAPS.FLAT_MAX}.`
          : `Percentage commission must be between 0% and ${COMMISSION_CAPS.PERCENT_MAX}%.`
    };
  }

  if (trimmedReason.length < 5) {
    return {
      success: false,
      error: 'REASON_REQUIRED',
      message: 'Please provide a reason for change (at least 5 characters).'
    };
  }

  try {
    const { data, error } = await (
      supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>
    )('update_platform_settings', {
      p_commission_type: commissionType,
      p_commission_value: roundCurrency(commissionValue),
      p_reason: trimmedReason
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not update commission settings.'
      };
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    if (!payload.success) {
      return {
        success: false,
        error: typeof payload.error === 'string' ? payload.error : 'UPDATE_FAILED',
        message:
          typeof payload.message === 'string'
            ? payload.message
            : 'Could not update commission settings.'
      };
    }

    return {
      success: true,
      settings: normalizeSettingsPayload(payload.settings)
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Network error updating commission settings.'
    };
  }
}

export async function getCommissionSummary(
  month?: string,
  shopId?: string
): Promise<CommissionSummaryResult> {
  const supabase = getSupabaseClient();
  const fallbackMonth = month || new Date().toISOString().slice(0, 7);

  try {
    const { data, error } = await (
      supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>
    )('get_commission_summary', {
      p_month: month ?? null,
      p_shop_id: shopId ?? null
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not load commission summary.',
        month: fallbackMonth,
        total_commission: 0,
        completed_billable_count: 0,
        completed_total_count: 0,
        collected_amount: 0,
        pending_amount: 0,
        waived_amount: 0,
        disputed_amount: 0
      };
    }

    const raw = (data ?? {}) as Record<string, unknown>;
    if (!raw.success) {
      return {
        success: false,
        error: typeof raw.error === 'string' ? raw.error : 'SUMMARY_FAILED',
        message:
          typeof raw.message === 'string' ? raw.message : 'Could not load commission summary.',
        month: fallbackMonth,
        total_commission: 0,
        completed_billable_count: 0,
        completed_total_count: 0,
        collected_amount: 0,
        pending_amount: 0,
        waived_amount: 0,
        disputed_amount: 0
      };
    }

    return {
      success: true,
      month: typeof raw.month === 'string' ? raw.month : fallbackMonth,
      total_commission: Number(raw.total_commission ?? 0),
      completed_billable_count: Number(raw.completed_billable_count ?? 0),
      completed_total_count: Number(raw.completed_total_count ?? 0),
      collected_amount: Number(raw.collected_amount ?? 0),
      pending_amount: Number(raw.pending_amount ?? 0),
      waived_amount: Number(raw.waived_amount ?? 0),
      disputed_amount: Number(raw.disputed_amount ?? 0)
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not load commission summary.',
      month: fallbackMonth,
      total_commission: 0,
      completed_billable_count: 0,
      completed_total_count: 0,
      collected_amount: 0,
      pending_amount: 0,
      waived_amount: 0,
      disputed_amount: 0
    };
  }
}

export async function generateFeeStatements(month: string): Promise<GenerateFeeStatementsResult> {
  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (
      supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>
    )('generate_fee_statements', { p_month: month });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not generate monthly statements.'
      };
    }

    return (
      (data as GenerateFeeStatementsResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not generate monthly statements.'
    };
  }
}

export async function adjustFeeRecord(input: AdjustFeeRecordInput): Promise<AdjustFeeRecordResult> {
  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (
      supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>
    )('adjust_fee_record', {
      p_fee_record_id: input.feeRecordId,
      p_new_status: input.newStatus,
      p_adjusted_amount:
        input.adjustedAmount !== undefined && input.adjustedAmount !== null
          ? roundCurrency(input.adjustedAmount)
          : null,
      p_admin_note: input.adminNote?.trim() || null
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not adjust fee statement.'
      };
    }

    return (
      (data as AdjustFeeRecordResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not adjust fee statement.'
    };
  }
}

export async function adminSetUserRole(
  userId: string,
  newRole: UserRole
): Promise<AdminSetUserRoleResult> {
  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (
      supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>
    )('admin_set_user_role', {
      p_user_id: userId,
      p_new_role: newRole
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not update user role.'
      };
    }

    return (
      (data as AdminSetUserRoleResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not update user role.'
    };
  }
}

export async function adminDeleteUserAccount(
  userId: string
): Promise<AdminDeleteUserAccountResult> {
  if (!userId) {
    return {
      success: false,
      error: 'INVALID_USER',
      message: 'Target user ID is required.'
    };
  }

  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (
      supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>
    )('admin_delete_user_account', {
      p_user_id: userId
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not delete user account.'
      };
    }

    return (
      (data as AdminDeleteUserAccountResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not delete user account.'
    };
  }
}
