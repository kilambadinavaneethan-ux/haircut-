import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSyntheticStagingDataset,
  CANONICAL_ADMIN_SCOPES,
  CITIES,
  classifyAuthDeleteOutcome,
  DEFAULT_BATCH_ID,
  deterministicUuid,
  KNOWN_PRODUCTION_REF,
  KNOWN_STAGING_REF,
  STAGING_EMAIL_DOMAIN,
  validateStagingTarget,
  verifyDatasetInvariants,
  verifyExistingStagingAccountOwnership
} from '../../../scripts/lib/staging-seed-core.mjs';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.fakesig`;
}

test('staging seed blocks APP_ENV=production immediately', () => {
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'production',
        supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
        requireRemoteWrite: true,
        requireServiceKey: true,
        serviceRoleKey: 'sb_secret_staging_mock_key_0001'
      }),
    /PRODUCTION/i
  );
});

test('staging seed blocks production Supabase URL even when APP_ENV=staging', () => {
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: `https://${KNOWN_PRODUCTION_REF}.supabase.co`,
        requireRemoteWrite: true,
        requireServiceKey: true,
        serviceRoleKey: 'sb_secret_staging_mock_key_0001'
      }),
    /PRODUCTION/i
  );
});

test('staging seed blocks remote write when Supabase CLI is linked to production', () => {
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
        linkedCliRef: KNOWN_PRODUCTION_REF,
        requireRemoteWrite: true,
        requireServiceKey: true,
        serviceRoleKey: 'sb_secret_staging_mock_key_0001'
      }),
    /linked to PRODUCTION/i
  );
});

test('staging seed blocks mistyped or wrong staging project reference', () => {
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: 'https://xqkpasezsdcjezwoplhfdcr.supabase.co',
        requireRemoteWrite: true
      }),
    /not authorized/i
  );
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: 'https://hoalmucoxcnvoplhfdcr.supabase.co',
        requireRemoteWrite: false
      }),
    /Unexpected Supabase hostname/i
  );
});

test('staging seed validates server-side credential strictly', () => {
  // Rejects publishable client key
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
        linkedCliRef: KNOWN_STAGING_REF,
        requireRemoteWrite: true,
        requireServiceKey: true,
        serviceRoleKey: 'sb_publishable_client_key_not_allowed'
      }),
    /publishable/i
  );

  // Rejects JWT belonging to production
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
        linkedCliRef: KNOWN_STAGING_REF,
        requireRemoteWrite: true,
        requireServiceKey: true,
        serviceRoleKey: makeFakeJwt({ role: 'service_role', ref: KNOWN_PRODUCTION_REF })
      }),
    /PRODUCTION/i
  );

  // Rejects anon JWT role
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
        linkedCliRef: KNOWN_STAGING_REF,
        requireRemoteWrite: true,
        requireServiceKey: true,
        serviceRoleKey: makeFakeJwt({ role: 'anon', ref: KNOWN_STAGING_REF })
      }),
    /service_role/i
  );

  // Accepts matching staging service_role JWT
  const okJwt = validateStagingTarget({
    appEnv: 'staging',
    supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
    linkedCliRef: KNOWN_STAGING_REF,
    requireRemoteWrite: true,
    requireServiceKey: true,
    serviceRoleKey: makeFakeJwt({ role: 'service_role', ref: KNOWN_STAGING_REF })
  });
  assert.equal(okJwt.hostname, `${KNOWN_STAGING_REF}.supabase.co`);
  assert.equal(okJwt.batchId, DEFAULT_BATCH_ID);

  // Accepts staging sb_secret_* key format
  const okSecret = validateStagingTarget({
    appEnv: 'staging',
    supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
    linkedCliRef: KNOWN_STAGING_REF,
    requireRemoteWrite: true,
    requireServiceKey: true,
    serviceRoleKey: 'sb_secret_staging_mock_key_0001'
  });
  assert.equal(okSecret.isExactStagingHost, true);
});

test('staging seed dataset meets all exact counts, city spread, and DB invariants', () => {
  const ds = buildSyntheticStagingDataset(DEFAULT_BATCH_ID);
  const check = verifyDatasetInvariants(ds);
  assert.equal(check.ok, true, `Invariant errors: ${check.issues.join('; ')}`);

  assert.equal(ds.counts.salons, 20);
  assert.equal(ds.counts.customers, 50);
  assert.equal(ds.counts.owners, 20);
  assert.equal(ds.counts.staff, 60);
  assert.equal(ds.counts.admins, 6);
  assert.equal(ds.counts.totalAuthAccounts, 136);
  assert.equal(ds.counts.services, 100);
  assert.equal(ds.counts.appointments, 120);
  assert.equal(ds.counts.queueEntries, 150);
  assert.equal(ds.counts.reviews, 60);
  assert.equal(ds.counts.walletCredits, 50);
  assert.equal(ds.counts.holidays, 20);
  assert.equal(ds.counts.attendanceRecords, 60);

  // Every Tamil Nadu city represented
  const cities = new Set(ds.salons.map(s => s.city));
  assert.equal(cities.size, CITIES.length);

  // Exact 6 admin roles, zero duplicates, never defaulting unknown roles to super_admin
  assert.deepEqual(ds.admins.map(a => a.admin_scope).sort(), [...CANONICAL_ADMIN_SCOPES].sort());

  // Every email isolated to @staging.trimly.test
  assert.ok(ds.allUsers.every(u => u.email.endsWith(`@${STAGING_EMAIL_DOMAIN}`)));

  // staff.former has ended employment history and inactive barber
  const former = ds.staff.find(s => s.alias === 'staff.former');
  assert.ok(former);
  assert.equal(
    ds.shopStaff.some(ss => ss.user_id === former.id),
    false
  );
  const formerEmp = ds.employmentHistory.find(e => e.user_id === former.id);
  assert.equal(formerEmp?.status, 'ended');
  assert.ok(formerEmp?.left_at);
});

test('deterministic IDs prevent duplicates across repeated and resumed runs', () => {
  const ds1 = buildSyntheticStagingDataset(DEFAULT_BATCH_ID);
  const ds2 = buildSyntheticStagingDataset(DEFAULT_BATCH_ID);

  // Simulate partial interrupted run (first 30 users & 10 salons) and verify full resume yields identical IDs
  const partialUserIds = new Set(ds1.allUsers.slice(0, 30).map(u => u.id));
  const resumedUserIds = ds2.allUsers.map(u => u.id);
  assert.equal(new Set(resumedUserIds).size, ds1.allUsers.length);
  for (const id of partialUserIds) {
    assert.ok(resumedUserIds.includes(id));
  }

  assert.deepEqual(
    ds1.salons.map(s => s.id),
    ds2.salons.map(s => s.id)
  );
  assert.deepEqual(
    ds1.reviews.map(r => r.queue_id),
    ds2.reviews.map(r => r.queue_id)
  );
  assert.notEqual(
    deterministicUuid('TRIMLY-STAGE-BATCH-001', 'shop', 'salon-01'),
    deterministicUuid('TRIMLY-STAGE-BATCH-002', 'shop', 'salon-01')
  );
});

test('staging seed rejects invalid batch IDs', () => {
  assert.throws(
    () =>
      validateStagingTarget({
        appEnv: 'staging',
        supabaseUrl: `https://${KNOWN_STAGING_REF}.supabase.co`,
        batchId: 'bad batch; DROP TABLE shops;'
      }),
    /Invalid batch ID/i
  );
});

test('existing account ownership verification blocks password overwrites without full proof', () => {
  const ds = buildSyntheticStagingDataset(DEFAULT_BATCH_ID);
  const expected = ds.customers[0];
  const validManifest = new Set([expected.id]);

  // Valid ownership passes
  assert.equal(
    verifyExistingStagingAccountOwnership({
      existingUser: {
        id: expected.id,
        email: expected.email,
        user_metadata: { trimly_synthetic: true, trimly_batch_id: DEFAULT_BATCH_ID }
      },
      expectedUser: expected,
      manifestUserIds: validManifest,
      batchId: DEFAULT_BATCH_ID
    }).ok,
    true
  );

  // Wrong UUID rejected (never overwrite by email alone!)
  const wrongUuid = verifyExistingStagingAccountOwnership({
    existingUser: {
      id: '99999999-9999-9999-9999-999999999999',
      email: expected.email,
      user_metadata: { trimly_synthetic: true, trimly_batch_id: DEFAULT_BATCH_ID }
    },
    expectedUser: expected,
    manifestUserIds: new Set(['99999999-9999-9999-9999-999999999999']),
    batchId: DEFAULT_BATCH_ID
  });
  assert.equal(wrongUuid.ok, false);
  assert.match(wrongUuid.reason, /UUID mismatch/i);

  // Missing manifest entry rejected
  const noManifest = verifyExistingStagingAccountOwnership({
    existingUser: {
      id: expected.id,
      email: expected.email,
      user_metadata: { trimly_synthetic: true, trimly_batch_id: DEFAULT_BATCH_ID }
    },
    expectedUser: expected,
    manifestUserIds: new Set(),
    batchId: DEFAULT_BATCH_ID
  });
  assert.equal(noManifest.ok, false);
  assert.match(noManifest.reason, /manifest/i);

  // Wrong batch metadata rejected
  const wrongBatch = verifyExistingStagingAccountOwnership({
    existingUser: {
      id: expected.id,
      email: expected.email,
      user_metadata: { trimly_synthetic: true, trimly_batch_id: 'OTHER-BATCH' }
    },
    expectedUser: expected,
    manifestUserIds: validManifest,
    batchId: DEFAULT_BATCH_ID
  });
  assert.equal(wrongBatch.ok, false);
  assert.match(wrongBatch.reason, /metadata/i);

  // Non-staging domain rejected
  const nonStaging = verifyExistingStagingAccountOwnership({
    existingUser: {
      id: expected.id,
      email: 'real.user@gmail.com',
      user_metadata: { trimly_synthetic: true, trimly_batch_id: DEFAULT_BATCH_ID }
    },
    expectedUser: expected,
    manifestUserIds: validManifest,
    batchId: DEFAULT_BATCH_ID
  });
  assert.equal(nonStaging.ok, false);
  assert.match(nonStaging.reason, /non-staging/i);
});

test('auth cleanup classifies errors strictly and treats only confirmed 404 as deleted', () => {
  // Network failure -> NOT deleted
  const netErr = classifyAuthDeleteOutcome(new Error('fetch failed: ECONNRESET'));
  assert.equal(netErr.kind, 'network_error');
  assert.equal(netErr.countsAsDeleted, false);

  // Permission errors -> NOT deleted
  const perm403 = classifyAuthDeleteOutcome({ status: 403, message: 'Forbidden' });
  assert.equal(perm403.kind, 'permission_error');
  assert.equal(perm403.countsAsDeleted, false);
  const perm401 = classifyAuthDeleteOutcome({ status: 401, message: 'Invalid API key' });
  assert.equal(perm401.kind, 'permission_error');
  assert.equal(perm401.countsAsDeleted, false);

  // Timeout -> NOT deleted
  const timeout = classifyAuthDeleteOutcome({ status: 504, message: 'Request timed out' });
  assert.equal(timeout.kind, 'timeout');
  assert.equal(timeout.countsAsDeleted, false);

  // Rate limit -> NOT deleted
  const rl = classifyAuthDeleteOutcome({ status: 429, message: 'Too many requests' });
  assert.equal(rl.kind, 'rate_limited');
  assert.equal(rl.countsAsDeleted, false);

  // Server error -> NOT deleted
  const srv = classifyAuthDeleteOutcome({ status: 500, message: 'Internal server error' });
  assert.equal(srv.kind, 'server_error');
  assert.equal(srv.countsAsDeleted, false);

  // Unknown error -> NOT deleted
  const unk = classifyAuthDeleteOutcome({ message: 'weird unexpected glitch' });
  assert.equal(unk.kind, 'unknown_error');
  assert.equal(unk.countsAsDeleted, false);

  // Definitive 404 / user_not_found -> confirmed missing (counts as deleted)
  const missing404 = classifyAuthDeleteOutcome({
    status: 404,
    code: 'user_not_found',
    message: 'User not found'
  });
  assert.equal(missing404.kind, 'not_found');
  assert.equal(missing404.countsAsDeleted, true);
});
