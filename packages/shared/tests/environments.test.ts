import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, it } from 'node:test';
import {
  assertNonProductionForTesting,
  assertTargetNotProduction,
  computeReleaseReadiness,
  DEFAULT_STAGING_SEED_TARGETS,
  getAndroidPackageId,
  getAppDisplayName,
  getAppScheme,
  getEnvironmentBadgeMeta,
  getMonitoringIntervalMinutes,
  getStorageNamespace,
  getSupabaseProjectRef,
  KNOWN_PRODUCTION_PROJECT_REF,
  KNOWN_STAGING_PROJECT_REF,
  STAGING_CITIES,
  STAGING_TEST_PERSONAS,
  TEST_PAYMENT_BANNER,
  validateEnvironmentConfig
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');

describe('Trimmly Final 3-Environment System (PROD=wdmnmkhtavqgfgcnxpdd, STAGING=xqkpasezsdcjezwojpbc)', () => {
  it('1. production accepts only wdmnmkhtavqgfgcnxpdd', () => {
    const ok = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'valid-anon-key-value',
      EXPO_PUBLIC_PAYMENT_MODE: 'disabled'
    });
    assert.equal(ok.valid, true);
    assert.equal(KNOWN_PRODUCTION_PROJECT_REF, 'wdmnmkhtavqgfgcnxpdd');
    assert.equal(
      getSupabaseProjectRef(`https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`),
      'wdmnmkhtavqgfgcnxpdd'
    );

    const wrong = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: 'https://someotherproj123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'valid-anon-key-value',
      EXPO_PUBLIC_PAYMENT_MODE: 'disabled'
    });
    assert.equal(wrong.valid, false);
  });

  it('2. staging accepts only xqkpasezsdcjezwojpbc', () => {
    const ok = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'valid-staging-anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'test'
    });
    assert.equal(ok.valid, true);
    assert.equal(KNOWN_STAGING_PROJECT_REF, 'xqkpasezsdcjezwojpbc');

    const wrong = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: 'https://someotherproj123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'valid-staging-anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'test'
    });
    assert.equal(wrong.valid, false);
  });

  it('3. development cannot connect to production', () => {
    const devToProd = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'valid-anon-key-value'
    });
    assert.equal(devToProd.valid, false);
    assert.ok(devToProd.errors.some(e => e.includes('SAFETY BLOCK')));

    const devLocal = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_local_dev_key_12345'
    });
    assert.equal(devLocal.valid, true);

    const devStaging = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_staging_key_12345'
    });
    assert.equal(devStaging.valid, true);
  });

  it('4. swapped project configurations are rejected', () => {
    const prodPointingToStaging = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'disabled'
    });
    assert.equal(prodPointingToStaging.valid, false);

    const stagingPointingToProd = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'test'
    });
    assert.equal(stagingPointingToProd.valid, false);

    const swappedRefs = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PRODUCTION_PROJECT_REF: KNOWN_STAGING_PROJECT_REF,
      EXPO_PUBLIC_STAGING_PROJECT_REF: KNOWN_PRODUCTION_PROJECT_REF
    });
    assert.equal(swappedRefs.valid, false);
  });

  it('5. staging tools are inaccessible in production', () => {
    assert.throws(() => assertNonProductionForTesting('production', 'testing'), /SAFETY BLOCK/);
    assert.throws(
      () => assertTargetNotProduction('staging', KNOWN_PRODUCTION_PROJECT_REF, 'seed'),
      /SAFETY BLOCK/
    );
    assert.doesNotThrow(() =>
      assertTargetNotProduction('staging', KNOWN_STAGING_PROJECT_REF, 'seed')
    );

    const prodConfig = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_prod_valid_key_12345',
      EXPO_PUBLIC_PAYMENT_MODE: 'disabled'
    });
    assert.equal(prodConfig.config?.testingCenterAllowed, false);
    assert.equal(prodConfig.config?.launcherAllowed, false);
    assert.equal(prodConfig.config?.testAccountsAllowed, false);
    assert.equal(prodConfig.config?.environmentBadgeLabel, null);
  });

  it('6. production database reset is blocked by db-guard.mjs', () => {
    assert.throws(() => {
      execFileSync(process.execPath, [path.join(ROOT, 'scripts/db-guard.mjs'), 'reset'], {
        env: {
          ...process.env,
          APP_ENV: 'production',
          SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`
        },
        stdio: 'pipe'
      });
    });
  });

  it('7. production seed operations are blocked by seed-staging.mjs', () => {
    assert.throws(() => {
      execFileSync(process.execPath, [path.join(ROOT, 'scripts/seed-staging.mjs'), 'generate'], {
        env: {
          ...process.env,
          APP_ENV: 'production',
          SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`
        },
        stdio: 'pipe'
      });
    });
  });

  it('8. staging cannot use live payment keys and production cannot use test keys', () => {
    const stageLive = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'live'
    });
    assert.equal(stageLive.valid, false);

    const stageLiveKey = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_RAZORPAY_KEY_ID: 'rzp_live_abc123'
    });
    assert.equal(stageLiveKey.valid, false);

    const prodTestKey = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_RAZORPAY_KEY_ID: 'rzp_test_abc123'
    });
    assert.equal(prodTestKey.valid, false);
  });

  it('9. storage, package IDs, display names, deep-link schemes, badges, and intervals are isolated', () => {
    assert.equal(getStorageNamespace('customer', 'development'), 'trimly-dev-customer');
    assert.equal(getStorageNamespace('customer', 'staging'), 'trimly-staging-xqkpas-customer');
    assert.equal(getStorageNamespace('customer', 'production'), 'trimly-production-customer');

    assert.equal(getAndroidPackageId('customer', 'development'), 'com.quickcut.customer.dev');
    assert.equal(getAndroidPackageId('customer', 'staging'), 'com.quickcut.customer.staging');
    assert.equal(getAndroidPackageId('customer', 'production'), 'com.quickcut.customer');

    assert.equal(getAppDisplayName('customer', 'development'), 'Trimmly Dev');
    assert.equal(getAppDisplayName('customer', 'staging'), 'Trimmly Beta');
    assert.equal(getAppDisplayName('customer', 'production'), 'Trimmly');

    assert.equal(getAppScheme('customer', 'development'), 'quickcut-customer-dev');
    assert.equal(getAppScheme('customer', 'staging'), 'quickcut-customer-staging');
    assert.equal(getAppScheme('customer', 'production'), 'quickcut-customer');

    assert.equal(getEnvironmentBadgeMeta('development').label, 'DEV');
    assert.equal(getEnvironmentBadgeMeta('staging').label, 'BETA');
    assert.equal(getEnvironmentBadgeMeta('production').label, null);

    assert.equal(getMonitoringIntervalMinutes('development'), 30);
    assert.equal(getMonitoringIntervalMinutes('staging'), 15);
    assert.equal(getMonitoringIntervalMinutes('production'), 5);
  });

  it('10. invalid, conflicting, placeholder, insecure, and secret-key configs fail safely', () => {
    const conflict = validateEnvironmentConfig({
      APP_ENV: 'staging',
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key'
    });
    assert.equal(conflict.valid, false);
    assert.ok(conflict.errors.some(e => /Conflicting/i.test(e)));

    const placeholder = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'ENTER_STAGING_ANON_KEY_HERE'
    });
    assert.equal(placeholder.valid, false);

    const secretLeak = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_not_allowed'
    });
    assert.equal(secretLeak.valid, false);

    const insecureProd = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `http://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key'
    });
    assert.equal(insecureProd.valid, false);

    const publishableOk = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_STAGING_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_valid_format_12345',
      EXPO_PUBLIC_PAYMENT_MODE: 'test'
    });
    assert.equal(publishableOk.valid, true);
  });

  it('11. root and individual launchers use consistent single-source app entries and Release Readiness is honest', () => {
    const rootApp = fs.readFileSync(path.join(ROOT, 'App.js'), 'utf8');
    for (const rel of [
      './apps/customer/App',
      './apps/staff/App',
      './apps/owner/mobile/App',
      './apps/admin/mobile/App'
    ]) {
      assert.ok(rootApp.includes(rel), `Root launcher missing ${rel}`);
    }
    assert.ok(rootApp.includes('!isProd && __DEV__'));

    const grey = computeReleaseReadiness({
      totalTests: 0,
      passedTests: 0,
      failedTests: 0,
      criticalIssues: 0,
      highPriorityIssues: 0,
      envValid: true,
      migrationsVerified: false,
      paymentConfigVerified: false,
      untestedFeatures: 1
    });
    assert.equal(grey.status, 'GREY');
    assert.equal(grey.blockedForProduction, true);
    assert.equal(STAGING_CITIES.length, 8);
    assert.equal(DEFAULT_STAGING_SEED_TARGETS.salons, 20);
    assert.equal(DEFAULT_STAGING_SEED_TARGETS.customers, 50);
    assert.equal(DEFAULT_STAGING_SEED_TARGETS.owners, 20);
    assert.equal(DEFAULT_STAGING_SEED_TARGETS.staff, 60);
    assert.equal(STAGING_TEST_PERSONAS.length, 16);
    assert.ok(TEST_PAYMENT_BANNER.includes('No real money'));
  });

  it('12. production builds exclude TestingCenter via strict staging guard and isolated EAS channels', () => {
    const tcSrc = fs.readFileSync(
      path.join(ROOT, 'apps/admin/mobile/src/screens/More/TestingCenterScreen.tsx'),
      'utf8'
    );
    assert.ok(tcSrc.includes('if (!isStaging() || !isTestingAllowed())'));
    assert.ok(tcSrc.includes('KNOWN_PRODUCTION_PROJECT_REF'));

    const eas = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'));
    assert.equal(eas.build.development.channel, 'development');
    assert.equal(eas.build.staging.channel, 'staging');
    assert.equal(eas.build.production.channel, 'production');
    assert.equal(eas.build.staging.android.buildType, 'apk');
    assert.equal(eas.build.production.android.buildType, 'app-bundle');
  });
});
