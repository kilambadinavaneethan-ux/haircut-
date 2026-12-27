import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MOTION_DURATIONS,
  MOTION_PARTICLES,
  MOTION_SPEED_MULTIPLIER,
  scaleMotionDuration
} from '../../ui/src/motion/motionConfig';

const REPO_ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');

test('Motion configuration satisfies exact duration, particle, and speed contracts', () => {
  assert.ok(MOTION_DURATIONS.themeReveal >= 650 && MOTION_DURATIONS.themeReveal <= 850);
  assert.ok(MOTION_DURATIONS.progressStep >= 250 && MOTION_DURATIONS.progressStep <= 400);
  assert.ok(MOTION_DURATIONS.skeletonShimmer >= 1200 && MOTION_DURATIONS.skeletonShimmer <= 1600);
  assert.ok(MOTION_DURATIONS.contentReveal >= 200 && MOTION_DURATIONS.contentReveal <= 300);
  assert.ok(MOTION_DURATIONS.holdToConfirmMs >= 1200 && MOTION_DURATIONS.holdToConfirmMs <= 1800);
  assert.ok(MOTION_DURATIONS.particleBurst >= 400 && MOTION_DURATIONS.particleBurst <= 700);
  assert.ok(MOTION_PARTICLES.defaultCount >= 6 && MOTION_PARTICLES.defaultCount <= 12);

  assert.equal(scaleMotionDuration(260, 'normal'), 260);
  assert.ok(scaleMotionDuration(260, 'fast') < 260);
  assert.ok(scaleMotionDuration(260, 'relaxed') > 260);
  assert.equal(MOTION_SPEED_MULTIPLIER.normal, 1);
});

test('Shared motion library exports all 11 micro-interactions + dev playground', () => {
  const idx = read('packages/ui/src/motion/index.ts');
  for (const mod of [
    'CircularThemeReveal',
    'AnimatedProgressTracker',
    'SkeletonLoader',
    'AnimatedInput',
    'ElasticList',
    'SwipeActionRow',
    'HoldToConfirmButton',
    'ContextualFloatingToolbar',
    'ParticleFeedback',
    'AnimatedSelectionStack',
    'AnimatedEmptyState',
    'MicroInteractionPlayground'
  ]) {
    assert.ok(idx.includes(mod), `Missing motion export: ${mod}`);
  }

  const uiIdx = read('packages/ui/src/index.ts');
  assert.ok(uiIdx.includes("export * from './motion';"));
});

test('ThemeProvider, App.js playground & all 4 apps integrate shared micro-interactions cleanly', () => {
  const provider = read('packages/ui/src/theme/ThemeProvider.tsx');
  assert.ok(provider.includes('<CircularThemeReveal'));
  assert.ok(provider.includes('onMidpointCommit={commitPendingTheme}'));
  assert.ok(provider.includes('origin: options?.origin ?? null'));

  const revealSrc = read('packages/ui/src/motion/CircularThemeReveal.tsx');
  assert.ok(revealSrc.includes("borderColor: '#E4BA68'"));
  assert.ok(revealSrc.includes('Math.round(expandMs * 0.58)'));
  assert.ok(revealSrc.includes('Easing.inOut(Easing.cubic)'));

  const selectorSrc = read('apps/customer/src/screens/Profile/ThemeSelectorCard.tsx');
  assert.ok(selectorSrc.includes('pageX'));
  assert.ok(selectorSrc.includes('pageY'));
  assert.ok(selectorSrc.includes('borderWidth: 2'));

  const appJs = read('App.js');
  assert.ok(appJs.includes('motion-playground'));
  assert.ok(appJs.includes('MicroInteractionPlayground'));
  assert.ok(appJs.includes('__DEV__'));

  const customerServices = read('apps/customer/src/screens/ShopDetail/ShopServicesSection.tsx');
  assert.ok(customerServices.includes('<AnimatedSelectionStack'));

  const staffHome = read('apps/staff/src/screens/Home/HomeScreen.tsx');
  assert.ok(staffHome.includes('<SkeletonCard'));
  assert.ok(staffHome.includes('<AnimatedEmptyState'));

  const ownerWallet = read('apps/owner/mobile/src/screens/Wallet/OwnerWalletScreen.tsx');
  assert.ok(ownerWallet.includes('<HoldToConfirmButton'));

  const adminWallets = read('apps/admin/mobile/src/screens/Fees/FeesOwnerWalletsTab.tsx');
  assert.ok(adminWallets.includes('<SkeletonCard'));
  assert.ok(adminWallets.includes('<AnimatedEmptyState'));

  // Safeguards: hold-to-confirm supports accessible alternative & swipe row provides button fallback
  const holdSrc = read('packages/ui/src/motion/HoldToConfirmButton.tsx');
  assert.ok(holdSrc.includes('onAccessibilityAction'));
  assert.ok(holdSrc.includes('Math.max(1200, Math.min(1800'));

  const swipeSrc = read('packages/ui/src/motion/SwipeActionRow.tsx');
  assert.ok(swipeSrc.includes('showAccessibleButtons'));
});
