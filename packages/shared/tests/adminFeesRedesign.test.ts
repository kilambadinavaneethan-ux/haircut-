import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { SettlementShopRow } from '../../../apps/admin/governance';
import {
  buildUnifiedTransactions,
  computePaymentDistribution,
  computeQuickCutPeriodRevenue,
  computeRevenueTrend,
  filterAndSortSettlements,
  type FinancialLedgerItem,
  type FinancialOrderItem,
  formatInr,
  mapSettlementStatusMeta,
  resolveFeesDateRange,
  tFees,
  validateSettlementForm
} from '../../../apps/admin/mobile/src/screens/Fees/feesUtils';

const SAMPLE_LEDGER: FinancialLedgerItem[] = [
  {
    id: 'led-1',
    shop_id: 'shop-1',
    shop_name: 'Urban Fades Lounge',
    queue_id: 'q-1',
    order_id: 'ord-1',
    kind: 'online',
    amount_paise: 500,
    created_at: '2026-12-15T10:00:00Z'
  },
  {
    id: 'led-2',
    shop_id: 'shop-1',
    shop_name: 'Urban Fades Lounge',
    queue_id: 'q-2',
    order_id: null,
    kind: 'walkin',
    amount_paise: 500, // Outstanding walkin collection — NOT money already received by QuickCut!
    created_at: '2026-12-15T11:00:00Z'
  },
  {
    id: 'led-3',
    shop_id: 'shop-1',
    shop_name: 'Urban Fades Lounge',
    queue_id: null,
    order_id: null,
    kind: 'settlement',
    amount_paise: -300, // Verified walk-in settlement received by QuickCut
    reference_number: 'UPI-123456',
    payment_method: 'upi',
    created_at: '2026-12-15T12:00:00Z'
  },
  {
    id: 'led-4',
    shop_id: 'shop-2',
    shop_name: 'Crown Studio',
    queue_id: 'q-3',
    order_id: 'ord-2',
    kind: 'refund',
    amount_paise: -500,
    created_at: '2026-12-15T13:00:00Z'
  }
];

const SAMPLE_ORDERS: FinancialOrderItem[] = [
  {
    id: 'ord-1',
    shop_id: 'shop-1',
    shop_name: 'Urban Fades Lounge',
    customer_id: 'cust-1',
    queue_id: 'q-1',
    amount_paise: 500,
    status: 'paid',
    payment_id: 'pay_RZP1',
    refund_id: null,
    created_at: '2026-12-15T09:59:00Z',
    last_checked: '2026-12-15T10:00:00Z'
  },
  {
    id: 'ord-fail',
    shop_id: 'shop-2',
    shop_name: 'Crown Studio',
    customer_id: 'cust-2',
    queue_id: null,
    amount_paise: 500,
    status: 'expired',
    payment_id: null,
    refund_id: null,
    created_at: '2026-12-15T14:00:00Z',
    last_checked: null
  }
];

const SAMPLE_SETTLEMENT_ROWS: SettlementShopRow[] = [
  {
    shop_id: 'shop-1',
    shop_name: 'Urban Fades Lounge',
    address: 'MG Road, Bengaluru',
    city: 'Bengaluru',
    district: 'Bengaluru Urban',
    owner_id: 'own-1',
    owner_name: 'Alex Miller',
    shop_status: 'approved',
    balance_paise: 20000,
    collected_paise: 50000,
    settled_paise: 30000,
    online_paise: 1500,
    refunded_paise: 0,
    reversed_paise: 0,
    uncollected_paise: 0,
    open_disputes: 0,
    settlement_status: 'partially_paid'
  },
  {
    shop_id: 'shop-2',
    shop_name: 'Zero Balance Salon',
    address: 'Perundurai Rd, Erode',
    city: 'Erode',
    district: 'Erode',
    owner_id: 'own-2',
    owner_name: 'Karthik',
    shop_status: 'approved',
    balance_paise: 0,
    collected_paise: 0,
    settled_paise: 0,
    online_paise: 0,
    refunded_paise: 0,
    reversed_paise: 0,
    uncollected_paise: 0,
    open_disputes: 0,
    settlement_status: 'open'
  }
];

test('Admin Fees, Payments & Settlements Redesign Suite', async t => {
  await t.test(
    '1. FeesScreen uses 3 compact tabs (Overview | Settlements | Settings) & migration exists',
    () => {
      const feesSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Fees/FeesScreen.tsx'),
        'utf8'
      );
      assert.equal(feesSrc.includes('FeesOverviewTab'), true);
      assert.equal(feesSrc.includes('FeesSettlementsTab'), true);
      assert.equal(feesSrc.includes('FeesSettingsTab'), true);
      assert.equal(
        fs.existsSync(
          path.resolve(
            process.cwd(),
            'supabase/migrations/20261216000001_admin_record_settlement.sql'
          )
        ),
        true
      );
    }
  );

  await t.test(
    '2. QuickCut revenue excludes outstanding walk-in balances and computes net fees',
    () => {
      const rev = computeQuickCutPeriodRevenue(SAMPLE_LEDGER, SAMPLE_ORDERS);
      assert.equal(rev.onlineReceivedPaise, 500);
      assert.equal(rev.walkinSettlementsReceivedPaise, 300);
      assert.equal(rev.refundsCompletedPaise, 500);
      assert.equal(rev.netFeesReceivedPaise, 300); // 500 + 300 - 500 = 300
      assert.equal(rev.failedPaymentsCount, 1);

      const dist = computePaymentDistribution(
        rev.onlineReceivedPaise,
        rev.walkinSettlementsReceivedPaise
      );
      assert.equal(dist.onlinePct, 63);
      assert.equal(dist.walkinPct, 37);

      const zeroDist = computePaymentDistribution(0, 0);
      assert.deepEqual(zeroDist, { onlinePct: 0, walkinPct: 0, totalPaise: 0 });
    }
  );

  await t.test('3. Date ranges, Indian currency formatting & revenue trend buckets work', () => {
    assert.equal(formatInr(500), '₹5.00');
    assert.equal(formatInr(125000), '₹1,250.00');
    assert.equal(formatInr(12500000), '₹1,25,000.00');

    const thisYear = resolveFeesDateRange(
      'this_year',
      undefined,
      undefined,
      Date.UTC(2026, 11, 16)
    );
    assert.equal(thisYear.startDate, '2026-01-01');
    assert.equal(thisYear.endDate, '2026-12-16');

    const trend = computeRevenueTrend(SAMPLE_LEDGER, 'daily');
    assert.equal(trend.length, 1);
    assert.equal(trend[0].onlinePaise, 500);
    assert.equal(trend[0].settlementPaise, 300);
  });

  await t.test(
    '4. Settlement statuses map "open (0)" to "No Balance" and filtering/sorting work',
    () => {
      const partial = mapSettlementStatusMeta(SAMPLE_SETTLEMENT_ROWS[0]);
      assert.equal(partial.label, 'Partially Paid');
      const noBal = mapSettlementStatusMeta(SAMPLE_SETTLEMENT_ROWS[1]);
      assert.equal(noBal.label, 'No Balance');

      const filtered = filterAndSortSettlements(SAMPLE_SETTLEMENT_ROWS, {
        search: 'Alex Miller',
        statusFilter: 'partially_paid',
        sortBy: 'highest_pending'
      });
      assert.deepEqual(
        filtered.map(r => r.shop_id),
        ['shop-1']
      );
    }
  );

  await t.test(
    '5. Record settlement validation rejects invalid/excess amounts & missing reference',
    () => {
      const badZero = validateSettlementForm({
        amountInr: '0',
        outstandingPaise: 20000,
        reference: 'REF123',
        paymentDate: '2026-12-16'
      });
      assert.equal(badZero.valid, false);
      assert.ok(badZero.errors.amount);

      const badExceeds = validateSettlementForm({
        amountInr: '300',
        outstandingPaise: 20000,
        reference: 'REF123',
        paymentDate: '2026-12-16'
      });
      assert.equal(badExceeds.valid, false);
      assert.ok(badExceeds.errors.amount);

      const badRef = validateSettlementForm({
        amountInr: '100',
        outstandingPaise: 20000,
        reference: '',
        paymentDate: '2026-12-16'
      });
      assert.equal(badRef.valid, false);
      assert.ok(badRef.errors.reference);

      const goodPartial = validateSettlementForm({
        amountInr: '150',
        outstandingPaise: 20000,
        reference: 'UTR998877',
        paymentDate: '2026-12-16'
      });
      assert.equal(goodPartial.valid, true);
      assert.equal(goodPartial.amountPaise, 15000);
    }
  );

  await t.test('6. Unified transactions & Tamil/English translations work', () => {
    const txs = buildUnifiedTransactions(SAMPLE_LEDGER, SAMPLE_ORDERS);
    assert.equal(
      txs.some(t => t.status === 'Failed' && t.salonName === 'Crown Studio'),
      true
    );
    assert.equal(
      txs.some(t => t.reference === 'UPI-123456' && t.type === 'Walk-in Settlement'),
      true
    );
    assert.notEqual(tFees('fees_payments', 'ta'), 'Fees & Payments');
    assert.notEqual(tFees('no_balance_due', 'ta'), 'No balance due');
  });
});
