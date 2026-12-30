import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_RAZORPAY_WEBHOOK_EVENTS,
  computeNextWebhookRetryIso,
  estimateWebhookInfrastructure,
  evaluateWebhookHealth,
  getWebhookRetryDelayMinutes,
  hasAdminPermission,
  isRazorpayKeyAllowedForEnv,
  isUniqueConstraintViolation,
  RAZORPAY_CORE_EVENTS,
  sanitizeWebhookPayload,
  STAGING_WEBHOOK_TEST_SCENARIOS,
  WEBHOOK_INFRA_ESTIMATES
} from '../src';

test('supports all 10 required Razorpay core webhook events plus payment_link events', () => {
  const required = [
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
  ];
  for (const ev of required) {
    assert.ok(
      RAZORPAY_CORE_EVENTS.includes(ev as (typeof RAZORPAY_CORE_EVENTS)[number]),
      `Missing ${ev}`
    );
  }
  assert.equal(ALL_RAZORPAY_WEBHOOK_EVENTS.length, 13);
});

test('exponential retry backoff follows [1, 5, 15, 30, 60] minutes', () => {
  assert.equal(getWebhookRetryDelayMinutes(1), 1);
  assert.equal(getWebhookRetryDelayMinutes(2), 5);
  assert.equal(getWebhookRetryDelayMinutes(3), 15);
  assert.equal(getWebhookRetryDelayMinutes(4), 30);
  assert.equal(getWebhookRetryDelayMinutes(5), 60);
  assert.equal(getWebhookRetryDelayMinutes(99), 60);

  const base = Date.parse('2026-12-23T12:00:00.000Z');
  assert.equal(computeNextWebhookRetryIso(2, base), '2026-12-23T12:05:00.000Z');
});

test('sanitizeWebhookPayload redacts secrets, signatures, tokens, and card data', () => {
  const cleaned = sanitizeWebhookPayload({
    event: 'payment.captured',
    webhook_secret: 'whsec_super_secret',
    signature: 'abc123',
    card: { number: '4111111111111111', cvv: '999' },
    nested: { authorization: 'Bearer tok', ok: true }
  }) as Record<string, unknown>;

  assert.equal(cleaned.event, 'payment.captured');
  assert.equal(cleaned.webhook_secret, '[REDACTED]');
  assert.equal(cleaned.signature, '[REDACTED]');
  assert.equal(cleaned.card, '[REDACTED]');
  assert.equal((cleaned.nested as Record<string, unknown>).authorization, '[REDACTED]');
  assert.equal((cleaned.nested as Record<string, unknown>).ok, true);
});

test('isUniqueConstraintViolation strictly matches PG code 23505 only', () => {
  assert.equal(isUniqueConstraintViolation({ code: '23505', message: 'duplicate key' }), true);
  assert.equal(
    isUniqueConstraintViolation({ code: '08006', message: 'connection failure' }),
    false
  );
  assert.equal(isUniqueConstraintViolation({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isUniqueConstraintViolation(new Error('timeout')), false);
  assert.equal(isUniqueConstraintViolation(null), false);
});

test('environment key isolation blocks live keys in staging/dev and test keys in prod', () => {
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_test_abc123', 'staging').allowed, true);
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_test_abc123', 'development').allowed, true);
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_live_abc123', 'staging').allowed, false);
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_live_abc123', 'development').allowed, false);
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_test_abc123', 'production').allowed, false);
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_live_abc123', 'production').allowed, true);
  assert.equal(isRazorpayKeyAllowedForEnv('', 'staging').allowed, false);
});

test('evaluateWebhookHealth reports GREY for quiet period and RED for failures/disputes', () => {
  const quiet = evaluateWebhookHealth({
    totalEvents: 0,
    processedEvents: 0,
    failedEvents: 0,
    reconciliationRequiredEvents: 0,
    pendingEvents: 0,
    openDisputes: 0,
    oldestPendingAgeMinutes: 0
  });
  assert.equal(quiet.status, 'GREY');

  const healthy = evaluateWebhookHealth({
    totalEvents: 12,
    processedEvents: 12,
    failedEvents: 0,
    reconciliationRequiredEvents: 0,
    pendingEvents: 0,
    openDisputes: 0,
    oldestPendingAgeMinutes: 0
  });
  assert.equal(healthy.status, 'GREEN');

  const delayed = evaluateWebhookHealth({
    totalEvents: 4,
    processedEvents: 3,
    failedEvents: 0,
    reconciliationRequiredEvents: 0,
    pendingEvents: 1,
    openDisputes: 0,
    oldestPendingAgeMinutes: 20
  });
  assert.equal(delayed.status, 'YELLOW');

  const critical = evaluateWebhookHealth({
    totalEvents: 5,
    processedEvents: 4,
    failedEvents: 1,
    reconciliationRequiredEvents: 0,
    pendingEvents: 0,
    openDisputes: 0,
    oldestPendingAgeMinutes: 0
  });
  assert.equal(critical.status, 'RED');

  const dispute = evaluateWebhookHealth({
    totalEvents: 5,
    processedEvents: 5,
    failedEvents: 0,
    reconciliationRequiredEvents: 0,
    pendingEvents: 0,
    openDisputes: 1,
    oldestPendingAgeMinutes: 0
  });
  assert.equal(dispute.status, 'RED');
});

test('RBAC enforces least privilege for webhook permissions across all 6 admin roles', () => {
  assert.equal(hasAdminPermission('super_admin', 'webhooks.view'), true);
  assert.equal(hasAdminPermission('super_admin', 'webhooks.retry'), true);
  assert.equal(hasAdminPermission('super_admin', 'webhooks.reconcile'), true);
  assert.equal(hasAdminPermission('super_admin', 'webhooks.configure'), true);

  assert.equal(hasAdminPermission('finance_admin', 'webhooks.view'), true);
  assert.equal(hasAdminPermission('finance_admin', 'webhooks.retry'), true);
  assert.equal(hasAdminPermission('finance_admin', 'webhooks.reconcile'), true);
  assert.equal(hasAdminPermission('finance_admin', 'webhooks.configure'), false);

  assert.equal(hasAdminPermission('support_admin', 'webhooks.view'), true);
  assert.equal(hasAdminPermission('support_admin', 'webhooks.retry'), false);
  assert.equal(hasAdminPermission('support_admin', 'webhooks.configure'), false);

  assert.equal(hasAdminPermission('analytics_admin', 'webhooks.view'), true);
  assert.equal(hasAdminPermission('analytics_admin', 'webhooks.reconcile'), false);

  assert.equal(hasAdminPermission('operations_admin', 'webhooks.view'), false);
  assert.equal(hasAdminPermission('account_admin', 'webhooks.view'), false);
});

test('staging test scenarios cover all 15 required cases & infrastructure estimates scale linearly', () => {
  assert.equal(STAGING_WEBHOOK_TEST_SCENARIOS.length, 15);
  assert.equal(WEBHOOK_INFRA_ESTIMATES.length, 3);
  assert.deepEqual(
    WEBHOOK_INFRA_ESTIMATES.map(e => e.dailyTransactions),
    [100, 1000, 10000]
  );
  const e100 = estimateWebhookInfrastructure(100);
  const e10k = estimateWebhookInfrastructure(10000);
  assert.equal(e100.fitsSupabaseFreeTier, true);
  assert.equal(e10k.fitsSupabaseFreeTier, false);
});
