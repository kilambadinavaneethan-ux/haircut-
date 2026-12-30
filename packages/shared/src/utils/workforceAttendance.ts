/**
 * Trimmly GPS Geofencing, Smart Attendance, Dynamic QR & Fraud Prevention Utilities.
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
  'Trimmly uses your location to verify that you are at your assigned salon during working hours. Location verification helps manage attendance and customer assignments.';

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

export type SalonOverrideMode = 'global' | 'enabled' | 'disabled';

export type DistanceUnit = 'm' | 'km';

export const GEOFENCE_LIMITS = {
  allowedRadiusM: { min: 10, max: 10000, default: 100 },
  warningRadiusM: { min: 10, max: 15000, default: 150 },
  gracePeriodMin: { min: 0, max: 60, default: 5 },
  gpsAccuracyM: { min: 5, max: 200, default: 50 },
  recheckIntervalMin: { min: 1, max: 120, default: 5 },
  qrValiditySec: { min: 15, max: 600, default: 60 },
  tempApprovalMin: { min: 15, max: 480, default: 30 },
  largeRadiusWarnM: 500
} as const;

export const RADIUS_PRESETS_M: ReadonlyArray<{ label: string; metres: number }> = [
  { label: '50 m', metres: 50 },
  { label: '100 m', metres: 100 },
  { label: '250 m', metres: 250 },
  { label: '500 m', metres: 500 },
  { label: '1 km', metres: 1000 },
  { label: '2 km', metres: 2000 },
  { label: '5 km', metres: 5000 },
  { label: '10 km', metres: 10000 }
];

export function metresToUnitValue(metres: number, unit: DistanceUnit): string {
  if (!Number.isFinite(metres)) return '';
  if (unit === 'km') {
    const km = metres / 1000;
    return Number.isInteger(km) ? String(km) : String(Number(km.toFixed(3)));
  }
  return String(Math.round(metres));
}

export function unitInputToMetres(raw: string, unit: DistanceUnit): number {
  const num = Number(String(raw ?? '').trim());
  if (!Number.isFinite(num)) return NaN;
  return unit === 'km' ? Math.round(num * 1000) : Math.round(num);
}

export function formatDistanceEquivalent(metres: number): string {
  if (!Number.isFinite(metres)) return 'Invalid distance';
  const rounded = Math.round(metres);
  const km = Number((rounded / 1000).toFixed(3));
  if (rounded >= 1000) {
    return `${rounded.toLocaleString('en-IN')} m = ${km} km`;
  }
  return `${rounded} m = ${km} km`;
}

export function formatDistanceShort(metres: number): string {
  if (!Number.isFinite(metres)) return '—';
  const rounded = Math.round(metres);
  if (rounded >= 1000) {
    return `${Number((rounded / 1000).toFixed(2))} km`;
  }
  return `${rounded} m`;
}

export interface WorkforceMasterSettings {
  geofencing_enabled: boolean;
  gps_verification_enabled: boolean;
  qr_verification_enabled: boolean;
  auto_attendance_enabled: boolean;
  mock_location_detection_enabled: boolean;
  temp_approval_enabled: boolean;
  allow_owner_configuration: boolean;
  auto_reverification_enabled: boolean;
  outside_notifications_enabled: boolean;
  location_audit_logs_enabled: boolean;
  suspicious_alerts_enabled: boolean;
  default_allowed_radius_m: number;
  default_warning_radius_m: number;
  min_allowed_radius_m?: number;
  max_allowed_radius_m?: number;
  default_grace_period_minutes: number;
  max_gps_accuracy_m: number;
  recheck_interval_minutes: number;
  default_temp_approval_minutes: number;
  max_temp_approval_minutes: number;
  qr_validity_seconds: number;
  location_retention_days: number;
}

export const DEFAULT_WORKFORCE_MASTER_SETTINGS: WorkforceMasterSettings = {
  geofencing_enabled: true,
  gps_verification_enabled: true,
  qr_verification_enabled: true,
  auto_attendance_enabled: true,
  mock_location_detection_enabled: true,
  temp_approval_enabled: true,
  allow_owner_configuration: true,
  auto_reverification_enabled: true,
  outside_notifications_enabled: true,
  location_audit_logs_enabled: true,
  suspicious_alerts_enabled: true,
  default_allowed_radius_m: 100,
  default_warning_radius_m: 150,
  min_allowed_radius_m: 50,
  max_allowed_radius_m: 500,
  default_grace_period_minutes: 5,
  max_gps_accuracy_m: 50,
  recheck_interval_minutes: 5,
  default_temp_approval_minutes: 30,
  max_temp_approval_minutes: 120,
  qr_validity_seconds: 60,
  location_retention_days: 30
};

export interface EffectiveWorkforcePolicy {
  success: boolean;
  shop_id: string;
  global_master_enabled: boolean;
  override_mode: SalonOverrideMode;
  effective_enabled: boolean;
  effective_reason:
    | 'global_master_off'
    | 'salon_override_disabled'
    | 'salon_override_enabled'
    | 'global_master_on';
  gps_verification_enabled: boolean;
  qr_verification_enabled: boolean;
  qr_fallback_enabled: boolean;
  auto_attendance_enabled: boolean;
  mock_location_detection_enabled: boolean;
  temp_approval_enabled: boolean;
  allow_owner_configuration: boolean;
  auto_reverification_enabled: boolean;
  outside_notifications_enabled: boolean;
  location_audit_logs_enabled: boolean;
  allowed_radius_m: number;
  warning_radius_m: number;
  grace_period_minutes: number;
  max_gps_accuracy_m: number;
  recheck_interval_minutes: number;
  default_temp_approval_minutes: number;
  max_temp_approval_minutes: number;
  qr_validity_seconds: number;
  updated_at?: string;
}

export interface WorkforceSettingsHistoryItem {
  id: string;
  admin_id: string | null;
  admin_name: string;
  scope_type: 'global' | 'salon';
  shop_id: string | null;
  shop_name: string | null;
  setting_name: string;
  previous_value: string | null;
  new_value: string | null;
  reason: string | null;
  created_at: string;
}

/**
 * Pure policy resolution matching PostgreSQL `get_effective_workforce_settings`.
 * Global master OFF always overrides every salon-level setting.
 */
export function resolveEffectiveWorkforcePolicy(
  globalMasterEnabled: boolean,
  salonOverrideMode: SalonOverrideMode = 'global'
): {
  effectiveEnabled: boolean;
  reason: EffectiveWorkforcePolicy['effective_reason'];
} {
  if (!globalMasterEnabled) {
    return { effectiveEnabled: false, reason: 'global_master_off' };
  }
  if (salonOverrideMode === 'disabled') {
    return { effectiveEnabled: false, reason: 'salon_override_disabled' };
  }
  if (salonOverrideMode === 'enabled') {
    return { effectiveEnabled: true, reason: 'salon_override_enabled' };
  }
  return { effectiveEnabled: true, reason: 'global_master_on' };
}

/**
 * Validates admin workforce master settings before saving.
 * When Master Switch is OFF, unsaved draft inputs are NOT required to block disabling.
 */
export function validateMasterWorkforceSettings(
  settings: Partial<WorkforceMasterSettings>
): { valid: boolean; error?: string; warnsLargeRadius?: boolean } {
  const enabled = settings.geofencing_enabled ?? true;
  if (!enabled) {
    return { valid: true };
  }

  const gps = settings.gps_verification_enabled ?? true;
  const qr = settings.qr_verification_enabled ?? true;
  if (!gps && !qr) {
    return {
      valid: false,
      error:
        'Enable at least GPS verification or Dynamic QR verification before enabling Staff Location Restriction.'
    };
  }

  const allowed = settings.default_allowed_radius_m ?? GEOFENCE_LIMITS.allowedRadiusM.default;
  const warning = settings.default_warning_radius_m ?? GEOFENCE_LIMITS.warningRadiusM.default;
  if (
    !Number.isFinite(allowed) ||
    allowed < GEOFENCE_LIMITS.allowedRadiusM.min ||
    allowed > GEOFENCE_LIMITS.allowedRadiusM.max
  ) {
    return {
      valid: false,
      error: 'Allowed radius must be between 10 and 10,000 metres (10 km).'
    };
  }
  if (
    !Number.isFinite(warning) ||
    warning < GEOFENCE_LIMITS.warningRadiusM.min ||
    warning > GEOFENCE_LIMITS.warningRadiusM.max
  ) {
    return {
      valid: false,
      error: 'Warning radius must be between 10 and 15,000 metres (15 km).'
    };
  }
  if (warning < allowed) {
    return {
      valid: false,
      error: 'Warning radius must be greater than or equal to the allowed radius.'
    };
  }

  if (settings.min_allowed_radius_m !== undefined) {
    if (
      !Number.isFinite(settings.min_allowed_radius_m) ||
      settings.min_allowed_radius_m < GEOFENCE_LIMITS.allowedRadiusM.min ||
      settings.min_allowed_radius_m > GEOFENCE_LIMITS.allowedRadiusM.max
    ) {
      return {
        valid: false,
        error: 'Owner minimum radius limit must be between 10 and 10,000 metres.'
      };
    }
  }
  if (settings.max_allowed_radius_m !== undefined) {
    const minBound = settings.min_allowed_radius_m ?? GEOFENCE_LIMITS.allowedRadiusM.min;
    if (
      !Number.isFinite(settings.max_allowed_radius_m) ||
      settings.max_allowed_radius_m < minBound ||
      settings.max_allowed_radius_m > GEOFENCE_LIMITS.allowedRadiusM.max
    ) {
      return {
        valid: false,
        error: 'Owner maximum radius limit must be between owner minimum and 10,000 metres.'
      };
    }
  }

  if (settings.default_grace_period_minutes !== undefined) {
    if (
      !Number.isFinite(settings.default_grace_period_minutes) ||
      settings.default_grace_period_minutes < GEOFENCE_LIMITS.gracePeriodMin.min ||
      settings.default_grace_period_minutes > GEOFENCE_LIMITS.gracePeriodMin.max
    ) {
      return { valid: false, error: 'Grace period must be between 0 and 60 minutes.' };
    }
  }
  if (settings.max_gps_accuracy_m !== undefined) {
    if (
      !Number.isFinite(settings.max_gps_accuracy_m) ||
      settings.max_gps_accuracy_m < GEOFENCE_LIMITS.gpsAccuracyM.min ||
      settings.max_gps_accuracy_m > GEOFENCE_LIMITS.gpsAccuracyM.max
    ) {
      return { valid: false, error: 'GPS accuracy threshold must be between 5 and 200 metres.' };
    }
  }
  if (settings.recheck_interval_minutes !== undefined) {
    if (
      !Number.isFinite(settings.recheck_interval_minutes) ||
      settings.recheck_interval_minutes < GEOFENCE_LIMITS.recheckIntervalMin.min ||
      settings.recheck_interval_minutes > GEOFENCE_LIMITS.recheckIntervalMin.max
    ) {
      return { valid: false, error: 'Reverification interval must be between 1 and 120 minutes.' };
    }
  }
  if (settings.qr_validity_seconds !== undefined) {
    if (
      !Number.isFinite(settings.qr_validity_seconds) ||
      settings.qr_validity_seconds < GEOFENCE_LIMITS.qrValiditySec.min ||
      settings.qr_validity_seconds > GEOFENCE_LIMITS.qrValiditySec.max
    ) {
      return { valid: false, error: 'QR expiration must be between 15 and 600 seconds.' };
    }
  }

  return {
    valid: true,
    warnsLargeRadius: allowed > GEOFENCE_LIMITS.largeRadiusWarnM
  };
}
