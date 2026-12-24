import { readFileSync } from 'node:fs';
import { build } from 'vite';
import { createRequire } from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../.system_generated/package.json', import.meta.url))(
  'playwright-core'
);
const sizes = [
  [320, 568],
  [360, 640],
  [360, 800],
  [375, 812],
  [390, 844],
  [412, 915],
  [430, 932],
  [600, 960],
  [768, 1024],
  [1024, 1366],
  [1366, 768]
];
// Replace dashboard state only inside an in-memory test build. No server or credentials.
function fixture(role) {
  return `import {useState} from 'react'
import {calculateReport} from '@quickcut/shared'
export function use${role}WebDashboard(){
 const [activeTab,setActiveTab]=useState(location.hash.slice(1))
 const [open,setOpen]=useState(false)
 const [notificationsOpen,setNotificationsOpen]=useState(false)
 const [serviceModalOpen,setServiceModalOpen]=useState(false)
 const user=activeTab==='auth'?null:{id:'sample',admin_scope:'super_admin',role:'admin',full_name:'பயிற்சி நிர்வாகி Example Administrator',email:'user@example.invalid'}
 const service={id:'service',name:'Haircut and beard styling with shampoo and conditioning',price:150,avg_minutes:20,is_active:true}
 const queue=[{id:'ticket',queue_number:153,status:'waiting',service_id:'service',service,guest_name:'நீண்ட பெயர் Example Customer',is_walkin:true,created_at:new Date().toISOString(),final_price_paise:15000,fee_paise:500}]
 return {activeTab,setActiveTab,sessionUser:user,currentProfile:user,currentUser:user,mobileMenuOpen:open,mobileSidebarOpen:open,setMobileMenuOpen:setOpen,setMobileSidebarOpen:setOpen,notificationsOpen,setNotificationsOpen,serviceModalOpen,setServiceModalOpen,shops:[],profiles:user?[user]:[],services:[service],queueEntries:queue,tickets:[],logs:[],staff:[],appointments:[],overdueAppointments:[],barbers:[],staffServices:[],liveQueue:queue,filteredLiveQueue:queue,queueFilter:'all',period:'7d',statistics:calculateReport([])}
}`;
}
const browser = await chromium.launch({
  channel: process.env.LAYOUT_BROWSER || 'chrome',
  headless: true
});
const failures = [];
try {
  for (const app of ['owner', 'admin']) {
    const role = app === 'admin' ? 'Admin' : 'Owner';
    const result = await build({
      root: path.resolve('apps', app),
      configFile: false,
      envFile: false,
      logLevel: 'error',
      plugins: [
        {
          name: 'fixture',
          enforce: 'pre',
          load(id) {
            if (id.endsWith('use' + role + 'WebDashboard.ts')) return fixture(role);
          }
        }
      ],
      build: { write: false, minify: false }
    });
    const outputs = (Array.isArray(result) ? result : [result]).flatMap(chunk => chunk.output);
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    page.setDefaultTimeout(4000);
    page.on('pageerror', err => failures.push(err.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const name = url.pathname.slice(1) || 'index.html';
      if (url.hostname === 'layout.invalid' && /^trimly-[a-z-]+\.png$/.test(name))
        return route.fulfill({
          body: readFileSync('apps/' + app + '/public/' + name),
          contentType: 'image/png'
        });
      const file = outputs.find(f => f.fileName === name);
      if (url.hostname !== 'layout.invalid' || !file) return route.abort();
      return route.fulfill({
        body: file.code ?? file.source,
        contentType: name.endsWith('js')
          ? 'text/javascript'
          : name.endsWith('css')
            ? 'text/css'
            : 'text/html'
      });
    });
    for (const tab of app === 'admin'
      ? ['auth', 'overview', 'accounts']
      : ['auth', 'overview', 'queue', 'services']) {
      await page.goto('https://layout.invalid/?view=' + tab + '#' + tab);
      await page.waitForSelector('#root > *').catch(() => console.log('Blank', app, tab, failures));
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(
          () =>
            new Promise(done =>
              requestAnimationFrame(() => requestAnimationFrame(() => done(true)))
            )
        );
        const metrics = await page.evaluate(() => {
          const overflow = document.documentElement.scrollWidth - innerWidth;
          const text = document.body.innerText.trim();
          const drawer =
            document.querySelector('[aria-label="Open navigation"]')?.getBoundingClientRect()
              .width > 0;
          const tall = [...document.querySelectorAll('header button,.badge')].some(
            el => el.getBoundingClientRect().height > 90
          );
          const clipped = [
            ...document.querySelectorAll(
              'main, header, button, input, select, h1, h2, h3, form, .admin-card'
            )
          ]
            .filter(e => {
              const box = e.getBoundingClientRect();
              return (
                box.width &&
                (box.right > innerWidth + 1 || box.left < -1) &&
                !e.closest('#portal-navigation,[aria-hidden=true]')
              );
            })
            .map(e => e.tagName + ' ' + e.textContent.slice(0, 32));
          return { tall, overflow, drawer, blank: !text, clipped };
        });
        if (
          metrics.tall ||
          metrics.overflow > 1 ||
          metrics.blank ||
          metrics.clipped.length ||
          (tab !== 'auth' && metrics.drawer !== width < 1024)
        )
          failures.push({ app, tab, width, ...metrics });
        if (width === 320 && tab === 'overview' && metrics.drawer) {
          await page.getByLabel('Open navigation').click();
          await page.locator('.nav-backdrop').waitFor({ state: 'attached' });
          await page.keyboard.press('Escape');
          await page.locator('.nav-backdrop').waitFor({ state: 'detached' });
        }
        if (process.env.LAYOUT_CAPTURE && width === 320)
          await page.screenshot({ path: '.system_generated/' + app + '-' + tab + '.png' });
      }
      console.log(app, tab, sizes.length, 'viewports', failures.length, 'issues so far');
    }
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failures.slice(0, 8));
assert.equal(failures.length, 0);
