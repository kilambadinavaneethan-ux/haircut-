import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  classifyNotificationCategory,
  deduplicateNotifications,
  enrichAndFilterNotifications,
  formatRelativeNotificationTime,
  formatUnreadBadge,
  getNotificationGroupKey,
  NOTIFICATION_FILTER_TABS,
  type CustomerNotificationRow
} from '../../../apps/customer/src/utils/notificationCenter';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('formatUnreadBadge handles 0, 1..99, and 99+ accurately', () => {
  assert.equal(formatUnreadBadge(0), null);
  assert.equal(formatUnreadBadge(-3), null);
  assert.equal(formatUnreadBadge(1), '1');
  assert.equal(formatUnreadBadge(42), '42');
  assert.equal(formatUnreadBadge(99), '99');
  assert.equal(formatUnreadBadge(100), '99+');
  assert.equal(formatUnreadBadge(250), '99+');
});

test('classifyNotificationCategory routes all 6 notification categories accurately', () => {
  assert.equal(classifyNotificationCategory('queue_update', "You're next!"), 'queue');
  assert.equal(classifyNotificationCategory('appointment_confirmed', 'Confirmed'), 'appointments');
  assert.equal(classifyNotificationCategory('payment_success', '₹185 paid'), 'payments');
  assert.equal(classifyNotificationCategory('wallet_recharge', '₹100 added'), 'wallet');
  assert.equal(classifyNotificationCategory('special_offer', '20% off'), 'offers');
  assert.equal(classifyNotificationCategory('system_notice', 'Trimmly update'), 'updates');
});

test('Smart grouping & relative timestamps work accurately in EN & TA', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  assert.equal(getNotificationGroupKey('2026-12-27T11:55:00.000Z', now), 'today');
  assert.equal(getNotificationGroupKey('2026-12-26T10:00:00.000Z', now), 'yesterday');
  assert.equal(getNotificationGroupKey('2026-12-23T10:00:00.000Z', now), 'this_week');
  assert.equal(getNotificationGroupKey('2026-12-01T10:00:00.000Z', now), 'earlier');

  assert.equal(formatRelativeNotificationTime('2026-12-27T11:59:30.000Z', 'en', now), 'Just now');
  assert.equal(
    formatRelativeNotificationTime('2026-12-27T11:55:00.000Z', 'en', now),
    '5 minutes ago'
  );
  assert.equal(
    formatRelativeNotificationTime('2026-12-27T10:00:00.000Z', 'en', now),
    '2 hours ago'
  );
  assert.equal(formatRelativeNotificationTime('2026-12-26T10:00:00.000Z', 'en', now), 'Yesterday');
  assert.equal(formatRelativeNotificationTime('2026-12-27T11:59:30.000Z', 'ta', now), 'இப்போது');
});

test('deduplicateNotifications prevents duplicate event_key and id rows', () => {
  const rows: CustomerNotificationRow[] = [
    {
      id: '1',
      user_id: 'u1',
      title: 'Queue',
      message: 'A',
      type: 'queue_update',
      read: false,
      metadata: { event_key: 'q-1-called' },
      created_at: '2026-12-27T11:00:00.000Z'
    },
    {
      id: '2',
      user_id: 'u1',
      title: 'Queue dup',
      message: 'B',
      type: 'queue_update',
      read: false,
      metadata: { event_key: 'q-1-called' },
      created_at: '2026-12-27T10:59:00.000Z'
    },
    {
      id: '1',
      user_id: 'u1',
      title: 'Same id',
      message: 'C',
      type: 'queue_update',
      read: false,
      metadata: null,
      created_at: '2026-12-27T10:58:00.000Z'
    },
    {
      id: '3',
      user_id: 'u1',
      title: 'Wallet',
      message: '₹100 added',
      type: 'wallet_recharge',
      read: true,
      metadata: { shop_name: 'Kaveri Studio' },
      created_at: '2026-12-26T10:00:00.000Z'
    }
  ];
  const deduped = deduplicateNotifications(rows);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].id, '1');
  assert.equal(deduped[1].id, '3');

  const unreadSections = enrichAndFilterNotifications({
    rows,
    filter: 'unread',
    language: 'en',
    now: new Date('2026-12-27T12:00:00.000Z')
  });
  assert.equal(unreadSections.length, 1);
  assert.equal(unreadSections[0].data[0].category, 'queue');
  assert.equal(NOTIFICATION_FILTER_TABS.length, 8);
});

test('Notification centre & service contracts enforce Realtime, pagination, and safe deletion', () => {
  const svc = read('apps/customer/src/services/notificationCenterService.ts');
  assert.match(svc, /NOTIFICATIONS_PAGE_SIZE = 20/);
  assert.match(svc, /postgres_changes/);
  assert.match(svc, /removeChannel/);
  assert.match(svc, /\.from\('notifications'\)\s*\.delete\(\)/);
  assert.doesNotMatch(svc, /\.from\('queue_entries'\)\s*\.delete/);
  assert.doesNotMatch(svc, /\.from\('payment_orders'\)\s*\.delete/);
  assert.doesNotMatch(svc, /\.from\('wallet_ledger_entries'\)\s*\.delete/);

  const screen = read('apps/customer/src/screens/Notifications/NotificationsScreen.tsx');
  assert.match(screen, /NotificationEmptyState/);
  assert.match(screen, /onUndoDelete/);
  assert.match(screen, /Mark all as read/);
  assert.match(screen, /onScrollBeginDrag=\{closeAllSwipes\}/);

  const card = read('apps/customer/src/screens/Notifications/NotificationCard.tsx');
  assert.match(card, /unreadBg:\s*'#302219'/);
  assert.match(card, /readBg:\s*'#211C19'/);
  assert.match(card, /unreadBg:\s*'#FFF7E8'/);
  assert.match(card, /readBg:\s*'#FFFFFF'/);
  assert.match(card, /zIndex:\s*2/);
  assert.match(card, /rightSwipeReadOpacity/);
  assert.match(card, /leftSwipeDeleteOpacity/);
  assert.doesNotMatch(card, /unreadBg.*rgba/i);
});

test('Generic Trimmly titles resolve to meaningful event titles & vector icons', () => {
  const now = new Date('2026-12-27T12:00:00.000Z');
  const rows: CustomerNotificationRow[] = [
    {
      id: 'r1',
      user_id: 'u1',
      title: 'Trimmly',
      message: 'Refund processed',
      type: 'queue_update',
      read: false,
      metadata: null,
      created_at: '2026-12-27T09:00:00.000Z'
    },
    {
      id: 'r2',
      user_id: 'u1',
      title: 'Trimmly',
      message: 'Ticket cancelled',
      type: 'queue_update',
      read: false,
      metadata: null,
      created_at: '2026-12-27T08:50:00.000Z'
    },
    {
      id: 'r3',
      user_id: 'u1',
      title: 'Trimmly',
      message: 'Payment received',
      type: 'queue_update',
      read: false,
      metadata: null,
      created_at: '2026-12-27T08:40:00.000Z'
    },
    {
      id: 'r4',
      user_id: 'u1',
      title: 'Trimmly',
      message: 'Service completed',
      type: 'queue_update',
      read: false,
      metadata: null,
      created_at: '2026-12-27T08:30:00.000Z'
    },
    {
      id: 'r5',
      user_id: 'u1',
      title: 'Trimmly',
      message: 'Queue ticket confirmed',
      type: 'queue_update',
      read: false,
      metadata: null,
      created_at: '2026-12-27T08:20:00.000Z'
    }
  ];
  const sections = enrichAndFilterNotifications({ rows, filter: 'all', language: 'en', now });
  const enriched = sections.flatMap(s => s.data);
  assert.equal(enriched[0].title, 'Refund Processed');
  assert.equal(enriched[0].icon, 'return-up-back-outline');
  assert.equal(enriched[1].title, 'Queue Cancelled');
  assert.equal(enriched[1].icon, 'close-circle-outline');
  assert.equal(enriched[2].title, 'Payment Successful');
  assert.equal(enriched[2].icon, 'card-outline');
  assert.equal(enriched[3].title, 'Service Completed');
  assert.equal(enriched[3].icon, 'cut-outline');
  assert.equal(enriched[4].title, 'Queue Ticket Confirmed');
  assert.equal(enriched[4].icon, 'ticket-outline');
});
