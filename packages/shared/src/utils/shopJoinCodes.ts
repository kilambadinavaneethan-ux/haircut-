import { getSupabaseClient } from '../supabase/client';

export const SHOP_JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export type StaffJoinCodeStatus = 'active' | 'used' | 'expired' | 'revoked';
export type StaffJoinCodeRole = 'barber' | 'senior_barber' | 'manager' | 'receptionist';

export interface StaffJoinCodeItem {
  id: string;
  label: string | null;
  staff_role: string;
  created_at: string;
  expires_at: string;
  status: StaffJoinCodeStatus;
  used_by_name: string | null;
  used_at: string | null;
}

export interface CreateStaffJoinCodeInput {
  shopId: string;
  validMinutes?: number;
  label?: string | null;
  staffRole?: StaffJoinCodeRole | string;
}

export interface CreateStaffJoinCodeResult {
  success: boolean;
  error?: string;
  message?: string;
  id?: string;
  code?: string;
  expires_at?: string;
  label?: string | null;
  staff_role?: string;
}

export interface RevokeStaffJoinCodeResult {
  success: boolean;
  error?: string;
  message?: string;
  id?: string;
}

export interface ListStaffJoinCodesResult {
  success: boolean;
  error?: string;
  message?: string;
  codes: StaffJoinCodeItem[];
}

export interface RedeemShopJoinCodeResult {
  success: boolean;
  error?: string;
  message?: string;
  locked_until?: string;
  shop_id?: string;
  shop_name?: string;
  staff_role?: string;
}

/**
 * Normalizes a shop join code by trimming, uppercasing, and stripping dashes/whitespace.
 */
export function normalizeShopJoinCode(input: string): string {
  return (input || '')
    .trim()
    .toUpperCase()
    .replace(/[-\s]+/g, '');
}

/**
 * Formats a shop join code into canonical XXXX-XXXX display form (max 8 normalized chars).
 */
export function formatShopJoinCode(input: string): string {
  const normalized = normalizeShopJoinCode(input).slice(0, 8);
  if (normalized.length <= 4) {
    return normalized;
  }
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
}

export async function createStaffJoinCode(
  input: CreateStaffJoinCodeInput
): Promise<CreateStaffJoinCodeResult> {
  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (supabase.rpc as any)('owner_create_staff_join_code', {
      p_shop_id: input.shopId,
      p_valid_minutes: input.validMinutes ?? 1440,
      p_label: input.label ?? null,
      p_staff_role: input.staffRole ?? 'barber'
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not generate shop switch code.'
      };
    }

    return (
      (data as CreateStaffJoinCodeResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not generate shop switch code.'
    };
  }
}

export async function revokeStaffJoinCode(codeId: string): Promise<RevokeStaffJoinCodeResult> {
  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (supabase.rpc as any)('owner_revoke_staff_join_code', {
      p_code_id: codeId
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not revoke shop switch code.'
      };
    }

    return (
      (data as RevokeStaffJoinCodeResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not revoke shop switch code.'
    };
  }
}

export async function listStaffJoinCodes(shopId: string): Promise<ListStaffJoinCodesResult> {
  const supabase = getSupabaseClient();
  try {
    const { data, error } = await (supabase.rpc as any)('owner_list_staff_join_codes', {
      p_shop_id: shopId
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not load shop switch codes.',
        codes: []
      };
    }

    const res = data as ListStaffJoinCodesResult | null;
    if (!res) {
      return {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.',
        codes: []
      };
    }

    return {
      ...res,
      codes: Array.isArray(res.codes) ? res.codes : []
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not load shop switch codes.',
      codes: []
    };
  }
}

export async function redeemShopJoinCode(code: string): Promise<RedeemShopJoinCodeResult> {
  const supabase = getSupabaseClient();
  const normalized = normalizeShopJoinCode(code);
  try {
    const { data, error } = await (supabase.rpc as any)('staff_redeem_shop_join_code', {
      p_code: normalized
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not redeem shop switch code.'
      };
    }

    return (
      (data as RedeemShopJoinCodeResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not redeem shop switch code.'
    };
  }
}
