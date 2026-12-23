import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  getAndroidPackageId,
  getAppDisplayName,
  getEnvironmentBadgeMeta,
  getMonitoringIntervalMinutes,
  getStorageNamespace,
  KNOWN_DEV_PROJECT_REF,
  KNOWN_PRODUCTION_PROJECT_REF,
  validateEnvironmentConfig
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');

describe('Trimly Development & Production Environment System', () => {
  it('blocks cross-environment Supabase connections, service_role leaks, and obsolete staging env values', () => {
    const devToProd = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key'
    });
    assert.equal(devToProd.valid, false);
    assert.ok(devToProd.errors.some(e => e.includes('SAFETY BLOCK')));

    const prodToDev = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_DEV_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key'
    });
    assert.equal(prodToDev.valid, false);

    const prodLocal = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key'
    });
    assert.equal(prodLocal.valid, false);

    const serviceRoleLeak = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_DEV_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'ey_service_role_secret'
    });
    assert.equal(serviceRoleLeak.valid, false);

    for (const obsolete of ['staging', 'stage', 'beta']) {
      const res = validateEnvironmentConfig({
        EXPO_PUBLIC_APP_ENV: obsolete,
        EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_DEV_PROJECT_REF}.supabase.co`,
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key'
      });
      assert.equal(res.valid, false, `Obsolete env "${obsolete}" must fail validation`);
      assert.ok(res.errors.some(e => /obsolete/i.test(e)));
    }
  });

  it('enforces payment mode isolation between development and production', () => {
    const devLive = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_DEV_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'live'
    });
    assert.equal(devLive.valid, false);

    const devLiveKey = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'development',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_DEV_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_RAZORPAY_KEY_ID: 'rzp_live_abc'
    });
    assert.equal(devLiveKey.valid, false);

    const prodSim = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'simulator'
    });
    assert.equal(prodSim.valid, false);

    const prodTestKey = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_RAZORPAY_KEY_ID: 'rzp_test_abc'
    });
    assert.equal(prodTestKey.valid, false);

    const validProd = validateEnvironmentConfig({
      EXPO_PUBLIC_APP_ENV: 'production',
      EXPO_PUBLIC_SUPABASE_URL: `https://${KNOWN_PRODUCTION_PROJECT_REF}.supabase.co`,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      EXPO_PUBLIC_PAYMENT_MODE: 'disabled'
    });
    assert.equal(validProd.valid, true);
    assert.equal(validProd.config?.launcherAllowed, false);
    assert.equal(validProd.config?.environmentBadgeLabel, null);
  });

  it('namespaces storage, package IDs, display names, badges, and monitoring intervals', () => {
    assert.equal(getStorageNamespace('customer', 'development'), 'trimly-dev-customer');
    assert.equal(getStorageNamespace('customer', 'production'), 'trimly-production-customer');

    assert.equal(getAndroidPackageId('customer', 'development'), 'com.quickcut.customer.dev');
    assert.equal(getAndroidPackageId('customer', 'production'), 'com.quickcut.customer');

    assert.equal(getAppDisplayName('customer', 'development'), 'Trimly Dev');
    assert.equal(getAppDisplayName('customer', 'production'), 'Trimly');

    assert.equal(getEnvironmentBadgeMeta('development').label, 'DEV');
    assert.equal(getEnvironmentBadgeMeta('production').label, null);

    assert.equal(getMonitoringIntervalMinutes('development'), 30);
    assert.equal(getMonitoringIntervalMinutes('production'), 5);
  });

  it('ensures staging-only files and EAS profile are completely removed', () => {
    for (const removed of [
      '.env.staging.example',
      'scripts/seed-staging.mjs',
      'apps/admin/mobile/src/screens/More/TestingCenterScreen.tsx',
      'packages/shared/src/utils/testingAndRelease.ts',
      'docs/STAGING_GUIDE.md',
      'supabase/staging/synthetic_reset.sql'
    ]) {
      assert.ok(!fs.existsSync(path.join(ROOT, removed)), `Staging artifact still exists: ${removed}`);
    }

    const eas = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'));
    assert.ok(eas.build.development);
    assert.ok(eas.build.production);
    assert.equal(eas.build.staging, undefined);
  });
});
