import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateOnlineBreakdown,
  calculateWalkinBreakdown,
  calculateWalletDeduction,
  calculateWalletRefundRestoration,
  canApproveWalletAdjustment,
  computeWalletAnalytics,
  getAdminWalletCapabilities,
  getAvailableWalletBalancePaise,
  reconcileWalletLedger,
  separateWalletFromConvenienceRevenue,
  translate,
  validateTopupAmountInput
} from '../src';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('Wallet balance & zero-balance initialization', () => {
  assert.equal(getAvailableWalletBalancePaise(null), 0);
  assert.equal(getAvailableWalletBalancePaise({ cash_paise: 0, credits_paise: 0 }), 0);
  assert.equal(getAvailableWalletBalancePaise({ cash_paise: 10000, credits_paise: 300 }), 10300);
});

test('Wallet deduction priority: promotional Trimmly Credits first, Trimmly Cash second', () => {
  // Cash: ₹100 (10000), Credits: ₹3 (300), Fee: ₹5 (500) -> 300 credits + 200 cash
  const combined = calculateWalletDeduction(10000, 300, 500, 'sandbox');
  assert.equal(combined.canPay, true);
  assert.equal(combined.creditsUsedPaise, 300);
  assert.equal(combined.cashUsedPaise, 200);
  assert.equal(combined.remainingCreditsPaise, 0);
  assert.equal(combined.remainingCashPaise, 9800);

  // Cash-only deduction
  const cashOnly = calculateWalletDeduction(5000, 0, 500, 'live');
  assert.equal(cashOnly.canPay, true);
  assert.equal(cashOnly.creditsUsedPaise, 0);
  assert.equal(cashOnly.cashUsedPaise, 500);
  assert.equal(cashOnly.remainingCashPaise, 4500);

  // Credits-only deduction
  const creditsOnly = calculateWalletDeduction(0, 1000, 500, 'sandbox');
  assert.equal(creditsOnly.canPay, true);
  assert.equal(creditsOnly.creditsUsedPaise, 500);
  assert.equal(creditsOnly.cashUsedPaise, 0);
  assert.equal(creditsOnly.remainingCreditsPaise, 500);

  // Insufficient balance never produces negative balance
  const insufficient = calculateWalletDeduction(200, 100, 500, 'sandbox');
  assert.equal(insufficient.canPay, false);
  assert.equal(insufficient.shortfallPaise, 200);
  assert.equal(insufficient.remainingCashPaise, 200);
  assert.equal(insufficient.remainingCreditsPaise, 100);
});

test('Free mode charges ₹0 and performs zero wallet deduction', () => {
  const freeMode = calculateWalletDeduction(10000, 500, 500, 'free');
  assert.equal(freeMode.canPay, true);
  assert.equal(freeMode.freeMode, true);
  assert.equal(freeMode.creditsUsedPaise, 0);
  assert.equal(freeMode.cashUsedPaise, 0);
  assert.equal(freeMode.remainingCashPaise, 10000);
  assert.equal(freeMode.remainingCreditsPaise, 500);
});

test('Eligible cancellation refund restores exact cash & credits allocation', () => {
  const restored = calculateWalletRefundRestoration(200, 300, 9800, 0);
  assert.equal(restored.cashRestoredPaise, 200);
  assert.equal(restored.creditsRestoredPaise, 300);
  assert.equal(restored.totalRestoredPaise, 500);
  assert.equal(restored.nextCashPaise, 10000);
  assert.equal(restored.nextCreditsPaise, 300);
});

test('Top-up validation rejects empty, negative, invalid precision, and out-of-range amounts', () => {
  assert.equal(validateTopupAmountInput('').valid, false);
  assert.equal(validateTopupAmountInput('-100').valid, false);
  assert.equal(validateTopupAmountInput('0').valid, false);
  assert.equal(validateTopupAmountInput('10.123').valid, false);
  assert.equal(validateTopupAmountInput('10', 5000, 500000).valid, false);
  assert.equal(validateTopupAmountInput('6000', 5000, 500000).valid, false);

  const valid = validateTopupAmountInput('100.50', 5000, 500000);
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.amountPaise, 10050);
  }
});

test('Ledger reconciliation excludes pending/failed entries and verifies exact balance', () => {
  const entries = [
    {
      direction: 'credit' as const,
      status: 'completed' as const,
      cash_component_paise: 10000,
      credits_component_paise: 0
    },
    {
      direction: 'credit' as const,
      status: 'pending' as const,
      cash_component_paise: 5000,
      credits_component_paise: 0
    },
    {
      direction: 'credit' as const,
      status: 'failed' as const,
      cash_component_paise: 2000,
      credits_component_paise: 0
    },
    {
      direction: 'credit' as const,
      status: 'completed' as const,
      cash_component_paise: 0,
      credits_component_paise: 300
    },
    {
      direction: 'debit' as const,
      status: 'completed' as const,
      cash_component_paise: 200,
      credits_component_paise: 300
    }
  ];

  const rec = reconcileWalletLedger({ cash_paise: 9800, credits_paise: 0 }, entries);
  assert.equal(rec.isBalanced, true);
  assert.equal(rec.discrepancyPaise, 0);
});

test('Financial reporting separates ₹100 recharge from ₹5 convenience fee revenue and preserves walk-in/multi-service rules', () => {
  const summary = separateWalletFromConvenienceRevenue([
    {
      entry_type: 'topup_credit',
      status: 'completed',
      amount_paise: 10000,
      gift_card_component_paise: 0
    },
    {
      entry_type: 'booking_fee_debit',
      status: 'completed',
      amount_paise: 500,
      gift_card_component_paise: 0
    }
  ]);
  assert.equal(summary.verifiedRechargesPaise, 10000);
  assert.equal(summary.walletConvenienceFeesPaise, 500);
  assert.equal(summary.netWalletFeeRevenuePaise, 500);

  // Multi-service ₹600 + ₹5 fee = ₹605 (1 fee only)
  const multi = calculateOnlineBreakdown(60000, 0, 500);
  assert.equal(multi.convenienceFeePaise, 500);
  assert.equal(multi.customerTotalPaise, 60500);
  assert.equal(multi.ownerServiceRevenuePaise, 60000);

  // Walk-in ₹200 + ₹5 settled by salon
  const walkin = calculateWalkinBreakdown(20000, 0, 500, true);
  assert.equal(walkin.ownerServiceRevenuePaise, 20000);
  assert.equal(walkin.ownerSettlementDuePaise, 500);
});

test('English & Tamil wallet translations resolve without raw keys', () => {
  assert.equal(translate('wallet.title', 'en'), 'Trimmly Wallet');
  assert.equal(translate('wallet.title', 'ta'), 'டிரிம்லி பணப்பை');
  assert.equal(translate('wallet.available_balance', 'ta'), 'இருப்புத் தொகை');
  assert.equal(translate('wallet.add_money', 'ta'), 'பணம் சேர்க்கவும்');
  assert.equal(translate('wallet.cash', 'ta'), 'டிரிம்லி பணம்');
  assert.equal(translate('wallet.credits', 'ta'), 'டிரிம்லி சலுகைத் தொகை');
  assert.equal(translate('wallet.insufficient_balance', 'ta'), 'போதுமான இருப்புத் தொகை இல்லை.');
});

test('Wallet SQL migration, Edge Function, 4-tab nav, Profile, and Admin Wallets contracts', () => {
  const sql = readRepoFile('supabase/migrations/20261216000005_trimly_wallet_system.sql');
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('ensure_customer_wallet'));
  assert.ok(sql.includes('pay_booking_fee_with_wallet'));
  assert.ok(sql.includes('refund_wallet_booking_fee'));
  assert.ok(sql.includes('redeem_wallet_gift_card'));
  assert.ok(sql.includes('get_admin_wallet_summary'));
  assert.ok(sql.includes('search_admin_wallet_transactions'));

  const edge = readRepoFile('supabase/functions/wallet-topup/index.ts');
  assert.ok(edge.includes('validSignature'));
  assert.ok(edge.includes('claim_webhook_event'));
  assert.ok(edge.includes('credit_wallet_topup_atomic'));

  const tabs = readRepoFile('apps/customer/src/constants/customer.ts');
  assert.ok(tabs.includes("key: 'home'"));
  assert.ok(tabs.includes("key: 'profile'"));

  const feesScreen = readRepoFile('apps/admin/mobile/src/screens/Fees/FeesScreen.tsx');
  assert.ok(feesScreen.includes('FeesWalletsTab'));
});

test('Admin Wallet RBAC capability matrix enforces least-privilege across all 6 roles', () => {
  const superCaps = getAdminWalletCapabilities('super_admin');
  assert.equal(superCaps.canViewOverview, true);
  assert.equal(superCaps.canViewDirectory, true);
  assert.equal(superCaps.canFreezeUnfreeze, true);
  assert.equal(superCaps.canIssuePromoCredits, true);
  assert.equal(superCaps.canApproveAdjustment, true);
  assert.equal(superCaps.canManageSettings, true);
  assert.equal(superCaps.canManageGiftCards, true);
  assert.equal(superCaps.canViewAudit, true);

  const financeCaps = getAdminWalletCapabilities('finance_admin');
  assert.equal(financeCaps.canViewOverview, true);
  assert.equal(financeCaps.canViewDirectory, true);
  assert.equal(financeCaps.canFreezeUnfreeze, true);
  assert.equal(financeCaps.canReviewRefunds, true);
  assert.equal(financeCaps.canRequestAdjustment, true);
  assert.equal(financeCaps.canApproveAdjustment, false);
  assert.equal(financeCaps.canManageSettings, false);
  assert.equal(financeCaps.canRunReconciliation, true);

  const supportCaps = getAdminWalletCapabilities('support_admin');
  assert.equal(supportCaps.canViewOverview, false);
  assert.equal(supportCaps.canViewTransactions, true);
  assert.equal(supportCaps.canRaiseDispute, true);
  assert.equal(supportCaps.canFreezeUnfreeze, false);
  assert.equal(supportCaps.canRequestAdjustment, false);

  const accountCaps = getAdminWalletCapabilities('account_admin');
  assert.equal(accountCaps.canViewWalletStatusOnly, true);
  assert.equal(accountCaps.canViewDirectory, false);
  assert.equal(accountCaps.canViewTransactions, false);

  const opsCaps = getAdminWalletCapabilities('operations_admin');
  assert.equal(opsCaps.canViewOverview, false);
  assert.equal(opsCaps.canViewDirectory, false);
  assert.equal(opsCaps.canViewWalletStatusOnly, false);
  assert.equal(opsCaps.canViewTransactions, false);

  const analyticsCaps = getAdminWalletCapabilities('analytics_admin');
  assert.equal(analyticsCaps.canViewAggregatedStatsOnly, true);
  assert.equal(analyticsCaps.canViewDirectory, false);
  assert.equal(analyticsCaps.canViewTransactions, false);
});

test('Dual-control financial adjustment approval prevents self-approval', () => {
  assert.equal(canApproveWalletAdjustment('admin-1', 'admin-1', 'super_admin'), false);
  assert.equal(canApproveWalletAdjustment('admin-1', 'admin-2', 'finance_admin'), false);
  assert.equal(canApproveWalletAdjustment('admin-1', 'admin-2', 'super_admin'), true);
});

test('computeWalletAnalytics aggregates recharges, fee usage, promos, refunds, and success rate', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const analytics = computeWalletAnalytics(
    [
      {
        entry_type: 'topup_credit',
        status: 'completed',
        amount_paise: 10000,
        credits_component_paise: 0,
        created_at: '2026-12-16T10:00:00Z'
      },
      {
        entry_type: 'booking_fee_debit',
        status: 'completed',
        amount_paise: 500,
        credits_component_paise: 300,
        created_at: '2026-12-16T11:00:00Z'
      },
      {
        entry_type: 'booking_refund_credit',
        status: 'completed',
        amount_paise: 500,
        credits_component_paise: 300,
        created_at: '2026-12-01T10:00:00Z'
      },
      {
        entry_type: 'topup_credit',
        status: 'failed',
        amount_paise: 5000,
        credits_component_paise: 0,
        created_at: '2026-12-16T09:00:00Z'
      }
    ],
    now
  );

  assert.equal(analytics.dailyRechargePaise, 10000);
  assert.equal(analytics.weeklyRechargePaise, 10000);
  assert.equal(analytics.monthlyRechargePaise, 10000);
  assert.equal(analytics.walletFeeUsagePaise, 500);
  assert.equal(analytics.promoCreditUsagePaise, 300);
  assert.equal(analytics.refundTotalPaise, 500);
  assert.equal(analytics.successfulCount, 3);
  assert.equal(analytics.failedCount, 1);
  assert.equal(analytics.successRatePct, 75);
  assert.equal(analytics.failureRatePct, 25);
});

test('Admin Wallet SQL migration and UI wiring contracts are in place', () => {
  const adminSql = readRepoFile('supabase/migrations/20261216000006_admin_wallet_management.sql');
  assert.ok(adminSql.includes('wallet_restrictions'));
  assert.ok(adminSql.includes('wallet_campaigns'));
  assert.ok(adminSql.includes('wallet_adjustments'));
  assert.ok(adminSql.includes('chk_no_self_approval'));
  assert.ok(adminSql.includes('wallet_disputes'));
  assert.ok(adminSql.includes('wallet_reconciliation_records'));
  assert.ok(adminSql.includes('admin_freeze_unfreeze_wallet'));
  assert.ok(adminSql.includes('admin_issue_promo_credits'));
  assert.ok(adminSql.includes('admin_request_wallet_adjustment'));
  assert.ok(adminSql.includes('admin_decide_wallet_adjustment'));
  assert.ok(adminSql.includes('admin_update_wallet_settings'));
  assert.ok(adminSql.includes("restriction_type IN ('block_spend', 'block_both')"));

  const feesWalletsTab = readRepoFile('apps/admin/mobile/src/screens/Fees/FeesWalletsTab.tsx');
  assert.ok(feesWalletsTab.includes('getAdminWalletCapabilities'));
  assert.ok(feesWalletsTab.includes('WalletCustomerDetailModal'));

  const accountModal = readRepoFile(
    'apps/admin/mobile/src/screens/Accounts/AccountOverviewDetailModal.tsx'
  );
  assert.ok(accountModal.includes('TRIMMLY WALLET'));
  assert.ok(accountModal.includes('getAdminWalletCapabilities'));
});

test('Corrective migration removes all public.admin_users refs and FeesWalletsTab prevents false zeros', () => {
  const fixSql = readRepoFile(
    'supabase/migrations/20261220000003_fix_wallet_admin_authorization.sql'
  );
  // Zero active SQL references to missing admin_users table (ignore comments!)
  const codeLines = fixSql
    .split(/\r?\n/)
    .filter(l => !/^\s*--/.test(l))
    .join('\n');
  assert.equal(/admin_users/i.test(codeLines), false);

  for (const fn of [
    'refund_wallet_booking_fee',
    'get_admin_wallet_summary',
    'search_admin_wallet_transactions',
    'admin_freeze_unfreeze_wallet',
    'admin_issue_promo_credits',
    'admin_request_wallet_adjustment',
    'admin_decide_wallet_adjustment',
    'admin_update_wallet_settings'
  ]) {
    assert.ok(fixSql.includes(`FUNCTION public.${fn}`), `Missing ${fn}`);
  }
  assert.ok(fixSql.includes('public.has_admin_permission('));
  assert.ok(fixSql.includes('public.get_active_admin_scope()'));
  assert.ok(fixSql.includes('account_state'));
  assert.ok(fixSql.includes('v_adj.requested_by = v_uid'));
  assert.equal(/\(\s*'operations_admin'\s*,\s*'wallet\./.test(fixSql), false);
  assert.equal(/\(\s*'account_admin'\s*,\s*'wallet\./.test(fixSql), false);

  const setupAll = readRepoFile('supabase/setup_all.sql');
  assert.ok(setupAll.includes('20261220000003_fix_wallet_admin_authorization.sql'));

  const walletsTab = readRepoFile('apps/admin/mobile/src/screens/Fees/FeesWalletsTab.tsx');
  assert.ok(walletsTab.includes('Promise.allSettled'));
  assert.ok(walletsTab.includes('summaryError'));
  assert.ok(walletsTab.includes('analyticsError'));
  assert.ok(walletsTab.includes('reconError'));
  assert.ok(walletsTab.includes('Unable to load wallet information. Please try again.'));
});
