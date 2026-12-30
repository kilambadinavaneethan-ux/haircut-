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
  reason?: string | null;
}

export interface ReleaseStaffFromShopResult {
  success: boolean;
  error?: string;
  message?: string;
  shop_id: string | null;
  barber_id?: string | null;
  staff_user_id?: string | null;
  worker_id?: string | null;
  closed_breaks_count?: number;
  active_queue_count?: number;
  active_appointment_count?: number;
}

export interface StaffRemovalPreview {
  success: boolean;
  error?: string;
  message?: string;
  barber_id?: string;
  staff_user_id?: string | null;
  worker_name?: string;
  avatar_url?: string | null;
  worker_id?: string | null;
  joined_at?: string | null;
  completed_services?: number;
  active_queue_count?: number;
  active_appointment_count?: number;
  has_active_bookings?: boolean;
  on_active_break?: boolean;
  membership_status?: 'active' | 'inactive' | 'former';
}

interface TypedRpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

/**
 * Converts raw backend/PostgreSQL errors during staff removal into safe user-facing copy.
 * Never exposes SQL queries, table names, or foreign key constraint names.
 */
export function sanitizeStaffRemovalError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('foreign key') || lower.includes('fkey') || lower.includes('violates')) {
    return 'Unable to remove staff right now because historical records are attached. Please update the database migration or try again.';
  }
  if (
    lower.includes('active booking') ||
    lower.includes('in-chair') ||
    lower.includes('in_service') ||
    lower.includes('active service')
  ) {
    return 'This staff member has active bookings. Please reassign or complete them before removing the staff member.';
  }
  if (lower.includes('already inactive') || lower.includes('already removed')) {
    return 'This worker is already inactive.';
  }
  if (
    lower.includes('permission') ||
    lower.includes('unauthorized') ||
    lower.includes('forbidden') ||
    lower.includes('only the shop owner')
  ) {
    return 'You do not have permission to perform this action.';
  }
  if (lower.includes('not authenticated') || lower.includes('sign in')) {
    return 'Your session has expired. Please sign in again.';
  }
  if (
    lower.includes('select ') ||
    lower.includes('delete from') ||
    lower.includes('update ') ||
    lower.includes('relation "') ||
    lower.includes('column "')
  ) {
    return 'Unable to remove staff. Please try again.';
  }
  return raw && raw.length < 180 ? raw : 'Unable to remove staff. Please try again.';
}

/**
 * Fetches pre-removal preview info (photo, Worker ID, joining date, completed services,
 * active bookings & break status) for the Owner confirmation modal.
 */
export async function fetchStaffRemovalPreview(
  shopId: string,
  barberId: string
): Promise<StaffRemovalPreview> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as TypedRpcClient;

  try {
    const { data, error } = await rpcClient.rpc('get_staff_removal_preview', {
      p_shop_id: shopId,
      p_barber_id: barberId
    });
    if (error || !data || typeof data !== 'object') {
      return {
        success: false,
        message: sanitizeStaffRemovalError(error || 'Unable to load staff details.')
      };
    }
    return data as StaffRemovalPreview;
  } catch (err) {
    return {
      success: false,
      message: sanitizeStaffRemovalError(err)
    };
  }
}

/**
 * Safely soft-removes a staff member / barber station from an owner's shop
 * WITHOUT deleting barbers, staff accounts, Worker IDs, breaks, reviews, or payment history.
 */
export async function ownerReleaseStaffFromShop(
  input: ReleaseStaffFromShopInput
): Promise<ReleaseStaffFromShopResult> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as TypedRpcClient;

  const { data, error } = await rpcClient.rpc('owner_release_staff_from_shop', {
    p_shop_id: input.shopId,
    p_barber_id: input.barberId ?? null,
    p_staff_id: input.staffId ?? null,
    p_reason: input.reason?.trim() || null
  });

  if (!error && data && typeof data === 'object') {
    const res = data as Partial<ReleaseStaffFromShopResult>;
    if (res.success === false) {
      throw new Error(sanitizeStaffRemovalError(res.message || res.error));
    }
    return {
      success: true,
      shop_id: res.shop_id ?? input.shopId,
      barber_id: res.barber_id ?? input.barberId ?? null,
      staff_user_id: res.staff_user_id ?? input.staffUserId ?? null,
      worker_id: res.worker_id ?? null,
      closed_breaks_count: res.closed_breaks_count ?? 0,
      message: res.message || 'Staff member removed from your salon successfully.'
    };
  }

  // Fallback ONLY if the new 4-arg RPC hasn't been deployed yet (missing function)
  const msg = (error?.message || '').toLowerCase();
  const isMissingRpc =
    error?.code === 'PGRST202' ||
    error?.code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist');

  if (error && !isMissingRpc) {
    throw new Error(sanitizeStaffRemovalError(error));
  }

  // Safe non-destructive fallback: NEVER execute DELETE FROM barbers!
  type SafeTable = {
    update: (vals: Record<string, unknown>) => {
      eq: (
        col: string,
        val: string
      ) => {
        eq: (col2: string, val2: string) => Promise<{ error: { message?: string } | null }>;
      };
    };
    delete: () => {
      eq: (
        col: string,
        val: string
      ) => {
        eq: (col2: string, val2: string) => Promise<{ error: { message?: string } | null }>;
      };
    };
  };

  if (input.barberId) {
    const { error: barberUpdErr } = await (supabase.from('barbers') as unknown as SafeTable)
      .update({ is_active: false })
      .eq('id', input.barberId)
      .eq('shop_id', input.shopId);
    if (barberUpdErr) {
      throw new Error(sanitizeStaffRemovalError(barberUpdErr));
    }
  }

  if (input.staffId) {
    const { error: staffDelErr } = await (supabase.from('shop_staff') as unknown as SafeTable)
      .delete()
      .eq('id', input.staffId)
      .eq('shop_id', input.shopId);
    if (staffDelErr) {
      throw new Error(sanitizeStaffRemovalError(staffDelErr));
    }
  } else if (input.staffUserId) {
    const { error: staffDelErr } = await (supabase.from('shop_staff') as unknown as SafeTable)
      .delete()
      .eq('user_id', input.staffUserId)
      .eq('shop_id', input.shopId);
    if (staffDelErr) {
      throw new Error(sanitizeStaffRemovalError(staffDelErr));
    }
  }

  return {
    success: true,
    shop_id: input.shopId,
    barber_id: input.barberId ?? null,
    staff_user_id: input.staffUserId ?? null,
    message: 'Staff member removed from your salon successfully.'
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
    throw new Error(sanitizeStaffRemovalError(error));
  }

  const res = (data && typeof data === 'object' ? data : {}) as {
    success?: boolean;
    message?: string;
    shop_id?: string | null;
  };
  if (res.success === false) {
    throw new Error(sanitizeStaffRemovalError(res.message || 'Unable to leave salon right now.'));
  }
  return { shopId: res.shop_id ?? shopId ?? null };
}
