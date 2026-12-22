import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const [envName, ...cmdParts] = process.argv.slice(2);
if (!envName || cmdParts.length === 0) {
  console.error('Usage: node scripts/run-with-env.mjs <development|staging|production> <command...>');
  process.exit(1);
}

const normalized =
  envName === 'dev' ? 'development' : envName === 'stage' ? 'staging' : envName === 'prod' ? 'production' : envName;
if (!['development', 'staging', 'production'].includes(normalized)) {
  console.error(`Invalid environment "${envName}". Expected development, staging, or production.`);
  process.exit(1);
}

const envFile = path.resolve(process.cwd(), `.env.${normalized}`);
const loaded = {};
if (fs.existsSync(envFile)) {
  for (const rawLine of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    loaded[key] = val;
  }
} else if (normalized !== 'development') {
  console.error(`Missing ${envFile}. Copy .env.${normalized}.example to .env.${normalized} and configure it first.`);
  process.exit(1);
}

const childEnv = {
  ...process.env,
  ...loaded,
  APP_ENV: normalized,
  EXPO_PUBLIC_APP_ENV: normalized,
  VITE_APP_ENV: normalized
};

// Block non-production commands from pointing at production project ref
const url = (childEnv.EXPO_PUBLIC_SUPABASE_URL || childEnv.VITE_SUPABASE_URL || childEnv.SUPABASE_URL || '').trim();
const prodRef = (childEnv.EXPO_PUBLIC_PRODUCTION_PROJECT_REF || childEnv.PRODUCTION_PROJECT_REF || '').trim();
if (normalized !== 'production' && prodRef && url.includes(prodRef)) {
  console.error(`SAFETY BLOCK: Refusing to launch "${normalized}" against production project (${prodRef}).`);
  process.exit(1);
}

const [cmd, ...args] = cmdParts;
const child = spawn(cmd, args, {
  stdio: 'inherit',
  shell: true,
  env: childEnv
});

child.on('exit', code => {
  process.exit(code ?? 0);
});
