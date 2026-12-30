import fs from 'node:fs';
import path from 'node:path';

const KNOWN_PRODUCTION_REF = 'wdmnmkhtavqgfgcnxpdd';
const KNOWN_STAGING_REF = 'xqkpasezsdcjezwojpbc';

const targetArg = (process.argv[2] || '').trim().toLowerCase();
const envFileMap = {
  development: '.env.development',
  dev: '.env.development',
  staging: '.env.staging',
  stage: '.env.staging',
  beta: '.env.staging',
  production: '.env.production',
  prod: '.env.production'
};

if (targetArg && !envFileMap[targetArg]) {
  console.error(
    `Invalid target environment "${targetArg}". Allowed values: development, staging, production.`
  );
  process.exit(1);
}

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    out[key] = val;
  }
  return out;
}

function extractRef(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '10.0.2.2') {
      return 'local';
    }
    const m = u.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

const candidateFile = targetArg ? envFileMap[targetArg] : '.env';
const fullPath = path.resolve(process.cwd(), candidateFile);
const exists = fs.existsSync(fullPath);
const envVars = { ...parseEnvFile(fullPath), ...process.env };

const rawEnv = targetArg
  ? targetArg === 'dev'
    ? 'development'
    : targetArg === 'stage' || targetArg === 'beta'
      ? 'staging'
      : targetArg === 'prod'
        ? 'production'
        : targetArg
  : (envVars.EXPO_PUBLIC_APP_ENV || envVars.VITE_APP_ENV || envVars.APP_ENV || 'development')
      .trim()
      .toLowerCase();

const errors = [];
const warnings = [];

if (rawEnv !== 'development' && rawEnv !== 'staging' && rawEnv !== 'production') {
  errors.push(`Invalid APP_ENV "${rawEnv}". Allowed values: development, staging, production.`);
}

// Check for conflicting env declarations inside the file
const declared = [envVars.APP_ENV, envVars.EXPO_PUBLIC_APP_ENV, envVars.VITE_APP_ENV]
  .filter(Boolean)
  .map(v => v.trim().toLowerCase());
if (new Set(declared).size > 1) {
  errors.push(`Conflicting environment variables detected: ${[...new Set(declared)].join(' vs ')}.`);
}

const resolvedTarget =
  rawEnv === 'production' ? 'production' : rawEnv === 'staging' ? 'staging' : 'development';

const url = (
  envVars.EXPO_PUBLIC_SUPABASE_URL ||
  envVars.VITE_SUPABASE_URL ||
  envVars.SUPABASE_URL ||
  ''
).trim();
const anonKey = (
  envVars.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  envVars.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  envVars.VITE_SUPABASE_ANON_KEY ||
  envVars.VITE_SUPABASE_PUBLISHABLE_KEY ||
  envVars.SUPABASE_ANON_KEY ||
  envVars.SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();
const prodRef = (
  envVars.EXPO_PUBLIC_PRODUCTION_PROJECT_REF ||
  envVars.PRODUCTION_PROJECT_REF ||
  KNOWN_PRODUCTION_REF
).trim();
const stageRef = (
  envVars.EXPO_PUBLIC_STAGING_PROJECT_REF ||
  envVars.STAGING_PROJECT_REF ||
  KNOWN_STAGING_REF
).trim();
const paymentMode = (
  envVars.EXPO_PUBLIC_PAYMENT_MODE ||
  envVars.VITE_PAYMENT_MODE ||
  ''
)
  .trim()
  .toLowerCase();
const razorpayKey = (
  envVars.EXPO_PUBLIC_RAZORPAY_KEY_ID ||
  envVars.VITE_RAZORPAY_KEY_ID ||
  envVars.RAZORPAY_KEY_ID ||
  ''
).trim();
const ref = extractRef(url);

if (!exists && targetArg) {
  errors.push(`Missing environment file: ${candidateFile}.`);
}
if (!url || /^(enter_|replace-with-|your-)/i.test(url)) {
  errors.push('Missing or placeholder Supabase URL.');
}
if (!anonKey || /^(enter_|replace-with-|your-)/i.test(anonKey)) {
  errors.push(
    `Missing or placeholder Supabase anon/publishable key in ${candidateFile}. Paste the real key for ${ref || resolvedTarget}.`
  );
}
if (anonKey && (/service_role/i.test(anonKey) || /^sb_secret_/i.test(anonKey))) {
  errors.push('SAFETY BLOCK: Secret or service_role key detected in client anon key variable.');
}
if (prodRef !== KNOWN_PRODUCTION_REF) {
  errors.push(`SAFETY BLOCK: PRODUCTION_PROJECT_REF must be ${KNOWN_PRODUCTION_REF} (got ${prodRef}).`);
}
if (stageRef !== KNOWN_STAGING_REF) {
  if (resolvedTarget === 'production') {
    warnings.push(`STAGING_PROJECT_REF metadata is outdated (${stageRef}); expected ${KNOWN_STAGING_REF}.`);
  } else {
    errors.push(`SAFETY BLOCK: STAGING_PROJECT_REF must be ${KNOWN_STAGING_REF} (got ${stageRef}).`);
  }
}
if (url && !/^https?:\/\//i.test(url)) {
  errors.push('Supabase URL must start with http:// or https://');
}

if (resolvedTarget === 'production') {
  if (url && !/^https:\/\//i.test(url)) errors.push('SAFETY BLOCK: Production Supabase URL must use HTTPS.');
  if (ref === 'local') errors.push('SAFETY BLOCK: Production cannot point to localhost.');
  if (ref === KNOWN_STAGING_REF) {
    errors.push(`SAFETY BLOCK: "production" cannot connect to staging (${KNOWN_STAGING_REF}).`);
  } else if (ref && ref !== KNOWN_PRODUCTION_REF) {
    errors.push(`SAFETY BLOCK: "production" accepts only ${KNOWN_PRODUCTION_REF} (got ${ref}).`);
  }
  if (paymentMode === 'simulator' || paymentMode === 'test') {
    errors.push(`SAFETY BLOCK: "production" cannot use PAYMENT_MODE=${paymentMode}.`);
  }
  if (razorpayKey.startsWith('rzp_test_')) {
    errors.push('SAFETY BLOCK: "production" cannot contain a test Razorpay key.');
  }
} else if (resolvedTarget === 'staging') {
  if (url && !/^https:\/\//i.test(url)) errors.push('SAFETY BLOCK: Staging Supabase URL must use HTTPS.');
  if (ref === 'local') errors.push('SAFETY BLOCK: Staging cannot point to localhost.');
  if (ref === KNOWN_PRODUCTION_REF) {
    errors.push(`SAFETY BLOCK: "staging" cannot connect to production (${KNOWN_PRODUCTION_REF}).`);
  } else if (ref && ref !== KNOWN_STAGING_REF) {
    errors.push(`SAFETY BLOCK: "staging" accepts only ${KNOWN_STAGING_REF} (got ${ref}).`);
  }
  if (paymentMode === 'live') errors.push('SAFETY BLOCK: "staging" cannot use PAYMENT_MODE=live.');
  if (razorpayKey.startsWith('rzp_live_')) {
    errors.push('SAFETY BLOCK: "staging" cannot contain a live Razorpay key.');
  }
} else {
  if (ref === KNOWN_PRODUCTION_REF) {
    errors.push(`SAFETY BLOCK: "development" cannot connect to production (${KNOWN_PRODUCTION_REF}).`);
  } else if (ref && ref !== 'local' && ref !== KNOWN_STAGING_REF) {
    errors.push(
      `SAFETY BLOCK: "development" must use local Supabase or staging (${KNOWN_STAGING_REF}), got ${ref}.`
    );
  }
  if (paymentMode === 'live') errors.push('SAFETY BLOCK: "development" cannot use PAYMENT_MODE=live.');
  if (razorpayKey.startsWith('rzp_live_')) {
    errors.push('SAFETY BLOCK: "development" cannot contain a live Razorpay key.');
  }
}

const keyFormat = anonKey.startsWith('sb_publishable_')
  ? 'sb_publishable_*'
  : anonKey.startsWith('eyJ')
    ? 'legacy_jwt'
    : /^(enter_|replace-with-|your-)/i.test(anonKey)
      ? 'placeholder'
      : anonKey
        ? 'custom'
        : 'missing';

console.log(`Trimmly Environment Check (${resolvedTarget})`);
console.log(`  Source file : ${candidateFile} (${exists ? 'found' : 'missing'})`);
console.log(`  Project ref : ${ref || 'unknown'}`);
console.log(`  Key format  : ${keyFormat}`);
console.log(`  Payment mode: ${paymentMode || '(default)'}`);
for (const w of warnings) console.log(`  WARN: ${w}`);
for (const e of errors) console.error(`  FAIL: ${e}`);

if (errors.length > 0) {
  console.error(`\nEnvironment check FAILED (${errors.length} issue(s)).`);
  process.exit(1);
}
console.log('\nEnvironment check PASSED.');
