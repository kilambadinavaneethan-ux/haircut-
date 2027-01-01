// Run from the monorepo root after building. Serve the actual dist files in memory.
/* global document, innerWidth, getComputedStyle, window, console, process, URL */
(async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { default: assert } = await import('node:assert/strict');
  const { createRequire } = await import('node:module');
  const qa = createRequire(path.resolve('.system_generated/package.json'));
  const { chromium } = qa('playwright-core');
  const dir = path.resolve('.system_generated/website');
  const site = 'http://localhost:4174';
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce', colorScheme: 'light' });
    page.setDefaultTimeout(5000);
    const failures = [],
      links = new Set(),
      ids = new Set(),
      violations = [];
    page.on('pageerror', e => failures.push(e.message.slice(0, 160)));
    page.on('console', e => {
      if (e.type() === 'error' && !e.text().includes('404')) failures.push(e.text().slice(0, 130));
    });
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin !== site || route.request().method() !== 'GET') {
        failures.push('Unexpected request');
        return route.abort();
      }
      const base = path.resolve('apps/website/dist');
      if (route.request().url() === site + '/axe.min.js')
        return route.fulfill({ path: qa.resolve('axe-core/axe.min.js') });
      let name = new URL(route.request().url()).pathname.slice(1) || 'index';
      if (!path.extname(name)) name += '.html';
      const file = path.resolve(base, name);
      if (!file.startsWith(base + path.sep)) return route.abort();
      if (!fs.existsSync(file))
        return route.fulfill({ status: 404, path: path.join(base, '404.html') });
      const csp = fs
        .readFileSync(path.join(base, '_headers'), 'utf8')
        .match(/Content-Security-Policy: (.+)/)[1];
      return route.fulfill({ path: file, headers: { 'content-security-policy': csp } });
    });
    const routes = fs
      .readdirSync('apps/website/dist')
      .filter(f => f.endsWith('.html'))
      .map(f => (f === 'index.html' ? '/' : f === '404.html' ? '/missing' : '/' + f.slice(0, -5)));
    const screen = async name => page.screenshot({ path: path.join(dir, name + '.png') });
    const widths = [
      320, 375, 390, 430, 768, 1024, 1150, 1151, 1200, 1240, 1280, 1281, 1366, 1440, 1920
    ];
    const check = async label => {
      const result = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        wrapped: [...document.querySelectorAll('.top nav a, .top .btn')]
          .filter(el => {
            // Measure the text itself, independent of the minimum tap target height.
            const range = document.createRange();
            range.selectNodeContents(el);
            return (
              range.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight) + 1
            );
          })
          .map(el => el.textContent),
        bad: [...document.images].filter(i => i.complete && !i.naturalWidth).map(i => i.src),
        headings: document.querySelectorAll('h1').length
      }));
      if (
        result.overflow > 0 ||
        result.wrapped.length ||
        result.bad.length ||
        result.headings !== 1
      )
        failures.push([label, result]);
    };
    for (const url of routes) {
      const res = await page.goto(site + url);
      assert.equal(res.status(), url === '/missing' ? 404 : 200, url);
      assert.match(await page.title(), /Trimmly/);
      assert.equal(
        await page.locator('meta[name=robots]').getAttribute('content'),
        'noindex,nofollow'
      );
      for (const id of await page.locator('[id]').evaluateAll(ns => ns.map(n => n.id)))
        ids.add(url + '#' + id);
      for (const href of await page
        .locator('a')
        .evaluateAll(ns => ns.filter(n => n.protocol !== 'mailto:').map(n => n.pathname + n.hash)))
        links.add(href);
      await page.evaluate(async () => {
        await Promise.all(
          [...document.images].map(i => {
            i.loading = 'eager';
            return i.decode();
          })
        );
      });
      await page.addScriptTag({ url: site + '/axe.min.js' });
      for (const theme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: theme });
        for (const width of widths) {
          await page.setViewportSize({ width, height: width < 500 ? 860 : 960 });
          await check([url, theme, width]);
          if (
            url === '/' &&
            ((theme === 'light' && [320, 390, 768, 1200, 1280, 1366, 1440].includes(width)) ||
              (theme === 'dark' && width === 390))
          )
            await screen(theme + '-' + width);
        }
        const issues = await page.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: {
                type: 'tag',
                values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
              }
            })
          ).violations.map(v => [v.id, v.nodes.map(n => n.target)])
        );
        if (issues.length) violations.push({ url, theme, issues });
      }
    }
    for (const link of links)
      if (link.includes('#') ? !ids.has(link) : !routes.includes(link))
        failures.push('Broken ' + link);
    console.log(
      'routes',
      routes.length,
      'links',
      links.size,
      'viewport/theme cases',
      routes.length * widths.length * 2
    );
    console.log(
      'issues',
      JSON.stringify(violations).slice(0, 1300),
      'errors',
      JSON.stringify(failures).slice(0, 600)
    );
    await page.setViewportSize({ width: 390, height: 845 });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(site);
    const button = name => page.getByRole('button', { name, exact: true });
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip to content');
    await button('Open navigation').click();
    await page.keyboard.press('Escape');
    assert.ok(await button('Open navigation').isVisible());
    await button('Get the App').click();
    assert.ok(await page.getByRole('dialog').isVisible());
    await page.keyboard.press('Escape');
    await button('Download App').click();
    await page.getByRole('link', { name: 'Try the interactive demo →' }).click();
    await button('Advance queue →').click();
    assert.match(await page.locator('.phone').innerText(), /6 min wait/);
    await button('Advance queue →').click();
    assert.match(await page.locator('.phone').innerText(), /Your turn/);
    await button('Restart demo ↻').click();
    await button('Book ahead').click();
    await page.getByLabel('Stylist').selectOption('Karthik');
    await button('Preview appointment').click();
    assert.match(await page.locator('.phone').innerText(), /Karthik/);
    await page.locator('summary').first().click();
    assert.ok(await page.locator('details[open]').isVisible());
    await page.locator('.top button[title]').click();
    await page.locator('.top button[title]').click();
    await page.reload();
    await page.waitForSelector('html[data-theme=dark]');
    await page.goto(site + '/contact');
    for (const address of ['contact@trimmly.in', 'support@trimmly.in']) {
      assert.ok(await page.locator('footer a[href="mailto:' + address + '"]').isVisible());
    }
    // Capture the compose URL locally. Never send fixture data to Gmail.
    await page.evaluate(() => {
      window.drafts = [];
      window.open = url => window.drafts.push(url);
    });
    await button('Submit').click();
    assert.ok(await page.locator('#name-error').isVisible());
    assert.equal(await page.evaluate(() => window.drafts.length), 0);
    await page.getByLabel('Enquiry type').selectOption('booking');
    await page.getByLabel('Your name').fill('Sample Visitor');
    await page.getByLabel('Email address').fill('person@example.org');
    await page.getByLabel('Message').fill('Booking issue & refund?\n#123 + details');
    await page.getByRole('checkbox').check();
    await button('Submit').click();
    const draft = new URL(await page.evaluate(() => window.drafts[0]));
    assert.equal(draft.origin + draft.pathname, 'https://mail.google.com/mail/');
    assert.equal(draft.searchParams.get('to'), 'support@trimmly.in');
    assert.equal(draft.searchParams.get('su'), 'Trimmly — Booking support');
    const body = draft.searchParams.get('body');
    for (const field of [
      'Sample Visitor',
      'person@example.org',
      'Booking issue & refund?\n#123 + details',
      'Preferred reply: Email'
    ])
      assert.ok(body.includes(field));
    assert.match(await page.getByRole('alert').innerText(), /click Send in Gmail/);
    await page.goto(site + '/partner');
    await button('Check form only').click();
    assert.ok(await page.locator('#salonName-error').isVisible());
    await page.goto(site + '/privacy-policy');
    assert.match(await page.locator('article').innerText(), /unavailable/);
    await page.goto(site);
    await page.setViewportSize({ width: 1366, height: 835 });
    await page.locator('#demo').scrollIntoViewIfNeeded();
    await page.locator('#demo').screenshot({ path: path.join(dir, 'demo.png') });
    console.log('Interactions completed');
    assert.deepEqual(failures, []);
    assert.deepEqual(violations, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
