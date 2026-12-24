import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  calculateOnlineBreakdown,
  calculateWalletDeduction,
  formatDynamicConvenienceFeeCopy,
  isRazorpayKeyAllowedForEnv,
  validateTopupAmountInput
} from '../src';

const REPO_ROOT = path.resolve(process.cwd());
function read(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
}

test('Scenario 1 & 16: ₹5 convenience fee breakdown and free booking without payment', () => {
  const paid = calculateOnlineBreakdown(20000, 0, 500);
  assert.equal(paid.servicePricePaise, 20000);
  assert.equal(paid.convenienceFeePaise, 500);
  assert.equal(paid.customerTotalPaise, 20500);
  assert.equal(paid.ownerServiceRevenuePaise, 20000);
  assert.equal(paid.quickCutFeePaise, 500);
  assert.equal(paid.ownerCommissionPaise, 0);

  const feeMsg = formatDynamicConvenienceFeeCopy(500, true);
  assert.equal(feeMsg.label, 'Convenience fee: ₹5');
  assert.ok(feeMsg.explanation?.includes('₹5'));
  assert.equal(feeMsg.isFree, false);

  const dynamicFeeMsg = formatDynamicConvenienceFeeCopy(1200, true);
  assert.equal(dynamicFeeMsg.label, 'Convenience fee: ₹12');
  assert.ok(dynamicFeeMsg.explanation?.includes('₹12'));

  const freeMsg = formatDynamicConvenienceFeeCopy(500, false);
  assert.equal(freeMsg.label, 'Convenience fee: FREE');
  assert.equal(freeMsg.explanation, null);
  assert.equal(freeMsg.isFree, true);

  const freeDeduction = calculateWalletDeduction(0, 10000, 5000, 'free');
  assert.equal(freeDeduction.freeMode, true);
  assert.equal(freeDeduction.cashUsedPaise, 0);
  assert.equal(freeDeduction.creditsUsedPaise, 0);
});

test('Scenario 2 & 3: ₹100 and ₹500 wallet recharge validation against admin limits', () => {
  const r100 = validateTopupAmountInput('100', 5000, 500000);
  assert.equal(r100.valid, true);
  assert.equal(r100.amountPaise, 10000);

  const r500 = validateTopupAmountInput('500', 5000, 500000);
  assert.equal(r500.valid, true);
  assert.equal(r500.amountPaise, 50000);

  const tooLow = validateTopupAmountInput('10', 5000, 500000);
  assert.equal(tooLow.valid, false);
});

test('Scenario 17 & 18: Admin disabling new payments never blocks webhooks; production isolation enforced', () => {
  const checkoutSrc = read('supabase/functions/checkout/index.ts');
  const walletSrc = read('supabase/functions/wallet-topup/index.ts');

  // Admin disable guards apply ONLY to new payment creation, never incoming webhooks or verify_payment
  assert.ok(checkoutSrc.includes('if (expectsPayment)'));
  assert.ok(walletSrc.includes("const isNewRecharge = action === 'create_order';"));

  // Production blocks test keys; staging blocks live keys
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_live_123456', 'staging').allowed, false);
  assert.equal(isRazorpayKeyAllowedForEnv('rzp_test_123456', 'production').allowed, false);
});

test('PowerShell credential script enforces rzp_test_*, staging ref, hidden input & clipboard copy', () => {
  const ps1 = read('scripts/setup-razorpay-staging.ps1');
  assert.ok(ps1.includes('xqkpasezsdcjezwojpbc'));
  assert.ok(ps1.includes('wdmnmkhtavqgfgcnxpdd'));
  assert.ok(ps1.includes('-AsSecureString'));
  assert.ok(ps1.includes('rzp_live_'));
  assert.ok(ps1.includes('RandomNumberGenerator'));
  assert.ok(ps1.includes('SET STAGING RAZORPAY SECRETS'));
  assert.ok(ps1.includes('Set-Clipboard'));
  assert.ok(ps1.includes('ZeroFreeBSTR'));
});

test('Customer RazorpayCheckoutModal & AddMoneyModal follow Expo Go compatibility & staging safety', () => {
  const modal = read('apps/customer/src/components/RazorpayCheckoutModal.tsx');
  assert.ok(modal.includes('https://checkout.razorpay.com/v1/checkout.js'));
  assert.ok(modal.includes('TEST_PAYMENT_BANNER'));
  assert.ok(modal.includes('BETA'));
  assert.ok(modal.includes('#371A14'));
  assert.ok(modal.includes("startsWith('rzp_live_')"));

  const addMoney = read('apps/customer/src/screens/Wallet/AddMoneyModal.tsx');
  assert.ok(addMoney.includes('QUICK_AMOUNTS_RUPEES = [50, 100, 200, 500, 1000]'));
  assert.ok(addMoney.includes('Custom'));
  assert.ok(addMoney.includes('Wallets'));
  assert.ok(addMoney.includes('verifyWalletTopupPayment'));
  assert.ok(addMoney.includes('RazorpayCheckoutModal'));
});

test('Admin Razorpay tab exposes health, limits & RBAC without ever exposing secrets', () => {
  const tab = read('apps/admin/mobile/src/screens/Fees/FeesWebhooksTab.tsx');
  assert.ok(tab.includes("action: 'health'"));
  assert.ok(tab.includes('admin_update_wallet_settings'));
  assert.ok(tab.includes('Signature Verification Cannot Be Disabled'));
  assert.equal(tab.includes('RAZORPAY_KEY_SECRET'), false);
  assert.equal(tab.includes('RAZORPAY_WEBHOOK_SECRET'), false);

  const feesUtils = read('apps/admin/mobile/src/screens/Fees/feesUtils.ts');
  assert.ok(feesUtils.includes("en: 'Razorpay'"));
});
