import test from 'node:test';
import { WEBSITE_LINKS, productionDashboardUrl } from '../src/config/website';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_NAMES,
  BRAND,
  BRAND_NAME_UPPER,
  BRAND_WEBSITE,
  CASH_NAME,
  CREDITS_NAME,
  PLANNED_EMAILS,
  PLANNED_URLS,
  WALLET_NAME
} from '../src/constants/brand';
import {
  getAppDisplayName,
  getAppScheme,
  getAndroidPackageId,
  getStorageNamespace,
  KNOWN_PRODUCTION_PROJECT_REF,
  KNOWN_STAGING_PROJECT_REF
} from '../src/config/environment';
import { resolveNotificationPresentation } from '../../../apps/customer/src/utils/notificationCenter';

const root = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

test('public website links and environment separation for production dashboards', () => {
  assert.deepEqual(WEBSITE_LINKS, {
    home: 'https://trimmly.in',
    about: 'https://trimmly.in/about',
    help: 'https://trimmly.in/help',
    contact: 'https://trimmly.in/contact',
    terms: 'https://trimmly.in/terms',
    privacy: 'https://trimmly.in/privacy-policy'
  });
  for (const role of ['admin', 'owner'] as const) {
    assert.equal(productionDashboardUrl(role, null), null);
    assert.equal(
      productionDashboardUrl(role, {
        env: 'production',
        supabaseProjectRef: KNOWN_STAGING_PROJECT_REF
      }),
      null
    );
    assert.equal(
      productionDashboardUrl(role, {
        env: 'development',
        supabaseProjectRef: KNOWN_PRODUCTION_PROJECT_REF
      }),
      null
    );
    assert.equal(
      productionDashboardUrl(role, {
        env: 'staging',
        supabaseProjectRef: KNOWN_STAGING_PROJECT_REF
      }),
      null
    );
    assert.equal(
      productionDashboardUrl(role, {
        env: 'production',
        supabaseProjectRef: KNOWN_PRODUCTION_PROJECT_REF
      }),
      'https://' + role + '.trimmly.in'
    );
  }
});

test('Public names, wallet products and planned destinations', () => {
  assert.equal(BRAND.name, 'Trimmly');
  assert.equal(BRAND_NAME_UPPER, 'TRIMMLY');
  assert.equal(BRAND.tagline, 'Your style. Your time.');
  assert.equal(BRAND_WEBSITE, 'https://trimmly.in');
  assert.deepEqual(
    [WALLET_NAME, CASH_NAME, CREDITS_NAME],
    ['Trimmly Wallet', 'Trimmly Cash', 'Trimmly Credits']
  );
  assert.equal(Object.keys(PLANNED_EMAILS).length, 7);
  assert.equal(PLANNED_EMAILS.grievance, 'grievance@trimmly.in');
  assert.equal(PLANNED_URLS.cookies, 'https://trimmly.in/cookie-policy');
  for (const address of Object.values(PLANNED_EMAILS)) assert.match(address, /@trimmly\.in$/);
  for (const url of Object.values(PLANNED_URLS))
    assert.match(url, /^https:\/\/([a-z]+\.)?trimmly\.in(\/|$)/);
});

test('All twelve Expo labels agree with the shared config and retain their identities', () => {
  const previous = process.env.EXPO_PUBLIC_APP_ENV;
  try {
    for (const role of ['customer', 'staff', 'owner', 'admin'] as const) {
      const mobile = role === 'admin' || role === 'owner';
      const name = {
        customer: 'Trimmly',
        staff: 'Trimmly Staff',
        owner: 'Trimmly Owner',
        admin: 'Trimmly Admin'
      }[role];
      assert.equal(APP_NAMES[role], name);
      const file = require.resolve(
        path.join(root, 'apps', role, mobile ? 'mobile' : '', 'app.config.js')
      );
      for (const env of ['production', 'staging', 'development'] as const) {
        process.env.EXPO_PUBLIC_APP_ENV = env;
        delete require.cache[file];
        const { expo } = require(file);
        const suffix = { production: '', staging: ' Beta', development: ' Dev' }[env];
        const id = { production: '', staging: '.staging', development: '.dev' }[env];
        const namespace = {
          production: 'production',
          staging: 'staging-xqkpas',
          development: 'dev'
        }[env];
        assert.equal(expo.name, name + suffix);
        assert.equal(expo.name, getAppDisplayName(role, env));
        assert.equal(expo.slug, 'quickcut-' + role + (mobile ? '-mobile' : ''));
        assert.equal(expo.android.package, 'com.quickcut.' + role + id);
        assert.equal(expo.android.package, getAndroidPackageId(role, env));
        assert.equal(expo.scheme, 'quickcut-' + role + id.replace('.', '-'));
        assert.equal(expo.scheme, getAppScheme(role, env));
        assert.equal(getStorageNamespace(role, env), 'trimly-' + namespace + '-' + role);
        delete require.cache[file];
      }
    }
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
    else process.env.EXPO_PUBLIC_APP_ENV = previous;
  }
  assert.equal(KNOWN_PRODUCTION_PROJECT_REF, 'wdmnmkhtavqgfgcnxpdd');
  assert.equal(KNOWN_STAGING_PROJECT_REF, 'xqkpasezsdcjezwojpbc');
});

test('Dashboard titles and installed PWA names match', () => {
  for (const role of ['owner', 'admin'] as const) {
    const base = 'apps/' + role;
    assert.ok(
      read(base + '/index.html').includes('<title>Dashboard | ' + APP_NAMES[role] + '</title>')
    );
    const manifest = JSON.parse(read(base + '/public/manifest.webmanifest'));
    assert.equal(manifest.name, APP_NAMES[role]);
    assert.equal(manifest.short_name, APP_NAMES[role]);
  }
});

test('Known historical wallet alerts render with current branding without rewriting arbitrary content', () => {
  const row = Object.freeze({
    title: 'Trimly Wallet Credited',
    message: '₹25.00 added to your Trimly Wallet.',
    type: 'wallet_update',
    metadata: { event_key: 'wallet_topup:11ae0066-3577-4dc4-99ab-f3a682830399:captured' }
  });
  const rendered = resolveNotificationPresentation(row, 'wallet');
  assert.equal(rendered.title, 'Trimmly Wallet Credited');
  assert.equal(rendered.message, '₹25.00 added to your Trimmly Wallet.');
  assert.equal(
    resolveNotificationPresentation({ ...row, metadata: null }, 'wallet').message,
    row.message
  );
  assert.equal(
    resolveNotificationPresentation({ ...row, type: 'system_notice' }, 'updates').title,
    row.title
  );
  const dispatch = read('supabase/functions/dispatch/index.ts');
  assert.ok(dispatch.includes("title: 'Trimmly'"));
  assert.ok(dispatch.includes("channelId: 'quickcut-queue'"));
});
