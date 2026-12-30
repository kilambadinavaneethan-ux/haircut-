import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  formatCurrencyIndianPaise,
  formatInrRupees,
  normalizeCurrencyInMessage
} from '../src/index';
import {
  deduplicateNotifications,
  enrichAndFilterNotifications,
  type CustomerNotificationRow
} from '../../../apps/customer/src/utils/notificationCenter';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('formatInrRupees handles excessive decimals, whole, fractional, Indian grouping, negative, zero & invalid values', () => {
  assert.equal(formatInrRupees('100.0000000000000000'), '₹100.00');
  assert.equal(formatInrRupees('185.0000000000000000'), '₹185.00');
  assert.equal(formatInrRupees(99.5), '₹99.50');
  assert.equal(formatInrRupees(5), '₹5.00');
  assert.equal(formatInrRupees(0), '₹0.00');
  assert.equal(formatInrRupees(123456.75), '₹1,23,456.75');
  assert.equal(formatInrRupees(1000000), '₹10,00,000.00');
  assert.equal(formatInrRupees(-50.25), '-₹50.25');
  assert.equal(formatInrRupees(NaN), '₹0.00');
  assert.equal(formatInrRupees(Infinity), '₹0.00');
  assert.equal(formatInrRupees(-Infinity), '₹0.00');
  assert.equal(formatInrRupees(null), '₹0.00');
  assert.equal(formatInrRupees(undefined), '₹0.00');
  assert.equal(formatInrRupees('not-a-number'), '₹0.00');

  assert.equal(formatCurrencyIndianPaise(10000, { decimals: 2 }), '₹100.00');
  assert.equal(formatCurrencyIndianPaise(12345675, { decimals: 2 }), '₹1,23,456.75');
  assert.equal(formatCurrencyIndianPaise(-500, { decimals: 2 }), '-₹5.00');
});

test('normalizeCurrencyInMessage fixes legacy decimals without touching phones, IDs, dates, or OTPs', () => {
  assert.equal(
    normalizeCurrencyInMessage('₹100.0000000000000000 added to your Trimmly Wallet.'),
    '₹100.00 added to your Trimmly Wallet.'
  );
  assert.equal(
    normalizeCurrencyInMessage(
      'Paid ₹123456.75000 for TR-BK-102345 on 27 Dec 2026 OTP 482910 call 9876543210'
    ),
    'Paid ₹1,23,456.75 for TR-BK-102345 on 27 Dec 2026 OTP 482910 call 9876543210'
  );
  assert.equal(
    normalizeCurrencyInMessage('Refund of INR 185.0000000000000000 initiated for order 9988776655'),
    'Refund of ₹185.00 initiated for order 9988776655'
  );
  assert.equal(
    normalizeCurrencyInMessage('Convenience fee ₹5 waived'),
    'Convenience fee ₹5.00 waived'
  );
});

test('Notification display normalizes legacy wallet decimals and preserves separate genuine ₹100 txns', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  const rows: CustomerNotificationRow[] = [
    {
      id: 'n1',
      user_id: 'u1',
      title: 'Trimmly Wallet Credited',
      message: '₹100.0000000000000000 added to your Trimmly Wallet.',
      type: 'wallet_update',
      read: false,
      metadata: { event_key: 'wallet_topup:txn-A:captured', topup_id: 'txn-A' },
      created_at: '2026-12-27T10:00:00.000Z'
    },
    {
      id: 'n1-dup',
      user_id: 'u1',
      title: 'Trimmly Wallet Credited',
      message: '₹100.0000000000000000 added to your Trimmly Wallet.',
      type: 'wallet_update',
      read: false,
      metadata: { event_key: 'wallet_topup:txn-A:captured', topup_id: 'txn-A' },
      created_at: '2026-12-27T10:00:01.000Z'
    },
    {
      id: 'n2',
      user_id: 'u1',
      title: 'Trimmly Wallet Credited',
      message: '₹100.0000000000000000 added to your Trimmly Wallet.',
      type: 'wallet_update',
      read: false,
      metadata: { event_key: 'wallet_topup:txn-B:captured', topup_id: 'txn-B' },
      created_at: '2026-12-27T09:00:00.000Z'
    }
  ];

  // Duplicate event_key dropped, distinct genuine transaction preserved
  const deduped = deduplicateNotifications(rows);
  assert.equal(deduped.length, 2);

  const sections = enrichAndFilterNotifications({ rows, filter: 'all', language: 'en', now });
  const enriched = sections.flatMap(s => s.data);
  assert.equal(enriched.length, 2);
  assert.equal(enriched[0].message, '₹100.00 added to your Trimmly Wallet.');
  assert.equal(enriched[1].message, '₹100.00 added to your Trimmly Wallet.');
});

test('SQL migration 20261227000006 eliminates bare /100.0::text and keeps idempotency', () => {
  const sql = read(
    'supabase/migrations/20261227000006_fix_wallet_notification_currency_format.sql'
  );
  const executableSql = sql
    .split('\n')
    .filter(line => !line.trimStart().startsWith('--'))
    .join('\n');
  assert.match(executableSql, /CREATE OR REPLACE FUNCTION public\.format_inr_paise/);
  assert.match(executableSql, /public\.format_inr_paise\(v_topup\.amount_paise\)/);
  assert.match(executableSql, /ON CONFLICT DO NOTHING/);
  assert.match(executableSql, /wallet_topup:/);
  assert.doesNotMatch(executableSql, /\(v_topup\.amount_paise\s*\/\s*100\.0\)::text/);
});
