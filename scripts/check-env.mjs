import fs from 'node:fs';
import path from 'node:path';

const targetArg = (process.argv[2] || '').trim().toLowerCase();
const envFileMap = {
  development: '.env.development',
  dev: '.env.development',
  staging: '.env.staging',
  stage: '.env.staging',
  production: '.env.production',
  prod: '.env.production'
};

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

const candidateFile = targetArg && envFileMap[targetArg] ? envFileMap[targetArg] : '.env';
const fullPath = path.resolve(process.cwd(), candidateFile);
const exists = fs.existsSync(fullPath);
const envVars = { ...parseEnvFile(fullPath), ...process.env };

const resolvedTarget =
  targetArg && envFileMap[targetArg]
    ? targetArg === 'dev'
      ? 'development'
      : targetArg === 'stage'
        ? 'staging'
        : targetArg === 'prod'
          ? 'production'
          : targetArg
    : (envVars.EXPO_PUBLIC_APP_ENV || envVars.VITE_APP_ENV || envVars.APP_ENV || 'development').toLowerCase();

const KNOWN_STAGING_REF = 'wdmnmkhtavqgfgcnxpdd';
const KNOWN_PRODUCTION_REF = 'hoalmucoxcnvoplhfdcr';

const url = (envVars.EXPO_PUBLIC_SUPABASE_URL || envVars.VITE_SUPABASE_URL || envVars.SUPABASE_URL || '').trim();
const anonKey = (envVars.EXPO_PUBLIC_SUPABASE_ANON_KEY || envVars.VITE_SUPABASE_ANON_KEY || envVars.SUPABASE_ANON_KEY || '').trim();
const prodRef = (envVars.EXPO_PUBLIC_PRODUCTION_PROJECT_REF || envVars.PRODUCTION_PROJECT_REF || KNOWN_PRODUCTION_REF).trim();
const stageRef = (envVars.EXPO_PUBLIC_STAGING_PROJECT_REF || envVars.STAGING_PROJECT_REF || KNOWN_STAGING_REF).trim();
const paymentMode = (envVars.EXPO_PUBLIC_PAYMENT_MODE || envVars.VITE_PAYMENT_MODE || '').trim().toLowerCase();
const razorpayKey = (envVars.EXPO_PUBLIC_RAZORPAY_KEY_ID || envVars.VITE_RAZORPAY_KEY_ID || envVars.RAZORPAY_KEY_ID || '').trim();
const ref = extractRef(url);

const errors = [];
const warnings = [];

if (!exists && targetArg) {
  errors.push(`Missing environment file: ${candidateFile} (copy from ${candidateFile}.example).`);
}
if (!url) errors.push('Missing Supabase URL (EXPO_PUBLIC_SUPABASE_URL / VITE_SUPABASE_URL / SUPABASE_URL).');
if (!anonKey || /^(enter_|replace-with-|your-)/i.test(anonKey)) {
  errors.push('Missing or placeholder Supabase anon key (paste the real anon/publishable key into the local env file).');
}
if (anonKey && /service_role/i.test(anonKey)) {
  errors.push('SAFETY BLOCK: service_role key detected in client anon key variable.');
}
if (url && !/^https?:\/\//i.test(url)) {
  errors.push('Supabase URL must start with http:// or https://');
}
if (resolvedTarget === 'production' && url && !/^https:\/\//i.test(url)) {
  errors.push('SAFETY BLOCK: Production Supabase URL must use HTTPS.');
}
if (resolvedTarget === 'production' && ref === 'local') {
  errors.push('SAFETY BLOCK: Production cannot point to localhost.');
}
if (resolvedTarget !== 'production' && prodRef && ref === prodRef) {
  errors.push(`SAFETY BLOCK: "${resolvedTarget}" cannot connect to production project (${prodRef}).`);
}
if (resolvedTarget === 'production' && stageRef && ref === stageRef) {
  errors.push(`SAFETY BLOCK: "production" cannot connect to staging project (${stageRef}).`);
}
if (resolvedTarget !== 'production' && paymentMode === 'live') {
  errors.push(`SAFETY BLOCK: "${resolvedTarget}" cannot use PAYMENT_MODE=live.`);
}
if (resolvedTarget !== 'production' && razorpayKey.startsWith('rzp_live_')) {
  errors.push(`SAFETY BLOCK: "${resolvedTarget}" cannot contain a live Razorpay key.`);
}
if (resolvedTarget === 'production' && (paymentMode === 'simulator' || paymentMode === 'test')) {
  errors.push(`SAFETY BLOCK: "production" cannot use PAYMENT_MODE=${paymentMode}.`);
}
if (resolvedTarget === 'production' && razorpayKey.startsWith('rzp_test_')) {
  errors.push('SAFETY BLOCK: "production" cannot contain a test Razorpay key.');
}
if (!envVars.EXPO_PUBLIC_APP_ENV && !envVars.APP_ENV) {
  warnings.push('APP_ENV / EXPO_PUBLIC_APP_ENV not explicitly set in env file.');
}
if (!prodRef) {
  warnings.push('PRODUCTION_PROJECT_REF is not configured yet — cross-env ref guard is inactive until set.');
}
if (resolvedTarget === 'staging' && (!ref || ref === 'local' || /YOUR-STAGING-REF/i.test(url))) {
  errors.push('Staging env must point to a real dedicated trimly-staging Supabase project URL.');
}
if (resolvedTarget === 'production' && /YOUR-PRODUCTION-REF/i.test(url)) {
  errors.push('Production env still contains placeholder URL YOUR-PRODUCTION-REF.');
}

console.log(`Trimly Environment Check (${resolvedTarget})`);
console.log(`  Source file : ${candidateFile} (${exists ? 'found' : 'missing'})`);
console.log(`  Project ref : ${ref || 'unknown'}`);
console.log(`  Payment mode: ${paymentMode || '(default)'}`);
for (const w of warnings) console.log(`  WARN: ${w}`);
for (const e of errors) console.error(`  FAIL: ${e}`);

if (errors.length > 0) {
  console.error(`\nEnvironment check FAILED (${errors.length} issue(s)).`);
  process.exit(1);
}
console.log('\nEnvironment check PASSED.');
