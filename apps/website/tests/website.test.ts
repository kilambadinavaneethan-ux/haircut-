import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicConfig } from '../src/settings';
import { policies, routes, resolvePath } from '../src/routes';
import { isPublic } from '../src/pages/Policy';
import { validate, submit } from '../src/forms/validation';
import { activeGoogleProfile } from '../../dashboard-shared/googleWeb';

test('Google sessions require an active profile for the requested site', () => {
  for (const audience of ['owner', 'customer'] as const) {
    assert.equal(activeGoogleProfile(null, audience), false);
    for (const role of ['admin', 'owner', 'customer']) {
      for (const account_state of ['active', 'suspended', null]) {
        assert.equal(
          activeGoogleProfile({ role, account_state }, audience),
          role === audience && account_state === 'active'
        );
      }
    }
  }
});

const stageUrl = 'https://xqkpasezsdcjezwojpbc.supabase.co';
const prodUrl = 'https://wdmnmkhtavqgfgcnxpdd.supabase.co';
test('offline by default, no unverified contact or owner destination', () => {
  const config = publicConfig({});
  assert.deepEqual(config.business, { brandName: 'Trimmly' });
  for (const k of ['url', 'key', 'owner', 'android', 'ios'] as const) assert.equal(config[k], '');
  assert.equal(config.enabled, false);
  assert.equal(config.indexed, false);
  assert.throws(() => publicConfig({ VITE_ENABLE_ENQUIRIES: 'true' }));
});
test('reject cross-environment projects and secret or legacy browser keys', () => {
  for (const [stage, url] of [
    ['development', prodUrl],
    ['staging', prodUrl],
    ['production', stageUrl],
    ['production', prodUrl + '.invalid']
  ]) {
    assert.throws(() => publicConfig({ VITE_APP_ENV: stage, VITE_SUPABASE_URL: url }));
  }
  assert.throws(() => publicConfig({ VITE_SUPABASE_PUBLISHABLE_KEY: 'not-a-publishable-key' }));
  assert.throws(() => publicConfig({ VITE_PLAY_STORE_URL: 'javascript:bad' }));
  assert.equal(
    publicConfig({ VITE_APP_ENV: 'staging', VITE_SUPABASE_URL: stageUrl }).url,
    stageUrl
  );
});
test('preview branches cannot use production mode or index the site', () => {
  const base = {
    CF_PAGES: '1',
    CF_PAGES_BRANCH: 'preview',
    WEBSITE_PRODUCTION_BRANCH: 'release',
    VITE_ENABLE_PUBLIC_INDEXING: 'true'
  };
  assert.throws(() => publicConfig({ ...base, VITE_APP_ENV: 'production' }));
  assert.equal(publicConfig({ ...base, VITE_APP_ENV: 'staging' }).indexed, false);
  assert.equal(
    publicConfig({ ...base, VITE_APP_ENV: 'production', CF_PAGES_BRANCH: 'release' }).indexed,
    true
  );
});
test('owner login is separate from indexing and never opens a staging dashboard', () => {
  const prod = { VITE_APP_ENV: 'production', VITE_ENABLE_PUBLIC_INDEXING: 'true' };
  assert.equal(publicConfig(prod).owner, '');
  assert.equal(
    publicConfig({ VITE_APP_ENV: 'staging', VITE_OWNER_LOGIN_VERIFIED: 'true' }).owner,
    ''
  );
  const verified = publicConfig({ VITE_APP_ENV: 'production', VITE_OWNER_LOGIN_VERIFIED: 'true' });
  assert.equal(verified.owner, 'https://owner.trimmly.in');
  assert.equal(verified.indexed, false);
  const pages = {
    ...prod,
    CF_PAGES: '1',
    CF_PAGES_BRANCH: 'main',
    WEBSITE_PRODUCTION_BRANCH: 'main',
    VITE_SUPABASE_URL: prodUrl,
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture'
  };
  assert.equal(publicConfig(pages).owner, verified.owner);
  assert.equal(publicConfig({ ...pages, VITE_OWNER_LOGIN_VERIFIED: 'false' }).owner, '');
  assert.equal(publicConfig({ ...pages, VITE_SUPABASE_URL: '' }).owner, '');
});
test('clean routes, unique metadata, no admin links or demo network activity', () => {
  assert.equal(new Set(Object.values(routes).map(([title]) => title)).size, 13);
  assert.equal(new Set(Object.values(routes).map(([, description]) => description)).size, 13);
  assert.equal(Object.keys(policies).length, 5);
  for (const path of Object.keys(routes)) assert.equal(resolvePath(path + '/'), path);
  assert.equal(resolvePath('/not-here'), '/404');
  assert.doesNotMatch(
    readFileSync(new URL('../src/components/Chrome.tsx', import.meta.url), 'utf8'),
    /admin/i
  );
  assert.doesNotMatch(
    readFileSync(new URL('../src/components/Demo.tsx', import.meta.url), 'utf8'),
    /fetch\(|supabase|payment_id/i
  );
});
test('published legal content requires correct type, explicit review and effective dates', () => {
  const doc = {
    doc_type: 'privacy_policy',
    title_en: 'Policy',
    summary_en: '',
    body_en: 'Approved text',
    version: '1.0',
    published_at: '2025-01-01',
    effective_at: '2025-02-01',
    is_legal_reviewed: true,
    status: 'published'
  };
  const now = Date.parse('2025-03-01');
  assert.equal(isPublic(doc, 'privacy_policy', now), true);
  const owner = { ...doc, is_legal_reviewed: false, is_owner_approved: true };
  assert.equal(isPublic(owner, 'privacy_policy', now), true);
  assert.equal(isPublic({ ...owner, status: 'draft' }, 'privacy_policy', now), false);
  for (const change of [
    { doc_type: 'cookie_policy' },
    { effective_at: '2026-01-01' },
    { published_at: 'invalid' },
    { status: 'draft' },
    { status: 'archived' },
    { version: '' },
    { body_en: null },
    { is_legal_reviewed: false }
  ])
    assert.equal(isPublic({ ...doc, ...change }, 'privacy_policy', now), false);
});
const valid = {
  category: 'booking',
  name: 'Sample Visitor',
  contactMethod: 'email',
  contact: 'person@example.org',
  message: 'A sample enquiry for testing',
  consent: true,
  website: ''
};
test('all six categories, email, phone, consent and partnership rules', () => {
  for (const category of ['booking', 'general', 'payment', 'refund', 'privacy', 'partnership'])
    assert.deepEqual(validate({ ...valid, category, salonName: 'Example Salon' }), {});
  for (const change of [
    { name: '' },
    { category: 'invalid' },
    { category: 'partnership' },
    { message: 'short' },
    { contact: 'invalid' },
    { contactMethod: 'phone', contact: '123' },
    { consent: false }
  ])
    assert.ok(Object.keys(validate({ ...valid, ...change })).length);
  assert.deepEqual(validate({ ...valid, contactMethod: 'phone', contact: '+91 12345 67890' }), {});
});
test('only an accepted HTTP 201 with a reference confirms receipt', async t => {
  const reference = '11111111-1111-4111-8111-111111111111';
  const request = () =>
    submit('https://example.invalid', valid, 'mock', new AbortController().signal);
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ accepted: true, reference }, { status: 201 })
  );
  assert.equal(await request(), reference);
  for (const status of [200, 400, 403, 429, 503]) {
    mock.mock.mockImplementation(async () =>
      Response.json({ accepted: true, reference }, { status })
    );
    await assert.rejects(request());
  }
  mock.mock.mockImplementation(async () => Response.json({ accepted: true }, { status: 201 }));
  await assert.rejects(request());
});
