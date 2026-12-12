import { getSupabaseClient } from '../supabase/client';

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

export interface ReleaseStaffFromShopInput {
  shopId: string;
  barberId?: string | null;
  staffId?: string | null;
  staffUserId?: string | null;
}

export interface ReleaseStaffFromShopResult {
  success: boolean;
  shop_id: string | null;
  barber_id?: string | null;
  staff_user_id?: string | null;
}

interface TypedRpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

/**
 * Releases a staff member / barber station from an owner's shop without deleting their staff account.
 */
export async function ownerReleaseStaffFromShop(
  input: ReleaseStaffFromShopInput
): Promise<ReleaseStaffFromShopResult> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as TypedRpcClient;

  const { data, error } = await rpcClient.rpc('owner_release_staff_from_shop', {
    p_shop_id: input.shopId,
    p_barber_id: input.barberId ?? null,
    p_staff_id: input.staffId ?? null
  });

  if (!error && data && typeof data === 'object') {
    const res = data as Partial<ReleaseStaffFromShopResult>;
    return {
      success: res.success !== false,
      shop_id: res.shop_id ?? input.shopId,
      barber_id: res.barber_id ?? input.barberId ?? null,
      staff_user_id: res.staff_user_id ?? input.staffUserId ?? null
    };
  }

  const msg = (error?.message || '').toLowerCase();
  const isMissingRpc =
    error?.code === 'PGRST202' ||
    error?.code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist');

  if (error && !isMissingRpc) {
    throw new Error(error.message || 'Could not remove staff member from shop.');
  }

  type DeleteTable = {
    delete: () => {
      eq: (
        col: string,
        val: string
      ) => {
        eq: (col2: string, val2: string) => Promise<{ error: { message?: string } | null }>;
      };
    };
  };

  if (input.staffId) {
    const { error: staffDelErr } = await (supabase.from('shop_staff') as unknown as DeleteTable)
      .delete()
      .eq('id', input.staffId)
      .eq('shop_id', input.shopId);
    if (staffDelErr) {
      throw new Error(staffDelErr.message || 'Could not unlink staff membership.');
    }
  } else if (input.staffUserId) {
    const { error: staffDelErr } = await (supabase.from('shop_staff') as unknown as DeleteTable)
      .delete()
      .eq('user_id', input.staffUserId)
      .eq('shop_id', input.shopId);
    if (staffDelErr) {
      throw new Error(staffDelErr.message || 'Could not unlink staff membership.');
    }
  }

  if (input.barberId) {
    const { error: barberDelErr } = await (supabase.from('barbers') as unknown as DeleteTable)
      .delete()
      .eq('id', input.barberId)
      .eq('shop_id', input.shopId);
    if (barberDelErr) {
      throw new Error(barberDelErr.message || 'Could not remove barber station from shop.');
    }
  }

  return {
    success: true,
    shop_id: input.shopId,
    barber_id: input.barberId ?? null,
    staff_user_id: input.staffUserId ?? null
  };
}

/**
 * Allows an authenticated staff user to leave their current owner shop without deleting their account.
 */
export async function staffLeaveShop(shopId?: string | null): Promise<{ shopId: string | null }> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as TypedRpcClient;

  const { data, error } = await rpcClient.rpc('staff_leave_shop', {
    p_shop_id: shopId ?? null
  });

  if (error) {
    throw new Error(error.message || 'Could not leave shop right now.');
  }

  const res = (data && typeof data === 'object' ? data : {}) as { shop_id?: string | null };
  return { shopId: res.shop_id ?? shopId ?? null };
}
