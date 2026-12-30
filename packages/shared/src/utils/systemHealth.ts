/**
 * Trimmly Internal System Health, Error Monitoring, Privacy Redaction & Safe Recovery.
 * Zero external SaaS dependencies — uses existing Supabase PostgreSQL & Realtime only.
 *
 * Native Crash Limitation:
 *   Fatal OS/native C++/Java/Obj-C crashes that terminate the process before JS runs
 *   cannot be caught by JavaScript Error Boundaries or promise rejection handlers.
 */

export type SystemHealthStatus =
  'healthy' | 'degraded' | 'warning' | 'critical' | 'unknown' | 'maintenance';

export type ErrorSeverity = 'critical' | 'high' | 'medium' | 'low';

export type IncidentStatus =
  | 'new'
  | 'acknowledged'
  | 'investigating'
  | 'fix_in_progress'
  | 'monitoring'
  | 'resolved'
  | 'reopened';

export type MonitoredAppName = 'customer' | 'owner' | 'staff' | 'admin' | 'backend';

export interface SystemHealthSettings {
  monitoring_enabled: boolean;
  auto_health_checks_enabled: boolean;
  customer_monitoring_enabled: boolean;
  owner_monitoring_enabled: boolean;
  staff_monitoring_enabled: boolean;
  admin_monitoring_enabled: boolean;
  database_monitoring_enabled: boolean;
  auth_monitoring_enabled: boolean;
  queue_monitoring_enabled: boolean;
  booking_monitoring_enabled: boolean;
  wallet_monitoring_enabled: boolean;
  payment_monitoring_enabled: boolean;
  storage_monitoring_enabled: boolean;
  attendance_monitoring_enabled: boolean;
  performance_monitoring_enabled: boolean;
  error_collection_enabled: boolean;
  realtime_updates_enabled: boolean;
  critical_alerts_enabled: boolean;
  recovery_notifications_enabled: boolean;
  auto_incidents_enabled: boolean;
  auto_cleanup_enabled: boolean;
  check_interval_minutes: 1 | 5 | 10 | 15 | 30 | 60;
  slow_api_warning_ms: number;
  critical_api_ms: number;
  failed_checks_before_incident: number;
  success_checks_before_recovery: number;
  alert_cooldown_minutes: number;
  raw_error_retention_days: number;
  aggregate_retention_days: number;
}

export const DEFAULT_SYSTEM_HEALTH_SETTINGS: SystemHealthSettings = {
  monitoring_enabled: true,
  auto_health_checks_enabled: true,
  customer_monitoring_enabled: true,
  owner_monitoring_enabled: true,
  staff_monitoring_enabled: true,
  admin_monitoring_enabled: true,
  database_monitoring_enabled: true,
  auth_monitoring_enabled: true,
  queue_monitoring_enabled: true,
  booking_monitoring_enabled: true,
  wallet_monitoring_enabled: true,
  payment_monitoring_enabled: true,
  storage_monitoring_enabled: true,
  attendance_monitoring_enabled: true,
  performance_monitoring_enabled: true,
  error_collection_enabled: true,
  realtime_updates_enabled: true,
  critical_alerts_enabled: true,
  recovery_notifications_enabled: true,
  auto_incidents_enabled: true,
  auto_cleanup_enabled: true,
  check_interval_minutes: 5,
  slow_api_warning_ms: 2000,
  critical_api_ms: 5000,
  failed_checks_before_incident: 3,
  success_checks_before_recovery: 2,
  alert_cooldown_minutes: 15,
  raw_error_retention_days: 30,
  aggregate_retention_days: 90
};

export const HEALTH_CATEGORY_WEIGHTS = {
  database: 20,
  authentication: 15,
  queue: 15,
  appointments: 15,
  payments_wallets: 15,
  staff_attendance: 10,
  storage: 5,
  notifications: 5
} as const;

export const APP_MONITORED_MODULES: Record<MonitoredAppName, readonly string[]> = {
  customer: [
    'Registration & Auth',
    'Profile Loading',
    'Salon Discovery & Maps',
    'Logo & Cover Images',
    'Services & Availability',
    'Live Queue',
    'Appointments & Holidays',
    'Favourites & Reviews',
    'Wallet & Gift Cards',
    'Referrals & Payments',
    'Notifications & Support'
  ],
  owner: [
    'Owner Auth & Switching',
    'Salon Profile & GPS',
    'Logo & Cover Uploads',
    'Hours & Holidays',
    'Queue & Walk-ins',
    'Appointments & Services',
    'Staff & Worker ID Search',
    'Attendance & Live QR',
    'Revenue & Settlements'
  ],
  staff: [
    'Staff Auth & Worker ID',
    'Professional Profile',
    'Performance & Ratings',
    'Employment & Joining',
    'Check-in / Check-out',
    'GPS Workplace Check',
    'QR Attendance Scan',
    'Breaks & Assignments',
    'Queue Service Lifecycle'
  ],
  admin: [
    'Admin Auth & RBAC',
    'Dashboard Statistics',
    'Salon Approvals',
    'Accounts & Staff',
    'Support & Disputes',
    'Wallet & Refunds',
    'Fees & Settlements',
    'Workforce & Master Controls',
    'Maintenance & Audit'
  ],
  backend: [
    'PostgreSQL Database',
    'Supabase Auth',
    'Edge Functions',
    'Storage Buckets',
    'Realtime Publication',
    'Cron Scheduler'
  ]
};

/**
 * Redacts passwords, tokens, keys, emails, phones, UPI IDs, cards, OTPs, and exact GPS coordinates.
 */
export function redactSensitiveData(input: unknown): string {
  let text =
    typeof input === 'string'
      ? input
      : input instanceof Error
        ? input.message
        : String(input ?? '');

  // Bearer / JWT tokens
  text = text.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  text = text.replace(
    /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
    '[REDACTED_JWT]'
  );
  // Key-value secrets (password, token, secret, apikey, otp, service_role, cvv)
  text = text.replace(
    /(password|passwd|pwd|otp|refresh_token|access_token|service_role|api[_-]?key|secret|cvv|card_number)\s*[:=]\s*["']?[^\s"',;}]+["']?/gi,
    '$1=[REDACTED]'
  );
  // Emails
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
  // UPI handles (word@bank)
  text = text.replace(/\b[a-zA-Z0-9._-]{3,}@[a-zA-Z]{2,15}\b/g, '[REDACTED_UPI]');
  // Phone numbers (+91 / 10+ digits)
  text = text.replace(/(?:\+?\d[\d\s-]{8,}\d)/g, '[REDACTED_PHONE]');
  // High-precision GPS coordinates (e.g. 11.341023, 77.717245)
  text = text.replace(/-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}/g, '[REDACTED_COORDS]');
  // Long hex secrets / TRATT tokens
  text = text.replace(/TRATT-[A-F0-9]{12,}/gi, 'TRATT-[REDACTED]');
  return text.slice(0, 1500);
}

/**
 * Expected business restrictions are NOT system failures.
 */
const EXPECTED_RESTRICTION_CODES = new Set([
  'OUTSIDE_SALON',
  'WARNING_ZONE',
  'POOR_ACCURACY',
  'STALE_GPS',
  'MISSING_SHOP_LOCATION',
  'QR_EXPIRED',
  'QR_DUPLICATE',
  'GLOBAL_MASTER_OFF',
  'DISABLED',
  'SUPER_ADMIN_ONLY',
  'SELF_APPROVAL_BLOCKED',
  'ALREADY_CHECKED_IN',
  'SHIFT_ACTIVE_ELSEWHERE',
  'ACTIVE_SERVICE',
  'INVALID_CREDENTIALS',
  'USER_CANCELLED'
]);

export function isExpectedBusinessRestriction(
  code?: string | null,
  message?: string | null
): boolean {
  if (code && EXPECTED_RESTRICTION_CODES.has(code.toUpperCase())) return true;
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('outside your salon') ||
    lower.includes('outside salon') ||
    lower.includes('already checked in') ||
    lower.includes('wrong password') ||
    lower.includes('invalid login credentials') ||
    lower.includes('permission denied by user') ||
    lower.includes('qr code has expired')
  );
}

/**
 * Produces a stable deterministic fingerprint for deduplicating identical errors.
 */
export function buildErrorFingerprint(
  appName: MonitoredAppName,
  moduleName: string,
  errorCode: string | null | undefined,
  sanitizedMessage: string
): string {
  const normalized = `${appName}|${moduleName.toLowerCase().trim()}|${(errorCode || '').toUpperCase().trim()}|${sanitizedMessage
    .toLowerCase()
    .replace(/\b\d+\b/g, '#')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .trim()
    .slice(0, 160)}`;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `err_${appName}_${(hash >>> 0).toString(16)}`;
}

export function classifyErrorSeverity(
  moduleName: string,
  sanitizedMessage: string,
  sanitizedCode?: string | null
): ErrorSeverity {
  const mod = moduleName.toLowerCase();
  const msg = sanitizedMessage.toLowerCase();
  const code = (sanitizedCode || '').toUpperCase();

  if (
    msg.includes('database unavailable') ||
    msg.includes('negative balance') ||
    (mod.includes('payment') && msg.includes('mismatch')) ||
    (mod.includes('wallet') && msg.includes('inconsisten')) ||
    code === '57P01' ||
    code === '08006'
  ) {
    return 'critical';
  }
  if (
    msg.includes('does not exist') ||
    msg.includes('infinite recursion') ||
    code === '42P17' ||
    code === '42703' ||
    mod.includes('queue') ||
    mod.includes('appointment') ||
    mod.includes('worker search') ||
    mod.includes('attendance') ||
    mod.includes('qr')
  ) {
    return 'high';
  }
  if (
    mod.includes('image') ||
    mod.includes('upload') ||
    msg.includes('timeout') ||
    msg.includes('realtime') ||
    msg.includes('slow')
  ) {
    return 'medium';
  }
  return 'low';
}

export function calculateWeightedHealthScore(
  services: ReadonlyArray<{
    status: SystemHealthStatus;
    weight_pct: number;
    is_essential?: boolean;
  }>
): {
  overallStatus: SystemHealthStatus;
  score: number | null;
  coveragePct: number;
  insufficientData: boolean;
} {
  let totalWeight = 0;
  let activeWeight = 0;
  let weightedSum = 0;
  let essentialDown = false;

  for (const s of services) {
    if (s.is_essential && s.status === 'critical') essentialDown = true;
    if (s.weight_pct <= 0) continue;
    totalWeight += s.weight_pct;
    if (s.status === 'unknown' || s.status === 'maintenance') continue;
    activeWeight += s.weight_pct;
    const factor =
      s.status === 'healthy'
        ? 1
        : s.status === 'degraded'
          ? 0.7
          : s.status === 'warning'
            ? 0.45
            : 0;
    weightedSum += s.weight_pct * factor;
  }

  const coveragePct = totalWeight > 0 ? Math.round((activeWeight / totalWeight) * 1000) / 10 : 0;
  if (activeWeight === 0) {
    return { overallStatus: 'unknown', score: null, coveragePct, insufficientData: true };
  }
  const score = Math.round((weightedSum / activeWeight) * 1000) / 10;
  if (essentialDown) {
    return { overallStatus: 'critical', score, coveragePct, insufficientData: false };
  }
  const overallStatus: SystemHealthStatus =
    score >= 95 ? 'healthy' : score >= 75 ? 'degraded' : score >= 50 ? 'warning' : 'critical';
  return { overallStatus, score, coveragePct, insufficientData: false };
}

export function calculateUptimePct(successfulChecks: number, totalChecks: number): number | null {
  if (!Number.isFinite(totalChecks) || totalChecks <= 0) return null;
  return (
    Math.round((Math.max(0, Math.min(successfulChecks, totalChecks)) / totalChecks) * 10000) / 100
  );
}

export function calculateErrorRatePct(
  failedRequests: number,
  totalRequests: number
): number | null {
  if (!Number.isFinite(totalRequests) || totalRequests <= 0) return null;
  return (
    Math.round((Math.max(0, Math.min(failedRequests, totalRequests)) / totalRequests) * 10000) / 100
  );
}

export function calculateLatencyStats(samplesMs: readonly number[]): {
  avg: number | null;
  median: number | null;
  p95: number | null;
  max: number | null;
} {
  const clean = samplesMs.filter(v => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (clean.length === 0) return { avg: null, median: null, p95: null, max: null };
  const sum = clean.reduce((a, b) => a + b, 0);
  const pick = (q: number) => clean[Math.min(clean.length - 1, Math.floor(q * (clean.length - 1)))];
  return {
    avg: Math.round(sum / clean.length),
    median: Math.round(pick(0.5)),
    p95: Math.round(pick(0.95)),
    max: Math.round(clean[clean.length - 1])
  };
}

export interface QueuedErrorEvent {
  fingerprint: string;
  app_name: MonitoredAppName;
  module_name: string;
  screen_name?: string;
  operation_name?: string;
  error_category: string;
  sanitized_message: string;
  sanitized_code?: string;
  sanitized_stack?: string;
  app_version?: string;
  build_number?: string;
  os_version?: string;
  severity: ErrorSeverity;
}

/**
 * Startup-optimized bounded offline queue with anti-loop guard.
 * Never logs monitoring-endpoint failures to prevent infinite feedback loops.
 */
export class BoundedErrorQueue {
  private readonly maxSize: number;
  private queue: QueuedErrorEvent[] = [];
  private flushing = false;

  constructor(maxSize = 50) {
    this.maxSize = maxSize;
  }

  enqueue(event: QueuedErrorEvent): boolean {
    if (
      event.module_name.toLowerCase().includes('system_health') ||
      event.operation_name === 'report_client_system_error'
    ) {
      return false; // Anti-loop guard
    }
    if (isExpectedBusinessRestriction(event.sanitized_code, event.sanitized_message)) {
      return false;
    }
    const sanitized: QueuedErrorEvent = {
      ...event,
      sanitized_message: redactSensitiveData(event.sanitized_message),
      sanitized_stack: event.sanitized_stack
        ? redactSensitiveData(event.sanitized_stack)
        : undefined
    };
    if (this.queue.length >= this.maxSize) {
      this.queue.shift();
    }
    this.queue.push(sanitized);
    return true;
  }

  size(): number {
    return this.queue.length;
  }

  async flush(
    sender: (batch: QueuedErrorEvent[]) => Promise<boolean>,
    batchSize = 10
  ): Promise<number> {
    if (this.flushing || this.queue.length === 0) return 0;
    this.flushing = true;
    const batch = this.queue.slice(0, batchSize);
    try {
      const ok = await sender(batch);
      if (ok) {
        this.queue = this.queue.slice(batch.length);
        return batch.length;
      }
      return 0;
    } catch {
      return 0; // Keep bounded queue for retry on reconnect; never throw
    } finally {
      this.flushing = false;
    }
  }
}

/**
 * Safe retry helper strictly for idempotent read-only operations.
 */
export async function retryReadOnlyOperation<T>(
  fn: () => Promise<T>,
  maxAttempts = 2,
  baseDelayMs = 300
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, baseDelayMs * attempt));
      }
    }
  }
  throw lastErr;
}

/**
 * Builds a sanitized diagnostic report ready to paste directly into Antigravity.
 */
export function buildDiagnosticReportText(input: {
  overallStatus: SystemHealthStatus;
  healthScore: number | null;
  uptimePct: number | null;
  avgResponseMs: number | null;
  errorsToday: number;
  criticalErrors: number;
  activeIncidents: number;
  lastCheckedAt: string | null;
  failingServices: ReadonlyArray<{
    display_name: string;
    status: string;
    last_error_summary?: string | null;
  }>;
  topErrors: ReadonlyArray<{
    app_name: string;
    module_name: string;
    severity: string;
    sanitized_message: string;
    occurrence_count: number;
  }>;
}): string {
  const lines = [
    'TRIMMLY SYSTEM DIAGNOSTIC REPORT (SANITIZED)',
    `Generated: ${new Date().toISOString()}`,
    `Overall Status: ${input.overallStatus.toUpperCase()}`,
    `Health Score: ${input.healthScore != null ? `${input.healthScore}%` : 'Insufficient data'}`,
    `Measured Uptime: ${input.uptimePct != null ? `${input.uptimePct}%` : 'Insufficient data'}`,
    `Avg Response Time: ${input.avgResponseMs != null ? `${input.avgResponseMs} ms` : 'Insufficient data'}`,
    `Errors Today: ${input.errorsToday} | Critical Unresolved: ${input.criticalErrors} | Active Incidents: ${input.activeIncidents}`,
    `Last Check: ${input.lastCheckedAt || 'Never'}`,
    '',
    'Services Requiring Attention:'
  ];
  if (input.failingServices.length === 0) {
    lines.push('- None');
  } else {
    for (const s of input.failingServices) {
      lines.push(
        `- ${s.display_name} [${s.status.toUpperCase()}]: ${redactSensitiveData(s.last_error_summary || 'No detail')}`
      );
    }
  }
  lines.push('', 'Top Grouped Errors:');
  if (input.topErrors.length === 0) {
    lines.push('- None');
  } else {
    for (const e of input.topErrors.slice(0, 10)) {
      lines.push(
        `- [${e.severity.toUpperCase()}] ${e.app_name}/${e.module_name} (${e.occurrence_count}x): ${redactSensitiveData(e.sanitized_message)}`
      );
    }
  }
  return lines.join('\n');
}

export const ESTIMATED_MONTHLY_USAGE = {
  dbStorageMb: '15–45 MB (with 30d raw / 90d aggregate auto-cleanup)',
  edgeInvocations: '~9,000 / mo (at 5-minute cron interval)',
  bandwidthMb: '~40–120 MB / mo (batched & deduplicated)'
} as const;
