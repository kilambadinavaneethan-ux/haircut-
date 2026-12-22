import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  assertNonProductionForTesting,
  computeReleaseReadiness,
  DEFAULT_STAGING_SEED_TARGETS,
  getAndroidPackageId,
  getAppDisplayName,
  getEnvironmentBadgeMeta,
  getMonitoringIntervalMinutes,
  getStorageNamespace,
  STAGING_CITIES,
  STAGING_TEST_PERSONAS,
  TEST_PAYMENT_BANNER,
  validateEnvironmentConfig
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');

describe('Trimly Development / Staging / Production Environment System', () => {
  it('blocks cross-environment Supabase connections and service_role keys in client vars', () => {
    const stageToProd = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: 'https://prodref123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PRODUCTION_PROJECT_REF: 'prodref123'
    });
    assert.equal(stageToProd.valid, false);
    assert.ok(stageToProd.errors.some(e => e.includes('SAFETY BLOCK')));

    const prodToStage = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: 'https://stageref456.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_STAGING_PROJECT_REF: 'stageref456'
    });
    assert.equal(prodToStage.valid, false);

    const prodLocal = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key'
    });
    assert.equal(prodLocal.valid, false);

    const serviceRoleLeak = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: 'https://stageref456.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'ey_service_role_secret'
    });
    assert.equal(serviceRoleLeak.valid, false);
  });

  it('enforces payment mode isolation between staging and production', () => {
    const stageLive = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: 'https://stageref456.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'live'
    });
    assert.equal(stageLive.valid, false);

    const stageLiveKey = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_SUPABASE_URL: 'https://stageref456.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_RAZORPAY_KEY_ID: 'rzp_live_abc'
    });
    assert.equal(stageLiveKey.valid, false);

    const prodSim = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: 'https://prodref123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'simulator'
    });
    assert.equal(prodSim.valid, false);

    const prodTestKey = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: 'https://prodref123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_RAZORPAY_KEY_ID: 'rzp_test_abc'
    });
    assert.equal(prodTestKey.valid, false);

    const validProd = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: 'https://prodref123.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'disabled',
      EXPO_PUBLIC_PRODUCTION_PROJECT_REF: 'prodref123',
      EXPO_PUBLIC_STAGING_PROJECT_REF: 'stageref456'
    });
    assert.equal(validProd.valid, true);
    assert.equal(validProd.config?.testingCenterAllowed, false);
    assert.equal(validProd.config?.launcherAllowed, false);
    assert.equal(validProd.config?.environmentBadgeLabel, null);
  });

  it('namespaces storage, package IDs, display names, badges, and monitoring intervals', () => {
    assert.equal(getStorageNamespace('customer', 'development'), 'trimly-dev-customer');
    assert.equal(getStorageNamespace('customer', 'staging'), 'trimly-staging-customer');
    assert.equal(getStorageNamespace('customer', 'production'), 'trimly-production-customer');

    assert.equal(getAndroidPackageId('customer', 'development'), 'com.quickcut.customer.dev');
    assert.equal(getAndroidPackageId('customer', 'staging'), 'com.quickcut.customer.staging');
    assert.equal(getAndroidPackageId('customer', 'production'), 'com.quickcut.customer');

    assert.equal(getAppDisplayName('customer', 'development'), 'Trimly Dev');
    assert.equal(getAppDisplayName('customer', 'staging'), 'Trimly Beta');
    assert.equal(getAppDisplayName('customer', 'production'), 'Trimly');

    assert.equal(getEnvironmentBadgeMeta('development').label, 'DEV');
    assert.equal(getEnvironmentBadgeMeta('staging').label, 'STAGING');
    assert.equal(getEnvironmentBadgeMeta('production').label, null);

    assert.equal(getMonitoringIntervalMinutes('development'), 30);
    assert.equal(getMonitoringIntervalMinutes('staging'), 15);
    assert.equal(getMonitoringIntervalMinutes('production'), 5);
  });

  it('evaluates Release Readiness honestly and blocks testing endpoints in production', () => {
    const noData = computeReleaseReadiness({
      totalTests: 0,
      passedTests: 0,
      failedTests: 0,
      criticalIssues: 0,
      highPriorityIssues: 0,
      envValid: true,
      migrationsVerified: false,
      paymentConfigVerified: false,
      untestedFeatures: 10
    });
    assert.equal(noData.status, 'GREY');
    assert.equal(noData.blockedForProduction, true);
    assert.equal(noData.passRatePercent, null);

    const green = computeReleaseReadiness({
      totalTests: 100,
      passedTests: 100,
      failedTests: 0,
      criticalIssues: 0,
      highPriorityIssues: 0,
      envValid: true,
      migrationsVerified: true,
      paymentConfigVerified: true,
      untestedFeatures: 0
    });
    assert.equal(green.status, 'GREEN');
    assert.equal(green.blockedForProduction, false);

    assert.throws(() => assertNonProductionForTesting('production', 'seed'), /SAFETY BLOCK/);
    assert.doesNotThrow(() => assertNonProductionForTesting('staging', 'seed'));

    assert.equal(STAGING_CITIES.length, 8);
    assert.equal(STAGING_TEST_PERSONAS.length, 16);
    assert.equal(DEFAULT_STAGING_SEED_TARGETS.customers, 100);
    assert.ok(TEST_PAYMENT_BANNER.includes('No real money'));
  });

  it('ships env templates, eas.json, app.config.js overlays, and all 7 operational guides', () => {
    for (const rel of [
      '.env.development.example',
      '.env.staging.example',
      '.env.production.example',
      'eas.json',
      'apps/customer/app.config.js',
      'apps/staff/app.config.js',
      'apps/owner/mobile/app.config.js',
      'apps/admin/mobile/app.config.js',
      'scripts/check-env.mjs',
      'scripts/run-with-env.mjs',
      'scripts/db-guard.mjs',
      'scripts/seed-staging.mjs',
      'docs/ENVIRONMENT_SETUP.md',
      'docs/STAGING_GUIDE.md',
      'docs/PRODUCTION_GUIDE.md',
      'docs/DATABASE_MIGRATION_GUIDE.md',
      'docs/TESTING_CHECKLIST.md',
      'docs/RELEASE_CHECKLIST.md',
      'docs/ROLLBACK_GUIDE.md'
    ]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
    }
  });
});
