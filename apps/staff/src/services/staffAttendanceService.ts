import * as Location from 'expo-location';
import {
  type EffectiveWorkforcePolicy,
  getSupabaseClient,
  sanitizeLocationError,
  type TempAccessReason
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

export interface CapturedGpsSample {
  ok: boolean;
  reason?: 'permission_denied' | 'services_disabled' | 'unavailable';
  latitude?: number;
  longitude?: number;
  accuracyM?: number | null;
  capturedAt?: string;
  isMocked?: boolean;
}

export interface VerificationResult {
  success: boolean;
  status?:
    | 'verified'
    | 'warning'
    | 'outside'
    | 'poor_accuracy'
    | 'stale'
    | 'missing_shop_location'
    | 'unverified'
    | 'temp_approved';
  distance_m?: number | null;
  allowed_radius_m?: number;
  warning_radius_m?: number;
  grace_expires_at?: string | null;
  verification_expires_at?: string | null;
  geofencing_disabled?: boolean;
  message?: string;
}

export interface AttendanceSessionRow {
  id: string;
  attendance_date: string;
  status: string;
  check_in_at: string;
  check_out_at: string | null;
  total_break_minutes: number;
  total_work_minutes: number;
  late_arrival_minutes: number;
  early_departure_minutes: number;
  overtime_minutes: number;
  verification_method: string;
  verification_status: string;
  last_distance_m?: number | null;
  verification_expires_at?: string | null;
  shop_name?: string;
}

export interface MyAttendanceSummaryPayload {
  success: boolean;
  timezone: string;
  month: string;
  weekly_holidays: number[];
  holidays: string[];
  today: AttendanceSessionRow | null;
  sessions: AttendanceSessionRow[];
  corrections: {
    id: string;
    attendance_session_id: string;
    reason: string;
    status: string;
    decision_reason: string | null;
    created_at: string;
  }[];
}

/**
 * Foreground-only location capture. Never requests background location permission.
 */
export async function captureForegroundLocation(
  requestIfNeeded = false
): Promise<CapturedGpsSample> {
  try {
    const enabled = await Location.hasServicesEnabledAsync();
    if (!enabled) {
      return { ok: false, reason: 'services_disabled' };
    }

    let perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted' && requestIfNeeded) {
      perm = await Location.requestForegroundPermissionsAsync();
    }
    if (perm.status !== 'granted') {
      return { ok: false, reason: 'permission_denied' };
    }

    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High
    });

    return {
      ok: true,
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracyM: pos.coords.accuracy ?? null,
      capturedAt: new Date(pos.timestamp || Date.now()).toISOString(),
      isMocked: Boolean((pos as unknown as { mocked?: boolean }).mocked)
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export async function verifyWorkplaceLocation(
  shopId: string,
  sample: CapturedGpsSample
): Promise<VerificationResult> {
  if (!sample.ok || sample.latitude == null || sample.longitude == null) {
    return {
      success: false,
      status: 'unverified',
      message: 'Unable to read your current location.'
    };
  }
  try {
    const { data, error } = await getRpc().rpc('verify_staff_workplace_location', {
      p_shop_id: shopId,
      p_lat: sample.latitude,
      p_lng: sample.longitude,
      p_accuracy_m: sample.accuracyM ?? null,
      p_captured_at: sample.capturedAt ?? new Date().toISOString(),
      p_is_mocked: Boolean(sample.isMocked)
    });
    if (error) {
      return { success: false, status: 'unverified', message: sanitizeLocationError(error) };
    }
    return (data ?? { success: false, status: 'unverified' }) as VerificationResult;
  } catch (err) {
    return { success: false, status: 'unverified', message: sanitizeLocationError(err) };
  }
}

export async function fetchEffectiveWorkforcePolicy(
  shopId: string
): Promise<{ ok: true; policy: EffectiveWorkforcePolicy } | { ok: false; error: string }> {
  try {
    const { data, error } = await getRpc().rpc('get_effective_workforce_settings', {
      p_shop_id: shopId
    });
    if (error) {
      return { ok: false, error: sanitizeLocationError(error) };
    }
    const res = data as Partial<EffectiveWorkforcePolicy> | null;
    if (!res || res.success !== true) {
      return { ok: false, error: 'Unable to load location verification policy.' };
    }
    return { ok: true, policy: res as EffectiveWorkforcePolicy };
  } catch (err) {
    return { ok: false, error: sanitizeLocationError(err) };
  }
}

export async function checkInAtSalon(
  shopId: string,
  sample?: CapturedGpsSample
): Promise<{ success: boolean; message: string; sessionId?: string }> {
  try {
    const { data, error } = await getRpc().rpc('staff_check_in', {
      p_shop_id: shopId,
      p_lat: sample?.latitude ?? null,
      p_lng: sample?.longitude ?? null,
      p_accuracy_m: sample?.accuracyM ?? null,
      p_captured_at: sample?.capturedAt ?? null,
      p_is_mocked: Boolean(sample?.isMocked)
    });
    if (error) return { success: false, message: sanitizeLocationError(error) };
    const res = (data ?? {}) as { success?: boolean; message?: string; session_id?: string };
    return {
      success: res.success === true,
      message: res.message || (res.success ? 'Checked in successfully.' : 'Unable to check in.'),
      sessionId: res.session_id
    };
  } catch (err) {
    return { success: false, message: sanitizeLocationError(err) };
  }
}

export async function checkOutFromSalon(
  shopId?: string
): Promise<{ success: boolean; message: string; totalWorkMinutes?: number }> {
  try {
    const { data, error } = await getRpc().rpc('staff_check_out', {
      p_shop_id: shopId ?? null
    });
    if (error) return { success: false, message: sanitizeLocationError(error) };
    const res = (data ?? {}) as {
      success?: boolean;
      message?: string;
      total_work_minutes?: number;
    };
    return {
      success: res.success === true,
      message: res.message || (res.success ? 'Checked out successfully.' : 'Unable to check out.'),
      totalWorkMinutes: res.total_work_minutes
    };
  } catch (err) {
    return { success: false, message: sanitizeLocationError(err) };
  }
}

export async function redeemSalonAttendanceQR(
  shopId: string,
  token: string
): Promise<{ success: boolean; message: string; verification_expires_at?: string }> {
  try {
    const { data, error } = await getRpc().rpc('staff_redeem_attendance_qr', {
      p_shop_id: shopId,
      p_token: token.trim()
    });
    if (error) return { success: false, message: sanitizeLocationError(error) };
    const res = (data ?? {}) as {
      success?: boolean;
      message?: string;
      verification_expires_at?: string;
    };
    return {
      success: res.success === true,
      message: res.message || 'QR verification failed.',
      verification_expires_at: res.verification_expires_at
    };
  } catch (err) {
    return { success: false, message: sanitizeLocationError(err) };
  }
}

export async function submitTempAccessRequest(params: {
  shopId: string;
  reasonCategory: TempAccessReason;
  details?: string;
  approxDistanceM?: number | null;
  requestedMinutes: number;
}): Promise<{ success: boolean; message: string }> {
  try {
    const { data, error } = await getRpc().rpc('staff_request_temp_access', {
      p_shop_id: params.shopId,
      p_reason_category: params.reasonCategory,
      p_details: params.details?.trim() || null,
      p_approx_distance_m: params.approxDistanceM ?? null,
      p_requested_minutes: params.requestedMinutes
    });
    if (error) return { success: false, message: sanitizeLocationError(error) };
    const res = (data ?? {}) as { success?: boolean; message?: string };
    return {
      success: res.success === true,
      message: res.message || 'Request sent.'
    };
  } catch (err) {
    return { success: false, message: sanitizeLocationError(err) };
  }
}

export async function fetchMyAttendanceSummary(
  month?: string
): Promise<MyAttendanceSummaryPayload | null> {
  try {
    const { data, error } = await getRpc().rpc('get_my_attendance_summary', {
      p_month: month ?? null
    });
    if (error || !data || typeof data !== 'object') return null;
    const res = data as Partial<MyAttendanceSummaryPayload>;
    if (res.success === false) return null;
    return {
      success: true,
      timezone: res.timezone || 'Asia/Kolkata',
      month: res.month || new Date().toISOString().slice(0, 7),
      weekly_holidays: Array.isArray(res.weekly_holidays) ? res.weekly_holidays : [],
      holidays: Array.isArray(res.holidays) ? res.holidays : [],
      today: res.today ?? null,
      sessions: Array.isArray(res.sessions) ? res.sessions : [],
      corrections: Array.isArray(res.corrections) ? res.corrections : []
    };
  } catch {
    return null;
  }
}

export async function submitAttendanceCorrection(params: {
  sessionId: string;
  requestedCheckIn?: string | null;
  requestedCheckOut?: string | null;
  reason: string;
}): Promise<{ success: boolean; message: string }> {
  try {
    const { data, error } = await getRpc().rpc('request_attendance_correction', {
      p_session_id: params.sessionId,
      p_requested_check_in: params.requestedCheckIn ?? null,
      p_requested_check_out: params.requestedCheckOut ?? null,
      p_reason: params.reason.trim()
    });
    if (error) return { success: false, message: sanitizeLocationError(error) };
    const res = (data ?? {}) as { success?: boolean; message?: string };
    return {
      success: res.success === true,
      message: res.message || 'Correction submitted.'
    };
  } catch (err) {
    return { success: false, message: sanitizeLocationError(err) };
  }
}
