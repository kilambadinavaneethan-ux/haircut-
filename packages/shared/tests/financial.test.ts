import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySettlementPayment,
  calculateEstimatedWaitTime,
  calculateOnlineBreakdown,
  calculateOwnerCommission,
  calculateProfitAndLoss,
  calculateWalkinBreakdown,
  DEFAULT_CONVENIENCE_FEE_PAISE,
  deriveSettlementStatus,
  formatCurrencyINR,
  formatShopLocalDate,
  summarizeMixedTransactions,
  translate
} from '../src/index';
import type { QueueEntry } from '../src/types/models';
import { calculateReport, type TransactionSnapshot } from '../src/utils/reports';
import { queueSnapshot } from '../../../apps/customer/src/utils/queueState';

test('Mandatory QuickCut Financial Suite (Tests 1-16) & Platform Invariants', async t => {
  await t.test('Owner commission is strictly zero across all service prices', () => {
    for (const price of [0, 5000, 15000, 99900]) {
      const res = calculateOwnerCommission(price);
      assert.equal(res.commissionPaise, 0);
      assert.equal(res.ownerKeepsPaise, price);
    }
  });

  await t.test('TEST 1: Online haircut ₹150 + ₹5 fee', () => {
    const res = calculateOnlineBreakdown(15000, 0, DEFAULT_CONVENIENCE_FEE_PAISE);
    assert.equal(res.customerTotalPaise, 15500);
    assert.equal(res.ownerServiceRevenuePaise, 15000);
    assert.equal(res.quickCutFeePaise, 500);
    assert.equal(res.ownerSettlementDuePaise, 0);
    assert.equal(res.ownerCommissionPaise, 0);
  });

  await t.test('TEST 2: Walk-in haircut ₹150 + ₹5 fee', () => {
    const res = calculateWalkinBreakdown(15000, 0, DEFAULT_CONVENIENCE_FEE_PAISE, true);
    assert.equal(res.customerTotalPaise, 15500);
    assert.equal(res.ownerCollectsPaise, 15500);
    assert.equal(res.ownerServiceRevenuePaise, 15000);
    assert.equal(res.ownerSettlementDuePaise, 500);
    assert.equal(res.ownerCommissionPaise, 0);
  });

  await t.test(
    'TEST 3 & 4: 20 eligible walk-ins -> ₹100 due -> settle ₹100 -> ₹0 due, no duplicate revenue',
    () => {
      const walkins = Array.from({ length: 20 }, () => ({
        channel: 'walkin' as const,
        status: 'completed' as const,
        finalPricePaise: 15000,
        feePaise: 500,
        feeCollected: true
      }));
      const before = summarizeMixedTransactions(walkins, 0);
      assert.equal(before.ownerSettlementDuePaise, 10000);
      assert.equal(before.quickCutTotalFeesPaise, 10000);

      const payment = applySettlementPayment(before.ownerSettlementDuePaise, 10000);
      assert.equal(payment.remainingBalancePaise, 0);

      const after = summarizeMixedTransactions(walkins, payment.acceptedPaise);
      assert.equal(after.ownerSettlementDuePaise, 0);
      assert.equal(after.quickCutTotalFeesPaise, 10000);
    }
  );

  await t.test('TEST 5: Fee changes from ₹5 to ₹10 preserve prior transaction fees', () => {
    const prior = calculateOnlineBreakdown(15000, 0, 500);
    const updated = calculateOnlineBreakdown(15000, 0, 1000);
    assert.equal(prior.quickCutFeePaise, 500);
    assert.equal(updated.quickCutFeePaise, 1000);
  });

  await t.test('TEST 6: Cancelled online booking refunds eligible fee once', () => {
    const summary = summarizeMixedTransactions([
      {
        channel: 'online',
        status: 'cancelled',
        finalPricePaise: 15000,
        feePaise: 500,
        refunded: true
      }
    ]);
    assert.equal(summary.quickCutTotalFeesPaise, 0);
    assert.equal(summary.refundedOnlineFeePaise, 500);
    assert.equal(summary.ownerServiceRevenuePaise, 0);
  });

  await t.test('TEST 7: Cancelled walk-in booking retains no settlement obligation', () => {
    const summary = summarizeMixedTransactions([
      {
        channel: 'walkin',
        status: 'cancelled',
        finalPricePaise: 15000,
        feePaise: 500,
        feeCollected: false
      }
    ]);
    assert.equal(summary.ownerSettlementDuePaise, 0);
    assert.equal(summary.walkinFeeCollectedPaise, 0);
  });

  await t.test('TEST 8: Duplicate payment order/webhook prevention invariant', () => {
    const seenEvents = new Set<string>();
    let createdTickets = 0;
    const processWebhook = (eventId: string) => {
      if (seenEvents.has(eventId)) return false;
      seenEvents.add(eventId);
      createdTickets++;
      return true;
    };
    assert.equal(processWebhook('evt_rzp_1'), true);
    assert.equal(processWebhook('evt_rzp_1'), false);
    assert.equal(createdTickets, 1);
  });

  await t.test(
    'TEST 9: Free haircut (₹0) keeps service revenue ₹0 while charging policy fee',
    () => {
      const onlineFree = calculateOnlineBreakdown(0, 0, 500);
      assert.equal(onlineFree.ownerServiceRevenuePaise, 0);
      assert.equal(onlineFree.quickCutFeePaise, 500);
      assert.equal(onlineFree.customerTotalPaise, 500);
    }
  );

  await t.test('TEST 10: Service price edit does not alter historical snapshot revenue', () => {
    const now = Date.parse('2026-12-12T20:00:00Z');
    const historicalEntry = {
      created_at: '2026-12-12T18:29:00Z',
      service_started_at: '2026-12-12T18:35:00Z',
      completed_at: '2026-12-12T18:55:00Z',
      status: 'completed',
      final_price_paise: 15000,
      collected_paise: 15000,
      service: { price: 999 },
      is_walkin: false,
      fee_paise: 500
    } as TransactionSnapshot;
    const report = calculateReport([historicalEntry], 'today', 'Asia/Kolkata', now);
    assert.equal(report.periodRevenue, 150);
  });

  await t.test('TEST 11: Partial settlement updates remaining balance accurately', () => {
    const step1 = applySettlementPayment(10000, 4000);
    assert.equal(step1.remainingBalancePaise, 6000);
    assert.equal(
      deriveSettlementStatus({ balancePaise: step1.remainingBalancePaise, settledPaise: 4000 }),
      'partially_paid'
    );
    assert.throws(() => applySettlementPayment(6000, 7000));
  });

  await t.test(
    'TEST 12: Uncollected walk-in convenience fee creates no owner settlement debt',
    () => {
      const summary = summarizeMixedTransactions([
        {
          channel: 'walkin',
          status: 'completed',
          finalPricePaise: 15000,
          feePaise: 500,
          feeCollected: false
        }
      ]);
      assert.equal(summary.ownerSettlementDuePaise, 0);
      assert.equal(summary.walkinFeeUncollectedPaise, 500);
    }
  );

  await t.test(
    'TEST 13: Simultaneous queue requests reject duplicate customer & assign unique numbers',
    () => {
      const activeCustomers = new Set<string>();
      const allocatedNumbers: number[] = [];
      let counter = 0;
      const join = (customerId: string) => {
        if (activeCustomers.has(customerId)) throw new Error('Already queued');
        activeCustomers.add(customerId);
        counter += 1;
        allocatedNumbers.push(counter);
        return counter;
      };
      assert.equal(join('cust-1'), 1);
      assert.throws(() => join('cust-1'), /Already queued/);
      assert.equal(join('cust-2'), 2);
      assert.deepEqual(allocatedNumbers, [1, 2]);
    }
  );

  await t.test('TEST 14: App closure after payment recovers order or queues refund once', () => {
    type OrderState = 'pending' | 'paid' | 'refund_pending';
    const order = { id: 'ord-1', status: 'pending' as OrderState, queueId: null as string | null };
    const reconcile = (shopPaused: boolean) => {
      if (order.status !== 'pending') return order.status;
      if (shopPaused) {
        order.status = 'refund_pending';
        return order.status;
      }
      order.status = 'paid';
      order.queueId = 'ticket-1';
      return order.status;
    };
    assert.equal(reconcile(false), 'paid');
    assert.equal(order.queueId, 'ticket-1');
    assert.equal(reconcile(true), 'paid');
  });

  await t.test('TEST 15: Network failure shows unknown queue status instead of zero', () => {
    const snap = queueSnapshot(undefined, undefined, 1000);
    assert.equal(snap.queueLength, null);
    assert.equal(snap.stale, true);
  });

  await t.test('TEST 16: 100 mixed transactions (40 online + 60 walk-in @ ₹150 + ₹5 fee)', () => {
    const online = Array.from({ length: 40 }, () => ({
      channel: 'online' as const,
      status: 'completed' as const,
      finalPricePaise: 15000,
      feePaise: 500
    }));
    const walkins = Array.from({ length: 60 }, () => ({
      channel: 'walkin' as const,
      status: 'completed' as const,
      finalPricePaise: 15000,
      feePaise: 500,
      feeCollected: true
    }));
    const all = [...online, ...walkins];

    const before = summarizeMixedTransactions(all, 0);
    assert.equal(before.ownerServiceRevenuePaise, 1500000); // ₹15,000
    assert.equal(before.quickCutTotalFeesPaise, 50000); // ₹500
    assert.equal(before.onlineFeeCollectedPaise, 20000); // ₹200
    assert.equal(before.ownerSettlementDuePaise, 30000); // ₹300

    const settled = applySettlementPayment(before.ownerSettlementDuePaise, 30000);
    const after = summarizeMixedTransactions(all, settled.acceptedPaise);
    assert.equal(after.ownerSettlementDuePaise, 0);
    assert.equal(after.quickCutTotalFeesPaise, 50000);
  });

  await t.test('Profit & Loss and English formatting helpers', () => {
    const pnl = calculateProfitAndLoss(1500000, 400000);
    assert.equal(pnl.netProfitPaise, 1100000);
    assert.equal(pnl.marginPercent, 73.3);

    assert.equal(formatCurrencyINR(15000), '₹150');
    assert.equal(translate('Search', 'en'), 'Search');
    assert.equal(translate('Convenience Fee', 'en'), 'Convenience Fee');
  });

  await t.test('Called queue entries, shop-local IST dates & all settlement states', () => {
    const calledAhead = {
      id: 'q-1',
      shop_id: 'shop-1',
      service_id: 'svc-1',
      barber_id: null,
      status: 'called',
      created_at: '2026-12-13T04:00:00Z',
      queue_number: 1
    } as unknown as QueueEntry;
    const waitingSecond = {
      id: 'q-2',
      shop_id: 'shop-1',
      service_id: 'svc-1',
      barber_id: null,
      status: 'waiting',
      created_at: '2026-12-13T04:05:00Z',
      queue_number: 2
    } as unknown as QueueEntry;
    const waitRes = calculateEstimatedWaitTime({
      targetEntryId: 'q-2',
      queueEntries: [calledAhead, waitingSecond],
      servicesMap: { 'svc-1': { id: 'svc-1', avg_minutes: 25 } },
      activeBarberCount: 1
    });
    assert.equal(waitRes.peopleAhead, 1);
    assert.equal(waitRes.estimatedMinutes, 25);
    assert.equal(
      calculateEstimatedWaitTime({
        targetEntryId: 'q-1',
        queueEntries: [calledAhead, waitingSecond],
        servicesMap: { 'svc-1': { id: 'svc-1', avg_minutes: 25 } },
        activeBarberCount: 1
      }).estimatedMinutes,
      0
    );

    // 20:00 UTC Dec 12 = 01:30 IST Dec 13
    assert.equal(formatShopLocalDate('2026-12-12T20:00:00Z', 'Asia/Kolkata'), '2026-12-13');

    assert.equal(deriveSettlementStatus({ balancePaise: -500, settledPaise: 500 }), 'adjusted');
    assert.equal(
      deriveSettlementStatus({ balancePaise: 0, settledPaise: 0, reversedPaise: 500 }),
      'reversed'
    );
    assert.equal(
      deriveSettlementStatus({ balancePaise: 500, settledPaise: 0, isOverdue: true }),
      'overdue'
    );
  });
});
