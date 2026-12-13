import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateReport,
  queuePrice,
  type Transaction
} from '../../../apps/owner/src/utils/report';
const now = Date.parse('2026-12-12T20:00:00Z');
const visit = {
  created_at: '2026-12-12T18:29:00Z',
  service_started_at: '2026-12-12T18:35:00Z',
  completed_at: '2026-12-12T18:55:00Z',
  status: 'completed',
  final_price_paise: 15000,
  collected_paise: 15000,
  service: { price: 999 },
  is_walkin: true,
  fee_paise: 500
} as Transaction;
test('Owner reports use service snapshots, exclude fees and flag missing prices', () => {
  const rows = [
    visit,
    { ...visit, final_price_paise: 0, collected_paise: 0 },
    { ...visit, final_price_paise: null, collected_paise: null }
  ];
  const r = calculateReport(rows, 'today', 'Asia/Kolkata', now);
  assert.equal(r.periodRevenue, 150);
  assert.equal(r.collected, 150);
  assert.equal(r.averagePerCustomer, 75);
  assert.equal(r.unknown, 1);
  assert.equal(r.servedToday, 3);
  assert.equal(r.todayCount, 0);
  assert.equal(r.avgWaitTime, 6);
  assert.equal(r.avgServiceTime, 20);
  assert.equal(queuePrice(visit), '₹150 + ₹5 fee = ₹155');
});
test('Owner charts use the selected range and separate walk-in cancellations', () => {
  const r = calculateReport(
    [
      { ...visit, status: 'cancelled' },
      { ...visit, is_walkin: false, refund_paise: 1000, service_started_at: null },
      { ...visit, completed_at: '2026-12-05T18:55:00Z' }
    ],
    '7d',
    'Asia/Kolkata',
    now
  );
  assert.equal(r.bars.length, 7);
  assert.equal(r.weeklyCount, 1);
  assert.equal(r.onlineCount, 1);
  assert.equal(r.walkinCount, 0);
  assert.equal(r.cancelledCount, 1);
  assert.equal(r.periodRevenue, 140);
  assert.equal(r.avgWaitTime, null);
  assert.equal(r.hoursMap[23], 3);
  assert.equal(calculateReport([visit], '30d', 'Asia/Kolkata', now).bars.length, 30);
  const annual = calculateReport([visit], 'annual', 'Asia/Kolkata', now);
  assert.equal(annual.bars.length, 12);
  assert.equal(annual.bars[11].key, '2026-12');
  assert.equal(annual.bars[11].revenue, 150);
});
