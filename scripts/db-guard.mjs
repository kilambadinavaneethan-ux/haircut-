/**
 * Database safety guard before running destructive or testing DB commands.
 * Checks BOTH requested APP_ENV, actual target URL, AND Supabase CLI linked project-ref.
 *
 * FINAL MAPPING:
 * - PRODUCTION = wdmnmkhtavqgfgcnxpdd (STRICTLY PROTECTED)
 * - STAGING    = xqkpasezsdcjezwojpbc
 */
import fs from 'node:fs';
import path from 'node:path';

export const KNOWN_PRODUCTION_REF = 'wdmnmkhtavqgfgcnxpdd';
export const KNOWN_STAGING_REF = 'xqkpasezsdcjezwojpbc';

const action = (process.argv[2] || 'check').toLowerCase();
const envFile = process.env.APP_ENV ? `.env.${process.env.APP_ENV}` : '.env';
const fullPath = path.resolve(process.cwd(), envFile);

const vars = { ...process.env };
if (fs.existsSync(fullPath)) {
  for (const line of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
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

const env = (vars.APP_ENV || vars.EXPO_PUBLIC_APP_ENV || 'development').toLowerCase();
const url = (vars.SUPABASE_URL || vars.EXPO_PUBLIC_SUPABASE_URL || '').trim();
const urlIsProd = url.includes(KNOWN_PRODUCTION_REF);
const urlIsStaging = url.includes(KNOWN_STAGING_REF);
const cliIsProd = linkedCliRef === KNOWN_PRODUCTION_REF;

const sensitiveActions = new Set([
  'reset',
  'seed-staging',
  'reset-synthetic',
  'test-accounts',
  'payment-sim'
]);

if (action === 'reset') {
  if (env === 'production' || urlIsProd || cliIsProd) {
    console.error(
      `SAFETY BLOCK: Database reset is STRICTLY FORBIDDEN on PRODUCTION (${KNOWN_PRODUCTION_REF}).` +
        (cliIsProd ? ' (Detected Supabase CLI linked to production!)' : '')
    );
    process.exit(1);
  }
  if (urlIsStaging || linkedCliRef === KNOWN_STAGING_REF) {
    console.error(
      `SAFETY BLOCK: Remote database reset is FORBIDDEN on STAGING (${KNOWN_STAGING_REF}). Use synthetic_reset.sql for tagged records only.`
    );
    process.exit(1);
  }
  if (/\.supabase\.co/i.test(url) && process.env.ALLOW_REMOTE_RESET !== 'yes') {
    console.error('SAFETY BLOCK: Remote Supabase URL detected. Reset is restricted to local disposable DBs.');
    process.exit(1);
  }
}

if (sensitiveActions.has(action) && action !== 'reset') {
  if (env === 'production' || urlIsProd) {
    console.error(
      `SAFETY BLOCK: "${action}" is STRICTLY FORBIDDEN on PRODUCTION (${KNOWN_PRODUCTION_REF}).`
    );
    process.exit(1);
  }
  if (cliIsProd && process.env.ALLOW_STAGING_SEED === 'yes') {
    console.error(
      `SAFETY BLOCK: Supabase CLI is currently linked to PRODUCTION (${KNOWN_PRODUCTION_REF}). Relink to STAGING (${KNOWN_STAGING_REF}) before remote testing mutations.`
    );
    process.exit(1);
  }
}

const targetLabel = urlIsProd
  ? `PRODUCTION (${KNOWN_PRODUCTION_REF})`
  : urlIsStaging
    ? `STAGING (${KNOWN_STAGING_REF})`
    : 'LOCAL';

console.log(
  `DB Guard OK (action=${action}, env=${env}, envTarget=${targetLabel}, linkedCliRef=${linkedCliRef || 'none'}${cliIsProd ? ' [PROTECTED PROD]' : ''}).`
);
