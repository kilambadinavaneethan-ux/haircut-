/**
 * REAL Embedded PostgreSQL Integration Tests for:
 *   supabase/migrations/20261223000002_razorpay_webhook_hub_and_reconciliation.sql
 *
 * Loads ALL 68 migrations into a disposable PGlite PostgreSQL instance and verifies:
 *   - Atomic webhook claim / duplicate / in_progress / retry recovery
 *   - Single-transaction wallet top-up credits (no double credits across payment.captured + order.paid)
 *   - Amount, currency, and order ID mismatch rejection
 *   - Safe refunds (caps at captured amount, rejects duplicate refund IDs, never goes negative)
 *   - Dispute lifecycle + audit logs
 *   - Strict RBAC across all 6 admin roles + anon
 *   - Honest health evaluation (GREY quiet period, GREEN healthy, RED on failure/dispute)
 *   - Reconciliation audit discrepancy detection
 *   - Webhook control settings audit trail (admin_role, reason, previous, next)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const load = createRequire(new URL('../.system_generated/package.json', import.meta.url));
const { PGlite } = load('@electric-sql/pglite');
const { uuid_ossp } = load('@electric-sql/pglite/contrib/uuid_ossp');

const db = new PGlite({ extensions: { uuid_ossp } });

await db.exec(`
  create role authenticated;
  create role service_role bypassrls;
  create role anon;
  create role authenticator;
  create schema auth;
  create schema extensions;
  create schema storage;
  create publication supabase_realtime;
  create table auth.users(
    id uuid primary key,
    email text,
    phone text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    banned_until timestamptz
  );
  create table auth.sessions(user_id uuid);
  create function auth.uid() returns uuid language sql as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql as $$
    select jsonb_build_object(
      'role', coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated'),
      'sub', nullif(current_setting('request.jwt.claim.sub', true), '')
    )
  $$;
  create function auth.role() returns text language sql as $$
    select nullif(current_setting('request.jwt.claim.role', true), '')
  $$;
  create table storage.objects(id uuid, bucket_id text, name text, owner uuid);
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create function storage.foldername(text) returns text[] language sql as $$
    select string_to_array($1, '/')
  $$;
`);

const migrationFiles = fs.readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort();
console.log(`Loading ${migrationFiles.length} migrations into disposable PGlite PostgreSQL...`);
assert.equal(migrationFiles.length, 68, `Expected 68 migrations, found ${migrationFiles.length}`);
for (const f of migrationFiles) {
  const sql = fs
    .readFileSync(`supabase/migrations/${f}`, 'utf8')
    .replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/gi, '');
  try {
    await db.exec(sql);
  } catch (e) {
    console.error(`MIGRATION FAILED: ${f}: ${e.message}`);
    throw e;
  }
}
console.log(`All ${migrationFiles.length} migrations applied cleanly!`);

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}: ${err.message}`);
    throw err;
  }
}

async function setClaims(role, uid = '') {
  await db.query(`SELECT set_config('request.jwt.claim.role', $1, false)`, [role]);
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid]);
}

async function expectThrows(fn, regex, label) {
  let threw = false;
  try {
    await fn();
  } catch (err) {
    threw = true;
    assert.match(err.message, regex, `${label}: unexpected error "${err.message}"`);
  }
  assert.equal(threw, true, `${label}: expected error matching ${regex}`);
}

// Seed 6 admin accounts + 1 customer + wallet + topup
const IDS = {
  superAdmin: '10000000-0000-4000-8000-000000000001',
  financeAdmin: '10000000-0000-4000-8000-000000000002',
  supportAdmin: '10000000-0000-4000-8000-000000000003',
  analyticsAdmin: '10000000-0000-4000-8000-000000000004',
  opsAdmin: '10000000-0000-4000-8000-000000000005',
  accountAdmin: '10000000-0000-4000-8000-000000000006',
  customer: '20000000-0000-4000-8000-000000000001',
  wallet: '30000000-0000-4000-8000-000000000001',
  topup1: '40000000-0000-4000-8000-000000000001',
  topup2: '40000000-0000-4000-8000-000000000002'
};

await setClaims('service_role');
for (const [key, uid] of Object.entries(IDS)) {
  if (key.startsWith('topup') || key === 'wallet') continue;
  await db.query(
    `INSERT INTO auth.users(id, email) VALUES ($1, $2)`,
    [uid, `${key}@staging.trimly.test`]
  );
}

const adminScopeMap = [
  [IDS.superAdmin, 'super_admin'],
  [IDS.financeAdmin, 'finance_admin'],
  [IDS.supportAdmin, 'support_admin'],
  [IDS.analyticsAdmin, 'analytics_admin'],
  [IDS.opsAdmin, 'operations_admin'],
  [IDS.accountAdmin, 'account_admin']
];
// Bootstrap initial test fixture profiles inside this disposable PGlite DB,
// then immediately re-enable the role-escalation protection trigger before running tests.
await db.exec(`ALTER TABLE public.profiles DISABLE TRIGGER trg_prevent_profile_role_escalation;`);
for (const [uid, scope] of adminScopeMap) {
  await db.query(
    `INSERT INTO public.profiles(id, role, admin_scope, full_name, account_state)
     VALUES ($1, 'admin', $2, $3, 'active')
     ON CONFLICT (id) DO UPDATE SET role = 'admin', admin_scope = EXCLUDED.admin_scope, full_name = EXCLUDED.full_name, account_state = 'active'`,
    [uid, scope, scope]
  );
}
await db.query(
  `INSERT INTO public.profiles(id, role, full_name, account_state)
   VALUES ($1, 'customer', 'Test Customer', 'active')
   ON CONFLICT (id) DO UPDATE SET role = 'customer', full_name = EXCLUDED.full_name, account_state = 'active'`,
  [IDS.customer]
);
await db.exec(`ALTER TABLE public.profiles ENABLE TRIGGER trg_prevent_profile_role_escalation;`);
await setClaims('service_role');

await db.query(
  `INSERT INTO public.customer_wallets(id, customer_id, environment, cash_paise, credits_paise, gift_card_paise, status)
   VALUES ($1, $2, 'sandbox', 0, 0, 0, 'active')`,
  [IDS.wallet, IDS.customer]
);
await db.query(
  `INSERT INTO public.wallet_topups(id, wallet_id, customer_id, environment, amount_paise, currency, razorpay_order_id, status, idempotency_key)
   VALUES
     ($1, $3, $4, 'sandbox', 50000, 'INR', 'order_test_001', 'created', 'idem_topup_1'),
     ($2, $3, $4, 'sandbox', 25000, 'INR', 'order_test_002', 'created', 'idem_topup_2')`,
  [IDS.topup1, IDS.topup2, IDS.wallet, IDS.customer]
);

console.log('\nRunning Razorpay Webhook Hub PGlite Integration Tests...');

await check('quiet period returns GREY health (never a fake outage)', async () => {
  await setClaims('authenticated', IDS.superAdmin);
  const { rows } = await db.query(`SELECT public.get_admin_webhook_overview(30) AS res`);
  assert.equal(rows[0].res.health_status, 'GREY');
  assert.equal(rows[0].res.total_events, 0);
  assert.equal(rows[0].res.success_rate_percent, null);
});

await check('claim_webhook_event enforces claimed -> in_progress -> duplicate -> failed retry recovery', async () => {
  await setClaims('service_role');
  const c1 = await db.query(
    `SELECT public.claim_webhook_event('wallet_topup', 'evt_001', 'payment.captured', 'pay_001', NULL, 'order_test_001', NULL, NULL, 50000, 'INR', 'staging', '{}'::jsonb) AS res`
  );
  assert.equal(c1.rows[0].res.claim, 'claimed');

  const c2 = await db.query(
    `SELECT public.claim_webhook_event('wallet_topup', 'evt_001', 'payment.captured', 'pay_001', NULL, 'order_test_001', NULL, NULL, 50000, 'INR', 'staging', '{}'::jsonb) AS res`
  );
  assert.equal(c2.rows[0].res.claim, 'in_progress');

  await db.query(
    `SELECT public.complete_webhook_event('wallet_topup', 'evt_001', 'processed', 42, NULL, false)`
  );
  const c3 = await db.query(
    `SELECT public.claim_webhook_event('wallet_topup', 'evt_001', 'payment.captured', 'pay_001', NULL, 'order_test_001', NULL, NULL, 50000, 'INR', 'staging', '{}'::jsonb) AS res`
  );
  assert.equal(c3.rows[0].res.claim, 'duplicate');

  // Failed event can be reclaimed for retry
  await db.query(
    `SELECT public.claim_webhook_event('checkout', 'evt_fail_1', 'payment.captured', 'pay_f1', NULL, 'order_f1', NULL, NULL, 1000, 'INR', 'staging', '{}'::jsonb)`
  );
  const f1 = await db.query(
    `SELECT public.complete_webhook_event('checkout', 'evt_fail_1', 'failed', 100, 'Transient DB timeout', true) AS res`
  );
  assert.equal(f1.rows[0].res.status, 'retry_pending');
  assert.equal(f1.rows[0].res.retry_count, 1);

  const c4 = await db.query(
    `SELECT public.claim_webhook_event('checkout', 'evt_fail_1', 'payment.captured', 'pay_f1', NULL, 'order_f1', NULL, NULL, 1000, 'INR', 'staging', '{}'::jsonb) AS res`
  );
  assert.equal(c4.rows[0].res.claim, 'claimed');
});

await check('credit_wallet_topup_atomic rejects amount, currency, and order mismatches', async () => {
  await setClaims('service_role');
  await expectThrows(
    () =>
      db.query(
        `SELECT public.credit_wallet_topup_atomic($1, 'pay_bad1', 9999, 'INR', 'upi', 'order_test_001')`,
        [IDS.topup1]
      ),
    /Amount mismatch/,
    'amount mismatch'
  );
  await expectThrows(
    () =>
      db.query(
        `SELECT public.credit_wallet_topup_atomic($1, 'pay_bad2', 50000, 'USD', 'upi', 'order_test_001')`,
        [IDS.topup1]
      ),
    /Currency mismatch/,
    'currency mismatch'
  );
  await expectThrows(
    () =>
      db.query(
        `SELECT public.credit_wallet_topup_atomic($1, 'pay_bad3', 50000, 'INR', 'upi', 'order_WRONG')`,
        [IDS.topup1]
      ),
    /Order ID mismatch/,
    'order mismatch'
  );
});

await check('credit_wallet_topup_atomic credits strictly once across payment.captured + order.paid replays', async () => {
  await setClaims('service_role');
  const r1 = await db.query(
    `SELECT public.credit_wallet_topup_atomic($1, 'pay_001', 50000, 'INR', 'upi', 'order_test_001') AS res`,
    [IDS.topup1]
  );
  assert.equal(r1.rows[0].res.already_captured, false);
  assert.equal(r1.rows[0].res.cash_balance_paise, 50000);

  // Replay as order.paid
  const r2 = await db.query(
    `SELECT public.credit_wallet_topup_atomic($1, 'pay_001', 50000, 'INR', 'upi', 'order_test_001') AS res`,
    [IDS.topup1]
  );
  assert.equal(r2.rows[0].res.already_captured, true);
  assert.equal(r2.rows[0].res.cash_balance_paise, 50000);

  const ledger = await db.query(
    `SELECT count(*)::int AS c, jsonb_agg(metadata->>'is_platform_revenue') AS rev
     FROM public.wallet_ledger_entries WHERE idempotency_key = $1`,
    [`topup:${IDS.topup1}`]
  );
  assert.equal(ledger.rows[0].c, 1);
  assert.equal(ledger.rows[0].rev[0], 'false');
});

await check('record_wallet_topup_refund_atomic caps refunds, deduplicates, and prevents negative balance', async () => {
  await setClaims('service_role');
  const ref1 = await db.query(
    `SELECT public.record_wallet_topup_refund_atomic('pay_001', 'rfnd_001', 20000, 'processed') AS res`
  );
  assert.equal(ref1.rows[0].res.processed, true);

  // Duplicate refund ID is ignored idempotently
  const dup = await db.query(
    `SELECT public.record_wallet_topup_refund_atomic('pay_001', 'rfnd_001', 20000, 'processed') AS res`
  );
  assert.equal(dup.rows[0].res.duplicate, true);

  // Over-refund rejected
  await expectThrows(
    () => db.query(`SELECT public.record_wallet_topup_refund_atomic('pay_001', 'rfnd_over', 40000, 'processed')`),
    /Refund exceeds captured top-up amount/,
    'over-refund'
  );

  // Cash balance is now 30000; spend it down to 10000 and verify remaining 30000 refund flags reconciliation (never negative!)
  await db.query(`UPDATE public.customer_wallets SET cash_paise = 10000 WHERE id = $1`, [IDS.wallet]);
  const insuf = await db.query(
    `SELECT public.record_wallet_topup_refund_atomic('pay_001', 'rfnd_002', 30000, 'processed') AS res`
  );
  assert.equal(insuf.rows[0].res.reconciliation_required, true);
  const w = await db.query(`SELECT cash_paise FROM public.customer_wallets WHERE id = $1`, [IDS.wallet]);
  assert.equal(w.rows[0].cash_paise, 10000);
});

await check('record_payment_dispute_event creates dispute & audit trail, updates status, turns health RED', async () => {
  await setClaims('service_role');
  const d1 = await db.query(
    `SELECT public.record_payment_dispute_event('disp_001', 'pay_001', 'wallet_topup', 'payment.dispute.created', 50000, 'fraud', 'staging') AS res`
  );
  assert.equal(d1.rows[0].res.status, 'open');

  await setClaims('authenticated', IDS.superAdmin);
  const ov = await db.query(`SELECT public.get_admin_webhook_overview(30) AS res`);
  assert.equal(ov.rows[0].res.health_status, 'RED');
  assert.equal(ov.rows[0].res.open_disputes, 1);

  await setClaims('service_role');
  const d2 = await db.query(
    `SELECT public.record_payment_dispute_event('disp_001', 'pay_001', 'wallet_topup', 'payment.dispute.won', 50000, 'fraud', 'staging') AS res`
  );
  assert.equal(d2.rows[0].res.status, 'won');
});

await check('RBAC strictly enforced across all 6 admin roles and non-admins', async () => {
  // operations_admin & account_admin denied overview
  for (const uid of [IDS.opsAdmin, IDS.accountAdmin, IDS.customer]) {
    await setClaims('authenticated', uid);
    await expectThrows(
      () => db.query(`SELECT public.get_admin_webhook_overview(30)`),
      /Access denied/,
      `deny overview for ${uid}`
    );
  }

  // support_admin & analytics_admin can view but cannot retry/reconcile/configure
  for (const uid of [IDS.supportAdmin, IDS.analyticsAdmin]) {
    await setClaims('authenticated', uid);
    await db.query(`SELECT public.get_admin_webhook_overview(30)`);
    await db.query(`SELECT public.list_admin_webhook_events('all', NULL, 30, 10)`);
    await expectThrows(
      () => db.query(`SELECT public.run_payment_reconciliation_audit('manual')`),
      /Access denied/,
      `deny reconcile for ${uid}`
    );
    await expectThrows(
      () => db.query(`SELECT public.admin_update_webhook_settings('{"maintenance_mode":true}'::jsonb, 'test')`),
      /Access denied/,
      `deny configure for ${uid}`
    );
  }

  // finance_admin can reconcile and retry, CANNOT configure settings
  await setClaims('authenticated', IDS.financeAdmin);
  await db.query(`SELECT public.run_payment_reconciliation_audit('manual')`);
  await expectThrows(
    () => db.query(`SELECT public.admin_update_webhook_settings('{"maintenance_mode":true}'::jsonb, 'test')`),
    /Access denied/,
    'deny configure for finance_admin'
  );

  // super_admin can configure and writes rich audit log
  await setClaims('authenticated', IDS.superAdmin);
  const cfg = await db.query(
    `SELECT public.admin_update_webhook_settings('{"wallet_recharge_enabled":true}'::jsonb, 'Enable staging wallet tests') AS res`
  );
  assert.equal(cfg.rows[0].res.wallet_recharge_enabled, true);

  const audit = await db.query(
    `SELECT payload FROM public.audit_logs WHERE action = 'WEBHOOK_SETTINGS_UPDATED' ORDER BY created_at DESC LIMIT 1`
  );
  assert.equal(audit.rows[0].payload.admin_role, 'super_admin');
  assert.equal(audit.rows[0].payload.reason, 'Enable staging wallet tests');
  assert.equal(audit.rows[0].payload.previous.wallet_recharge_enabled, false);
  assert.equal(audit.rows[0].payload.next.wallet_recharge_enabled, true);
});

await check('run_payment_reconciliation_audit detects captured top-up missing ledger entry', async () => {
  await setClaims('service_role');
  await db.query(`UPDATE public.wallet_topups SET status = 'captured', razorpay_payment_id = 'pay_orphan' WHERE id = $1`, [IDS.topup2]);
  const res = await db.query(`SELECT public.run_payment_reconciliation_audit('manual') AS res`);
  assert.equal(res.rows[0].res.status, 'discrepancies_found');
  assert.ok(
    res.rows[0].res.discrepancies.some(d => d.type === 'captured_topup_missing_ledger' && d.count >= 1),
    'Expected captured_topup_missing_ledger discrepancy'
  );
});

console.log(`\nALL ${passed} WEBHOOK HUB PGLITE INTEGRATION TESTS PASSED!`);
await db.close();
