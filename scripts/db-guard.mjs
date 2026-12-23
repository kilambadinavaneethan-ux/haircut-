/**
 * Environment verification guard before running destructive or admin DB commands.
 * Prevents running `db reset` against remote Supabase projects (development or production).
 */
import fs from 'node:fs';
import path from 'node:path';

const action = (process.argv[2] || '').toLowerCase();
const envFile = process.env.APP_ENV ? `.env.${process.env.APP_ENV}` : '.env';
const fullPath = path.resolve(process.cwd(), envFile);

const vars = { ...process.env };
if (fs.existsSync(fullPath)) {
  for (const line of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > 0) vars[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
}

const KNOWN_PRODUCTION_REF = 'hoalmucoxcnvoplhfdcr';
const KNOWN_DEV_REF = 'wdmnmkhtavqgfgcnxpdd';

const env = (vars.APP_ENV || vars.EXPO_PUBLIC_APP_ENV || 'development').toLowerCase();
const url = vars.SUPABASE_URL || vars.EXPO_PUBLIC_SUPABASE_URL || '';
const prodRef = vars.PRODUCTION_PROJECT_REF || vars.EXPO_PUBLIC_PRODUCTION_PROJECT_REF || KNOWN_PRODUCTION_REF;

if (action === 'reset') {
  if (env === 'production' || (prodRef && url.includes(prodRef))) {
    console.error(`SAFETY BLOCK: Database reset is STRICTLY FORBIDDEN on production (${prodRef}).`);
    process.exit(1);
  }
  if (url.includes(KNOWN_DEV_REF)) {
    console.error(`SAFETY BLOCK: Database reset is FORBIDDEN on remote development project (${KNOWN_DEV_REF}) to preserve existing records.`);
    process.exit(1);
  }
  if (/\.supabase\.co/i.test(url) && process.env.ALLOW_REMOTE_RESET !== 'yes') {
    console.error('SAFETY BLOCK: Remote Supabase URL detected. Reset is restricted to local disposable DBs.');
    process.exit(1);
  }
}

console.log(
  `DB Guard OK (action=${action || 'check'}, env=${env}, target=${
    url.includes(prodRef) ? 'PRODUCTION' : url.includes(KNOWN_DEV_REF) ? 'DEVELOPMENT_REMOTE' : 'LOCAL'
  }).`
);
