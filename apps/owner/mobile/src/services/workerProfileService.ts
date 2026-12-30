import {
  getSupabaseClient,
  normalizeWorkerId,
  type OwnerJoiningRequestItem,
  type ProfessionalProfileLookupResult,
  sanitizeDiagnosticText
} from '@quickcut/shared';

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getRpc(): RpcCaller {
  return getSupabaseClient() as unknown as RpcCaller;
}

declare const __DEV__: boolean | undefined;

function logWorkerDevDiagnostic(op: string, err: unknown): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[Trimmly Worker Search] ${op}:`, sanitizeDiagnosticText(err));
  }
}

/**
 * Converts raw RPC / PostgreSQL errors into safe, user-friendly Worker ID search copy.
 * Never leaks SQL, table aliases, column names, or Supabase internals to end users.
 */
export function sanitizeWorkerSearchError(err: unknown): string {
  const raw = sanitizeDiagnosticText(err);
  const lower = raw.toLowerCase();

  if (lower.includes('invalid') && lower.includes('format')) {
    return 'Invalid Worker ID.';
  }
  if (lower.includes('not found') || lower.includes('unavailable')) {
    return 'Worker not found or profile unavailable.';
  }
  if (lower.includes('too many searches') || lower.includes('rate')) {
    return 'Too many searches. Please wait a few minutes before trying again.';
  }
  if (
    lower.includes('must select a salon') ||
    lower.includes('forbidden') ||
    lower.includes('permission')
  ) {
    return 'You do not have permission to search workers for this salon.';
  }
  if (lower.includes('sign in') || lower.includes('unauthenticated') || lower.includes('jwt')) {
    return 'Your session has expired. Please sign in again.';
  }
  if (
    lower.includes('column ') ||
    lower.includes('does not exist') ||
    lower.includes('relation ') ||
    lower.includes('syntax error') ||
    lower.includes('violates') ||
    lower.includes('select ') ||
    lower.includes('qes.') ||
    lower.includes('rpc')
  ) {
    return 'Unable to load worker profile. Please try again.';
  }
  return 'Unable to load worker profile. Please try again.';
}

export async function searchWorkerById(
  workerId: string,
  shopId: string
): Promise<ProfessionalProfileLookupResult> {
  const clean = normalizeWorkerId(workerId);
  try {
    const { data, error } = await getRpc().rpc('search_staff_by_worker_id', {
      p_worker_id: clean,
      p_shop_id: shopId
    });
    if (error) {
      logWorkerDevDiagnostic('search_staff_by_worker_id', error);
      return {
        success: false,
        error: 'RPC_ERROR',
        message: sanitizeWorkerSearchError(error)
      };
    }
    if (!data || typeof data !== 'object') {
      return {
        success: false,
        error: 'UNAVAILABLE',
        message: 'Worker not found or profile unavailable.'
      };
    }
    const parsed = data as ProfessionalProfileLookupResult;
    if (!parsed.success) {
      const code = (parsed.error || '').toUpperCase();
      return {
        ...parsed,
        message:
          code === 'INVALID_FORMAT'
            ? 'Invalid Worker ID.'
            : code === 'UNAVAILABLE'
              ? 'Worker not found or profile unavailable.'
              : code === 'RATE_LIMITED'
                ? parsed.message ||
                  'Too many searches. Please wait a few minutes before trying again.'
                : code === 'FORBIDDEN'
                  ? 'You do not have permission to search workers for this salon.'
                  : sanitizeWorkerSearchError(parsed.message)
      };
    }
    return parsed;
  } catch (err) {
    logWorkerDevDiagnostic('search_staff_by_worker_id.catch', err);
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: 'Unable to load worker profile. Please try again.'
    };
  }
}

export async function requestFullProfileAccess(
  workerId: string,
  shopId: string
): Promise<{ success: boolean; message: string; request_id?: string }> {
  try {
    const { data, error } = await getRpc().rpc('request_professional_profile_access', {
      p_worker_id: normalizeWorkerId(workerId),
      p_shop_id: shopId
    });
    if (error) {
      return { success: false, message: sanitizeDiagnosticText(error) };
    }
    const res = (data ?? {}) as { success?: boolean; message?: string; request_id?: string };
    return {
      success: res.success !== false,
      message: res.message || 'Full profile access request sent.',
      request_id: res.request_id
    };
  } catch (err) {
    return { success: false, message: sanitizeDiagnosticText(err) };
  }
}

export async function sendJoiningRequest(params: {
  workerId: string;
  shopId: string;
  proposedRole: 'barber' | 'senior_barber' | 'manager' | 'receptionist';
  message?: string;
  validHours?: number;
}): Promise<{ success: boolean; message: string; request_id?: string; error?: string }> {
  try {
    const { data, error } = await getRpc().rpc('send_staff_joining_request', {
      p_worker_id: normalizeWorkerId(params.workerId),
      p_shop_id: params.shopId,
      p_proposed_role: params.proposedRole,
      p_message: params.message?.trim() || null,
      p_valid_hours: params.validHours ?? 24
    });
    if (error) {
      return { success: false, message: sanitizeDiagnosticText(error) };
    }
    const res = (data ?? {}) as {
      success?: boolean;
      message?: string;
      request_id?: string;
      error?: string;
    };
    return {
      success: res.success === true,
      message:
        res.message ||
        (res.success ? 'Joining request sent successfully.' : 'Could not send request.'),
      request_id: res.request_id,
      error: res.error
    };
  } catch (err) {
    return { success: false, message: sanitizeDiagnosticText(err) };
  }
}

export async function fetchOwnerJoiningRequests(
  shopId: string
): Promise<{ success: boolean; requests: OwnerJoiningRequestItem[]; message?: string }> {
  try {
    const { data, error } = await getRpc().rpc('get_owner_joining_requests', {
      p_shop_id: shopId
    });
    if (error) {
      return { success: false, requests: [], message: sanitizeDiagnosticText(error) };
    }
    const res = (data ?? {}) as {
      success?: boolean;
      requests?: OwnerJoiningRequestItem[];
      message?: string;
    };
    return {
      success: res.success !== false,
      requests: Array.isArray(res.requests) ? res.requests : [],
      message: res.message
    };
  } catch (err) {
    return { success: false, requests: [], message: sanitizeDiagnosticText(err) };
  }
}

export async function revokeJoiningRequest(
  requestId: string
): Promise<{ success: boolean; message: string }> {
  try {
    const { data, error } = await getRpc().rpc('revoke_staff_joining_request', {
      p_request_id: requestId
    });
    if (error) {
      return { success: false, message: sanitizeDiagnosticText(error) };
    }
    const res = (data ?? {}) as { success?: boolean; message?: string };
    return {
      success: res.success === true,
      message: res.message || (res.success ? 'Invitation revoked.' : 'Could not revoke invitation.')
    };
  } catch (err) {
    return { success: false, message: sanitizeDiagnosticText(err) };
  }
}
