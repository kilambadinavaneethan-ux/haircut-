import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildOwnerStatementCsv,
  buildOwnerWalletId,
  filterOwnerLedgerByTab,
  type OwnerLedgerRecord
} from '../../../apps/owner/mobile/src/services/ownerEarningsService';

const REPO_ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');

const SAMPLE_LEDGER: OwnerLedgerRecord[] = [
  {
    id: 'tx-1',
    shop_id: 'shop-12345678-aaaa-bbbb-cccc-000000000001',
    order_id: 'ord-1',
    entry_type: 'online_service_pending_credit',
    amount_paise: 18000,
    pending_after_paise: 18000,
    available_after_paise: 0,
    processing_after_paise: 0,
    provider_reference: 'pay_ABC123',
    description: 'Full online service credit',
    created_at: '2026-12-27T04:00:00Z'
  },
  {
    id: 'tx-2',
    shop_id: 'shop-12345678-aaaa-bbbb-cccc-000000000001',
    order_id: 'ord-1',
    entry_type: 'online_service_release_to_available',
    amount_paise: 18000,
    pending_after_paise: 0,
    available_after_paise: 18000,
    processing_after_paise: 0,
    provider_reference: null,
    description: 'Service completion verified',
    created_at: '2026-12-27T05:00:00Z'
  },
  {
    id: 'tx-3',
    shop_id: 'shop-12345678-aaaa-bbbb-cccc-000000000001',
    order_id: null,
    entry_type: 'salon_collection_info',
    amount_paise: 18000,
    pending_after_paise: 0,
    available_after_paise: 18000,
    processing_after_paise: 0,
    provider_reference: null,
    description: 'Cash collected at salon',
    created_at: '2026-12-27T06:00:00Z'
  },
  {
    id: 'tx-4',
    shop_id: 'shop-12345678-aaaa-bbbb-cccc-000000000001',
    order_id: null,
    entry_type: 'settlement_reserve',
    amount_paise: 18000,
    pending_after_paise: 0,
    available_after_paise: 0,
    processing_after_paise: 18000,
    provider_reference: null,
    description: 'Reserved for withdrawal',
    created_at: '2026-12-27T07:00:00Z'
  },
  {
    id: 'tx-5',
    shop_id: 'shop-12345678-aaaa-bbbb-cccc-000000000001',
    order_id: 'ord-2',
    entry_type: 'refund_reversal_available',
    amount_paise: 18000,
    pending_after_paise: 0,
    available_after_paise: 0,
    processing_after_paise: 0,
    provider_reference: 'rfnd_999',
    description: 'Refund reversal',
    created_at: '2026-12-27T08:00:00Z'
  }
];

test('Owner Wallet ID formatting, CSV export & all 7 ledger filter tabs', () => {
  assert.equal(buildOwnerWalletId('12345678-abcd-ef00-1111-222233334444'), 'TR-W-12345678');

  assert.equal(filterOwnerLedgerByTab(SAMPLE_LEDGER, 'all').length, 5);
  assert.equal(filterOwnerLedgerByTab(SAMPLE_LEDGER, 'earnings').length, 2);
  assert.equal(filterOwnerLedgerByTab(SAMPLE_LEDGER, 'pending').length, 1);
  assert.equal(filterOwnerLedgerByTab(SAMPLE_LEDGER, 'withdrawals').length, 1);
  assert.equal(filterOwnerLedgerByTab(SAMPLE_LEDGER, 'refunds').length, 1);
  assert.equal(filterOwnerLedgerByTab(SAMPLE_LEDGER, 'direct_collections').length, 1);
  assert.equal(filterOwnerLedgerByTab(SAMPLE_LEDGER, 'all', 'pay_ABC123').length, 1);

  const csv = buildOwnerStatementCsv(SAMPLE_LEDGER);
  assert.ok(csv.includes('Transaction ID,Date,Type,Amount (INR)'));
  assert.ok(csv.includes('180.00'));
  assert.ok(csv.includes('pay_ABC123'));
  assert.ok(csv.includes('rfnd_999'));
});

test('Owner Mobile, Owner Web, Admin Owner Wallets & SQL migration contracts are wired', () => {
  const mobileWallet = read('apps/owner/mobile/src/screens/Wallet/OwnerWalletScreen.tsx');
  assert.ok(mobileWallet.includes('Trimmly Business Wallet'));
  assert.ok(mobileWallet.includes('Withdraw Money'));
  assert.ok(mobileWallet.includes('Transaction History'));
  assert.ok(mobileWallet.includes('Download CSV Statement'));
  assert.ok(mobileWallet.includes('hideBalance'));
  assert.ok(mobileWallet.includes('Direct Salon Collections'));
  assert.ok(mobileWallet.includes('validateOwnerSettlementRequest'));

  const ownerRoot = read('apps/owner/mobile/src/app/RootNavigator.tsx');
  assert.ok(ownerRoot.includes("app.subScreen === 'wallet'"));
  assert.ok(ownerRoot.includes('<OwnerWalletScreen'));

  const ownerHome = read('apps/owner/mobile/src/screens/Home/HomeScreen.tsx');
  assert.ok(ownerHome.includes('Owner Wallet'));

  const ownerProfile = read('apps/owner/mobile/src/screens/Profile/ProfileScreen.tsx');
  assert.ok(ownerProfile.includes('Trimmly Business Wallet'));

  const ownerWeb = read('apps/owner/src/app/OwnerWebShell.tsx');
  assert.ok(ownerWeb.includes("id: 'wallet'"));
  assert.ok(ownerWeb.includes('<OwnerWalletWebTab'));

  const webWallet = read('apps/owner/src/screens/Dashboard/OwnerWalletWebTab.tsx');
  assert.ok(webWallet.includes('Trimmly Business Wallet'));
  assert.ok(webWallet.includes('Download CSV Statement'));

  const adminFees = read('apps/admin/mobile/src/screens/Fees/FeesScreen.tsx');
  assert.ok(adminFees.includes("key: 'owner_wallets'"));
  assert.ok(adminFees.includes('<FeesOwnerWalletsTab'));

  const sql = read('supabase/migrations/20261227000002_owner_wallet_controls_and_admin_rpcs.sql');
  assert.ok(sql.includes('owner_update_bank_account_display'));
  assert.ok(sql.includes('admin_get_owner_wallets_overview'));
  assert.ok(sql.includes('admin_decide_owner_settlement'));
  assert.ok(sql.includes('admin_set_salon_withdrawal_restriction'));
  assert.ok(sql.includes('last 4 digits'));
});
