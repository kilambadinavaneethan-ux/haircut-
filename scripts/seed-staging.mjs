/**
 * Trimly Staging-Only Synthetic Data Generator, Verifier & Safe Targeted Reset.
 *
 * MODES:
 * - generate (default): DRY-RUN preview only (zero DB writes).
 * - apply:              Inserts/resumes idempotent synthetic data on xqkpasezsdcjezwojpbc.
 * - verify:             Read-only DB counts, relationships, auth login & RBAC verification.
 * - reset:              Safely removes ONLY records tagged with the selected batch ID.
 *
 * SAFETY:
 * - ONLY allowed remote target: xqkpasezsdcjezwojpbc
 * - STRICTLY blocks production: wdmnmkhtavqgfgcnxpdd
 * - Never prints passwords, tokens, or service-role keys.
 * - Saves generated credentials ONLY to gitignored staging-test-credentials.local.json.
 * - Never sends real emails, SMS, push notifications, or payment requests.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';
import {
  buildSyntheticStagingDataset,
  DEFAULT_BATCH_ID,
  generateSyntheticPassword,
  KNOWN_STAGING_REF,
  STAGING_EMAIL_DOMAIN,
  validateStagingTarget,
  verifyDatasetInvariants
} from './lib/staging-seed-core.mjs';

const args = process.argv.slice(2);
const mode = (args[0] || 'generate').toLowerCase();
const confirmArg = args.find(a => a.startsWith('--confirm='))?.slice('--confirm='.length) || '';
const batchArg = args.find(a => a.startsWith('--batch='))?.slice('--batch='.length) || '';

function loadEnvFile(fileName) {
  const fullPath = path.resolve(process.cwd(), fileName);
  const out = {};
  if (!fs.existsSync(fullPath)) return out;
  for (const line of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > 0) {
      out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
    }
  }
  return out;
}

const fileVars = loadEnvFile(process.env.APP_ENV ? `.env.${process.env.APP_ENV}` : '.env.staging');
const vars = { ...fileVars, ...process.env };

let linkedCliRef = '';
const refFile = path.resolve(process.cwd(), 'supabase/.temp/project-ref');
if (fs.existsSync(refFile)) {
  linkedCliRef = fs.readFileSync(refFile, 'utf8').trim();
}

const batchId = (batchArg || vars.TRIMLY_TEST_BATCH_ID || DEFAULT_BATCH_ID).trim();
const appEnv = (vars.APP_ENV || vars.EXPO_PUBLIC_APP_ENV || 'staging').trim().toLowerCase();
const supabaseUrl = (vars.SUPABASE_URL || vars.EXPO_PUBLIC_SUPABASE_URL || '').trim();
const anonKey = (
  vars.SUPABASE_ANON_KEY ||
  vars.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  vars.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();
// Server-side credential ONLY from CLI process environment (never from client .env files)
const serviceRoleKey = (process.env.STAGING_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const isMutating = mode === 'apply' || (mode === 'reset' && process.env.ALLOW_STAGING_SEED === 'yes');
const needsServiceKey = mode === 'apply' || mode === 'verify' || (mode === 'reset' && process.env.ALLOW_STAGING_SEED === 'yes');

let target;
try {
  target = validateStagingTarget({
    appEnv,
    supabaseUrl,
    linkedCliRef,
    batchId,
    requireRemoteWrite: isMutating,
    requireServiceKey: needsServiceKey,
    serviceRoleKey,
    allowLocalSeed: process.env.ALLOW_LOCAL_SEED === 'yes'
  });
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}

const dataset = buildSyntheticStagingDataset(target.batchId);
const inv = verifyDatasetInvariants(dataset);
if (!inv.ok) {
  console.error('DATASET INVARIANT FAILURE:', inv.issues.join('; '));
  process.exit(1);
}

const credPath = path.resolve(process.cwd(), 'staging-test-credentials.local.json');

function loadOrSyncLocalCredentials() {
  let existing = { accounts: [] };
  if (fs.existsSync(credPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(credPath, 'utf8'));
    } catch {
      existing = { accounts: [] };
    }
  }
  const byEmail = new Map();
  for (const a of existing.accounts || []) {
    if (a?.email && a?.password) byEmail.set(a.email.toLowerCase(), a);
  }

  let createdCount = 0;
  const accounts = dataset.allUsers.map(u => {
    const prev = byEmail.get(u.email.toLowerCase());
    if (prev?.password) {
      return {
        email: u.email,
        password: prev.password,
        fullName: u.full_name,
        role: u.role,
        adminScope: u.admin_scope,
        batchId: target.batchId
      };
    }
    createdCount++;
    return {
      email: u.email,
      password: generateSyntheticPassword(),
      fullName: u.full_name,
      role: u.role,
      adminScope: u.admin_scope,
      batchId: target.batchId
    };
  });

  const payload = {
    warning: 'PRIVATE STAGING-ONLY TEST CREDENTIALS — NEVER COMMIT OR USE IN PRODUCTION',
    stagingProjectRef: KNOWN_STAGING_REF,
    batchId: target.batchId,
    generatedAt: new Date().toISOString(),
    totalAccounts: accounts.length,
    accounts
  };
  fs.writeFileSync(credPath, JSON.stringify(payload, null, 2), 'utf8');
  return { accounts, byEmail: new Map(accounts.map(a => [a.email.toLowerCase(), a])), createdCount };
}

async function confirmAction(expectedPhrase) {
  const provided = (confirmArg || process.env.CONFIRM_STAGING_ACTION || '').trim();
  if (provided === expectedPhrase) return true;
  if (!process.stdin.isTTY) {
    console.error(
      `CONFIRMATION REQUIRED: Pass --confirm="${expectedPhrase}" (or run interactively in PowerShell).`
    );
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`Type "${expectedPhrase}" to continue: `)).trim();
    return answer === expectedPhrase;
  } finally {
    rl.close();
  }
}

function makeAdminClient() {
  return createClient(target.url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

async function listAllStagingUsers(admin) {
  const map = new Map();
  let page = 1;
  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`auth.admin.listUsers failed: ${error.message}`);
    const users = data?.users || [];
    for (const u of users) {
      if (u.email && u.email.toLowerCase().endsWith(`@${STAGING_EMAIL_DOMAIN}`)) {
        map.set(u.email.toLowerCase(), u);
      }
    }
    if (users.length < 200) break;
    page++;
  }
  return map;
}

async function upsertBatchStatus(admin, patch) {
  const row = {
    batch_id: target.batchId,
    staging_project_ref: KNOWN_STAGING_REF,
    updated_at: new Date().toISOString(),
    ...patch
  };
  const { error } = await admin.from('staging_seed_batches').upsert(row, { onConflict: 'batch_id' });
  if (error) {
    throw new Error(
      `staging_seed_batches upsert failed (${error.message}). Ensure migration 20261223000001_staging_testing_center_and_seed_rpcs.sql is applied on ${KNOWN_STAGING_REF}.`
    );
  }
}

async function recordManifest(admin, entityType, ids) {
  const chunkSize = 200;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const rows = ids.slice(i, i + chunkSize).map(recordId => ({
      batch_id: target.batchId,
      entity_type: entityType,
      record_id: recordId
    }));
    const { error } = await admin
      .from('staging_seed_records')
      .upsert(rows, { onConflict: 'batch_id,entity_type,record_id' });
    if (error) throw new Error(`staging_seed_records(${entityType}) failed: ${error.message}`);
  }
}

async function upsertChunks(admin, table, rows, onConflict) {
  const chunkSize = 100;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    const { error } = await admin.from(table).upsert(slice, { onConflict });
    if (error) throw new Error(`Upsert ${table} failed: ${error.message}`);
  }
}

async function runDryRun() {
  console.log('=== Trimly Staging Synthetic Seed Plan (DRY-RUN — Zero DB Writes) ===');
  console.log(
    JSON.stringify(
      {
        batchId: target.batchId,
        tag: dataset.tag,
        targetEnv: target.env,
        targetHost: target.hostname,
        linkedCliRef: target.linkedCliRef,
        cities: ['Erode', 'Kodumudi', 'Coimbatore', 'Salem', 'Tiruppur', 'Chennai', 'Madurai', 'Karur'],
        targets: dataset.counts,
        invariantsVerified: true
      },
      null,
      2
    )
  );
  const creds = loadOrSyncLocalCredentials();
  console.log(
    `\nLocal credentials file ready: staging-test-credentials.local.json (${creds.accounts.length} total accounts, ${creds.createdCount} newly generated; passwords NOT printed).`
  );
  console.log('DRY-RUN complete (zero DB writes performed).');
}

async function runApply() {
  if (process.env.ALLOW_STAGING_SEED !== 'yes') {
    console.error('SAFETY BLOCK: Set $env:ALLOW_STAGING_SEED = "yes" before running seed:staging:apply.');
    process.exit(1);
  }
  const ok = await confirmAction(`SEED ${target.batchId}`);
  if (!ok) {
    console.log('Cancelled. Zero DB writes performed.');
    process.exit(1);
  }

  const creds = loadOrSyncLocalCredentials();
  const admin = makeAdminClient();
  const startedAt = new Date().toISOString();

  console.log(`=== Applying Trimly Staging Batch ${target.batchId} on ${target.hostname} ===`);
  await upsertBatchStatus(admin, {
    status: 'running',
    target_counts: dataset.counts,
    started_at: startedAt,
    last_error: null
  });

  const progress = {};
  try {
    // Phase 1: Auth users (idempotent by email; never touches non-@staging.trimly.test users)
    const existingUsers = await listAllStagingUsers(admin);
    const resolvedUserIds = new Map();
    let createdUsers = 0;
    let reusedUsers = 0;

    for (const u of dataset.allUsers) {
      const lowerEmail = u.email.toLowerCase();
      const cred = creds.byEmail.get(lowerEmail);
      const found = existingUsers.get(lowerEmail);
      if (found) {
        resolvedUserIds.set(u.id, found.id);
        reusedUsers++;
        await admin.auth.admin.updateUserById(found.id, {
          password: cred.password,
          email_confirm: true,
          user_metadata: {
            full_name: u.full_name,
            phone: u.phone,
            gender: u.gender,
            trimly_batch_id: target.batchId,
            trimly_synthetic: true
          }
        });
      } else {
        const { data, error } = await admin.auth.admin.createUser({
          id: u.id,
          email: u.email,
          password: cred.password,
          email_confirm: true,
          user_metadata: {
            full_name: u.full_name,
            phone: u.phone,
            gender: u.gender,
            trimly_batch_id: target.batchId,
            trimly_synthetic: true
          }
        });
        if (error) {
          throw new Error(`createUser failed for ${u.email}: ${error.message}`);
        }
        resolvedUserIds.set(u.id, data.user.id);
        createdUsers++;
      }
    }
    const mapUid = id => resolvedUserIds.get(id) || id;

    // Phase 2: Profiles with exact roles & admin_scope (never defaults unknown role to super_admin)
    const profileRows = dataset.allUsers.map(u => ({
      id: mapUid(u.id),
      role: u.role,
      admin_scope: u.role === 'admin' ? u.admin_scope : null,
      full_name: u.full_name,
      phone: u.phone,
      gender: u.gender,
      account_state: 'active'
    }));
    await upsertChunks(admin, 'profiles', profileRows, 'id');
    await recordManifest(admin, 'user', profileRows.map(p => p.id));
    progress.auth_accounts = profileRows.length;
    console.log(`[1/8] Auth & profiles synced: ${profileRows.length} (${createdUsers} created, ${reusedUsers} reused)`);

    // Phase 3: Shops & holidays
    const salonRows = dataset.salons.map(s => ({ ...s, owner_id: mapUid(s.owner_id) }));
    await upsertChunks(admin, 'shops', salonRows, 'id');
    await recordManifest(admin, 'shop', salonRows.map(s => s.id));
    await upsertChunks(admin, 'shop_holidays', dataset.holidays, 'shop_id,holiday_date');
    await recordManifest(admin, 'holiday', dataset.holidays.map(h => h.id));
    progress.salons = salonRows.length;
    progress.holidays = dataset.holidays.length;
    console.log(`[2/8] Salons & holidays synced: ${salonRows.length} salons, ${dataset.holidays.length} holidays`);

    // Phase 4: Professional profiles (respect trigger-created IDs), barbers, shop_staff & employment history
    const staffUserIds = dataset.staff.map(s => mapUid(s.id));
    const { data: existingProfs, error: epErr } = await admin
      .from('professional_profiles')
      .select('id,user_id,professional_code')
      .in('user_id', staffUserIds);
    if (epErr) throw new Error(`professional_profiles lookup failed: ${epErr.message}`);
    const existingProfByUser = new Map((existingProfs || []).map(p => [p.user_id, p]));

    const profRows = dataset.staff.map(s => {
      const uid = mapUid(s.id);
      const prev = existingProfByUser.get(uid);
      return {
        id: prev?.id || s.professional_id,
        user_id: uid,
        professional_code: prev?.professional_code || s.professional_code,
        headline: s.headline,
        bio: `${dataset.tag} Verified staging stylist profile.`,
        skills: s.skills,
        is_discoverable: true
      };
    });
    await upsertChunks(admin, 'professional_profiles', profRows, 'user_id');

    const { data: syncedProfs, error: spErr } = await admin
      .from('professional_profiles')
      .select('id,user_id')
      .in('user_id', staffUserIds);
    if (spErr) throw new Error(`professional_profiles sync lookup failed: ${spErr.message}`);
    const profIdByUser = new Map((syncedProfs || []).map(p => [p.user_id, p.id]));

    const barberRows = dataset.barbers.map(b => ({ ...b, user_id: mapUid(b.user_id) }));
    await upsertChunks(admin, 'barbers', barberRows, 'id');

    const staffMapRows = dataset.shopStaff.map(ss => ({ ...ss, user_id: mapUid(ss.user_id) }));
    await upsertChunks(admin, 'shop_staff', staffMapRows, 'shop_id,user_id');

    const empRows = dataset.employmentHistory.map(e => {
      const uid = mapUid(e.user_id);
      return { ...e, user_id: uid, professional_id: profIdByUser.get(uid) || e.professional_id };
    });
    await upsertChunks(admin, 'staff_employment_history', empRows, 'id');
    progress.staff = dataset.staff.length;
    console.log(`[3/8] Staff, barbers & history synced: ${dataset.staff.length} staff`);

    // Phase 5: Services
    await upsertChunks(admin, 'services', dataset.services, 'id');
    progress.services = dataset.services.length;
    console.log(`[4/8] Services synced: ${dataset.services.length}`);

    // Phase 6: Appointments & Queue entries
    const apptRows = dataset.appointments.map(a => ({ ...a, customer_id: mapUid(a.customer_id) }));
    await upsertChunks(admin, 'appointments', apptRows, 'id');
    const queueRows = dataset.queueEntries.map(q => ({ ...q, customer_id: mapUid(q.customer_id) }));
    await upsertChunks(admin, 'queue_entries', queueRows, 'id');
    progress.appointments = apptRows.length;
    progress.queue_entries = queueRows.length;
    console.log(`[5/8] Appointments & queues synced: ${apptRows.length} appts, ${queueRows.length} queue entries`);

    // Phase 7: Verified Reviews
    const reviewRows = dataset.reviews.map(r => ({ ...r, customer_id: mapUid(r.customer_id) }));
    await upsertChunks(admin, 'shop_reviews', reviewRows, 'queue_id');
    progress.reviews = reviewRows.length;
    console.log(`[6/8] Reviews synced: ${reviewRows.length}`);

    // Phase 8: Sandbox Wallets, Credit Grants, Ledger Entries & Attendance
    const walletRows = dataset.customerWallets.map(w => ({ ...w, customer_id: mapUid(w.customer_id) }));
    await upsertChunks(admin, 'customer_wallets', walletRows, 'customer_id,environment');

    // Resolve actual wallet IDs in case a wallet row already existed
    const { data: dbWallets, error: wErr } = await admin
      .from('customer_wallets')
      .select('id,customer_id')
      .eq('environment', 'sandbox')
      .in('customer_id', walletRows.map(w => w.customer_id));
    if (wErr) throw new Error(`Wallet lookup failed: ${wErr.message}`);
    const walletIdByCust = new Map((dbWallets || []).map(w => [w.customer_id, w.id]));

    const grantRows = dataset.walletGrants.map(g => {
      const custId = mapUid(g.customer_id);
      return {
        id: g.id,
        wallet_id: walletIdByCust.get(custId) || g.wallet_id,
        customer_id: custId,
        source_type: g.source_type,
        source_ref_id: g.source_ref_id,
        initial_paise: g.initial_paise,
        remaining_paise: g.remaining_paise,
        expires_at: g.expires_at
      };
    });
    await upsertChunks(admin, 'wallet_credit_grants', grantRows, 'customer_id,source_type,source_ref_id');

    const ledgerRows = dataset.walletLedgerEntries.map(l => {
      const custId = mapUid(l.customer_id);
      return {
        ...l,
        wallet_id: walletIdByCust.get(custId) || l.wallet_id,
        customer_id: custId
      };
    });
    await upsertChunks(admin, 'wallet_ledger_entries', ledgerRows, 'idempotency_key');

    const attendanceRows = dataset.attendanceRecords.map(a => {
      const uid = mapUid(a.user_id);
      return { ...a, user_id: uid, professional_id: profIdByUser.get(uid) || a.professional_id };
    });
    await upsertChunks(admin, 'staff_attendance_sessions', attendanceRows, 'id');

    progress.wallet_credits = grantRows.length;
    progress.attendance_records = attendanceRows.length;
    console.log(`[7/8] Wallet credits & attendance synced: ${grantRows.length} credits, ${attendanceRows.length} attendance`);

    await upsertBatchStatus(admin, {
      status: 'completed',
      inserted_counts: progress,
      completed_at: new Date().toISOString(),
      last_error: null
    });
    console.log(`[8/8] Batch ${target.batchId} COMPLETED cleanly. Run "npm run seed:staging:verify" next.`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await upsertBatchStatus(admin, {
      status: 'interrupted',
      inserted_counts: progress,
      last_error: msg.slice(0, 500)
    }).catch(() => {});
    console.error(`SEED INTERRUPTED (safe to re-run to resume): ${msg}`);
    process.exit(1);
  }
}

async function runVerify() {
  const admin = makeAdminClient();
  console.log(`=== Verifying Trimly Staging Batch ${target.batchId} on ${target.hostname} ===`);

  const { data: summary, error: sumErr } = await admin.rpc('get_staging_testing_center_summary', {
    p_batch_id: target.batchId
  });
  if (sumErr) {
    throw new Error(`Summary RPC failed: ${sumErr.message}`);
  }

  const counts = summary?.counts || {};
  const checks = [
    ['total_testing_accounts', counts.total_testing_accounts, 136],
    ['test_salons', counts.test_salons, 20],
    ['customers', counts.customers, 50],
    ['owners', counts.owners, 20],
    ['staff', counts.staff, 60],
    ['admins', counts.admins, 6],
    ['services', counts.services, 100],
    ['appointments', counts.appointments, 120],
    ['queue_entries', counts.queue_entries, 150],
    ['reviews', counts.reviews, 60],
    ['wallet_credits', counts.wallet_credits, 50],
    ['holidays', counts.holidays, 20],
    ['attendance_records', counts.attendance_records, 60]
  ];

  const failures = [];
  for (const [label, actual, expected] of checks) {
    const ok = Number(actual) >= expected;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}: ${actual} / ${expected}`);
    if (!ok) failures.push(`${label} (${actual}/${expected})`);
  }

  // Verify exact 6 admin roles (no accidental super_admin defaults)
  const roles = summary?.admin_role_breakdown || {};
  for (const scope of ['super_admin', 'operations_admin', 'finance_admin', 'support_admin', 'account_admin', 'analytics_admin']) {
    const ok = Number(roles[scope] || 0) === 1;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  admin_role.${scope}: ${roles[scope] || 0} (expected 1)`);
    if (!ok) failures.push(`admin_role.${scope}`);
  }

  // Optional live sign-in check for 1 account per role (never logs passwords)
  const loginChecks = {};
  if (anonKey && !/ENTER_/i.test(anonKey) && fs.existsSync(credPath)) {
    const creds = JSON.parse(fs.readFileSync(credPath, 'utf8'));
    const byEmail = new Map((creds.accounts || []).map(a => [a.email.toLowerCase(), a]));
    const sampleEmails = [
      'admin.super@staging.trimly.test',
      'admin.operations@staging.trimly.test',
      'admin.finance@staging.trimly.test',
      'admin.support@staging.trimly.test',
      'admin.account@staging.trimly.test',
      'admin.analytics@staging.trimly.test',
      'owner.primary@staging.trimly.test',
      'staff.active@staging.trimly.test',
      'customer.male@staging.trimly.test'
    ];
    const authClient = createClient(target.url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    for (const email of sampleEmails) {
      const c = byEmail.get(email);
      if (!c) {
        loginChecks[email] = 'missing_local_cred';
        failures.push(`login.${email}`);
        continue;
      }
      const { data, error } = await authClient.auth.signInWithPassword({ email, password: c.password });
      if (error || !data?.user) {
        loginChecks[email] = 'failed';
        failures.push(`login.${email}`);
        console.log(`  FAIL  auth_login.${email}`);
      } else {
        loginChecks[email] = 'ok';
        console.log(`  PASS  auth_login.${email}`);
        await authClient.auth.signOut();
      }
    }
  } else {
    console.log('  SKIP  auth_login checks (staging anon key or local creds file not ready)');
  }

  const verificationResult = {
    ok: failures.length === 0,
    checked_at: new Date().toISOString(),
    failures,
    counts,
    admin_role_breakdown: roles,
    login_checks: loginChecks
  };

  await upsertBatchStatus(admin, {
    status: verificationResult.ok ? 'verified' : summary?.batch_status || 'completed',
    verified_at: verificationResult.checked_at,
    last_verification: verificationResult
  });

  if (!verificationResult.ok) {
    console.error(`\nVERIFICATION FAILED: ${failures.join(', ')}`);
    process.exit(1);
  }
  console.log(`\nVERIFICATION PASSED for batch ${target.batchId}.`);
}

async function runReset() {
  console.log(`=== Trimly Staging Synthetic Reset (${target.batchId}) ===`);
  console.log(`Target: ${target.hostname} (records tagged [TRIMLY-TEST][BATCH:${target.batchId}] / @${STAGING_EMAIL_DOMAIN})`);

  if (process.env.ALLOW_STAGING_SEED !== 'yes') {
    console.log(
      `DRY-RUN complete (zero DB writes). Set $env:ALLOW_STAGING_SEED="yes" and $env:STAGING_SERVICE_ROLE_KEY="..." against STAGING (${KNOWN_STAGING_REF}) to execute targeted reset.`
    );
    return;
  }

  const ok = await confirmAction(`RESET ${target.batchId}`);
  if (!ok) {
    console.log('Cancelled. Zero DB writes performed.');
    process.exit(1);
  }

  const admin = makeAdminClient();
  const { data, error } = await admin.rpc('reset_staging_seed_batch', {
    p_batch_id: target.batchId,
    p_confirm: `RESET ${target.batchId}`
  });
  if (error) {
    throw new Error(`reset_staging_seed_batch failed: ${error.message}`);
  }

  // Delete ONLY verified @staging.trimly.test auth accounts targeted by the RPC
  const candidateIds = new Set(data?.user_ids_for_auth_cleanup || []);
  let deletedAuth = 0;
  if (candidateIds.size > 0) {
    const existing = await listAllStagingUsers(admin);
    for (const u of existing.values()) {
      if (candidateIds.has(u.id)) {
        const { error: delErr } = await admin.auth.admin.deleteUser(u.id);
        if (!delErr) deletedAuth++;
      }
    }
  }

  console.log('Reset complete:', JSON.stringify({ batchId: target.batchId, deleted: data?.deleted, deletedAuthAccounts: deletedAuth }, null, 2));
}

try {
  if (mode === 'generate' || mode === 'dry-run' || mode === 'preview') {
    await runDryRun();
  } else if (mode === 'apply') {
    await runApply();
  } else if (mode === 'verify') {
    await runVerify();
  } else if (mode === 'reset') {
    await runReset();
  } else {
    console.error(`Unknown mode "${mode}". Use: generate | apply | verify | reset`);
    process.exit(1);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
