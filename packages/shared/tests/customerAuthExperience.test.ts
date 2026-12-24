import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(process.cwd());

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('official bundled Trimly customer auth logo assets exist and are valid PNGs', () => {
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

test('customer app.json coordinates exact dark chocolate splash background #371A14', () => {
  const appJson = JSON.parse(readText('apps/customer/app.json')) as {
    expo: { splash: { backgroundColor: string; image: string }; android: { adaptiveIcon: { backgroundColor: string } } };
  };
  assert.equal(appJson.expo.splash.backgroundColor, '#371A14');
  assert.equal(appJson.expo.splash.image, './assets/branding/trimly-splash.png');
  assert.equal(appJson.expo.android.adaptiveIcon.backgroundColor, '#371A14');
});

test('customer AuthScreen uses exact Trimly logo, optional gender, no role selector, and no hardcoded password', () => {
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
  assert.ok(authTheme.includes("Less waiting. More styling."));

  // Optional gender (never mandatory) with all 4 options
  assert.ok(authScreen.includes('requireGender: false'));
  assert.ok(authTheme.includes("'male'"));
  assert.ok(authTheme.includes("'female'"));
  assert.ok(authTheme.includes("'other'"));
  assert.ok(authTheme.includes("'prefer_not_to_say'"));

  // authService allows optional gender cleanly and enforces role: 'customer'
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

test('3-page onboarding uses original brand assets and per-account persistence', () => {
  const onboarding = readText('apps/customer/src/screens/Auth/CustomerOnboarding.tsx');
  const storage = readText('apps/customer/src/screens/Auth/onboardingStorage.ts');
  assert.ok(onboarding.includes('Your perfect salon, nearby.'));
  assert.ok(onboarding.includes('Your time matters.'));
  assert.ok(onboarding.includes('Every visit can be rewarding.'));
  assert.ok(onboarding.includes('TRIMLY_AUTH_LOGO_TRANSPARENT'));
  assert.ok(storage.includes('trimly-customer-onboarding-v1:'));
  assert.ok(storage.includes('customerSupabaseStorage'));
});

test('RootNavigator keeps continuous splash->auth and single source of truth from root App.js', () => {
  const rootNav = readText('apps/customer/src/app/RootNavigator.tsx');
  const rootApp = readText('App.js');
  assert.ok(rootNav.includes('showSplashIntro={!introFinished}'));
  assert.ok(rootNav.includes('CustomerOnboarding'));
  assert.ok(rootNav.includes('hasCompletedCustomerOnboarding'));
  assert.ok(rootApp.includes("require('./apps/customer/App').default"));
});
