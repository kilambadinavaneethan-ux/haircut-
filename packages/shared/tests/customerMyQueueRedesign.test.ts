import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Barber, QueueEntryWithDetails } from '../src';
import {
  buildQueueServiceSummary,
  canLeaveQueueEntry,
  evaluateQrPassState,
  formatCompactWaitMetric,
  formatEstimatedStartTime,
  resolveQueueProgressSteps,
  resolveQueueStatusBanner
} from '../../../apps/customer/src/utils/queueUi';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function makeQueueEntry(overrides: Partial<QueueEntryWithDetails> = {}): QueueEntryWithDetails {
  return {
    id: 'entry-1',
    shop_id: 'shop-1',
    customer_id: 'cust-1',
    barber_id: 'barber-1',
    service_id: 'svc-1',
    guest_name: null,
    guest_phone: null,
    queue_number: 2,
    status: 'waiting',
    qr_code_token: 'secret-token-xyz',
    checked_in_at: null,
    called_at: null,
    completed_at: null,
    created_at: '2026-12-15T09:00:00Z',
    queue_date: '2026-12-15',
    final_price_paise: 20000,
    fee_paise: 0,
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
      closing_time: '20:00:00',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
      timezone: 'Asia/Kolkata'
    },
    service: {
      id: 'svc-1',
      shop_id: 'shop-1',
      name: 'Classic Haircut',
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

test('resolveQueueStatusBanner distinguishes queue position from barber call, check-in, in-service, and terminal states', () => {
  assert.equal(
    resolveQueueStatusBanner({ status: 'waiting', peopleAhead: 5 }).message,
    '5 customers ahead'
  );
  assert.equal(
    resolveQueueStatusBanner({ status: 'waiting', peopleAhead: 2 }).message,
    'Get ready, your turn is approaching'
  );
  // Zero ahead while still waiting must say "You're next", NOT "It's your turn!"
  assert.equal(
    resolveQueueStatusBanner({ status: 'waiting', peopleAhead: 0 }).message,
    "You're next"
  );
  assert.equal(
    resolveQueueStatusBanner({ status: 'called', peopleAhead: 0 }).message,
    "It's your turn!"
  );
  assert.equal(
    resolveQueueStatusBanner({
      status: 'waiting',
      peopleAhead: 1,
      checkedInAt: '2026-12-15T09:10:00Z'
    }).message,
    'Checked in successfully'
  );
  assert.equal(
    resolveQueueStatusBanner({ status: 'in_service', peopleAhead: 0 }).message,
    'Service in progress'
  );
  assert.equal(
    resolveQueueStatusBanner({ status: 'completed', peopleAhead: 0 }).message,
    'Service completed'
  );
  assert.equal(
    resolveQueueStatusBanner({ status: 'cancelled', peopleAhead: 2 }).message,
    'Queue cancelled'
  );
});

test('resolveQueueProgressSteps tracks actual workflow stages accurately', () => {
  const waitingSteps = resolveQueueProgressSteps({ status: 'waiting', checkedInAt: null });
  assert.deepEqual(
    waitingSteps.map(s => `${s.label}:${s.state}`),
    [
      'Joined:done',
      'Waiting:active',
      'Checked in:pending',
      'In service:pending',
      'Completed:pending'
    ]
  );

  const verifiedSteps = resolveQueueProgressSteps({
    status: 'waiting',
    checkedInAt: '2026-12-15T09:10:00Z'
  });
  assert.deepEqual(
    verifiedSteps.map(s => `${s.label}:${s.state}`),
    ['Joined:done', 'Waiting:done', 'Checked in:done', 'In service:pending', 'Completed:pending']
  );

  const inServiceSteps = resolveQueueProgressSteps({
    status: 'in_service',
    checkedInAt: '2026-12-15T09:10:00Z'
  });
  assert.deepEqual(
    inServiceSteps.map(s => `${s.label}:${s.state}`),
    ['Joined:done', 'Waiting:done', 'Checked in:done', 'In service:active', 'Completed:pending']
  );

  const completedSteps = resolveQueueProgressSteps({
    status: 'completed',
    checkedInAt: '2026-12-15T09:10:00Z'
  });
  assert.deepEqual(
    completedSteps.map(s => `${s.label}:${s.state}`),
    ['Joined:done', 'Waiting:done', 'Checked in:done', 'In service:done', 'Completed:done']
  );

  const cancelledSteps = resolveQueueProgressSteps({ status: 'cancelled', checkedInAt: null });
  assert.equal(cancelledSteps[1].state, 'cancelled');
  assert.equal(cancelledSteps[4].state, 'pending');
});

test('buildQueueServiceSummary handles single, zero-fee, and partially completed multi-service bookings', () => {
  const singleFree = buildQueueServiceSummary(makeQueueEntry({ fee_paise: 0 }));
  assert.equal(singleFree.assignedBarberName, 'Marco Rossi');
  assert.equal(singleFree.serviceCountLabel, '1 service');
  assert.equal(singleFree.totalAmountLabel, '₹200');
  assert.equal(singleFree.hasConvenienceFee, false);
  assert.equal(singleFree.lines[0].name, 'Classic Haircut');

  const leo: Barber = {
    id: 'barber-2',
    shop_id: 'shop-1',
    name: 'Leo Gomez',
    display_name: 'Leo Gomez',
    is_active: true,
    created_at: '2026-12-01T00:00:00Z'
  };
  const barbersMap = new Map<string, Barber>([['barber-2', leo]]);

  const multi = buildQueueServiceSummary(
    makeQueueEntry({
      status: 'in_service',
      final_price_paise: 55000,
      fee_paise: 500,
      total_duration_minutes: 45,
      services_list: [
        {
          id: 'qs-1',
          queue_entry_id: 'entry-1',
          shop_id: 'shop-1',
          service_id: 'svc-1',
          service_name_snapshot: 'Beard Sculpting',
          service_audience_snapshot: 'men',
          price_snapshot_paise: 20000,
          duration_snapshot_minutes: 15,
          assigned_stylist_id: 'barber-1',
          sequence_number: 1,
          service_status: 'completed',
          started_at: null,
          completed_at: null,
          created_at: '2026-12-15T09:00:00Z'
        },
        {
          id: 'qs-2',
          queue_entry_id: 'entry-1',
          shop_id: 'shop-1',
          service_id: 'svc-2',
          service_name_snapshot: 'Classic Haircut',
          service_audience_snapshot: 'men',
          price_snapshot_paise: 35000,
          duration_snapshot_minutes: 30,
          assigned_stylist_id: 'barber-2',
          sequence_number: 2,
          service_status: 'in_progress',
          started_at: null,
          completed_at: null,
          created_at: '2026-12-15T09:00:00Z'
        }
      ]
    }),
    barbersMap
  );

  assert.equal(multi.serviceCount, 2);
  assert.equal(multi.serviceCountLabel, '2 services');
  assert.equal(multi.hasConvenienceFee, true);
  assert.equal(multi.totalAmountLabel, '₹555');
  assert.equal(multi.lines[0].statusLabel, 'Completed');
  assert.equal(multi.lines[1].statusLabel, 'In Progress');
  assert.equal(multi.lines[1].stylistName, 'Leo Gomez');
});

test('evaluateQrPassState and canLeaveQueueEntry handle verified, expired QR, and leave restrictions cleanly', () => {
  const nowSameDayMs = Date.parse('2026-12-15T10:00:00Z');
  const nextDayMs = Date.parse('2026-12-16T10:00:00Z');

  assert.equal(
    evaluateQrPassState(makeQueueEntry({ status: 'waiting', checked_in_at: null }), nowSameDayMs)
      .status,
    'ready'
  );
  assert.equal(
    evaluateQrPassState(
      makeQueueEntry({ status: 'waiting', checked_in_at: '2026-12-15T09:30:00Z' }),
      nowSameDayMs
    ).status,
    'verified'
  );
  assert.equal(
    evaluateQrPassState(makeQueueEntry({ status: 'waiting', queue_date: '2026-12-15' }), nextDayMs)
      .status,
    'expired'
  );
  assert.equal(
    evaluateQrPassState(makeQueueEntry({ status: 'cancelled' }), nowSameDayMs).status,
    'inactive'
  );

  assert.equal(canLeaveQueueEntry(makeQueueEntry({ status: 'waiting' })), true);
  assert.equal(canLeaveQueueEntry(makeQueueEntry({ status: 'called' })), true);
  assert.equal(canLeaveQueueEntry(makeQueueEntry({ status: 'skipped' })), true);
  assert.equal(canLeaveQueueEntry(makeQueueEntry({ status: 'in_service' })), false);
  assert.equal(canLeaveQueueEntry(makeQueueEntry({ status: 'completed' })), false);
  assert.equal(canLeaveQueueEntry(makeQueueEntry({ status: 'cancelled' })), false);
  assert.equal(canLeaveQueueEntry(null), false);

  assert.equal(formatCompactWaitMetric(-1), '—');
  assert.equal(formatCompactWaitMetric(0), '< 5 min');
  assert.equal(formatCompactWaitMetric(15), '15 min');
  assert.equal(formatCompactWaitMetric(75), '1h 15m');
  assert.ok(formatEstimatedStartTime(10, nowSameDayMs, 'Asia/Kolkata'));
});

test('My Queue redesign UI contracts implement compact header, 3-col ticket, full-screen QR modal, and live sync', () => {
  const screenSrc = readRepoFile('apps/customer/src/screens/LiveQueue/LiveQueueScreen.tsx');
  const heroSrc = readRepoFile('apps/customer/src/screens/LiveQueue/LiveTicketHero.tsx');
  const qrModalSrc = readRepoFile('apps/customer/src/screens/LiveQueue/QrCheckinModal.tsx');
  const qrDisplaySrc = readRepoFile('apps/customer/src/components/QRCodeDisplay.tsx');
  const trackerSrc = readRepoFile('apps/customer/src/screens/LiveQueue/QueueProgressTracker.tsx');
  const liveHookSrc = readRepoFile('apps/customer/src/hooks/useLiveQueue.ts');
  const queueSvcSrc = readRepoFile('apps/customer/src/services/queueService.ts');
  const rootNavSrc = readRepoFile('apps/customer/src/app/RootNavigator.tsx');

  // Simplified header without Back to Barbershops
  assert.ok(screenSrc.includes('My Queue'));
  assert.equal(screenSrc.includes('Back to Barbershops'), false);
  assert.ok(screenSrc.includes('Refresh queue status'));

  // Empty queue state
  assert.ok(screenSrc.includes("You're not in a queue"));
  assert.ok(screenSrc.includes('Find a nearby barbershop to get started'));
  assert.ok(screenSrc.includes('Explore Barbershops'));

  // Ticket hero compact 3 columns, no hours or convenience fee clutter inside ticket
  assert.ok(heroSrc.includes('#{entry.queue_number}'));
  assert.ok(heroSrc.includes('Token'));
  assert.ok(heroSrc.includes('Ahead'));
  assert.ok(heroSrc.includes('Est. Wait'));
  assert.ok(heroSrc.includes('#3B2118'));
  assert.ok(heroSrc.includes('#241914'));
  assert.equal(heroSrc.includes('Convenience fee FREE'), false);
  assert.equal(heroSrc.includes('opening_time'), false);

  // Full-screen QR modal with white quiet zone & verified check-in replacement
  assert.ok(screenSrc.includes('Show Check-in QR'));
  assert.ok(screenSrc.includes('Checked In'));
  assert.ok(screenSrc.includes('Directions to shop'));
  assert.ok(screenSrc.includes('View booking details'));
  assert.ok(screenSrc.includes('Leave Queue'));
  assert.ok(qrModalSrc.includes('presentationStyle="fullScreen"'));
  assert.ok(qrModalSrc.includes('Show this QR code to your barber'));
  assert.ok(qrDisplaySrc.includes('lightTheme.colors.surface'));
  assert.ok(qrDisplaySrc.includes('const border = 4;'));

  // 5-step tracker & real-time sync on both queue_entries and queue_entry_services
  assert.ok(trackerSrc.includes('resolveQueueProgressSteps'));
  assert.ok(queueSvcSrc.includes("table: 'queue_entry_services'"));
  assert.ok(liveHookSrc.includes('autoRefreshEnabled'));
  assert.ok(liveHookSrc.includes('AppState.addEventListener'));
  assert.ok(liveHookSrc.includes('cancelInFlightRef'));

  // RootNavigator hides duplicate brandHeader when on My Queue
  assert.ok(rootNavSrc.includes("currentTab !== 'live_queue'"));
  assert.ok(rootNavSrc.includes('upcomingAppointment={upcomingAppointment}'));
  assert.ok(screenSrc.includes('UPCOMING APPOINTMENT'));
  assert.ok(queueSvcSrc.includes('fetchNextUpcomingAppointment'));

  // Staff app upcoming appointments: window filter prevents old expired limit(25) truncation & hides customer PII cleanly
  const staffSvcSrc = readRepoFile('apps/staff/src/services/staffQueueService.ts');
  const staffHomeSrc = readRepoFile('apps/staff/src/screens/Home/HomeScreen.tsx');
  const staffHookSrc = readRepoFile('apps/staff/src/hooks/useStaffQueue.ts');
  assert.ok(staffSvcSrc.includes("gte('appointment_end'"));
  assert.ok(staffSvcSrc.includes('owner_update_appointment_status'));
  assert.ok(staffHomeSrc.includes('hide_name_from_shop'));
  assert.ok(staffHomeSrc.includes('Check In'));
  assert.ok(staffHomeSrc.includes('Start Service'));
  assert.ok(staffHomeSrc.includes('Complete'));
  assert.ok(staffHomeSrc.includes('No Show'));
  assert.ok(staffHookSrc.includes('queuedSilentRefreshRef'));
});
