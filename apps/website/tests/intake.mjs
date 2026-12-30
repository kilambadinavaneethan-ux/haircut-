// Offline browser integration using synthetic policy, Turnstile and HTTP responses.
import { build } from 'vite';
import console from 'node:console';
import process from 'node:process';
import { URL } from 'node:url';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const qa = createRequire(resolve('.system_generated/package.json'));
const { chromium } = qa('playwright-core');
const origin = 'http://127.0.0.1:54321';
const dir = resolve('.system_generated/website-fixture');
Object.assign(process.env, {
  VITE_APP_ENV: 'development',
  VITE_SUPABASE_URL: origin,
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_offline',
  VITE_ENABLE_ENQUIRIES: 'true',
  VITE_TURNSTILE_SITE_KEY: 'fixture'
});
const root = resolve('apps/website');
process.chdir(root);
await build({ root, build: { outDir: dir, emptyOutDir: false }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(4500);
  let published = false;
  let sent = 0;
  const reference = '12345678-1111-4111-8111-111111111111';
  await page.route('**/*', route => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.hostname === 'challenges.cloudflare.com')
      return route.fulfill({
        contentType: 'application/javascript',
        body: "window.turnstile={render:(el,c)=>{c.callback('fixture');return 'id'},remove:()=>{}};"
      });
    if (u.origin !== origin) return route.abort();
    if (u.pathname === '/rest/v1/rpc/website_published_policy')
      return route.fulfill({
        json: {
          doc_type: 'privacy_policy',
          title_en: 'Example',
          body_en: 'Fixture only',
          summary_en: 'Example',
          version: '1',
          effective_at: '2020-01-01',
          published_at: '2020-01-01',
          status: published ? 'published' : 'draft',
          is_legal_reviewed: true
        }
      });
    if (u.pathname === '/functions/v1/website-enquiry') {
      assert.equal(req.postDataJSON().turnstileToken, 'fixture');
      return route.fulfill({
        status: ++sent === 1 ? 429 : 201,
        json: { accepted: true, reference }
      });
    }
    return route.fulfill({
      path: resolve(dir, u.pathname === '/contact' ? 'index.html' : u.pathname.slice(1))
    });
  });
  await page.goto(origin + '/contact');
  await page.getByText('Check form only').waitFor();
  assert.equal(sent, 0);
  published = true;
  await page.reload();
  const send = page.getByRole('button', { name: /Send enquiry/ });
  await send.waitFor();
  await page.getByLabel('Your name').fill('Offline Fixture');
  await page.getByLabel('Email address').fill('person@example.org');
  await page.getByLabel('Message').fill('Offline sample only.');
  await page.getByRole('checkbox').check();
  await send.click();
  await page.getByText(/Too many enquiries/).waitFor();
  assert.equal(await page.getByText(reference).count(), 0);
  await send.click();
  await page.getByText(reference).waitFor();
  assert.equal(sent, 2);
  console.log('PASS draft gate, published policy, rate limit, retry, accepted reference');
} finally {
  await browser.close();
}
