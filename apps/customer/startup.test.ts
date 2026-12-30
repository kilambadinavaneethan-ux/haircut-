import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {
  getStorageNamespace,
  type AppEnvironment
} from '../../packages/shared/src/config/environment';

const source = readFileSync('apps/customer/src/screens/Auth/onboardingStorage.ts', 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;

// Simulate a process restart against the same on-device files. The native storage
// adapter uses the key as a filename without implicitly adding a namespace.
function boot(
  files = new Map<string, string>(),
  env: AppEnvironment = 'development',
  offlineStorage = false
) {
  const app = {} as typeof import('./src/screens/Auth/onboardingStorage');
  const imports: Record<string, unknown> = {
    '@quickcut/shared': { getStorageNamespace: (app: 'customer') => getStorageNamespace(app, env) },
    '../../services/supabaseStorage': {
      customerSupabaseStorage: {
        async getItem(key: string) {
          if (offlineStorage) throw Error('Storage unavailable');
          return files.get(key) ?? null;
        },
        async setItem(key: string, value: string) {
          if (offlineStorage) throw Error('Storage unavailable');
          files.set(key, value);
        }
      }
    }
  };
  new Function('exports', 'require', code)(app, (id: string) => imports[id]);
  return app;
}

test('a fresh installation waits for both reads, then introduces Trimmly before auth', async () => {
  const app = boot();
  assert.equal(app.startupRoute(true, false, null), 'pending');
  assert.equal(app.startupRoute(false, false, null), 'pending');
  assert.equal(app.startupRoute(true, false, false), 'pending');
  assert.equal(app.startupRoute(false, false, await app.hasCompletedCustomerOnboarding()), 'intro');
});

test('a restored session bypasses startup reads, even with an offline profile request', () => {
  const app = boot();
  for (const completed of [true, false, null]) {
    assert.equal(app.startupRoute(true, true, completed), 'customer');
    assert.equal(app.startupRoute(false, true, completed), 'customer');
  }
});

test('Get Started selects registration, while Skip and Sign In select login', () => {
  const app = boot();
  assert.equal(app.introAuthMode('start'), 'signup');
  assert.equal(app.introAuthMode('skip'), 'signin');
  assert.equal(app.introAuthMode('signin'), 'signin');
});

test('completion survives restarts, repeated taps and logout within its customer environment', async () => {
  const files = new Map<string, string>();
  for (const env of ['development', 'staging', 'production'] as const) {
    const app = boot(files, env);
    assert.equal(await app.hasCompletedCustomerOnboarding(), false);
    await Promise.all([
      app.markCustomerOnboardingCompleted(),
      app.markCustomerOnboardingCompleted()
    ]);
    const reopened = boot(files, env);
    const done = await reopened.hasCompletedCustomerOnboarding();
    assert.equal(done, true);
    assert.equal(reopened.startupRoute(false, true, done), 'customer');
    assert.equal(reopened.startupRoute(false, false, done), 'auth');
  }
  assert.equal(files.size, 3);
});

test('a failed local read or write never blocks login', async () => {
  const app = boot(new Map(), 'staging', true);
  assert.equal(app.startupRoute(false, false, await app.hasCompletedCustomerOnboarding()), 'auth');
  await assert.doesNotReject(app.markCustomerOnboardingCompleted());
});

test('Settings replay stays in About, with the same local close action for Back and Finish', () => {
  const about = readFileSync(
    'apps/customer/src/screens/Profile/ProfileSettingsSections.tsx',
    'utf8'
  )
    .split('export function AboutQuickCutView')[1]
    .split('interface AccountManagementViewProps')[0];
  assert.ok(about.includes('Replay Introduction'));
  assert.ok(about.includes('onRequestClose={closeReplay}'));
  assert.ok(about.includes('replay onFinish={closeReplay}'));
  assert.doesNotMatch(about, /signOut|onAuthSuccess|markCustomerOnboardingCompleted|removeItem/);
});
