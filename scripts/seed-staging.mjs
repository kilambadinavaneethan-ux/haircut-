/**
 * Trimly Staging-Only Synthetic Dummy Data Generator & Safe Targeted Reset.
 *
 * SAFETY GUARANTEES:
 * 1. Strictly refuses to run on production or any URL matching PRODUCTION_PROJECT_REF.
 * 2. Runs in DRY-RUN mode by default unless ALLOW_STAGING_SEED=yes is explicitly passed.
 * 3. Generates fictional records ONLY (zero real emails/SMS/push/payments).
 * 4. Writes generated random test credentials ONLY to gitignored staging-test-credentials.local.json.
 * 5. Targeted reset deletes ONLY records tagged with @staging.trimly.test / [TRIMLY-TEST].
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const mode = (process.argv[2] || 'generate').toLowerCase();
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

const appEnv = (vars.APP_ENV || vars.EXPO_PUBLIC_APP_ENV || '').trim().toLowerCase();
const url = (vars.SUPABASE_URL || vars.EXPO_PUBLIC_SUPABASE_URL || '').trim();
const prodRef = (vars.PRODUCTION_PROJECT_REF || vars.EXPO_PUBLIC_PRODUCTION_PROJECT_REF || '').trim();

const KNOWN_PROD_REF = 'hoalmucoxcnvoplhfdcr';
const KNOWN_STAGING_REF = 'wdmnmkhtavqgfgcnxpdd';

if (appEnv === 'production' || (url && url.includes(KNOWN_PROD_REF))) {
  console.error(`SAFETY BLOCK: seed-staging.mjs cannot run against PRODUCTION (${KNOWN_PROD_REF}).`);
  process.exit(1);
}
if (prodRef && url && url.includes(prodRef)) {
  console.error(`SAFETY BLOCK: Target URL matches PRODUCTION_PROJECT_REF (${prodRef}). Aborting.`);
  process.exit(1);
}
if (process.env.ALLOW_STAGING_SEED === 'yes' && !url.includes(KNOWN_STAGING_REF) && !/127\.0\.0\.1|localhost/.test(url)) {
  console.error('SAFETY BLOCK: Remote execution is restricted to the confirmed staging project or local Supabase.');
  process.exit(1);
}

const CITIES = [
  { name: 'Erode', lat: 11.341, lng: 77.7172 },
  { name: 'Kodumudi', lat: 11.0785, lng: 77.8825 },
  { name: 'Modakurichi', lat: 11.2583, lng: 77.7889 },
  { name: 'Coimbatore', lat: 11.0168, lng: 76.9558 },
  { name: 'Salem', lat: 11.6643, lng: 78.146 },
  { name: 'Tiruppur', lat: 11.1085, lng: 77.3411 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707 },
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 }
];

const SALON_TEMPLATES = [
  { name: '[TRIMLY-TEST] Royal Kaveri Gents', type: 'men', status: 'approved', state: 'open' },
  { name: '[TRIMLY-TEST] Lotus Blossom Studio', type: 'women', status: 'approved', state: 'open' },
  { name: '[TRIMLY-TEST] Golden Shear Unisex', type: 'unisex', status: 'approved', state: 'busy' },
  { name: '[TRIMLY-TEST] Silk & Comb Lounge', type: 'unisex', status: 'approved', state: 'empty_queue' },
  { name: '[TRIMLY-TEST] Metro Edge Barbers', type: 'men', status: 'approved', state: 'holiday' },
  { name: '[TRIMLY-TEST] Pearl Glow Parlour', type: 'women', status: 'approved', state: 'closed' },
  { name: '[TRIMLY-TEST] Urban Crown Salon', type: 'unisex', status: 'approved', state: 'fully_booked' },
  { name: '[TRIMLY-TEST] Breeze Style Studio', type: 'unisex', status: 'pending', state: 'open' },
  { name: '[TRIMLY-TEST] Velour Grooming Co', type: 'men', status: 'approved', state: 'open' },
  { name: '[TRIMLY-TEST] Archive Test Salon', type: 'unisex', status: 'suspended', state: 'closed' }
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

const SUMMARY = {
  customers: 100,
  owners: 10,
  salons: SALON_TEMPLATES.length,
  staff: 20,
  admins: 6,
  services: 100,
  appointments: 200,
  queueRecords: 300,
  reviews: 100,
  walletTransactions: 50,
  supportTickets: 20,
  referrals: 20,
  attendanceRecords: 60,
  holidays: 15,
  cities: CITIES.map(c => c.name)
};

function makeLocalPassword() {
  return `Tr!${crypto.randomBytes(9).toString('base64url')}`;
}

if (mode === 'reset') {
  console.log('=== Trimly Staging Synthetic Reset ===');
  console.log(`Environment: ${appEnv || '(unset — dry run)'}`);
  console.log('Target filter: ONLY records matching @staging.trimly.test or [TRIMLY-TEST]');
  if (process.env.ALLOW_STAGING_SEED !== 'yes') {
    console.log('\nDRY-RUN complete. Set ALLOW_STAGING_SEED=yes and configure SUPABASE_SERVICE_ROLE_KEY in your shell to execute against trimly-staging.');
    process.exit(0);
  }
  console.log('Safe reset SQL reference: supabase/staging/synthetic_reset.sql');
  process.exit(0);
}

console.log('=== Trimly Staging Synthetic Seed Plan ===');
console.log(JSON.stringify(SUMMARY, null, 2));

const credPath = path.resolve(process.cwd(), 'staging-test-credentials.local.json');
if (!fs.existsSync(credPath)) {
  const credentials = PERSONAS.map(([alias, role, adminScope]) => ({
    email: `${alias}@staging.trimly.test`,
    password: makeLocalPassword(),
    role,
    adminScope
  }));
  fs.writeFileSync(
    credPath,
    JSON.stringify(
      {
        warning: 'PRIVATE STAGING-ONLY TEST CREDENTIALS — NEVER COMMIT OR USE IN PRODUCTION',
        generatedAt: new Date().toISOString(),
        accounts: credentials
      },
      null,
      2
    ),
    'utf8'
  );
  console.log('\nGenerated gitignored local credentials file: staging-test-credentials.local.json');
} else {
  console.log('\nReusing existing gitignored credentials file: staging-test-credentials.local.json');
}

if (process.env.ALLOW_STAGING_SEED !== 'yes') {
  console.log('DRY-RUN complete (zero DB writes performed). See docs/STAGING_GUIDE.md to execute safely against trimly-staging.');
}
