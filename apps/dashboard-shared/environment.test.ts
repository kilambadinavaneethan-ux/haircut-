import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReleaseBranch, publicDashboardConfig } from './environment';

test('Pages previews stay on staging and production requires the approved branch', () => {
  const preview = { CF_PAGES: '1', CF_PAGES_BRANCH: 'feature' };
  checkReleaseBranch('staging', preview);
  assert.throws(() => checkReleaseBranch('production', preview));
  const config = { ...preview, DASHBOARD_PRODUCTION_BRANCH: 'release' };
  assert.throws(() => checkReleaseBranch('production', config));
  checkReleaseBranch('production', { ...config, CF_PAGES_BRANCH: 'release' });
});

const staging = {
  VITE_APP_ENV: 'staging',
  VITE_SUPABASE_URL: 'https://xqkpasezsdcjezwojpbc.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_dashboard_fixture',
  VITE_PAYMENT_MODE: 'test'
};
const production = {
  ...staging,
  VITE_APP_ENV: 'production',
  VITE_SUPABASE_URL: 'https://wdmnmkhtavqgfgcnxpdd.supabase.co',
  VITE_PAYMENT_MODE: 'disabled'
};
const parse = (env: Record<string, string>) =>
  JSON.parse(publicDashboardConfig('production', env, true).__TRIMMLY_DASHBOARD_ENV__);

test('Pages requires an explicit environment and the correct Supabase project', () => {
  assert.throws(() => parse({}));
  assert.throws(() => parse({ VITE_APP_ENV: 'staging' }));
  assert.throws(() => parse({ ...production, VITE_SUPABASE_URL: staging.VITE_SUPABASE_URL }));
  assert.throws(() => parse({ ...staging, VITE_SUPABASE_URL: production.VITE_SUPABASE_URL }));
  assert.throws(() => parse({ ...staging, VITE_SUPABASE_URL: 'https://example.com' }));
  assert.throws(() => parse({ ...staging, VITE_PAYMENT_MODE: 'live' }));
  assert.equal(parse(production).VITE_PAYMENT_MODE, 'disabled');
});

test('Only public fields and anon credentials reach the dashboard bundle', () => {
  assert.deepEqual(
    parse({ ...staging, SMTP_PASSWORD: 'excluded', VITE_PRIVATE_FIELD: 'excluded' }),
    staging
  );
  const privileged = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
  for (const key of ['sb_secret_fixture', 'eyJ.test.invalid', 'eyJ.' + privileged + '.fixture']) {
    assert.throws(() => parse({ ...staging, VITE_SUPABASE_ANON_KEY: key }));
  }
});
