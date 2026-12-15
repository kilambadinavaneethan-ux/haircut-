import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { filterUpcomingShopAppointments, isAppointmentPastDue as checkSharedPastDue } from '../src';
import {
  formatHistoryDateTime,
  formatRecordCurrency,
  getHistoryStatusPresentation,
  groupRecordsByMonth,
  type HistoryAppointmentSource,
  type HistoryPaymentOrderSource,
  type HistoryQueueSource,
  isAppointmentPastDue,
  isVisitEligibleForReview,
  normalizeAndClassifyBookings
} from '../../../apps/customer/src/utils/historyUi';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function makeQueue(overrides: Partial<HistoryQueueSource> = {}): HistoryQueueSource {
  return {
    id: 'q-1',
    shop_id: 'shop-1',
    customer_id: 'cust-1',
    barber_id: 'barber-1',
    service_id: 'svc-1',
    guest_name: null,
    guest_phone: null,
    queue_number: 4,
    status: 'completed',
    qr_code_token: 'qr-abc',
    checked_in_at: '2026-12-10T05:00:00Z',
    called_at: '2026-12-10T05:05:00Z',
    completed_at: '2026-12-10T05:30:00Z',
    created_at: '2026-12-10T04:45:00Z',
    final_price_paise: 20000,
    fee_paise: 500,
    payment_status: 'paid',
    shop: {
      id: 'shop-1',
      owner_id: 'owner-1',
      name: 'Crown & Blade Barbershop',
      address: '42 Brigade Rd, Bengaluru',
      phone: '+91 98400 12345',
      latitude: 12.9716,
      longitude: 77.5946,
      status: 'approved',
      is_queue_paused: false,
      opening_time: '09:00:00',
      closing_time: '18:00:00',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
      timezone: 'Asia/Kolkata'
    },
    service: {
      id: 'svc-1',
      shop_id: 'shop-1',
      name: 'Beard Sculpting & Hot Towel',
      price: 200,
      avg_minutes: 20,
      is_active: true,
      created_at: '2026-12-01T00:00:00Z'
    },
    barber: {
      id: 'barber-1',
      shop_id: 'shop-1',
      name: 'Marco Rossi',
      display_name: 'Marco Rossi',
      is_active: true,
      created_at: '2026-12-01T00:00:00Z'
    },
    ...overrides
  };
}

function makeAppt(overrides: Partial<HistoryAppointmentSource> = {}): HistoryAppointmentSource {
  return {
    id: 'appt-1',
    customer_id: 'cust-1',
    shop_id: 'shop-1',
    queue_id: null,
    selected_stylist_id: 'barber-1',
    preferred_stylist_gender: null,
    appointment_date: '2026-12-20',
    appointment_start: '2026-12-20T09:00:00Z',
    appointment_end: '2026-12-20T09:30:00Z',
    total_duration_minutes: 30,
    total_service_amount_paise: 35000,
    convenience_fee_paise: 500,
    appointment_status: 'confirmed',
    payment_status: 'paid',
    qr_code_token: 'qr-appt-1',
    customer_notes: null,
    created_at: '2026-12-15T06:00:00Z',
    shop: {
      name: 'Crown & Blade Barbershop',
      address: '42 Brigade Rd, Bengaluru',
      timezone: 'Asia/Kolkata'
    },
    barber: { name: 'Leo Gomez', display_name: 'Leo Gomez' },
    ...overrides
  };
}

test('Upcoming appointments sort nearest first and exclude past-due uncompleted appointments', () => {
  const nowMs = Date.parse('2026-12-15T10:00:00Z');

  const futureLater = makeAppt({
    id: 'appt-later',
    appointment_date: '2026-12-18',
    appointment_start: '2026-12-18T10:00:00Z',
    appointment_end: '2026-12-18T10:30:00Z'
  });
  const futureSooner = makeAppt({
    id: 'appt-sooner',
    appointment_date: '2026-12-16',
    appointment_start: '2026-12-16T08:00:00Z',
    appointment_end: '2026-12-16T08:30:00Z',
    appointment_status: 'pending_payment'
  });
  // Past appointment still marked confirmed in DB -> must move to cancelled/expired, NOT upcoming or completed
  const pastDue = makeAppt({
    id: 'appt-past',
    appointment_date: '2026-12-14',
    appointment_start: '2026-12-14T08:00:00Z',
    appointment_end: '2026-12-14T08:30:00Z',
    appointment_status: 'confirmed'
  });

  assert.equal(isAppointmentPastDue(futureSooner, nowMs), false);
  assert.equal(isAppointmentPastDue(pastDue, nowMs), true);

  const classified = normalizeAndClassifyBookings({
    appointments: [futureLater, pastDue, futureSooner],
    nowMs
  });

  assert.deepEqual(
    classified.upcoming.map(r => r.recordId),
    ['appt-sooner', 'appt-later']
  );
  assert.equal(classified.upcoming[0].displayStatus, 'pending');
  assert.equal(classified.upcoming[1].displayStatus, 'confirmed');
  assert.equal(classified.upcoming[0].totalAmountPaise, 35500);

  // Never falsely marked completed when scheduled time passes
  assert.equal(classified.completed.length, 0);
  assert.equal(classified.cancelled.length, 1);
  assert.equal(classified.cancelled[0].recordId, 'appt-past');
  assert.equal(classified.cancelled[0].displayStatus, 'expired');

  // Active live-queue tickets also appear in Upcoming and respect deduplication
  const activeWaitingQueue = makeQueue({
    id: 'q-waiting',
    queue_number: 1,
    status: 'waiting',
    completed_at: null,
    checked_in_at: null,
    created_at: '2026-12-15T09:00:00Z'
  });
  const withQueue = normalizeAndClassifyBookings({
    activeQueueEntries: [activeWaitingQueue],
    appointments: [futureLater, pastDue, futureSooner],
    nowMs
  });
  assert.equal(withQueue.upcoming.length, 3);
  assert.equal(withQueue.upcoming[0].uniqueKey, 'queue:q-waiting');
  assert.equal(withQueue.upcoming[0].displayStatus, 'waiting');
  assert.equal(withQueue.upcoming[0].ticketNumber, 1);
  assert.equal(withQueue.upcoming[0].canRate, false);

  // Shared filterUpcomingShopAppointments removes expired appointments from Staff Upcoming list
  const expiredEarlierToday = makeAppt({
    id: 'appt-930am',
    appointment_date: '2026-12-15',
    appointment_start: '2026-12-15T04:00:00Z', // 9:30 AM IST
    appointment_end: '2026-12-15T04:40:00Z', // 10:10 AM IST
    appointment_status: 'confirmed'
  });
  const checkedInStillInChair = makeAppt({
    id: 'appt-checkedin',
    appointment_date: '2026-12-15',
    appointment_start: '2026-12-15T09:00:00Z',
    appointment_end: '2026-12-15T09:30:00Z',
    appointment_status: 'checked_in'
  });
  // At 3:19 PM IST (09:49 UTC), the 9:30 AM confirmed slot is expired and excluded for Staff,
  // while checked_in and future confirmed slots remain.
  const staffNowMs = Date.parse('2026-12-15T09:49:00Z');
  assert.equal(checkSharedPastDue(expiredEarlierToday, 'Asia/Kolkata', staffNowMs), true);
  assert.equal(checkSharedPastDue(checkedInStillInChair, 'Asia/Kolkata', staffNowMs), false);
  const staffUpcoming = filterUpcomingShopAppointments(
    [futureLater, expiredEarlierToday, checkedInStillInChair],
    'Asia/Kolkata',
    staffNowMs
  );
  assert.deepEqual(
    staffUpcoming.map(a => a.id),
    ['appt-checkedin', 'appt-later']
  );
});

test('Completed and cancelled queue visits preserve repeated ticket numbers, group by month, and deduplicate linked bookings', () => {
  const qDecCompleted = makeQueue({
    id: 'q-dec',
    queue_number: 1,
    status: 'completed',
    created_at: '2026-12-12T06:00:00Z',
    completed_at: '2026-12-12T06:25:00Z',
    shop_reviews: [{ rating: 5, comment: 'Great cut' }]
  });
  const qNovCompleted = makeQueue({
    id: 'q-nov',
    queue_number: 1, // same ticket number #1 on a different date must stay unique by id
    status: 'completed',
    created_at: '2026-11-20T06:00:00Z',
    completed_at: '2026-11-20T06:25:00Z'
  });
  const qCancelled = makeQueue({
    id: 'q-cancel',
    queue_number: 7,
    status: 'cancelled',
    created_at: '2026-12-11T05:00:00Z',
    completed_at: null,
    checked_in_at: null
  });
  const qNoShow = makeQueue({
    id: 'q-noshow',
    queue_number: 9,
    status: 'no_show',
    created_at: '2026-12-09T05:00:00Z',
    completed_at: null,
    checked_in_at: null
  });

  // Appointment already linked to q-dec via queue_id must NOT duplicate
  const linkedAppt = makeAppt({
    id: 'appt-linked',
    queue_id: 'q-dec',
    appointment_status: 'completed'
  });

  const orders: HistoryPaymentOrderSource[] = [
    // Linked order should not duplicate q-dec
    {
      id: 'ord-linked',
      shop_id: 'shop-1',
      service_id: 'svc-1',
      barber_id: null,
      amount_paise: 500,
      status: 'paid',
      created_at: '2026-12-12T05:55:00Z',
      checkout_url: null,
      expires_at: '2026-12-12T06:15:00Z',
      queue_id: 'q-dec'
    },
    // Unlinked expired order stays preserved under Cancelled/Expired
    {
      id: 'ord-expired',
      shop_id: 'shop-1',
      service_id: 'svc-1',
      barber_id: null,
      amount_paise: 500,
      status: 'expired',
      created_at: '2026-12-08T05:00:00Z',
      checkout_url: null,
      expires_at: '2026-12-08T05:15:00Z',
      shop: { name: 'Crown & Blade Barbershop', timezone: 'Asia/Kolkata' },
      service: { name: 'Beard Sculpting', avg_minutes: 15 }
    }
  ];

  const classified = normalizeAndClassifyBookings({
    queueEntries: [qNovCompleted, qDecCompleted, qCancelled, qNoShow],
    appointments: [linkedAppt],
    paymentOrders: orders,
    nowMs: Date.parse('2026-12-15T10:00:00Z')
  });

  // Deduplicated & newest-first
  assert.deepEqual(
    classified.completed.map(r => r.uniqueKey),
    ['queue:q-dec', 'queue:q-nov']
  );
  assert.equal(classified.completed[0].ticketNumber, 1);
  assert.equal(classified.completed[1].ticketNumber, 1);
  assert.equal(classified.completed[0].review?.rating, 5);

  const monthGroups = groupRecordsByMonth(classified.completed);
  assert.equal(monthGroups.length, 2);
  assert.match(monthGroups[0].title, /December 2026/);
  assert.match(monthGroups[1].title, /November 2026/);

  assert.deepEqual(
    classified.cancelled.map(r => r.uniqueKey),
    ['queue:q-cancel', 'queue:q-noshow', 'order:ord-expired']
  );

  // Only completed queue visits are eligible for review — never cancelled/no_show/expired
  assert.equal(isVisitEligibleForReview(classified.completed[0]), true);
  for (const ineligible of classified.cancelled) {
    assert.equal(isVisitEligibleForReview(ineligible), false);
  }
});

test('Status presentations and Indian formatting match design requirements', () => {
  assert.equal(getHistoryStatusPresentation('confirmed').tone, 'success');
  assert.equal(getHistoryStatusPresentation('confirmed').label, 'Confirmed');

  assert.equal(getHistoryStatusPresentation('pending').tone, 'warning');
  assert.equal(getHistoryStatusPresentation('pending').label, 'Pending');

  assert.equal(getHistoryStatusPresentation('completed').tone, 'success');
  assert.equal(getHistoryStatusPresentation('completed').label, 'Completed');

  assert.equal(getHistoryStatusPresentation('cancelled').tone, 'danger');
  assert.equal(getHistoryStatusPresentation('cancelled').label, 'Cancelled');

  assert.equal(getHistoryStatusPresentation('expired').tone, 'neutral');
  assert.equal(getHistoryStatusPresentation('expired').label, 'Expired');

  assert.equal(formatRecordCurrency(20500), '₹205');
  assert.equal(formatRecordCurrency(0), '₹0');
  assert.equal(formatRecordCurrency(null), null);

  const formatted = formatHistoryDateTime('2026-12-15T09:00:00Z', 'Asia/Kolkata');
  assert.ok(formatted.includes('2026'));
});

test('History redesign UI contracts implement compact tabs, 5-star sheet, bottom details sheet, and Rebook flow', () => {
  const historyScreen = readRepoFile('apps/customer/src/screens/History/HistoryScreen.tsx');
  const visitCard = readRepoFile('apps/customer/src/screens/History/HistoryVisitCard.tsx');
  const reviewBtn = readRepoFile('apps/customer/src/screens/History/Review.tsx');
  const ratingSheet = readRepoFile('apps/customer/src/screens/History/RatingBottomSheet.tsx');
  const detailsSheet = readRepoFile('apps/customer/src/screens/History/VisitDetailsSheet.tsx');
  const rootNav = readRepoFile('apps/customer/src/app/RootNavigator.tsx');

  // Compact header, no Back to Salons button, 3 tabs with upcoming count, SectionList + pagination
  assert.ok(historyScreen.includes('Bookings & History'));
  assert.equal(historyScreen.includes('Back to Salons'), false);
  assert.ok(historyScreen.includes('SectionList'));
  assert.ok(historyScreen.includes('RefreshControl'));
  assert.ok(historyScreen.includes('onEndReached'));
  assert.ok(historyScreen.includes('No upcoming appointments'));
  assert.ok(historyScreen.includes('No completed visits yet'));
  assert.ok(historyScreen.includes('No cancelled bookings'));
  assert.ok(historyScreen.includes('UI_FLOATING_TAB_BAR_HEIGHT'));

  // Compact cards & compact rating trigger (no 5 large circular buttons on cards)
  assert.equal(reviewBtn.includes('FilterChips'), false);
  assert.ok(reviewBtn.includes('Rate Visit'));
  assert.ok(visitCard.includes('chevron-forward'));

  // 5-star gold rating sheet & duplicate submit / eligibility guard
  assert.ok(ratingSheet.includes('[1, 2, 3, 4, 5]'));
  assert.ok(ratingSheet.includes('theme.colors.accent'));
  assert.ok(ratingSheet.includes('isVisitEligibleForReview'));
  assert.ok(ratingSheet.includes('submittingRef'));

  // Visit details sheet preserves cancel confirmation, QR/payment details, and Rebook
  assert.ok(detailsSheet.includes('showConfirmDialog'));
  assert.ok(detailsSheet.includes('QR Verification'));
  assert.ok(detailsSheet.includes('Payment Status'));
  assert.ok(detailsSheet.includes('Rebook'));

  // RootNavigator passes onRebookShop instead of onBrowseShops
  assert.ok(rootNav.includes('onRebookShop={handleRebookShop}'));
});
