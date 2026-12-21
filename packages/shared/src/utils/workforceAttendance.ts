/**
 * Trimly GPS Geofencing, Smart Attendance, Dynamic QR & Fraud Prevention Utilities.
 * Pure, testable logic shared across Staff, Owner, and Admin apps.
 * Note: Authoritative distance checks always run server-side inside PostgreSQL.
 */

export type AttendanceStatus =
  | 'not_checked_in'
  | 'checked_in'
  | 'available'
  | 'busy'
  | 'on_break'
  | 'outside_salon'
  | 'location_unverified'
  | 'temporarily_approved'
  | 'checked_out';

export type LocationVerificationStatus =
  | 'verified'
  | 'warning'
  | 'outside'
  | 'poor_accuracy'
  | 'stale'
  | 'missing_shop_location'
  | 'unverified'
  | 'temp_approved';

export type TempAccessReason =
  | 'gps_unavailable'
  | 'poor_accuracy'
  | 'device_issue'
  | 'wrong_salon_location'
  | 'outdoor_service'
  | 'other';

export interface GeofenceSettings {
  enabled: boolean;
  allowed_radius_m: number;
  warning_radius_m: number;
  grace_period_minutes: number;
  max_gps_accuracy_m: number;
  recheck_interval_minutes?: number;
  qr_verification_enabled: boolean;
  qr_fallback_enabled: boolean;
}

export const DEFAULT_GEOFENCE_SETTINGS: GeofenceSettings = {
  enabled: true,
  allowed_radius_m: 100,
  warning_radius_m: 150,
  grace_period_minutes: 5,
  max_gps_accuracy_m: 50,
  recheck_interval_minutes: 5,
  qr_verification_enabled: true,
  qr_fallback_enabled: false
};

export const LOCATION_PERMISSION_DISCLOSURE =
  'Trimly uses your location to verify that you are at your assigned salon during working hours. Location verification helps manage attendance and customer assignments.';

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
}

export interface GeofenceEvalInput {
  distanceM: number | null;
  accuracyM?: number | null;
  ageSeconds?: number | null;
  isMocked?: boolean;
  hasShopCoords: boolean;
  settings?: Partial<GeofenceSettings>;
  maxLocationAgeSeconds?: number;
}

export function evaluateGeofenceStatus(input: GeofenceEvalInput): {
  status: LocationVerificationStatus;
  allowNewCheckIn: boolean;
  riskSignals: string[];
} {
  const cfg: GeofenceSettings = { ...DEFAULT_GEOFENCE_SETTINGS, ...input.settings };
  const riskSignals: string[] = [];

  if (!cfg.enabled) {
    return { status: 'verified', allowNewCheckIn: true, riskSignals };
  }
  if (!input.hasShopCoords) {
    return { status: 'missing_shop_location', allowNewCheckIn: false, riskSignals };
  }
  if (input.isMocked) {
    riskSignals.push('mock_location_indicator');
  }
  if (
    typeof input.ageSeconds === 'number' &&
    input.ageSeconds > (input.maxLocationAgeSeconds ?? 60)
  ) {
    riskSignals.push('stale_gps');
    return { status: 'stale', allowNewCheckIn: false, riskSignals };
  }
  if (typeof input.accuracyM === 'number' && input.accuracyM > cfg.max_gps_accuracy_m) {
    riskSignals.push('poor_accuracy');
    return { status: 'poor_accuracy', allowNewCheckIn: false, riskSignals };
  }
  if (input.isMocked) {
    return { status: 'unverified', allowNewCheckIn: false, riskSignals };
  }
  if (input.distanceM === null || !Number.isFinite(input.distanceM)) {
    return { status: 'unverified', allowNewCheckIn: false, riskSignals };
  }
  const rounded = Math.max(0, Math.round(input.distanceM));
  if (rounded <= cfg.allowed_radius_m) {
    return { status: 'verified', allowNewCheckIn: true, riskSignals };
  }
  if (rounded <= cfg.warning_radius_m) {
    return { status: 'warning', allowNewCheckIn: false, riskSignals };
  }
  return { status: 'outside', allowNewCheckIn: false, riskSignals };
}

/**
 * Computes net working minutes & break minutes safely across midnight and multiple breaks.
 */
export function calculateShiftDurationMinutes(
  checkInIso: string,
  checkOutIso: string | null,
  breaks: ReadonlyArray<{ started_at: string; ended_at: string | null }>,
  nowMs: number = Date.now()
): { grossMinutes: number; breakMinutes: number; netWorkMinutes: number } {
  const startMs = Date.parse(checkInIso);
  const endMs = checkOutIso ? Date.parse(checkOutIso) : nowMs;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { grossMinutes: 0, breakMinutes: 0, netWorkMinutes: 0 };
  }
  const grossMinutes = Math.floor((endMs - startMs) / 60000);
  let breakMs = 0;
  for (const br of breaks) {
    const bs = Math.max(startMs, Date.parse(br.started_at));
    const be = Math.min(endMs, br.ended_at ? Date.parse(br.ended_at) : endMs);
    if (Number.isFinite(bs) && Number.isFinite(be) && be > bs) {
      breakMs += be - bs;
    }
  }
  const breakMinutes = Math.floor(breakMs / 60000);
  return {
    grossMinutes,
    breakMinutes,
    netWorkMinutes: Math.max(0, grossMinutes - breakMinutes)
  };
}

export function formatDurationHM(totalMinutes: number | null | undefined): string {
  const m = Math.max(0, Math.floor(Number(totalMinutes ?? 0)));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

export function isSalonHolidayOrWeeklyOff(
  dateStr: string,
  weeklyHolidays: readonly number[] = [],
  holidayDates: readonly string[] = []
): boolean {
  if (holidayDates.includes(dateStr)) return true;
  const d = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  return weeklyHolidays.includes(d.getUTCDay());
}

export function formatTempAccessReason(reason: TempAccessReason | string): string {
  switch (reason) {
    case 'gps_unavailable':
      return 'GPS unavailable';
    case 'poor_accuracy':
      return 'Poor indoor GPS accuracy';
    case 'device_issue':
      return 'Device location issue';
    case 'wrong_salon_location':
      return 'Incorrect salon location';
    case 'outdoor_service':
      return 'Authorized outdoor service';
    default:
      return 'Other reason';
  }
}

export interface AttendanceReportRow {
  id: string;
  worker_name: string;
  worker_id: string | null;
  attendance_date: string;
  check_in_at: string;
  check_out_at: string | null;
  total_work_minutes: number;
  total_break_minutes: number;
  late_arrival_minutes: number;
  early_departure_minutes: number;
  overtime_minutes: number;
  verification_method: string;
  verification_status: string;
  status: string;
}

export function buildAttendanceCsv(rows: readonly AttendanceReportRow[]): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = [
    'Date',
    'Worker Name',
    'Worker ID',
    'Check-in',
    'Check-out',
    'Work Minutes',
    'Break Minutes',
    'Late (min)',
    'Early (min)',
    'Overtime (min)',
    'Method',
    'Status'
  ].join(',');
  const lines = rows.map(r =>
    [
      r.attendance_date,
      r.worker_name,
      r.worker_id || '',
      r.check_in_at,
      r.check_out_at || '',
      r.total_work_minutes,
      r.total_break_minutes,
      r.late_arrival_minutes,
      r.early_departure_minutes,
      r.overtime_minutes,
      r.verification_method,
      r.status
    ]
      .map(esc)
      .join(',')
  );
  return [header, ...lines].join('\n');
}

export function sanitizeLocationError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('column ') || lower.includes('relation ') || lower.includes('violates')) {
    return 'Unable to verify attendance right now. Please try again.';
  }
  if (lower.includes('permission') || lower.includes('forbidden')) {
    return 'You do not have permission to perform this action.';
  }
  return raw && raw.length < 180
    ? raw
    : 'Unable to complete verification. Please try again.';
}

export const TEMP_ACCESS_REASON_OPTIONS: ReadonlyArray<{
  key: TempAccessReason;
  label: string;
}> = [
  { key: 'gps_unavailable', label: 'GPS unavailable' },
  { key: 'poor_accuracy', label: 'Poor indoor GPS accuracy' },
  { key: 'device_issue', label: 'Device location issue' },
  { key: 'wrong_salon_location', label: 'Incorrect salon location' },
  { key: 'outdoor_service', label: 'Authorized outdoor service' },
  { key: 'other', label: 'Other reason' }
];
