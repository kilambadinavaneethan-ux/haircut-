export type WebhookHealthCode = 'GREEN' | 'YELLOW' | 'RED' | 'GREY';

export const RAZORPAY_CORE_EVENTS = [
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'order.paid',
  'refund.created',
  'refund.processed',
  'refund.failed',
  'payment.dispute.created',
  'payment.dispute.won',
  'payment.dispute.lost'
] as const;

export const RAZORPAY_LEGACY_LINK_EVENTS = [
  'payment_link.paid',
  'payment_link.cancelled',
  'payment_link.expired'
] as const;

export const ALL_RAZORPAY_WEBHOOK_EVENTS = [
  ...RAZORPAY_CORE_EVENTS,
  ...RAZORPAY_LEGACY_LINK_EVENTS
] as const;

export type RazorpayWebhookEventType = (typeof ALL_RAZORPAY_WEBHOOK_EVENTS)[number];

export type WebhookProcessingStatus =
  | 'received'
  | 'processing'
  | 'processed'
  | 'failed'
  | 'retry_pending'
  | 'duplicate'
  | 'ignored'
  | 'reconciliation_required';

export type WebhookSource = 'checkout' | 'wallet_topup';

export const WEBHOOK_RETRY_BACKOFF_MINUTES: readonly number[] = [1, 5, 15, 30, 60];
export const WEBHOOK_MAX_RETRY_ATTEMPTS = 5;

export function getWebhookRetryDelayMinutes(
  retryCount: number,
  backoffSchedule: readonly number[] = WEBHOOK_RETRY_BACKOFF_MINUTES
): number {
  const safeSchedule = backoffSchedule.length > 0 ? backoffSchedule : WEBHOOK_RETRY_BACKOFF_MINUTES;
  const idx = Math.max(0, Math.min(safeSchedule.length - 1, Math.floor(retryCount) - 1));
  return safeSchedule[idx];
}

export function computeNextWebhookRetryIso(
  retryCount: number,
  nowMs: number = Date.now(),
  backoffSchedule: readonly number[] = WEBHOOK_RETRY_BACKOFF_MINUTES
): string {
  const mins = getWebhookRetryDelayMinutes(retryCount, backoffSchedule);
  return new Date(nowMs + mins * 60_000).toISOString();
}

const SENSITIVE_KEY_PATTERN =
  /signature|secret|token|authorization|password|card|cvv|pin|pan|bank_account|upi_pin|apikey|api_key/i;

export function sanitizeWebhookPayload(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 300 ? `${value.slice(0, 300)}...` : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(item => sanitizeWebhookPayload(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = sanitizeWebhookPayload(val, depth + 1);
    }
  }
  return out;
}

/**
 * Strictly detects PostgreSQL unique-constraint violation (code 23505) only.
 * Never treats network/permission/timeout errors as idempotent duplicates.
 */
export function isUniqueConstraintViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; message?: unknown };
  if (String(rec.code ?? '') === '23505') return true;
  return false;
}

export function isRazorpayKeyAllowedForEnv(
  keyId: string | null | undefined,
  env: 'development' | 'staging' | 'production'
): { allowed: boolean; reason: string } {
  const clean = (keyId ?? '').trim();
  if (!clean) {
    return { allowed: false, reason: 'Missing Razorpay key ID.' };
  }
  if (env === 'production') {
    if (clean.startsWith('rzp_live_')) {
      return { allowed: true, reason: 'Production live key verified.' };
    }
    return { allowed: false, reason: 'Production requires rzp_live_* keys.' };
  }
  if (clean.startsWith('rzp_test_')) {
    return { allowed: true, reason: `${env} test key verified.` };
  }
  return {
    allowed: false,
    reason: `Blocked: ${env} environment must ONLY use rzp_test_* keys (never live keys).`
  };
}

export interface WebhookHealthSnapshot {
  totalEvents: number;
  processedEvents: number;
  failedEvents: number;
  reconciliationRequiredEvents: number;
  pendingEvents: number;
  openDisputes: number;
  oldestPendingAgeMinutes: number;
}

/**
 * Honest webhook health evaluation.
 * Quiet periods with zero incoming events return 'GREY' (no traffic),
 * NEVER a fake outage or fake green uptime claim.
 */
export function evaluateWebhookHealth(snapshot: WebhookHealthSnapshot): {
  status: WebhookHealthCode;
  label: string;
  detail: string;
} {
  if (
    snapshot.failedEvents > 0 ||
    snapshot.reconciliationRequiredEvents > 0 ||
    snapshot.openDisputes > 0
  ) {
    const parts: string[] = [];
    if (snapshot.failedEvents > 0) parts.push(`${snapshot.failedEvents} failed`);
    if (snapshot.reconciliationRequiredEvents > 0) {
      parts.push(`${snapshot.reconciliationRequiredEvents} need reconciliation`);
    }
    if (snapshot.openDisputes > 0) parts.push(`${snapshot.openDisputes} open dispute(s)`);
    return {
      status: 'RED',
      label: 'Action Required',
      detail: parts.join(' · ')
    };
  }
  if (snapshot.pendingEvents > 0 && snapshot.oldestPendingAgeMinutes >= 15) {
    return {
      status: 'YELLOW',
      label: 'Delayed Processing',
      detail: `${snapshot.pendingEvents} pending event(s), oldest ${Math.round(snapshot.oldestPendingAgeMinutes)} min`
    };
  }
  if (snapshot.totalEvents === 0) {
    return {
      status: 'GREY',
      label: 'No Recent Traffic',
      detail: 'Quiet period — no webhook events received in this window.'
    };
  }
  return {
    status: 'GREEN',
    label: 'Healthy',
    detail: `${snapshot.processedEvents}/${snapshot.totalEvents} event(s) processed cleanly.`
  };
}

export interface StagingWebhookTestScenario {
  id: string;
  title: string;
  eventType:
    | RazorpayWebhookEventType
    | 'invalid_signature'
    | 'duplicate_replay'
    | 'amount_mismatch'
    | 'offline_return'
    | 'maintenance_mode';
  source: WebhookSource;
  expectedOutcome: string;
}

export const STAGING_WEBHOOK_TEST_SCENARIOS: readonly StagingWebhookTestScenario[] = [
  {
    id: 'wh_checkout_captured',
    title: 'Checkout Payment Captured',
    eventType: 'payment.captured',
    source: 'checkout',
    expectedOutcome: 'Marks order paid, creates queue ticket or confirms appointment once.'
  },
  {
    id: 'wh_checkout_order_paid',
    title: 'Checkout Order Paid (Same Order)',
    eventType: 'order.paid',
    source: 'checkout',
    expectedOutcome: 'Idempotent — never creates a second queue ticket or ledger entry.'
  },
  {
    id: 'wh_checkout_authorized_only',
    title: 'Authorized Only (Not Captured)',
    eventType: 'payment.authorized',
    source: 'checkout',
    expectedOutcome: 'Recorded as ignored; never confirms booking or credits wallet.'
  },
  {
    id: 'wh_checkout_failed',
    title: 'Checkout Payment Failed',
    eventType: 'payment.failed',
    source: 'checkout',
    expectedOutcome: 'Logged cleanly; customer sees retry guidance before re-paying.'
  },
  {
    id: 'wh_wallet_topup_captured',
    title: 'Wallet Recharge Captured',
    eventType: 'payment.captured',
    source: 'wallet_topup',
    expectedOutcome:
      'Atomically credits deposited cash (NOT platform revenue) + sends notification.'
  },
  {
    id: 'wh_wallet_duplicate_replay',
    title: 'Duplicate Event Replay (Same Event ID)',
    eventType: 'duplicate_replay',
    source: 'wallet_topup',
    expectedOutcome: 'Returns 200 deduplicated; balance increases strictly once.'
  },
  {
    id: 'wh_wallet_order_paid_race',
    title: 'Concurrent payment.captured + order.paid',
    eventType: 'order.paid',
    source: 'wallet_topup',
    expectedOutcome: 'Row lock (FOR UPDATE) prevents double credit under race conditions.'
  },
  {
    id: 'wh_invalid_signature',
    title: 'Invalid X-Razorpay-Signature',
    eventType: 'invalid_signature',
    source: 'wallet_topup',
    expectedOutcome: 'Rejected immediately with HTTP 401; zero DB state changes.'
  },
  {
    id: 'wh_amount_mismatch',
    title: 'Amount / Currency Mismatch',
    eventType: 'amount_mismatch',
    source: 'wallet_topup',
    expectedOutcome: 'Rejected by atomic RPC; flagged for reconciliation, zero wallet credit.'
  },
  {
    id: 'wh_refund_created',
    title: 'Refund Initiated',
    eventType: 'refund.created',
    source: 'checkout',
    expectedOutcome: 'Records refund reference; customer sees "Your refund has been initiated."'
  },
  {
    id: 'wh_refund_processed',
    title: 'Wallet Refund Processed',
    eventType: 'refund.processed',
    source: 'wallet_topup',
    expectedOutcome: 'Debits cash balance atomically; blocks negative balance automatically.'
  },
  {
    id: 'wh_refund_failed',
    title: 'Refund Failed Alert',
    eventType: 'refund.failed',
    source: 'checkout',
    expectedOutcome: 'Marked for Finance Admin review without altering ledger totals.'
  },
  {
    id: 'wh_dispute_created',
    title: 'Payment Dispute Created',
    eventType: 'payment.dispute.created',
    source: 'checkout',
    expectedOutcome: 'Creates open dispute row, writes audit log, turns webhook health RED.'
  },
  {
    id: 'wh_dispute_resolved',
    title: 'Dispute Won / Lost Lifecycle',
    eventType: 'payment.dispute.won',
    source: 'checkout',
    expectedOutcome:
      'Updates dispute status cleanly with audit trail; never modifies balances blindly.'
  },
  {
    id: 'wh_app_closed_return',
    title: 'Customer Closes App Mid-Payment',
    eventType: 'offline_return',
    source: 'checkout',
    expectedOutcome:
      'Webhook confirms server-side; Payments screen updates via Realtime + AppState.'
  }
];

export interface WebhookInfraEstimate {
  dailyTransactions: number;
  monthlyTransactions: number;
  estWebhooksPerMonth: number;
  estEdgeFunctionInvocationsPerMonth: number;
  estStorageMbPerMonth: number;
  estDbWritesPerMonth: number;
  fitsSupabaseFreeTier: boolean;
  note: string;
}

/**
 * Estimates monthly Supabase resource usage assuming ~3 webhook events
 * per transaction (e.g. authorized, captured, order.paid / occasional refund)
 * and ~1.5 KB compact redacted payload per stored event row.
 */
export function estimateWebhookInfrastructure(dailyTransactions: number): WebhookInfraEstimate {
  const safeDaily = Math.max(0, Math.round(dailyTransactions));
  const monthlyTransactions = safeDaily * 30;
  const estWebhooksPerMonth = monthlyTransactions * 3;
  const estEdgeFunctionInvocationsPerMonth = estWebhooksPerMonth + monthlyTransactions; // + verify/create
  const estDbWritesPerMonth = estWebhooksPerMonth * 2; // claim + complete
  const estStorageMbPerMonth = Number(((estWebhooksPerMonth * 1.5) / 1024).toFixed(2));
  const fitsSupabaseFreeTier =
    estEdgeFunctionInvocationsPerMonth <= 500_000 && estStorageMbPerMonth <= 400;

  return {
    dailyTransactions: safeDaily,
    monthlyTransactions,
    estWebhooksPerMonth,
    estEdgeFunctionInvocationsPerMonth,
    estStorageMbPerMonth,
    estDbWritesPerMonth,
    fitsSupabaseFreeTier,
    note: fitsSupabaseFreeTier
      ? 'Fits comfortably within Supabase Free tier limits (500k Edge invocations, 500 MB DB).'
      : 'Recommended: Supabase Pro plan (2M Edge invocations, 8 GB DB) for headroom.'
  };
}

export const WEBHOOK_INFRA_ESTIMATES: readonly WebhookInfraEstimate[] = [
  estimateWebhookInfrastructure(100),
  estimateWebhookInfrastructure(1_000),
  estimateWebhookInfrastructure(10_000)
];
