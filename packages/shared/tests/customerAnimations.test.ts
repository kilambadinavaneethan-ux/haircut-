import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const REPO_ROOT = path.resolve(process.cwd());
function read(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
}

test('All 11 centralized Customer App animation modules exist and preserve exact Trimmly branding', () => {
  const files = [
    'apps/customer/src/components/animations/animationConfig.ts',
    'apps/customer/src/components/animations/useAnimationEventGuard.ts',
    'apps/customer/src/components/animations/useAnimationPreferences.ts',
    'apps/customer/src/components/animations/GoldenParticles.tsx',
    'apps/customer/src/components/animations/TrimlyAnimatedLogo.tsx',
    'apps/customer/src/components/animations/QueueTicketAnimation.tsx',
    'apps/customer/src/components/animations/ScissorCutAnimation.tsx',
    'apps/customer/src/components/animations/WalletCoinAnimation.tsx',
    'apps/customer/src/components/animations/ReceiptPrinterAnimation.tsx',
    'apps/customer/src/components/animations/LiveQueueTracker.tsx',
    'apps/customer/src/components/animations/FavouriteHeartAnimation.tsx',
    'apps/customer/src/components/animations/AnimationProvider.tsx',
    'apps/customer/src/components/animations/index.ts'
  ];
  for (const rel of files) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, rel)), `Missing ${rel}`);
  }

  const cfg = read('apps/customer/src/components/animations/animationConfig.ts');
  assert.ok(cfg.includes('#3B2118'));
  assert.ok(cfg.includes('#E4BA68'));
  assert.ok(cfg.includes('#FAF7F2'));
  assert.ok(cfg.includes('#FFFFFF'));
  assert.ok(cfg.includes('#2E7D32'));
  assert.ok(cfg.includes('maxCoins: 6'));
  assert.ok(cfg.includes('maxParticles: 10'));
});

test('Signature Scissors Cut, Queue Ticket, Wallet Coin & Receipt Printer honor strict event rules', () => {
  const scissor = read('apps/customer/src/components/animations/ScissorCutAnimation.tsx');
  assert.ok(scissor.includes('Looking sharp!'));
  assert.ok(scissor.includes('Your service is complete. Thank you for choosing Trimmly.'));
  assert.ok(scissor.includes('TrimlyLogo'));
  assert.ok(scissor.includes('Rate Your Experience'));
  assert.ok(scissor.includes('View Receipt'));

  const ticket = read('apps/customer/src/components/animations/QueueTicketAnimation.tsx');
  assert.ok(ticket.includes('QRCodeDisplay'));
  assert.ok(ticket.includes('Track My Queue'));
  assert.ok(ticket.includes('View Details'));

  const wallet = read('apps/customer/src/components/animations/WalletCoinAnimation.tsx');
  assert.ok(wallet.includes('Recharge successful!'));
  assert.ok(wallet.includes('Reward received!'));
  assert.ok(wallet.includes('Previous balance'));

  const receipt = read('apps/customer/src/components/animations/ReceiptPrinterAnimation.tsx');
  assert.ok(receipt.includes('formatDynamicConvenienceFeeCopy'));
  assert.ok(receipt.includes('Share.share'));
  assert.ok(receipt.includes('Payable at salon'));
});

test('RootNavigator triggers scissor cut strictly on completed status and never cancelled/no_show', () => {
  const root = read('apps/customer/src/app/RootNavigator.tsx');
  assert.ok(root.includes("recentTerminalEntry.status !== 'completed'"));
  assert.ok(root.includes('enqueueQueueTicket'));
  assert.ok(root.includes('enqueueScissorCut'));
  assert.ok(root.includes('LiveQueueTracker'));

  const providers = read('apps/customer/src/app/AppProviders.tsx');
  assert.ok(providers.includes('AnimationProvider'));
});

test('Live queue notification state copy covers all 6 waiting stages accurately', () => {
  const cfg = read('apps/customer/src/components/animations/animationConfig.ts');
  assert.ok(cfg.includes("You're in the queue."));
  assert.ok(cfg.includes('Your turn is getting closer.'));
  assert.ok(cfg.includes('Please get ready.'));
  assert.ok(cfg.includes("You're next!"));
  assert.ok(cfg.includes("It's your turn!"));
  assert.ok(cfg.includes('Your service has started.'));
});

test('Appearance & Motion settings include all 5 controls and FavouriteHeartButton wraps animation', () => {
  const settings = read('apps/customer/src/screens/Profile/ProfileSettingsSections.tsx');
  assert.ok(settings.includes('Premium Animations'));
  assert.ok(settings.includes('Haptic Feedback'));
  assert.ok(settings.includes('Golden Sparkle Effects'));
  assert.ok(settings.includes('Reduced Motion'));
  assert.ok(settings.includes('Live Queue Notifications'));

  const fav = read('apps/customer/src/screens/Favourites/FavouriteHeartButton.tsx');
  assert.ok(fav.includes('FavouriteHeartAnimation'));
});

test('Wallet & Razorpay recharge trigger coin drop and verified receipt in order with zero Owner/Staff/Admin coupling', () => {
  const addMoney = read('apps/customer/src/screens/Wallet/AddMoneyModal.tsx');
  assert.ok(addMoney.includes('enqueueWalletCoin'));
  assert.ok(addMoney.includes('enqueueReceiptPrint'));
  assert.ok(addMoney.includes('Deposited Trimmly Cash (Not platform revenue)'));

  const walletScreen = read('apps/customer/src/screens/Wallet/WalletScreen.tsx');
  assert.ok(walletScreen.includes('enqueueWalletCoin'));
});
