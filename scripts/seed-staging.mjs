/**
 * Trimmly Staging-Only Synthetic Data Generator, Verifier & Safe Manifest Reset.
 *
 * MODES:
 * - generate (default): DRY-RUN preview only (zero DB writes).
 * - apply:              Inserts/resumes idempotent manifest-tracked data on xqkpasezsdcjezwojpbc.
 * - verify:             Read-only DB counts, relationships, auth login & RBAC verification.
 * - reset:              Preview + transactional manifest-only cleanup + resumable Auth deletion.
 *
 * SAFETY:
 * - ONLY allowed remote target: xqkpasezsdcjezwojpbc
 * - STRICTLY blocks production: wdmnmkhtavqgfgcnxpdd
 * - Fail-closed server-side verification via public.trimly_environment_config.
 * - Never prints passwords, tokens, or service-role keys.
 * - Saves generated credentials ONLY to gitignored staging-test-credentials.local.json.
 * - Never sends real emails, SMS, push notifications, or payment requests.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';
import {
  buildSyntheticStagingDataset,
  classifyAuthDeleteOutcome,
  DEFAULT_BATCH_ID,
  generateSyntheticPassword,
  KNOWN_STAGING_REF,
  STAGING_EMAIL_DOMAIN,
  validateStagingTarget,
  verifyDatasetInvariants,
  verifyExistingStagingAccountOwnership
} from './lib/staging-seed-core.mjs';

const args = process.argv.slice(2);
const mode = (args[0] || 'generate').toLowerCase();
const confirmArg = args.find(a => a.startsWith('--confirm='))?.slice('--confirm='.length) || '';
const batchArg = args.find(a => a.startsWith('--batch='))?.slice('--batch='.length) || '';
const allowRemoveLastSuperAdmin = args.includes('--allow-remove-last-super-admin');

function loadEnvFile(fileName) {
  const fullPath = path.resolve(process.cwd(), fileName);
  const out = {};
  if (!fs.existsSync(fullPath)) return out;
  for (const line of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > 0) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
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
const serviceRoleKey = (
  process.env.STAGING_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ''
).trim();

const isMutating = mode === 'apply' || (mode === 'reset' && process.env.ALLOW_STAGING_SEED === 'yes');
const needsServiceKey =
  mode === 'apply' ||
  mode === 'verify' ||
  (mode === 'reset' && process.env.ALLOW_STAGING_SEED === 'yes');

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
  while (page <= 30) {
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

async function recordManifest(admin, entityType, ids) {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  const chunkSize = 200;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const rows = uniqueIds.slice(i, i + chunkSize).map(recordId => ({
      batch_id: target.batchId,
      staging_project_ref: KNOWN_STAGING_REF,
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
  console.log('=== Trimmly Staging Synthetic Seed Plan (DRY-RUN — Zero DB Writes) ===');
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
        manifestTrackedEntities: 15,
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
  const operationId = crypto.randomUUID();

  console.log(`=== Applying Trimmly Staging Batch ${target.batchId} on ${target.hostname} (op=${operationId.slice(0, 8)}) ===`);

  // Fail-closed server-side environment & persistent lease acquisition
  const { data: acqData, error: acqErr } = await admin.rpc('staging_acquire_seed_batch', {
    p_batch_id: target.batchId,
    p_target_counts: dataset.counts,
    p_actor: 'seed-staging-cli',
    p_operation_id: operationId,
    p_lease_seconds: 300
  });
  if (acqErr) {
    throw new Error(`Batch lock / staging check failed: ${acqErr.message}`);
  }
  if (acqData?.recovered_expired_lease) {
    console.log('Recovered an expired previous seed lease safely.');
  }

  const heartbeat = async progressPatch => {
    const { error: hbErr } = await admin.rpc('staging_heartbeat_seed_batch', {
      p_batch_id: target.batchId,
      p_operation_id: operationId,
      p_progress: progressPatch,
      p_lease_seconds: 300
    });
    if (hbErr) {
      throw new Error(`Lease heartbeat lost (stale worker aborted): ${hbErr.message}`);
    }
  };

  const progress = {};
  try {
    // Load authoritative server-managed user manifest for ownership verification
    const { data: existingManifestRows, error: manErr } = await admin
      .from('staging_seed_records')
      .select('record_id')
      .eq('batch_id', target.batchId)
      .eq('staging_project_ref', KNOWN_STAGING_REF)
      .eq('entity_type', 'user');
    if (manErr) throw new Error(`Manifest read failed: ${manErr.message}`);
    const manifestUserIds = new Set((existingManifestRows || []).map(r => r.record_id));

    // Phase 1: Auth users — strictly verify UUID, batch metadata & manifest ownership before touching ANY existing user
    const existingUsers = await listAllStagingUsers(admin);
    const resolvedUserIds = new Map();
    let createdUsers = 0;
    let reusedUsers = 0;

    for (const u of dataset.allUsers) {
      const lowerEmail = u.email.toLowerCase();
      const cred = creds.byEmail.get(lowerEmail);
      const found = existingUsers.get(lowerEmail);
      if (found) {
        const ownership = verifyExistingStagingAccountOwnership({
          existingUser: found,
          expectedUser: u,
          manifestUserIds,
          batchId: target.batchId,
          stagingProjectRef: KNOWN_STAGING_REF
        });
        if (!ownership.ok) {
          throw new Error(`OWNERSHIP CONFLICT: ${ownership.reason}`);
        }
        resolvedUserIds.set(u.id, found.id);
        reusedUsers++;
        const { error: updErr } = await admin.auth.admin.updateUserById(found.id, {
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
        if (updErr) throw new Error(`updateUserById failed for ${u.email}: ${updErr.message}`);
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
        if (error) throw new Error(`createUser failed for ${u.email}: ${error.message}`);
        resolvedUserIds.set(u.id, data.user.id);
        createdUsers++;
      }
    }
    const mapUid = id => resolvedUserIds.get(id) || id;

    // Phase 2: Provision profiles via trusted, audited staging-only RPC (preserves role trigger!)
    for (const u of dataset.allUsers) {
      const { error: roleErr } = await admin.rpc('staging_provision_test_profile_role', {
        p_batch_id: target.batchId,
        p_user_id: mapUid(u.id),
        p_role: u.role,
        p_admin_scope: u.role === 'admin' ? u.admin_scope : null,
        p_full_name: u.full_name,
        p_phone: u.phone,
        p_gender: u.gender
      });
      if (roleErr) throw new Error(`staging_provision_test_profile_role failed for ${u.email}: ${roleErr.message}`);
    }
    progress.auth_accounts = dataset.allUsers.length;
    await heartbeat(progress);
    console.log(`[1/8] Auth & profiles provisioned: ${dataset.allUsers.length} (${createdUsers} created, ${reusedUsers} reused)`);

    // Phase 3: Shops & holidays (manifest tracks exact DB UUIDs)
    const salonRows = dataset.salons.map(s => ({ ...s, owner_id: mapUid(s.owner_id) }));
    await upsertChunks(admin, 'shops', salonRows, 'id');
    await recordManifest(admin, 'shop', salonRows.map(s => s.id));

    await upsertChunks(admin, 'shop_holidays', dataset.holidays, 'shop_id,holiday_date');
    const { data: dbHolidays, error: hErr } = await admin
      .from('shop_holidays')
      .select('id')
      .in('shop_id', salonRows.map(s => s.id))
      .in('holiday_date', dataset.holidays.map(h => h.holiday_date));
    if (hErr) throw new Error(`shop_holidays lookup failed: ${hErr.message}`);
    await recordManifest(admin, 'holiday', (dbHolidays || []).map(h => h.id));
    progress.salons = salonRows.length;
    progress.holidays = dataset.holidays.length;
    console.log(`[2/8] Salons & holidays synced: ${salonRows.length} salons, ${dataset.holidays.length} holidays`);

    // Phase 4: Professional profiles (respect trigger-created IDs), barbers, shop_staff, employment_history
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
    await recordManifest(admin, 'professional_profile', [...profIdByUser.values()]);

    const barberRows = dataset.barbers.map(b => ({ ...b, user_id: mapUid(b.user_id) }));
    await upsertChunks(admin, 'barbers', barberRows, 'id');
    await recordManifest(admin, 'barber', barberRows.map(b => b.id));

    const staffMapRows = dataset.shopStaff.map(ss => ({ ...ss, user_id: mapUid(ss.user_id) }));
    await upsertChunks(admin, 'shop_staff', staffMapRows, 'shop_id,user_id');
    const { data: dbStaffMap, error: smErr } = await admin
      .from('shop_staff')
      .select('id')
      .in('shop_id', salonRows.map(s => s.id))
      .in('user_id', staffUserIds);
    if (smErr) throw new Error(`shop_staff lookup failed: ${smErr.message}`);
    await recordManifest(admin, 'shop_staff', (dbStaffMap || []).map(r => r.id));

    const empRows = dataset.employmentHistory.map(e => {
      const uid = mapUid(e.user_id);
      return { ...e, user_id: uid, professional_id: profIdByUser.get(uid) || e.professional_id };
    });
    await upsertChunks(admin, 'staff_employment_history', empRows, 'id');
    await recordManifest(admin, 'employment_history', empRows.map(e => e.id));
    progress.staff = dataset.staff.length;
    console.log(`[3/8] Staff, barbers & history synced: ${dataset.staff.length} staff`);

    // Phase 5: Services
    await upsertChunks(admin, 'services', dataset.services, 'id');
    await recordManifest(admin, 'service', dataset.services.map(s => s.id));
    progress.services = dataset.services.length;
    console.log(`[4/8] Services synced: ${dataset.services.length}`);

    // Phase 6: Appointments & Time-Independent Queue Entries (staging-only RPC works 24/7!)
    const apptRows = dataset.appointments.map(a => ({ ...a, customer_id: mapUid(a.customer_id) }));
    await upsertChunks(admin, 'appointments', apptRows, 'id');
    await recordManifest(admin, 'appointment', apptRows.map(a => a.id));

    const queueRows = dataset.queueEntries.map(q => ({ ...q, customer_id: mapUid(q.customer_id) }));
    for (const qe of queueRows) {
      const { error: qErr } = await admin.rpc('staging_insert_queue_entry', {
        p_batch_id: target.batchId,
        p_operation_id: operationId,
        p_entry: qe
      });
      if (qErr) throw new Error(`staging_insert_queue_entry failed for ${qe.id}: ${qErr.message}`);
    }
    progress.appointments = apptRows.length;
    progress.queue_entries = queueRows.length;
    await heartbeat(progress);
    console.log(`[5/8] Appointments & queues synced: ${apptRows.length} appts, ${queueRows.length} queue entries`);

    // Phase 7: Verified Reviews (track actual DB `id` column!)
    const reviewRows = dataset.reviews.map(r => ({ ...r, customer_id: mapUid(r.customer_id) }));
    await upsertChunks(admin, 'shop_reviews', reviewRows, 'queue_id');
    const { data: dbReviews, error: revErr } = await admin
      .from('shop_reviews')
      .select('id')
      .in('queue_id', reviewRows.map(r => r.queue_id));
    if (revErr) throw new Error(`shop_reviews lookup failed: ${revErr.message}`);
    await recordManifest(admin, 'shop_review', (dbReviews || []).map(r => r.id));
    progress.reviews = reviewRows.length;
    console.log(`[6/8] Reviews synced: ${reviewRows.length}`);

    // Phase 8: Sandbox Wallets, Credit Grants, Ledger Entries & Attendance
    const walletRows = dataset.customerWallets.map(w => ({ ...w, customer_id: mapUid(w.customer_id) }));
    await upsertChunks(admin, 'customer_wallets', walletRows, 'customer_id,environment');

    const { data: dbWallets, error: wErr } = await admin
      .from('customer_wallets')
      .select('id,customer_id')
      .eq('environment', 'sandbox')
      .in('customer_id', walletRows.map(w => w.customer_id));
    if (wErr) throw new Error(`Wallet lookup failed: ${wErr.message}`);
    const walletIdByCust = new Map((dbWallets || []).map(w => [w.customer_id, w.id]));
    await recordManifest(admin, 'customer_wallet', [...walletIdByCust.values()]);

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
    const { data: dbGrants, error: gErr } = await admin
      .from('wallet_credit_grants')
      .select('id')
      .in('source_ref_id', grantRows.map(g => g.source_ref_id));
    if (gErr) throw new Error(`wallet_credit_grants lookup failed: ${gErr.message}`);
    await recordManifest(admin, 'wallet_credit_grant', (dbGrants || []).map(g => g.id));

    const ledgerRows = dataset.walletLedgerEntries.map(l => {
      const custId = mapUid(l.customer_id);
      return { ...l, wallet_id: walletIdByCust.get(custId) || l.wallet_id, customer_id: custId };
    });
    await upsertChunks(admin, 'wallet_ledger_entries', ledgerRows, 'idempotency_key');
    const { data: dbLedger, error: lErr } = await admin
      .from('wallet_ledger_entries')
      .select('id')
      .in('idempotency_key', ledgerRows.map(l => l.idempotency_key));
    if (lErr) throw new Error(`wallet_ledger_entries lookup failed: ${lErr.message}`);
    await recordManifest(admin, 'wallet_ledger_entry', (dbLedger || []).map(l => l.id));

    const attendanceRows = dataset.attendanceRecords.map(a => {
      const uid = mapUid(a.user_id);
      return { ...a, user_id: uid, professional_id: profIdByUser.get(uid) || a.professional_id };
    });
    await upsertChunks(admin, 'staff_attendance_sessions', attendanceRows, 'id');
    await recordManifest(admin, 'attendance_session', attendanceRows.map(a => a.id));

    progress.wallet_credits = grantRows.length;
    progress.attendance_records = attendanceRows.length;
    console.log(`[7/8] Wallet credits & attendance synced: ${grantRows.length} credits, ${attendanceRows.length} attendance`);

    const { error: doneErr } = await admin.rpc('staging_finalize_seed_batch', {
      p_batch_id: target.batchId,
      p_operation_id: operationId,
      p_status: 'completed',
      p_progress: progress,
      p_error: null
    });
    if (doneErr) throw new Error(`Batch finalize failed: ${doneErr.message}`);
    console.log(`[8/8] Batch ${target.batchId} COMPLETED cleanly with full manifest. Run "npm run seed:staging:verify" next.`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await admin
      .rpc('staging_finalize_seed_batch', {
        p_batch_id: target.batchId,
        p_operation_id: operationId,
        p_status: 'interrupted',
        p_progress: progress,
        p_error: msg.slice(0, 500)
      })
      .catch(() => {});
    console.error(`SEED INTERRUPTED (safe to re-run to resume): ${msg}`);
    process.exit(1);
  }
}

async function runVerify() {
  const admin = makeAdminClient();
  console.log(`=== Verifying Trimmly Staging Batch ${target.batchId} on ${target.hostname} ===`);

  const { data: summary, error: sumErr } = await admin.rpc('get_staging_testing_center_summary', {
    p_batch_id: target.batchId
  });
  if (sumErr) throw new Error(`Summary RPC failed: ${sumErr.message}`);

  if (!summary?.exists) {
    console.error(`Batch ${target.batchId} does not exist in staging_seed_batches.`);
    process.exit(1);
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
    const ok = Number(actual) === expected;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  batch.${label}: ${actual} / ${expected}`);
    if (!ok) failures.push(`${label} (${actual}/${expected})`);
  }

  const roles = summary?.admin_role_breakdown || {};
  for (const scope of ['super_admin', 'operations_admin', 'finance_admin', 'support_admin', 'account_admin', 'analytics_admin']) {
    const ok = Number(roles[scope] || 0) === 1;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  admin_role.${scope}: ${roles[scope] || 0} (expected 1)`);
    if (!ok) failures.push(`admin_role.${scope}`);
  }

  // Live auth sign-in check for representative accounts across every role (never logs passwords)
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
    console.log('  SKIP  auth_login checks (staging anon key or local creds file missing)');
  }

  const verificationResult = {
    ok: failures.length === 0,
    checked_at: new Date().toISOString(),
    failures,
    counts,
    admin_role_breakdown: roles,
    login_checks: loginChecks
  };

  await admin
    .from('staging_seed_batches')
    .update({
      status: verificationResult.ok ? 'verified' : summary.batch_status,
      verified_at: verificationResult.checked_at,
      last_verification: verificationResult,
      updated_at: new Date().toISOString()
    })
    .eq('batch_id', target.batchId);

  if (!verificationResult.ok) {
    console.error(`\nVERIFICATION FAILED: ${failures.join(', ')}`);
    process.exit(1);
  }
  console.log(`\nVERIFICATION PASSED for batch ${target.batchId}.`);
}

async function runReset() {
  console.log(`=== Trimmly Staging Manifest-Only Reset (${target.batchId}) ===`);
  console.log(`Target: ${target.hostname} (authoritative manifest: public.staging_seed_records)`);

  if (process.env.ALLOW_STAGING_SEED !== 'yes') {
    console.log(
      `DRY-RUN complete (zero DB writes). Set $env:ALLOW_STAGING_SEED="yes" and $env:STAGING_SERVICE_ROLE_KEY="..." against STAGING (${KNOWN_STAGING_REF}) to preview and reset.`
    );
    return;
  }

  const admin = makeAdminClient();

  // Step 1: Read-only reset preview & conflict check
  const { data: preview, error: prevErr } = await admin.rpc('preview_staging_seed_batch_reset', {
    p_batch_id: target.batchId
  });
  if (prevErr) throw new Error(`Reset preview failed: ${prevErr.message}`);
  console.log('Reset Preview:', JSON.stringify(preview, null, 2));

  if (!preview?.can_reset) {
    console.error('RESET BLOCKED: Unrelated dependent child records exist. Resolve conflicts before resetting.');
    process.exit(1);
  }
  if (preview?.would_remove_last_super_admin && !allowRemoveLastSuperAdmin) {
    console.error(
      'SAFETY BLOCK: This batch contains the last active staging Super Admin. Create a recovery Super Admin first (or pass --allow-remove-last-super-admin).'
    );
    process.exit(1);
  }

  const ok = await confirmAction(`RESET ${target.batchId}`);
  if (!ok) {
    console.log('Cancelled. Zero DB writes performed.');
    process.exit(1);
  }

  // Step 2: Transactional DB cleanup (manifest preserved for auth cleanup until confirmed)
  const { data, error } = await admin.rpc('reset_staging_seed_batch', {
    p_batch_id: target.batchId,
    p_confirm: `RESET ${target.batchId}`,
    p_allow_remove_last_super_admin: allowRemoveLastSuperAdmin
  });
  if (error) throw new Error(`reset_staging_seed_batch failed: ${error.message}`);

  // Step 3: Resumable Supabase Admin Auth deletion with strict error classification
  const pendingIds = data?.auth_cleanup_pending_ids || [];
  const deletedIds = [];
  const failedIds = [];
  const errorCounts = {};
  let lastAuthError = null;

  if (pendingIds.length > 0) {
    const existing = await listAllStagingUsers(admin);
    const emailById = new Map([...existing.values()].map(u => [u.id, u.email]));

    for (const uid of pendingIds) {
      const email = emailById.get(uid);
      if (!email) {
        const { data: checkUser, error: chkErr } = await admin.auth.admin.getUserById(uid);
        if (chkErr) {
          const classified = classifyAuthDeleteOutcome(chkErr);
          if (classified.kind === 'not_found') {
            // Definitive Auth API 404 confirmation ONLY
            deletedIds.push(uid);
          } else {
            failedIds.push(uid);
            errorCounts[classified.kind] = (errorCounts[classified.kind] || 0) + 1;
            lastAuthError = `${classified.kind}: ${classified.message}`;
          }
          continue;
        }
        if (!checkUser?.user) {
          failedIds.push(uid);
          errorCounts.unknown_error = (errorCounts.unknown_error || 0) + 1;
          lastAuthError = `unknown_error: Empty response checking user ${uid}`;
          continue;
        }
        const actualEmail = (checkUser.user.email || '').toLowerCase();
        if (!actualEmail.endsWith(`@${STAGING_EMAIL_DOMAIN}`)) {
          failedIds.push(uid);
          errorCounts.permission_error = (errorCounts.permission_error || 0) + 1;
          lastAuthError = `Refused deleting non-staging account UUID ${uid}`;
          continue;
        }
      }

      const { error: delErr } = await admin.auth.admin.deleteUser(uid);
      if (delErr) {
        const classified = classifyAuthDeleteOutcome(delErr);
        if (classified.kind === 'not_found') {
          deletedIds.push(uid);
        } else {
          failedIds.push(uid);
          errorCounts[classified.kind] = (errorCounts[classified.kind] || 0) + 1;
          lastAuthError = `${classified.kind}: ${classified.message}`;
        }
      } else {
        deletedIds.push(uid);
      }
    }

    const { data: completeRes, error: compErr } = await admin.rpc('staging_complete_auth_cleanup', {
      p_batch_id: target.batchId,
      p_deleted_user_ids: deletedIds,
      p_failed_user_ids: failedIds,
      p_error: lastAuthError
    });
    if (compErr) throw new Error(`staging_complete_auth_cleanup failed: ${compErr.message}`);

    console.log(
      'Reset result:',
      JSON.stringify(
        {
          batchId: target.batchId,
          status: completeRes?.status,
          deletedDbRows: data?.deleted,
          deletedAuthAccounts: deletedIds.length,
          failedAuthAccounts: failedIds.length,
          authFailureBreakdown: errorCounts
        },
        null,
        2
      )
    );
    if (failedIds.length > 0) {
      console.error('PARTIAL AUTH CLEANUP: Failed IDs preserved in manifest. Re-run "npm run seed:staging:reset" to resume.');
      process.exit(1);
    }
    return;
  }

  console.log('Reset complete:', JSON.stringify({ batchId: target.batchId, deletedDbRows: data?.deleted, deletedAuthAccounts: 0 }, null, 2));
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
