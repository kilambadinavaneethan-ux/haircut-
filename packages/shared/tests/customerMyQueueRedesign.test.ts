import {
  appointmentTime,
  appointmentPass,
  combinedSync,
  queuePhotos,
  ticketDisplay
} from '../../../apps/customer/src/screens/LiveQueue/queuePresentation';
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

test('Queue presentation uses server snapshots, never a local countdown', () => {
  const entry = makeQueueEntry();
  const sample = Date.parse('2026-12-15T06:00:00Z');
  assert.equal(ticketDisplay(entry, 3, 12, sample).headline, '12');
  assert.equal(
    ticketDisplay(entry, 3, 12, sample).start,
    formatEstimatedStartTime(12, sample, 'Asia/Kolkata')
  );
  assert.equal(ticketDisplay(entry, 2, 3, sample).tone, 'approaching');
  assert.equal(ticketDisplay(entry, 1, 0, sample).headline, '< 5');
  assert.equal(ticketDisplay(entry, 0, 0, sample).headline, "You're next!");
  assert.equal(ticketDisplay(entry, -1, -1, null).numeric, false);
  assert.equal(ticketDisplay(entry, 1, NaN, sample).start, null);
  assert.equal(
    ticketDisplay({ ...entry, status: 'called' }, 0, 0, sample).headline,
    'Ready for check-in'
  );
  assert.equal(
    ticketDisplay({ ...entry, checked_in_at: entry.created_at }, 2, 8, sample).banner.key,
    'verified'
  );
  for (const status of ['in_service', 'cancelled', 'skipped', 'no_show', 'completed'] as const) {
    const model = ticketDisplay({ ...entry, status }, 2, 12, sample);
    assert.equal(model.numeric, false);
    assert.equal(model.banner.key, status);
  }
});
test('Live requires healthy customer and shop channels, offline takes precedence', () => {
  assert.equal(combinedSync('live', 'live'), 'live');
  assert.equal(combinedSync('reconnecting', 'live'), 'reconnecting');
  assert.equal(combinedSync('updating', 'offline'), 'offline');
  assert.equal(combinedSync('live', 'updating'), 'updating');
  assert.equal(combinedSync('live', 'reconnecting'), 'reconnecting');
});
test('Only use salon gallery photos under the approved shop prefix', () => {
  const shop = makeQueueEntry().shop!;
  const root = 'https://example.org/storage/v1/object/public/salon-covers/';
  const cover = root + shop.id + '/cover.webp';
  const photo = root + shop.id + '/1.jpg';
  assert.deepEqual(queuePhotos(undefined), []);
  assert.deepEqual(
    queuePhotos({ ...shop, cover_photo_status: 'pending', cover_photo_url: cover }),
    []
  );
  assert.deepEqual(
    queuePhotos({
      ...shop,
      cover_photo_status: 'approved',
      cover_photo_url: cover,
      photos: [root + 'other/1.jpg', photo]
    }),
    [photo, cover]
  );
});
test('Appointment clock uses the salon day and only a confirmed, current pass is eligible', () => {
  const now = Date.parse('2026-12-15T18:00:00Z');
  const appointment = {
    id: 'visit',
    shop_id: 'shop',
    qr_code_token: 'test-only',
    appointment_status: 'confirmed',
    appointment_start: '2026-12-15T19:00:00Z',
    appointment_end: '2026-12-15T19:30:00Z',
    appointment_date: '2026-12-16',
    shop: { timezone: 'Asia/Kolkata' }
  } as Parameters<typeof appointmentPass>[0];
  assert.equal(appointmentTime(appointment, now).day, 'Tomorrow');
  assert.equal(appointmentTime(appointment, now).remaining, 'In 1h');
  assert.equal(appointmentTime(appointment, now + 3600000).remaining, '');
  assert.equal(appointmentPass(appointment, now), true);
  assert.equal(appointmentPass(appointment, Date.parse(appointment.appointment_end)), false);
  assert.equal(appointmentPass({ ...appointment, qr_code_token: '' }, now), false);
  for (const appointment_status of [
    'checked_in',
    'in_service',
    'pending_payment',
    'cancelled',
    'expired',
    'no_show'
  ]) {
    assert.equal(appointmentPass({ ...appointment, appointment_status }, now), false);
  }
});
test('Completion animation is tied to the same persisted event as the global cut', () => {
  const completion = readRepoFile('apps/customer/src/screens/LiveQueue/QueueCompletion.tsx');
  assert.ok(completion.includes("entry.status === 'completed'"));
  assert.ok(completion.includes("claimAnimationEventOnce('scissor:' + entry.id"));
  assert.ok(completion.includes('cut.stop()'));
  const screen = readRepoFile('apps/customer/src/screens/LiveQueue/LiveQueueScreen.tsx');
  assert.ok(screen.includes('focused && foreground'));
  assert.ok(screen.includes('animations?.animationsActive'));
});
test('My Queue cinematic ticket, check-in sheet, and live sync', () => {
  const screenSrc = readRepoFile('apps/customer/src/screens/LiveQueue/LiveQueueScreen.tsx');
  const heroSrc = readRepoFile('apps/customer/src/screens/LiveQueue/LiveTicketHero.tsx');
  const qrModalSrc = readRepoFile('apps/customer/src/screens/LiveQueue/QrCheckinModal.tsx');
  const qrDisplaySrc = readRepoFile('apps/customer/src/components/QRCodeDisplay.tsx');
  const trackerSrc = readRepoFile('apps/customer/src/screens/LiveQueue/QueueProgressTracker.tsx');
  const liveHookSrc = readRepoFile('apps/customer/src/hooks/useLiveQueue.ts');
  const queueSvcSrc = readRepoFile('apps/customer/src/services/queueService.ts');
  const rootNavSrc = readRepoFile('apps/customer/src/app/RootNavigator.tsx');

  const kit = readRepoFile('apps/customer/src/screens/LiveQueue/QueueKit.tsx');
  const appts = readRepoFile('apps/customer/src/screens/LiveQueue/QueueAppointments.tsx');
  assert.ok(kit.includes('My Queue') && kit.includes('Refresh queue status'));
  assert.ok(screenSrc.includes('Ready for a fresh look?'));
  assert.ok(screenSrc.includes('Explore Nearby Salons'));
  assert.ok(screenSrc.includes('Book an Appointment'));
  for (const label of [
    '#{entry.queue_number}',
    'Ticket no.',
    'Ahead',
    'Status',
    'Estimated waiting time'
  ])
    assert.ok(heroSrc.includes(label));
  assert.equal(heroSrc.includes('opening_time'), false);
  for (const action of ['Show Check-in QR', 'Directions', 'Booking Details', 'Leave Queue'])
    assert.ok(screenSrc.includes(action));
  assert.ok(screenSrc.includes("qrPassState.status === 'ready'"));
  assert.ok(
    qrModalSrc.includes('<ModalSheet') && qrModalSrc.includes("qrState.status === 'ready'")
  );
  assert.ok(qrModalSrc.includes('Show this QR code to your barber'));
  assert.ok(qrDisplaySrc.includes('lightTheme.colors.surface'));
  assert.ok(qrDisplaySrc.includes('const border = 4;'));
  assert.ok(appts.includes('snapToInterval'));
  assert.ok(screenSrc.includes('QueueCompletion'));
  assert.ok(screenSrc.includes('tabBarHeight + Math.max(insets.bottom'));
  // 5-step tracker & real-time sync on both queue_entries and queue_entry_services
  assert.ok(trackerSrc.includes('resolveQueueProgressSteps'));
  assert.ok(queueSvcSrc.includes("table: 'queue_entry_services'"));
  assert.ok(liveHookSrc.includes('autoRefreshEnabled'));
  assert.ok(liveHookSrc.includes('AppState.addEventListener'));
  assert.ok(liveHookSrc.includes('cancelInFlightRef'));

  // RootNavigator hides duplicate brandHeader when on My Queue
  assert.ok(rootNavSrc.includes("currentTab !== 'live_queue'"));
  assert.ok(rootNavSrc.includes('upcomingAppointment={upcomingAppointment}'));
  assert.ok(appts.includes('UPCOMING APPOINTMENT'));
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
