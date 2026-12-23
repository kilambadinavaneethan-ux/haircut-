/**
 * REAL Embedded PostgreSQL Integration Tests for:
 *   supabase/migrations/20261223000001_staging_testing_center_and_seed_rpcs.sql
 *
 * Loads ALL 67 migrations into a disposable PGlite PostgreSQL instance and verifies
 * all 16 required safety, RBAC, manifest isolation, conflict, and resumable cleanup invariants.
 * Zero remote databases touched.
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

const UUID = {
  realAdmin: '00000000-0000-0000-0000-000000000001',
  restrictedAdmin: '00000000-0000-0000-0000-000000000002',
  manualCust: '00000000-0000-0000-0000-000000000003',
  manualShop: '00000000-0000-0000-0000-000000000004',
  manualWallet: '00000000-0000-0000-0000-000000000005',
  batchAOwner: '11111111-1111-1111-1111-111111111101',
  batchACust: '11111111-1111-1111-1111-111111111102',
  batchAShop: '11111111-1111-1111-1111-111111111103',
  batchAService: '11111111-1111-1111-1111-111111111104',
  batchAQueue: '11111111-1111-1111-1111-111111111105',
  batchAWallet: '11111111-1111-1111-1111-111111111106',
  batchAGrant: '11111111-1111-1111-1111-111111111107',
  batchALedger: '11111111-1111-1111-1111-111111111108',
  batchBOwner: '22222222-2222-2222-2222-222222222201',
  batchBShop: '22222222-2222-2222-2222-222222222202',
  conflictCust: '33333333-3333-3333-3333-333333333301',
  conflictQueue: '33333333-3333-3333-3333-333333333302'
};

// 1. Missing environment config is fail-closed rejected
await check('1. Missing environment config is rejected (fail-closed)', async () => {
  await setClaims('service_role', '');
  await expectThrows(
    () => db.query(`SELECT public.get_staging_testing_center_summary('TRIMLY-STAGE-BATCH-001')`),
    /not configured|fail-closed/i,
    'missing env'
  );
  await expectThrows(
    () => db.query(`SELECT public.staging_acquire_seed_batch('TRIMLY-STAGE-BATCH-001', '{}'::jsonb)`),
    /not configured|fail-closed/i,
    'acquire missing env'
  );
});

// 2. Production DB ref is mathematically forbidden from staging tools
await check('2. Production project wdmnmkhtavqgfgcnxpdd cannot enable staging tools', async () => {
  await expectThrows(
    () =>
      db.query(`
        INSERT INTO public.trimly_environment_config (id, environment, project_ref, staging_tools_enabled)
        VALUES (1, 'staging', 'wdmnmkhtavqgfgcnxpdd', true)
      `),
    /check constraint|violates check/i,
    'prod as staging'
  );
  await expectThrows(
    () =>
      db.query(`
        INSERT INTO public.trimly_environment_config (id, environment, project_ref, staging_tools_enabled)
        VALUES (1, 'production', 'wdmnmkhtavqgfgcnxpdd', true)
      `),
    /check constraint|violates check/i,
    'prod tools enabled'
  );
});

// 3. Wrong staging project ref is rejected
await check('3. Incorrect staging project ref is rejected', async () => {
  await db.query(`
    INSERT INTO public.trimly_environment_config (id, environment, project_ref, staging_tools_enabled, configured_by)
    VALUES (1, 'staging', 'hoalmucoxcnvoplhfdcr', true, 'test')
    ON CONFLICT (id) DO UPDATE SET environment='staging', project_ref='hoalmucoxcnvoplhfdcr', staging_tools_enabled=true
  `);
  await setClaims('service_role', '');
  await expectThrows(
    () => db.query(`SELECT public.get_staging_testing_center_summary('TRIMLY-STAGE-BATCH-001')`),
    /requires verified staging project xqkpasezsdcjezwojpbc/i,
    'wrong ref'
  );
});

// Now register verified STAGING project for remaining integration tests
await db.query(`
  UPDATE public.trimly_environment_config
  SET environment='staging', project_ref='xqkpasezsdcjezwojpbc', staging_tools_enabled=true
  WHERE id=1
`);

// Seed a real non-batch Super Admin, restricted Ops Admin, and manual customer/shop/wallet
await setClaims('authenticated', '');
await db.query(`
  INSERT INTO auth.users (id, email) VALUES
    ('${UUID.realAdmin}', 'owner.admin@example.com'),
    ('${UUID.restrictedAdmin}', 'ops.admin@example.com'),
    ('${UUID.manualCust}', 'real.customer@example.com'),
    ('${UUID.conflictCust}', 'other.customer@example.com')
`);
// Bootstrap test fixture real admins using explicit trigger disable ONLY inside this disposable test DB
await db.exec(`
  ALTER TABLE public.profiles DISABLE TRIGGER trg_prevent_profile_role_escalation;
  UPDATE public.profiles SET role='admin', admin_scope='super_admin', account_state='active'
  WHERE id='${UUID.realAdmin}';
  UPDATE public.profiles SET role='admin', admin_scope='operations_admin', account_state='active'
  WHERE id='${UUID.restrictedAdmin}';
  ALTER TABLE public.profiles ENABLE TRIGGER trg_prevent_profile_role_escalation;
`);
await db.exec(`
  INSERT INTO public.shops (id, owner_id, name, address, status)
  VALUES ('${UUID.manualShop}', '${UUID.manualCust}', '[TRIMLY-TEST] Manual Real Shop', 'Real Street', 'approved');
  INSERT INTO public.customer_wallets (id, customer_id, environment, cash_paise, credits_paise)
  VALUES ('${UUID.manualWallet}', '${UUID.manualCust}', 'sandbox', 10000, 5000);
`);

// 4. Anonymous / NULL auth rejected
await check('4. Anonymous / NULL auth access is rejected', async () => {
  await setClaims('anon', '');
  await expectThrows(
    () => db.query(`SELECT public.get_staging_testing_center_summary('TRIMLY-STAGE-BATCH-001')`),
    /Authentication required|permission denied/i,
    'anon summary'
  );
  await setClaims('authenticated', '');
  await expectThrows(
    () => db.query(`SELECT public.reset_staging_seed_batch('TRIMLY-STAGE-BATCH-001', 'RESET TRIMLY-STAGE-BATCH-001')`),
    /Authentication required/i,
    'null uid reset'
  );
});

// 5. Restricted admin (operations_admin) rejected
await check('5. Restricted admin (operations_admin) cannot access Testing Center RPCs', async () => {
  await setClaims('authenticated', UUID.restrictedAdmin);
  await expectThrows(
    () => db.query(`SELECT public.get_staging_testing_center_summary('TRIMLY-STAGE-BATCH-001')`),
    /Active Super Admin privileges required/i,
    'ops summary'
  );
  await expectThrows(
    () => db.query(`SELECT public.reset_staging_seed_batch('TRIMLY-STAGE-BATCH-001', 'RESET TRIMLY-STAGE-BATCH-001')`),
    /Active Super Admin privileges required/i,
    'ops reset'
  );
});

// 6. Real non-admin role escalation stays blocked even on staging
await check('6. Customers cannot escalate their own role even on staging', async () => {
  await setClaims('authenticated', UUID.manualCust);
  await expectThrows(
    () => db.query(`UPDATE public.profiles SET role='admin' WHERE id='${UUID.manualCust}'`),
    /Unauthorized: Only platform administrators can change account roles/i,
    'customer self promote'
  );
});

// 7. Unknown batch summary returns empty state & reset rejects unknown batch
await check('7. Unknown batch returns empty summary and reset rejects it', async () => {
  await setClaims('authenticated', UUID.realAdmin);
  const { rows } = await db.query(`SELECT public.get_staging_testing_center_summary('NO-SUCH-BATCH') AS s`);
  assert.equal(rows[0].s.exists, false);
  assert.equal(rows[0].s.batch_status, 'not_found');
  assert.equal(rows[0].s.counts.test_salons, 0);
  // Manual shop named '[TRIMLY-TEST] Manual Real Shop' MUST NOT be counted as batch shop!
  await expectThrows(
    () => db.query(`SELECT public.reset_staging_seed_batch('NO-SUCH-BATCH', 'RESET NO-SUCH-BATCH')`),
    /Unknown staging batch ID/i,
    'unknown reset'
  );
});

// Acquire & populate Batch A + Batch B via authoritative manifest
await setClaims('service_role', '');
await db.query(`SELECT public.staging_acquire_seed_batch('BATCH-A', '{"salons":1}'::jsonb)`);
await db.query(`SELECT public.staging_acquire_seed_batch('BATCH-B', '{"salons":1}'::jsonb)`);
await db.query(`
  INSERT INTO auth.users (id, email) VALUES
    ('${UUID.batchAOwner}', 'owner.a@staging.trimly.test'),
    ('${UUID.batchACust}', 'cust.a@staging.trimly.test'),
    ('${UUID.batchBOwner}', 'owner.b@staging.trimly.test')
`);

// 8. Provisioning validates admin scope strictly (no silent super_admin default)
await check('8. staging_provision_test_profile_role rejects invalid/missing admin_scope and non-staging email', async () => {
  await expectThrows(
    () => db.query(`SELECT public.staging_provision_test_profile_role('BATCH-A', '${UUID.batchAOwner}', 'admin', NULL)`),
    /Invalid or missing admin_scope/i,
    'null admin scope'
  );
  await expectThrows(
    () => db.query(`SELECT public.staging_provision_test_profile_role('BATCH-A', '${UUID.batchAOwner}', 'admin', 'root_god')`),
    /Invalid or missing admin_scope/i,
    'invalid admin scope'
  );
  await expectThrows(
    () => db.query(`SELECT public.staging_provision_test_profile_role('BATCH-A', '${UUID.manualCust}', 'admin', 'finance_admin')`),
    /not a verified @staging.trimly.test account/i,
    'non-staging email'
  );
});

// Provision Batch A & Batch B profiles properly
await db.query(`SELECT public.staging_provision_test_profile_role('BATCH-A', '${UUID.batchAOwner}', 'owner', NULL, 'Owner A', NULL, 'male')`);
await db.query(`SELECT public.staging_provision_test_profile_role('BATCH-A', '${UUID.batchACust}', 'customer', NULL, 'Cust A', NULL, 'female')`);
await db.query(`SELECT public.staging_provision_test_profile_role('BATCH-B', '${UUID.batchBOwner}', 'owner', NULL, 'Owner B', NULL, 'male')`);

await db.exec(`
  INSERT INTO public.shops (id, owner_id, name, address, status, opening_time, closing_time) VALUES
    ('${UUID.batchAShop}', '${UUID.batchAOwner}', 'Batch A Salon', 'Street A', 'approved', '00:00:00', '23:59:59'),
    ('${UUID.batchBShop}', '${UUID.batchBOwner}', 'Batch B Salon', 'Street B', 'approved', '00:00:00', '23:59:59');
  INSERT INTO public.services (id, shop_id, name, price, avg_minutes)
  VALUES ('${UUID.batchAService}', '${UUID.batchAShop}', 'Cut A', 200, 30);
  INSERT INTO public.queue_entries (id, shop_id, customer_id, service_id, queue_number, status)
  VALUES ('${UUID.batchAQueue}', '${UUID.batchAShop}', '${UUID.batchACust}', '${UUID.batchAService}', 1, 'completed');
  INSERT INTO public.customer_wallets (id, customer_id, environment, credits_paise)
  VALUES ('${UUID.batchAWallet}', '${UUID.batchACust}', 'sandbox', 2500);
  INSERT INTO public.wallet_credit_grants (id, wallet_id, customer_id, source_type, source_ref_id, initial_paise, remaining_paise, expires_at)
  VALUES ('${UUID.batchAGrant}', '${UUID.batchAWallet}', '${UUID.batchACust}', 'promo', 'BATCH-A:g1', 2500, 2500, now() + interval '30 days');
  INSERT INTO public.wallet_ledger_entries (id, wallet_id, customer_id, entry_type, direction, status, amount_paise, credits_component_paise, balance_before_paise, balance_after_paise, idempotency_key, description)
  VALUES ('${UUID.batchALedger}', '${UUID.batchAWallet}', '${UUID.batchACust}', 'promo_credit', 'credit', 'completed', 2500, 2500, 0, 2500, 'BATCH-A:l1', 'Batch A Credit');
`);

// Register exact manifest records
const manifestA = [
  ['shop', UUID.batchAShop],
  ['service', UUID.batchAService],
  ['queue_entry', UUID.batchAQueue],
  ['customer_wallet', UUID.batchAWallet],
  ['wallet_credit_grant', UUID.batchAGrant],
  ['wallet_ledger_entry', UUID.batchALedger]
];
for (const [et, id] of manifestA) {
  await db.query(
    `INSERT INTO public.staging_seed_records (batch_id, staging_project_ref, entity_type, record_id) VALUES ('BATCH-A', 'xqkpasezsdcjezwojpbc', $1, $2)`,
    [et, id]
  );
}
await db.query(
  `INSERT INTO public.staging_seed_records (batch_id, staging_project_ref, entity_type, record_id) VALUES ('BATCH-B', 'xqkpasezsdcjezwojpbc', 'shop', $1)`,
  [UUID.batchBShop]
);

// Mark both batches completed
await db.query(`UPDATE public.staging_seed_batches SET status='completed' WHERE batch_id IN ('BATCH-A', 'BATCH-B')`);

// 9. Incorrect confirmation rejected
await check('9. Incorrect reset confirmation string is rejected', async () => {
  await setClaims('authenticated', UUID.realAdmin);
  await expectThrows(
    () => db.query(`SELECT public.reset_staging_seed_batch('BATCH-A', 'WRONG CONFIRM')`),
    /Confirmation mismatch/i,
    'bad confirm'
  );
});

// 10. Unrelated child record conflict blocks reset cleanly
await check('10. Unrelated dependent child record blocks reset safely without deleting data', async () => {
  await setClaims('service_role', '');
  await db.query(`
    INSERT INTO public.queue_entries (id, shop_id, customer_id, service_id, queue_number, status)
    VALUES ('${UUID.conflictQueue}', '${UUID.batchAShop}', '${UUID.conflictCust}', '${UUID.batchAService}', 2, 'completed')
  `);
  await setClaims('authenticated', UUID.realAdmin);
  const { rows: prev } = await db.query(`SELECT public.preview_staging_seed_batch_reset('BATCH-A') AS p`);
  assert.equal(prev[0].p.can_reset, false);
  assert.equal(prev[0].p.conflicts[0].table, 'queue_entries');
  await expectThrows(
    () => db.query(`SELECT public.reset_staging_seed_batch('BATCH-A', 'RESET BATCH-A')`),
    /unrelated dependent records/i,
    'conflict block'
  );
  // Remove conflict row so clean reset test can proceed
  await setClaims('service_role', '');
  await db.query(`DELETE FROM public.queue_entries WHERE id='${UUID.conflictQueue}'`);
});

// 11. Batch A reset removes ONLY Batch A, preserves Batch B, manual shop & manual wallet!
await check('11. Batch A reset leaves Batch B, manual shop, and manual wallet completely untouched', async () => {
  await setClaims('authenticated', UUID.realAdmin);
  const { rows } = await db.query(`SELECT public.reset_staging_seed_batch('BATCH-A', 'RESET BATCH-A') AS r`);
  assert.equal(rows[0].r.success, true);
  assert.equal(rows[0].r.status, 'reset_pending_auth_cleanup');
  assert.equal(rows[0].r.auth_cleanup_pending_ids.length, 2);

  // Batch A shop deleted, Batch B & Manual Shop preserved!
  const { rows: shops } = await db.query(`SELECT id FROM public.shops ORDER BY id`);
  const shopIds = shops.map(s => s.id);
  assert.equal(shopIds.includes(UUID.batchAShop), false);
  assert.equal(shopIds.includes(UUID.batchBShop), true);
  assert.equal(shopIds.includes(UUID.manualShop), true);

  // Manual wallet preserved!
  const { rows: wallets } = await db.query(`SELECT id FROM public.customer_wallets`);
  assert.deepEqual(wallets.map(w => w.id), [UUID.manualWallet]);
});

// 12. Cannot re-seed Batch A while awaiting auth cleanup
await check('12. Seeding is blocked while batch status is reset_pending_auth_cleanup', async () => {
  await setClaims('service_role', '');
  await expectThrows(
    () => db.query(`SELECT public.staging_acquire_seed_batch('BATCH-A', '{}'::jsonb)`),
    /reset_pending_auth_cleanup/i,
    'reseed blocked'
  );
});

// 13. Resumable Auth cleanup: partial failure -> reset_failed -> complete -> reset
await check('13. Auth cleanup supports partial failure and safe resume to reset', async () => {
  await setClaims('service_role', '');
  const { rows: p1 } = await db.query(
    `SELECT public.staging_complete_auth_cleanup('BATCH-A', ARRAY['${UUID.batchAOwner}']::uuid[], ARRAY['${UUID.batchACust}']::uuid[], 'timeout') AS c`
  );
  assert.equal(p1[0].c.status, 'reset_failed');
  assert.equal(p1[0].c.remaining_auth_ids.length, 1);

  const { rows: p2 } = await db.query(
    `SELECT public.staging_complete_auth_cleanup('BATCH-A', ARRAY['${UUID.batchACust}']::uuid[], '{}'::uuid[], NULL) AS c`
  );
  assert.equal(p2[0].c.status, 'reset');
  assert.equal(p2[0].c.remaining_auth_ids.length, 0);
});

// 14. Batch-specific summary isolates Batch B from manual shop
await check('14. Batch summary counts ONLY manifest-registered rows', async () => {
  await setClaims('authenticated', UUID.realAdmin);
  const { rows } = await db.query(`SELECT public.get_staging_testing_center_summary('BATCH-B') AS s`);
  assert.equal(rows[0].s.counts.test_salons, 1);
  assert.equal(rows[0].s.counts.total_testing_accounts, 1);
  assert.ok(rows[0].s.platform_totals.all_shops >= 2);
});

// 15. Audit trail recorded for provisioning, reset & auth cleanup
await check('15. Complete audit trail recorded in public.audit_logs', async () => {
  await setClaims('service_role', '');
  const { rows } = await db.query(`
    SELECT action FROM public.audit_logs
    WHERE action IN ('STAGING_TEST_ACCOUNT_PROVISIONED','STAGING_BATCH_RESET_EXECUTED','STAGING_BATCH_AUTH_CLEANUP_PARTIAL','STAGING_BATCH_AUTH_CLEANUP_COMPLETED')
  `);
  const set = new Set(rows.map(r => r.action));
  assert.equal(set.size, 4);
});

// 16. Session setting app.trimly_env='production' can DENY even on staging DB
await check('16. Mutable session setting can deny (defense-in-depth), never enable', async () => {
  await db.query(`SELECT set_config('app.trimly_env', 'production', false)`);
  await setClaims('service_role', '');
  await expectThrows(
    () => db.query(`SELECT public.get_staging_testing_center_summary('BATCH-B')`),
    /session marked production/i,
    'session prod deny'
  );
  await db.query(`SELECT set_config('app.trimly_env', '', false)`);
});

// 17. Persistent multi-request lease blocks concurrent seed & stale workers, allows expired recovery
await check('17. Persistent lease blocks concurrent worker & stale heartbeat/finalize, recovers expired lease', async () => {
  await setClaims('service_role', '');
  const op1 = '44444444-4444-4444-4444-444444444401';
  const op2 = '44444444-4444-4444-4444-444444444402';
  const op3 = '44444444-4444-4444-4444-444444444403';

  const { rows: a1 } = await db.query(
    `SELECT public.staging_acquire_seed_batch('BATCH-LEASE', '{}'::jsonb, 'worker-1', '${op1}'::uuid, 300) AS r`
  );
  assert.equal(a1[0].r.success, true);

  // Second concurrent worker MUST be blocked while lease is active
  await expectThrows(
    () =>
      db.query(
        `SELECT public.staging_acquire_seed_batch('BATCH-LEASE', '{}'::jsonb, 'worker-2', '${op2}'::uuid, 300)`
      ),
    /Active seed operation.*already owns batch/i,
    'concurrent lease block'
  );

  // Reset MUST be blocked while active seed lease is held
  await expectThrows(
    () => db.query(`SELECT public.reset_staging_seed_batch('BATCH-LEASE', 'RESET BATCH-LEASE')`),
    /active operation.*holds lease/i,
    'reset during lease block'
  );

  // Stale worker heartbeat & finalize rejected
  await expectThrows(
    () =>
      db.query(
        `SELECT public.staging_heartbeat_seed_batch('BATCH-LEASE', '${op2}'::uuid, '{}'::jsonb, 300)`
      ),
    /Stale worker rejected/i,
    'stale heartbeat'
  );
  await expectThrows(
    () =>
      db.query(
        `SELECT public.staging_finalize_seed_batch('BATCH-LEASE', '${op2}'::uuid, 'completed', '{}'::jsonb, NULL)`
      ),
    /Stale worker rejected/i,
    'stale finalize'
  );

  // Expire lease to simulate crashed/interrupted worker -> op3 safely recovers
  await db.query(
    `UPDATE public.staging_seed_batches SET lease_expires_at = now() - interval '10 seconds' WHERE batch_id = 'BATCH-LEASE'`
  );
  const { rows: rec } = await db.query(
    `SELECT public.staging_acquire_seed_batch('BATCH-LEASE', '{}'::jsonb, 'worker-3', '${op3}'::uuid, 300) AS r`
  );
  assert.equal(rec[0].r.recovered_expired_lease, true);

  // Original dead op1 CANNOT finalize after recovery
  await expectThrows(
    () =>
      db.query(
        `SELECT public.staging_finalize_seed_batch('BATCH-LEASE', '${op1}'::uuid, 'completed', '{}'::jsonb, NULL)`
      ),
    /Stale worker rejected/i,
    'dead worker finalize blocked'
  );

  // Recovering owner op3 finalizes cleanly
  const { rows: fin } = await db.query(
    `SELECT public.staging_finalize_seed_batch('BATCH-LEASE', '${op3}'::uuid, 'completed', '{}'::jsonb, NULL) AS r`
  );
  assert.equal(fin[0].r.status, 'completed');
});

// 18. Midnight / closed salon / holiday queue seeding succeeds while real inserts remain blocked!
await check('18. staging_insert_queue_entry works for closed/holiday salons while real bookings stay blocked', async () => {
  await setClaims('service_role', '');
  const opQ = '55555555-5555-5555-5555-555555555501';
  const closedShopId = '55555555-5555-5555-5555-555555555502';
  const closedSvcId = '55555555-5555-5555-5555-555555555503';
  const closedCustId = '55555555-5555-5555-5555-555555555504';
  const closedOwnerId = '55555555-5555-5555-5555-555555555505';
  const closedQueueId = '55555555-5555-5555-5555-555555555506';
  const directQueueId = '55555555-5555-5555-5555-555555555507';

  await db.query(`SELECT public.staging_acquire_seed_batch('BATCH-CLOSED', '{}'::jsonb, 'cli', '${opQ}'::uuid, 300)`);
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${closedOwnerId}', 'closed.owner@staging.trimly.test'),
      ('${closedCustId}', 'closed.cust@staging.trimly.test');
  `);
  await db.query(`SELECT public.staging_provision_test_profile_role('BATCH-CLOSED', '${closedOwnerId}', 'owner', NULL, 'Closed Owner', NULL, 'male')`);
  await db.query(`SELECT public.staging_provision_test_profile_role('BATCH-CLOSED', '${closedCustId}', 'customer', NULL, 'Closed Cust', NULL, 'male')`);
  await db.exec(`
    INSERT INTO public.shops (id, owner_id, name, address, status, opening_time, closing_time, is_queue_paused, emergency_closed)
    VALUES ('${closedShopId}', '${closedOwnerId}', 'Always Closed Salon', 'Night Street', 'approved', '09:00:00', '09:00:00', true, true);
    INSERT INTO public.services (id, shop_id, name, price, avg_minutes)
    VALUES ('${closedSvcId}', '${closedShopId}', 'Midnight Cut', 300, 30);
    INSERT INTO public.staging_seed_records (batch_id, staging_project_ref, entity_type, record_id) VALUES
      ('BATCH-CLOSED', 'xqkpasezsdcjezwojpbc', 'shop', '${closedShopId}'),
      ('BATCH-CLOSED', 'xqkpasezsdcjezwojpbc', 'service', '${closedSvcId}');
  `);

  // Real/direct INSERT into closed salon queue MUST still fail!
  await setClaims('authenticated', closedCustId);
  await expectThrows(
    () =>
      db.query(`
        INSERT INTO public.queue_entries (id, shop_id, customer_id, service_id, queue_number, status)
        VALUES ('${directQueueId}', '${closedShopId}', '${closedCustId}', '${closedSvcId}', 1, 'waiting')
      `),
    /Shop paused|Shop closed|permission denied/i,
    'direct closed queue insert blocked'
  );

  // Staging-only RPC succeeds with exact historical date & completed status!
  await setClaims('service_role', '');
  const entry = {
    id: closedQueueId,
    shop_id: closedShopId,
    customer_id: closedCustId,
    service_id: closedSvcId,
    queue_number: 7,
    queue_date: '2026-12-01',
    status: 'completed',
    checked_in_at: '2026-12-01T18:30:00Z',
    called_at: '2026-12-01T18:35:00Z',
    completed_at: '2026-12-01T19:05:00Z',
    total_price_paise: 30000,
    total_duration_minutes: 30,
    booking_type: 'live_queue',
    customer_notes: '[TRIMLY-TEST][BATCH:BATCH-CLOSED] midnight test'
  };
  await db.query(
    `SELECT public.staging_insert_queue_entry('BATCH-CLOSED', '${opQ}'::uuid, $1::jsonb)`,
    [JSON.stringify(entry)]
  );
  const { rows: qRows } = await db.query(
    `SELECT status::text AS status, queue_date::text AS qdate, queue_number FROM public.queue_entries WHERE id = '${closedQueueId}'`
  );
  assert.equal(qRows[0].status, 'completed');
  assert.equal(qRows[0].qdate, '2026-12-01');
  assert.equal(qRows[0].queue_number, 7);

  // Verify realistic opening hours & closed flags were NOT altered
  const { rows: shopRows } = await db.query(
    `SELECT opening_time::text AS ot, closing_time::text AS ct, emergency_closed FROM public.shops WHERE id = '${closedShopId}'`
  );
  assert.equal(shopRows[0].ot, '09:00:00');
  assert.equal(shopRows[0].emergency_closed, true);

  await db.query(`SELECT public.staging_finalize_seed_batch('BATCH-CLOSED', '${opQ}'::uuid, 'completed', '{}'::jsonb, NULL)`);
});

// 19. Last usable staging Super Admin protection blocks reset!
await check('19. Reset refuses deleting the last active staging Super Admin', async () => {
  await setClaims('service_role', '');
  const opAdmin = '66666666-6666-6666-6666-666666666601';
  const batchSuperId = '66666666-6666-6666-6666-666666666602';
  // Temporarily suspend realAdmin so batchSuperId is the only active super_admin
  await db.query(`UPDATE public.profiles SET account_state='suspended' WHERE id='${UUID.realAdmin}'`);
  await db.query(`SELECT public.staging_acquire_seed_batch('BATCH-ONLY-SA', '{}'::jsonb, 'cli', '${opAdmin}'::uuid, 300)`);
  await db.query(`INSERT INTO auth.users (id, email) VALUES ('${batchSuperId}', 'only.sa@staging.trimly.test')`);
  await db.query(`SELECT public.staging_provision_test_profile_role('BATCH-ONLY-SA', '${batchSuperId}', 'admin', 'super_admin', 'Only SA', NULL, 'female')`);
  await db.query(`SELECT public.staging_finalize_seed_batch('BATCH-ONLY-SA', '${opAdmin}'::uuid, 'completed', '{}'::jsonb, NULL)`);

  const { rows: prev } = await db.query(`SELECT public.preview_staging_seed_batch_reset('BATCH-ONLY-SA') AS p`);
  assert.equal(prev[0].p.would_remove_last_super_admin, true);

  await expectThrows(
    () => db.query(`SELECT public.reset_staging_seed_batch('BATCH-ONLY-SA', 'RESET BATCH-ONLY-SA', false)`),
    /last active staging Super Admin/i,
    'last super admin block'
  );

  // Restore realAdmin
  await db.query(`UPDATE public.profiles SET account_state='active' WHERE id='${UUID.realAdmin}'`);
});

console.log(`\nEMBEDDED POSTGRES INTEGRATION TESTS PASSED: ${passed} / ${passed}`);
await db.close();
