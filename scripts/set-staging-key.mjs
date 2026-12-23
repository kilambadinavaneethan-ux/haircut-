/**
 * Safely writes your STAGING Supabase publishable key (sb_publishable_* or legacy anon JWT)
 * into all 9 non-production local .env files WITHOUT touching .env.production and
 * WITHOUT printing the key to terminal logs.
 *
 * Usage (Windows PowerShell):
 *   $env:STAGING_PUBLISHABLE_KEY = "sb_publishable_..."
 *   node scripts/set-staging-key.mjs
 *   Remove-Item Env:STAGING_PUBLISHABLE_KEY
 */
import fs from 'node:fs';
import path from 'node:path';

const STAGING_REF = 'xqkpasezsdcjezwojpbc';
const PRODUCTION_REF = 'wdmnmkhtavqgfgcnxpdd';

const NON_PROD_FILES = [
  '.env',
  '.env.development',
  '.env.staging',
  'apps/customer/.env',
  'apps/staff/.env',
  'apps/owner/.env',
  'apps/owner/mobile/.env',
  'apps/admin/.env',
  'apps/admin/mobile/.env'
];

const key = (process.env.STAGING_PUBLISHABLE_KEY || '').trim();
if (!key) {
  console.error('Set $env:STAGING_PUBLISHABLE_KEY first, then re-run node scripts/set-staging-key.mjs');
  process.exit(1);
}
if (/service_role/i.test(key) || /^sb_secret_/i.test(key)) {
  console.error('SAFETY BLOCK: Refusing secret/service_role key. Use only the sb_publishable_* or anon key.');
  process.exit(1);
}
if (!key.startsWith('sb_publishable_') && !key.startsWith('eyJ')) {
  console.error('Invalid key format. Expected a key starting with "sb_publishable_" or "eyJ".');
  process.exit(1);
}

let updated = 0;
for (const rel of NON_PROD_FILES) {
  const full = path.resolve(process.cwd(), rel);
  if (!fs.existsSync(full)) {
    console.warn(`SKIP (missing): ${rel}`);
    continue;
  }
  const orig = fs.readFileSync(full, 'utf8');
  if (orig.includes(`APP_ENV=production`) || orig.includes(`SUPABASE_URL=https://${PRODUCTION_REF}`)) {
    console.error(`SAFETY BLOCK: Refusing to modify ${rel} because it targets PRODUCTION (${PRODUCTION_REF}).`);
    process.exit(1);
  }
  if (!orig.includes(STAGING_REF)) {
    console.warn(`SKIP (does not reference ${STAGING_REF}): ${rel}`);
    continue;
  }
  const next = orig
    .replaceAll('ENTER_STAGING_ANON_KEY_HERE', key)
    .replace(/^((?:EXPO_PUBLIC_|VITE_)?SUPABASE_ANON_KEY)=.*$/gm, `$1=${key}`);
  fs.writeFileSync(full, next, 'utf8');
  updated++;
  console.log(`UPDATED: ${rel}`);
}

console.log(`\nDone. Updated ${updated} non-production env file(s) with staging ${key.startsWith('sb_publishable_') ? 'sb_publishable_*' : 'legacy_jwt'} key.`);
console.log('.env.production was NOT modified.');
