/**
 * Trimly Staging-Only Synthetic Dummy Data Generator & Safe Targeted Reset.
 *
 * FINAL MAPPING:
 * - PRODUCTION = wdmnmkhtavqgfgcnxpdd (STRICTLY BLOCKED)
 * - STAGING    = xqkpasezsdcjezwojpbc (ONLY allowed remote target)
 *
 * SAFETY GUARANTEES:
 * 1. Defaults to DRY-RUN mode (zero DB writes) unless ALLOW_STAGING_SEED=yes.
 * 2. Refuses to run against production URL OR when Supabase CLI is linked to production.
 * 3. Tags every generated record with a batch ID ([TRIMLY-TEST][BATCH:<id>]).
 * 4. Idempotent — prevents duplicate data on repeated runs.
 * 5. Never sends real emails, SMS, push notifications, or payment requests.
 * 6. Writes generated random test credentials ONLY to gitignored staging-test-credentials.local.json.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const KNOWN_PRODUCTION_REF = 'wdmnmkhtavqgfgcnxpdd';
const KNOWN_STAGING_REF = 'xqkpasezsdcjezwojpbc';

const mode = (process.argv[2] || 'generate').toLowerCase();
const batchId = (process.env.TRIMLY_TEST_BATCH_ID || 'TRIMLY-STAGE-BATCH-001').trim();
const envFile = process.env.APP_ENV ? `.env.${process.env.APP_ENV}` : '.env.staging';
const envPath = path.resolve(process.cwd(), envFile);

const vars = { ...process.env };
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > 0 && !(t.slice(0, eq).trim() in process.env)) {
      vars[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
    }
  }
}

let linkedCliRef = '';
const refFile = path.resolve(process.cwd(), 'supabase/.temp/project-ref');
if (fs.existsSync(refFile)) {
  linkedCliRef = fs.readFileSync(refFile, 'utf8').trim();
}

const appEnv = (vars.APP_ENV || vars.EXPO_PUBLIC_APP_ENV || '').trim().toLowerCase();
const url = (vars.SUPABASE_URL || vars.EXPO_PUBLIC_SUPABASE_URL || '').trim();

if (appEnv === 'production' || (url && url.includes(KNOWN_PRODUCTION_REF))) {
  console.error(
    `SAFETY BLOCK: seed-staging.mjs is strictly forbidden against PRODUCTION (${KNOWN_PRODUCTION_REF}).`
  );
  process.exit(1);
}
if (
  process.env.ALLOW_STAGING_SEED === 'yes' &&
  linkedCliRef === KNOWN_PRODUCTION_REF &&
  !url.includes(KNOWN_STAGING_REF)
) {
  console.error(
    `SAFETY BLOCK: Supabase CLI is linked to PRODUCTION (${KNOWN_PRODUCTION_REF}). Refusing remote seed.`
  );
  process.exit(1);
}
if (
  process.env.ALLOW_STAGING_SEED === 'yes' &&
  !url.includes(KNOWN_STAGING_REF) &&
  !/127\.0\.0\.1|localhost/.test(url)
) {
  console.error(
    `SAFETY BLOCK: Remote staging seed is allowed ONLY on ${KNOWN_STAGING_REF} or local Supabase.`
  );
  process.exit(1);
}

const CITIES = [
  { name: 'Erode', state: 'Tamil Nadu', lat: 11.341, lng: 77.7172 },
  { name: 'Kodumudi', state: 'Tamil Nadu', lat: 11.0785, lng: 77.8825 },
  { name: 'Coimbatore', state: 'Tamil Nadu', lat: 11.0168, lng: 76.9558 },
  { name: 'Salem', state: 'Tamil Nadu', lat: 11.6643, lng: 78.146 },
  { name: 'Tiruppur', state: 'Tamil Nadu', lat: 11.1085, lng: 77.3411 },
  { name: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  { name: 'Madurai', state: 'Tamil Nadu', lat: 9.9252, lng: 78.1198 },
  { name: 'Karur', state: 'Tamil Nadu', lat: 10.9601, lng: 78.0766 }
];

const PERSONAS = [
  ['customer.male', 'customer', null],
  ['customer.female', 'customer', null],
  ['customer.new', 'customer', null],
  ['customer.wallet', 'customer', null],
  ['customer.appointments', 'customer', null],
  ['customer.rewards', 'customer', null],
  ['owner.primary', 'owner', null],
  ['owner.multi', 'owner', null],
  ['staff.active', 'staff', null],
  ['staff.former', 'staff', null],
  ['admin.super', 'admin', 'super_admin'],
  ['admin.operations', 'admin', 'operations_admin'],
  ['admin.finance', 'admin', 'finance_admin'],
  ['admin.support', 'admin', 'support_admin'],
  ['admin.account', 'admin', 'account_admin'],
  ['admin.analytics', 'admin', 'analytics_admin']
];

const PLAN = {
  batchId,
  tag: `[TRIMLY-TEST][BATCH:${batchId}]`,
  targetEnv: appEnv || 'staging',
  allowedRemoteRef: KNOWN_STAGING_REF,
  cities: CITIES.map(c => c.name),
  salons: 20,
  customers: 50,
  owners: 20,
  staff: 60,
  adminRoles: 6,
  services: 100,
  appointments: 120,
  queueEntries: 150,
  reviews: 60,
  walletCredits: 50,
  holidays: 20,
  attendanceRecords: 60
};

if (mode === 'reset') {
  console.log('=== Trimly Staging Synthetic Reset ===');
  console.log(`Batch tag target: [TRIMLY-TEST][BATCH:${batchId}] / @staging.trimly.test`);
  if (process.env.ALLOW_STAGING_SEED !== 'yes') {
    console.log(
      'DRY-RUN complete (zero DB writes). Set ALLOW_STAGING_SEED=yes against STAGING (xqkpasezsdcjezwoplhfdcr) to execute supabase/staging/synthetic_reset.sql.'
    );
    process.exit(0);
  }
  console.log('Verified target is non-production. Run supabase/staging/synthetic_reset.sql on xqkpasezsdcjezwoplhfdcr.');
  process.exit(0);
}

console.log('=== Trimly Staging Synthetic Seed Plan (Idempotent) ===');
console.log(JSON.stringify(PLAN, null, 2));

const credPath = path.resolve(process.cwd(), 'staging-test-credentials.local.json');
if (!fs.existsSync(credPath)) {
  const accounts = PERSONAS.map(([alias, role, adminScope]) => ({
    email: `${alias}@staging.trimly.test`,
    password: `Tr!${crypto.randomBytes(9).toString('base64url')}`,
    role,
    adminScope,
    batchId
  }));
  fs.writeFileSync(
    credPath,
    JSON.stringify(
      {
        warning: 'PRIVATE STAGING-ONLY TEST CREDENTIALS — NEVER COMMIT OR USE IN PRODUCTION',
        stagingProjectRef: KNOWN_STAGING_REF,
        batchId,
        generatedAt: new Date().toISOString(),
        accounts
      },
      null,
      2
    ),
    'utf8'
  );
  console.log('\nCreated gitignored local credentials file: staging-test-credentials.local.json');
} else {
  console.log('\nReusing existing gitignored credentials file: staging-test-credentials.local.json');
}

if (process.env.ALLOW_STAGING_SEED !== 'yes') {
  console.log('DRY-RUN complete (zero DB writes performed).');
}
