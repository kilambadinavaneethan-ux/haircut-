import { createClient } from '@supabase/supabase-js';
import ts from 'typescript';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(process.cwd());

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('official bundled Trimmly customer auth logo assets exist and are valid PNGs', () => {
  const files = [
    'apps/customer/assets/branding/trimly-logo-transparent.png',
    'apps/customer/assets/branding/trimly-logo-original.png',
    'apps/customer/assets/branding/trimly-splash.png'
  ];
  for (const rel of files) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing asset: ${rel}`);
    const buf = fs.readFileSync(full);
    assert.ok(buf.length > 10_000, `Asset unexpectedly small: ${rel} (${buf.length} bytes)`);
    // PNG magic signature
    assert.deepEqual(
      [buf[0], buf[1], buf[2], buf[3]],
      [0x89, 0x50, 0x4e, 0x47],
      `Asset is not a valid PNG: ${rel}`
    );
  }
});

test('Customer native splash and fallback use the same chocolate background and original mark', () => {
  const appJson = JSON.parse(readText('apps/customer/app.json')) as {
    expo: {
      splash: { backgroundColor: string; image: string };
      plugins: (string | [string, { backgroundColor: string; image: string }])[];
      android: { adaptiveIcon: { backgroundColor: string } };
    };
  };
  assert.equal(appJson.expo.splash.backgroundColor, '#3D2118');
  assert.equal(appJson.expo.splash.image, './assets/onboarding/trimly-mark.png');
  const plugin = appJson.expo.plugins.find(p => Array.isArray(p) && p[0] === 'expo-splash-screen');
  assert.ok(Array.isArray(plugin));
  assert.equal(plugin[1].backgroundColor, appJson.expo.splash.backgroundColor);
  assert.equal(plugin[1].image, appJson.expo.splash.image);
  assert.equal(appJson.expo.android.adaptiveIcon.backgroundColor, '#371A14');
});

test('customer AuthScreen uses exact Trimmly logo, required gender without prefer_not_to_say, no role selector, and no hardcoded password', () => {
  const authScreen = readText('apps/customer/src/screens/Auth/AuthScreen.tsx');
  const authTheme = readText('apps/customer/src/screens/Auth/authTheme.ts');
  const authService = readText('apps/customer/src/services/authService.ts');

  // Offline bundled original logo references
  assert.ok(authTheme.includes('../../../assets/branding/trimly-logo-transparent.png'));
  assert.ok(authTheme.includes('../../../assets/branding/trimly-logo-original.png'));
  assert.equal(authTheme.includes('http://'), false);
  assert.equal(authTheme.includes('https://'), false);

  // Exact official palette & timings
  assert.ok(authTheme.includes("darkChocolate: '#371A14'"));
  assert.ok(authTheme.includes("premiumGold: '#E2B768'"));
  assert.ok(authTheme.includes("creamBg: '#FBF8F2'"));
  assert.ok(authTheme.includes('brandName: BRAND.name'));
  assert.ok(authTheme.includes('splashTagline: BRAND.tagline'));

  // Required gender with 3 options (Male, Female, Other) and no Prefer not to say
  assert.ok(authScreen.includes('requireGender: true'));
  assert.ok(authScreen.includes('Gender *'));
  assert.equal(authScreen.includes('Gender (Optional)'), false);
  assert.ok(authTheme.includes("'male'"));
  assert.ok(authTheme.includes("'female'"));
  assert.ok(authTheme.includes("'other'"));
  assert.equal(authTheme.includes("'prefer_not_to_say'"), false);
  assert.equal(authTheme.includes('Prefer not to say'), false);

  // authService enforces role: 'customer'
  assert.equal(authService.includes("throw new Error('Please select your gender.')"), false);
  assert.ok(authService.includes("role: 'customer'"));

  // Zero hardcoded test passwords in AuthScreen; dev prefill uses gitignored env var only
  assert.equal(authScreen.includes('Password123!'), false);
  assert.ok(authScreen.includes('EXPO_PUBLIC_STAGING_TEST_CUSTOMER_PASSWORD'));
  assert.ok(authScreen.includes('if (!__DEV__ || isProd) return;'));

  // Reduced motion & keyboard collapse support
  assert.ok(authScreen.includes('isReduceMotionEnabled'));
  assert.ok(authScreen.includes('keyboardDidShow'));
  assert.ok(authScreen.includes('keyboardShouldPersistTaps="handled"'));

  // Zero staff/owner/admin role selector options
  assert.equal(/Pick.*role|Select Role|super_admin/i.test(authScreen), false);
});

test('forgot password sheet uses privacy-preserving confirmation and resend countdown', () => {
  const forgot = readText('apps/customer/src/screens/Auth/ForgotPasswordSheet.tsx');
  assert.ok(forgot.includes('RESEND_COOLDOWN_SECONDS = 60'));
  assert.ok(forgot.includes('forgotNeutralConfirmation'));
  assert.ok(forgot.includes('sendPasswordResetEmail'));
});

test('four Customer stories use local photos, the original mark and environment-specific installation persistence', () => {
  const onboarding = readText('apps/customer/src/screens/Auth/CustomerOnboarding.tsx');
  const storage = readText('apps/customer/src/screens/Auth/onboardingStorage.ts');
  for (const title of ['Your next look', 'Your time', 'Your schedule.', 'Look good.']) {
    assert.ok(onboarding.includes(title));
  }
  assert.ok(onboarding.includes('trimly-mark.png'));
  for (const subject of ['discover', 'live-queue', 'appointment', 'welcome']) {
    assert.ok(onboarding.includes(`onboarding-${subject}.webp`));
  }
  assert.ok(storage.includes("getStorageNamespace('customer')"));
  assert.ok(storage.includes('trimly_customer_onboarding_completed_v1'));
  assert.ok(storage.includes('customerSupabaseStorage'));
});

test('RootNavigator owns the startup overlay, introduction and existing auth flow', () => {
  const rootNav = readText('apps/customer/src/app/RootNavigator.tsx');
  const rootApp = readText('App.js');
  assert.ok(rootNav.includes('<TrimlySplashScreen'));
  assert.ok(rootNav.includes("ready={route !== 'pending'}"));
  assert.ok(rootNav.includes('active={!splashVisible}'));
  assert.ok(rootNav.includes('onAuthSuccess={completeAuthSession}'));
  assert.ok(rootNav.includes('<CustomerOnboarding'));
  assert.ok(rootNav.includes('hasCompletedCustomerOnboarding'));
  assert.ok(rootApp.includes("require('./apps/customer/App').default"));
});

test('Google sign-in exchanges only a matching callback and leaves sessions unchanged on cancellation', async () => {
  const js = ts.transpileModule(readText('apps/customer/src/services/authService.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  let env = 'development';
  let expoGo = true;
  let result: { type: string; url?: string } = { type: 'cancel' };
  let opened = '';
  let saved = 0;
  const mocks: Record<string, unknown> = {
    expo: { isRunningInExpoGo: () => expoGo },
    'expo-auth-session': {
      makeRedirectUri: ({ scheme, path }: { scheme: string; path: string }) => scheme + '://' + path
    },
    'expo-web-browser': {
      maybeCompleteAuthSession() {},
      openAuthSessionAsync(url: string, redirect: string) {
        const params = new URL(url).searchParams;
        assert.equal(params.get('provider'), 'google');
        assert.ok(params.get('code_challenge'));
        assert.equal(params.get('redirect_to'), redirect);
        opened = redirect;
        return result;
      }
    },
    './supabaseStorage': { ensureCustomerSupabaseStorage() {} },
    '@quickcut/shared': {
      getCurrentAppEnvironment: () => env,
      getSupabaseClient: () => ({
        auth: {
          setSession() {
            saved++;
            return { data: { user: { id: 'customer' } } };
          }
        }
      }),
      extractGoogleAvatarFromAuthUser: () => ({ isGoogleAccount: true }),
      createIsolatedAuthClient: ({ flowType }: { flowType: 'pkce' }) =>
        createClient('https://auth.example.invalid', 'fixture', {
          auth: {
            flowType,
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false
          },
          global: {
            fetch: async (url, init) => {
              assert.match(String(url), /token\?grant_type=pkce/);
              const body = JSON.parse(String(init?.body));
              assert.ok(body.code_verifier);
              assert.equal(body.auth_code, 'valid');
              return Response.json({
                access_token: 'fixture',
                refresh_token: 'fixture',
                expires_in: 3600,
                token_type: 'bearer',
                user: { id: 'customer' }
              });
            }
          }
        })
    }
  };
  const api = {} as { signInWithGoogle(): Promise<{ id: string } | null> };
  new Function('exports', 'require', js)(api, (id: string) => mocks[id]);
  await assert.rejects(api.signInWithGoogle(), /Expo Go/);
  expoGo = false;
  for (const [name, suffix] of [
    ['development', '-dev'],
    ['staging', '-staging'],
    ['production', '']
  ]) {
    env = name;
    assert.equal(await api.signInWithGoogle(), null);
    assert.equal(opened, 'quickcut-customer' + suffix + '://auth/callback');
  }
  for (const url of [
    opened + '-other?code=valid',
    opened + '#access_token=fake&refresh_token=fake'
  ]) {
    result = { type: 'success', url };
    await assert.rejects(api.signInWithGoogle(), /could not be completed/);
  }
  assert.equal(saved, 0);
  result = { type: 'success', url: opened + '?code=valid' };
  assert.equal((await api.signInWithGoogle())?.id, 'customer');
  assert.equal(saved, 1);
});
