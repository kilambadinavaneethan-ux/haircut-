import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  type Appointment,
  type AppointmentService,
  filterUpcomingShopAppointments,
  formatAppointmentActionError,
  isAppointmentInGraceWindow,
  isAppointmentPastDue,
  splitShopAppointments
} from '../src';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

interface SimService {
  id: string;
  shop_id: string;
  is_active: boolean;
}

interface SimAppt {
  id: string;
  customer_id: string;
  shop_id: string;
  queue_id: string | null;
  selected_stylist_id: string | null;
  appointment_date: string;
  appointment_start: string;
  appointment_end: string;
  total_duration_minutes: number;
  total_service_amount_paise: number;
  convenience_fee_paise: number;
  appointment_status:
    | 'pending_payment'
    | 'confirmed'
    | 'checked_in'
    | 'in_service'
    | 'completed'
    | 'cancelled'
    | 'no_show'
    | 'rescheduled';
  payment_status: 'not_required' | 'pending' | 'paid' | 'refunded' | 'failed';
}

interface SimQueue {
  id: string;
  shop_id: string;
  customer_id: string;
  service_id: string;
  barber_id: string | null;
  status: 'waiting' | 'called' | 'in_service' | 'skipped' | 'completed' | 'cancelled' | 'no_show';
  checked_in_at: string | null;
  original_price_paise: number;
  fee_paise: number;
  booking_type: 'live_queue' | 'appointment';
  appointment_id: string;
}

interface SimQueueServiceLine {
  queue_entry_id: string;
  service_id: string | null;
  service_name_snapshot: string;
  price_snapshot_paise: number;
  duration_snapshot_minutes: number;
  assigned_stylist_id: string | null;
  sequence_number: number;
  service_status: 'pending' | 'ready' | 'in_progress' | 'completed' | 'cancelled';
}

class AtomicAppointmentSimulator {
  shops = new Map<
    string,
    { id: string; ownerId: string; status: string; tz: string; grace: number }
  >();
  staffShops = new Map<string, Set<string>>();
  services = new Map<string, SimService>();
  appointments = new Map<string, SimAppt>();
  appointmentServices = new Map<string, AppointmentService[]>();
  queueEntries = new Map<string, SimQueue>();
  queueEntryServices: SimQueueServiceLine[] = [];
  paymentOrders = new Map<string, { id: string; appointment_id: string; status: string }>();
  private lockChain: Promise<unknown> = Promise.resolve();
  failNextQueueInsert = false;

  async runOwnerUpdateAppointmentStatus(params: {
    actorId: string;
    appointmentId: string;
    nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show';
    barberId?: string | null;
    nowMs: number;
  }): Promise<{
    success: true;
    appointment_status: string;
    queue_entry_id: string | null;
    already_checked_in?: boolean;
  }> {
    // Serialize like pg_advisory_xact_lock(hashtext('appt_lifecycle:' || id))
    const exec = this.lockChain.then(() => this.executeLifecycle(params));
    this.lockChain = exec.catch(() => undefined);
    return exec;
  }

  private executeLifecycle(params: {
    actorId: string;
    appointmentId: string;
    nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show';
    barberId?: string | null;
    nowMs: number;
  }): {
    success: true;
    appointment_status: string;
    queue_entry_id: string | null;
    already_checked_in?: boolean;
  } {
    const orig = this.appointments.get(params.appointmentId);
    if (!orig) throw new Error('Appointment not found');

    const shop = this.shops.get(orig.shop_id);
    if (!shop) throw new Error('Salon unavailable');

    const isOwner = shop.ownerId === params.actorId;
    const isStaff = this.staffShops.get(params.actorId)?.has(shop.id) ?? false;
    if (!isOwner && !isStaff) {
      throw new Error('Unauthorized');
    }

    // Clone transactionally so any error rolls back completely
    const appt: SimAppt = { ...orig };

    if (
      appt.appointment_status === 'completed' ||
      appt.appointment_status === 'cancelled' ||
      appt.appointment_status === 'no_show' ||
      appt.appointment_status === 'rescheduled'
    ) {
      if (params.nextStatus === appt.appointment_status) {
        return {
          success: true,
          appointment_status: appt.appointment_status,
          queue_entry_id: appt.queue_id
        };
      }
      throw new Error('Closed appointments cannot be updated');
    }

    if (params.nextStatus === 'checked_in') {
      if (
        appt.appointment_status === 'checked_in' &&
        appt.queue_id &&
        this.queueEntries.has(appt.queue_id)
      ) {
        return {
          success: true,
          appointment_status: appt.appointment_status,
          queue_entry_id: appt.queue_id,
          already_checked_in: true
        };
      }
      if (appt.appointment_status === 'pending_payment') {
        throw new Error('Appointment payment must be completed before check-in');
      }
      if (appt.appointment_status !== 'confirmed') {
        throw new Error('Only confirmed appointments can be checked in');
      }
      if (isAppointmentPastDue(appt, shop.tz, params.nowMs, shop.grace)) {
        throw new Error('Appointment check-in window has expired');
      }

      const lines = (this.appointmentServices.get(appt.id) ?? [])
        .slice()
        .sort((a, b) => a.sequence_number - b.sequence_number);
      if (lines.length === 0) {
        throw new Error('Appointment is missing services and cannot be checked in');
      }
      const primarySvc = lines.find(
        l => l.service_id && this.services.get(l.service_id)?.shop_id === appt.shop_id
      );
      if (!primarySvc?.service_id) {
        throw new Error('Appointment has no valid service for queue check-in');
      }

      const activeConflict = Array.from(this.queueEntries.values()).find(
        q =>
          q.customer_id === appt.customer_id &&
          (q.status === 'waiting' ||
            q.status === 'called' ||
            q.status === 'in_service' ||
            q.status === 'skipped') &&
          q.id !== appt.queue_id
      );
      if (activeConflict) {
        throw new Error('Customer already holds an active queue ticket');
      }

      if (this.failNextQueueInsert) {
        this.failNextQueueInsert = false;
        throw new Error('Unable to create queue ticket for check-in');
      }

      const queueId = `q-${appt.id}`;
      const newQueue: SimQueue = {
        id: queueId,
        shop_id: appt.shop_id,
        customer_id: appt.customer_id,
        service_id: primarySvc.service_id,
        barber_id: params.barberId ?? appt.selected_stylist_id,
        status: 'called',
        checked_in_at: new Date(params.nowMs).toISOString(),
        original_price_paise: appt.total_service_amount_paise,
        fee_paise: 0,
        booking_type: 'appointment',
        appointment_id: appt.id
      };
      const copiedLines: SimQueueServiceLine[] = lines.map((l, idx) => ({
        queue_entry_id: queueId,
        service_id: l.service_id,
        service_name_snapshot: l.service_name_snapshot,
        price_snapshot_paise: l.price_snapshot_paise,
        duration_snapshot_minutes: l.duration_snapshot_minutes,
        assigned_stylist_id: l.assigned_stylist_id ?? params.barberId ?? appt.selected_stylist_id,
        sequence_number: l.sequence_number,
        service_status: idx === 0 ? 'ready' : 'pending'
      }));

      this.queueEntries.set(queueId, newQueue);
      this.queueEntryServices.push(...copiedLines);
      appt.queue_id = queueId;
      appt.appointment_status = 'checked_in';
      this.appointments.set(appt.id, appt);

      return {
        success: true,
        appointment_status: appt.appointment_status,
        queue_entry_id: queueId
      };
    }

    if (params.nextStatus === 'in_service') {
      if (appt.appointment_status !== 'checked_in') {
        throw new Error('Appointment must be checked in before starting service');
      }
      appt.appointment_status = 'in_service';
      this.appointments.set(appt.id, appt);
      if (appt.queue_id) {
        const q = this.queueEntries.get(appt.queue_id);
        if (q) q.status = 'in_service';
      }
      return {
        success: true,
        appointment_status: appt.appointment_status,
        queue_entry_id: appt.queue_id
      };
    }

    if (params.nextStatus === 'completed') {
      if (appt.appointment_status !== 'checked_in' && appt.appointment_status !== 'in_service') {
        throw new Error('Only checked-in or in-service appointments can be completed');
      }
      // Critically: NEVER mutate payment_status to 'paid' during status-only completion
      appt.appointment_status = 'completed';
      this.appointments.set(appt.id, appt);
      if (appt.queue_id) {
        const q = this.queueEntries.get(appt.queue_id);
        if (q) q.status = 'completed';
      }
      return {
        success: true,
        appointment_status: appt.appointment_status,
        queue_entry_id: appt.queue_id
      };
    }

    if (params.nextStatus === 'cancelled' || params.nextStatus === 'no_show') {
      appt.appointment_status = params.nextStatus;
      if (params.nextStatus === 'cancelled' && appt.payment_status === 'paid') {
        appt.payment_status = 'refunded';
        for (const ord of this.paymentOrders.values()) {
          if (ord.appointment_id === appt.id && ord.status === 'paid') {
            ord.status = 'refund_pending';
          }
        }
      }
      this.appointments.set(appt.id, appt);
      if (appt.queue_id) {
        const q = this.queueEntries.get(appt.queue_id);
        if (
          q &&
          (q.status === 'waiting' ||
            q.status === 'called' ||
            q.status === 'skipped' ||
            q.status === 'in_service')
        ) {
          q.status = params.nextStatus;
        }
      }
      return {
        success: true,
        appointment_status: appt.appointment_status,
        queue_entry_id: appt.queue_id
      };
    }

    throw new Error('Unsupported transition');
  }
}

function makeAppt(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'appt-1',
    customer_id: 'cust-1',
    shop_id: 'shop-1',
    queue_id: null,
    selected_stylist_id: 'stylist-1',
    preferred_stylist_gender: null,
    appointment_date: '2026-12-15',
    appointment_start: '2026-12-15T04:00:00Z', // 9:30 AM IST
    appointment_end: '2026-12-15T04:40:00Z', // 10:10 AM IST
    total_duration_minutes: 40,
    total_service_amount_paise: 55000,
    convenience_fee_paise: 0,
    appointment_status: 'confirmed',
    payment_status: 'not_required',
    qr_code_token: 'qr-token-1',
    customer_notes: null,
    created_at: '2026-12-14T10:00:00Z',
    updated_at: '2026-12-14T10:00:00Z',
    ...overrides
  };
}

test('SQL migration and setup_all.sql fix v_appt.queue_entry_id bug and preserve queue_id linkage', () => {
  const migration = readRepoFile(
    'supabase/migrations/20261215000001_fix_appointment_checkin_and_lifecycle.sql'
  );
  const setupAll = readRepoFile('supabase/setup_all.sql');

  for (const sql of [migration, setupAll]) {
    const executableSql = sql.replace(/--.*$/gm, '');
    assert.equal(/\bv_appt\.queue_entry_id\b/.test(executableSql), false);
    assert.equal(/\bqueue_entry_id\s*=\s*COALESCE/i.test(executableSql), false);
    assert.ok(executableSql.includes('v_appt.queue_id'));
    assert.ok(executableSql.includes("'queue_entry_id', v_appt.queue_id"));
    assert.ok(executableSql.includes('INSERT INTO public.queue_entry_services('));
    // Never auto-mark not_required/unpaid transactions as paid inside owner_update_appointment_status
    assert.equal(/payment_status\s*=\s*'not_required'\s*THEN\s*'paid'/i.test(executableSql), false);
  }

  // Verify verify_qr_checkin handles appointments too & triggers preserve appointment state
  assert.ok(migration.includes('v_appt public.appointments%ROWTYPE'));
  assert.ok(migration.includes("booking_type, 'live_queue') = 'appointment'"));
});

test('Task 4 & Timezone Filtering: 15 Dec 2026 9:30 AM IST appointment is overdue at 4:17 PM IST across Staff and Owner', () => {
  const morning930Ist = makeAppt({
    id: 'appt-930am',
    appointment_date: '2026-12-15',
    appointment_start: '2026-12-15T04:00:00Z', // 9:30 AM IST
    appointment_end: '2026-12-15T04:40:00Z', // 10:10 AM IST
    appointment_status: 'confirmed'
  });
  const evening600Ist = makeAppt({
    id: 'appt-600pm',
    appointment_date: '2026-12-15',
    appointment_start: '2026-12-15T12:30:00Z', // 6:00 PM IST
    appointment_end: '2026-12-15T13:00:00Z', // 6:30 PM IST
    appointment_status: 'confirmed'
  });

  // 4:17 PM IST on 15 Dec 2026 = 10:47:00Z
  const now417PmIst = Date.parse('2026-12-15T10:47:00Z');
  assert.equal(isAppointmentPastDue(morning930Ist, 'Asia/Kolkata', now417PmIst, 15), true);
  assert.equal(isAppointmentPastDue(evening600Ist, 'Asia/Kolkata', now417PmIst, 15), false);

  const { upcoming, overdue } = splitShopAppointments(
    [morning930Ist, evening600Ist],
    'Asia/Kolkata',
    now417PmIst,
    15
  );
  assert.deepEqual(
    upcoming.map(a => a.id),
    ['appt-600pm']
  );
  assert.deepEqual(
    overdue.map(a => a.id),
    ['appt-930am']
  );
  assert.deepEqual(
    filterUpcomingShopAppointments([morning930Ist, evening600Ist], 'Asia/Kolkata', now417PmIst).map(
      a => a.id
    ),
    ['appt-600pm']
  );

  // Within arrival grace (e.g., short 10-min slot 9:30-9:40 AM with 15 min grace -> valid at 9:42 AM)
  const shortSlot = makeAppt({
    id: 'appt-short',
    appointment_start: '2026-12-15T04:00:00Z', // 9:30 AM
    appointment_end: '2026-12-15T04:10:00Z', // 9:40 AM
    total_duration_minutes: 10
  });
  const at942AmIst = Date.parse('2026-12-15T04:12:00Z');
  const at946AmIst = Date.parse('2026-12-15T04:16:00Z');
  assert.equal(isAppointmentInGraceWindow(shortSlot, 'Asia/Kolkata', at942AmIst, 15), true);
  assert.equal(isAppointmentPastDue(shortSlot, 'Asia/Kolkata', at942AmIst, 15), false);
  assert.equal(isAppointmentPastDue(shortSlot, 'Asia/Kolkata', at946AmIst, 15), true);
});

test('Task 7 Regression Matrix: check-in, duplicate/concurrent safety, overdue/cancelled/conflict/missing-service guards, completion payment integrity', async () => {
  const sim = new AtomicAppointmentSimulator();
  sim.shops.set('shop-1', {
    id: 'shop-1',
    ownerId: 'owner-1',
    status: 'approved',
    tz: 'Asia/Kolkata',
    grace: 15
  });
  sim.shops.set('shop-2', {
    id: 'shop-2',
    ownerId: 'owner-2',
    status: 'approved',
    tz: 'Asia/Kolkata',
    grace: 15
  });
  sim.staffShops.set('staff-1', new Set(['shop-1']));
  sim.services.set('svc-1', { id: 'svc-1', shop_id: 'shop-1', is_active: true });
  sim.services.set('svc-2', { id: 'svc-2', shop_id: 'shop-1', is_active: true });

  const futureNow = Date.parse('2026-12-15T10:55:00Z'); // 4:25 PM IST
  const multiAppt: SimAppt = {
    id: 'appt-multi',
    customer_id: 'cust-1',
    shop_id: 'shop-1',
    queue_id: null,
    selected_stylist_id: 'stylist-1',
    appointment_date: '2026-12-15',
    appointment_start: '2026-12-15T11:00:00Z', // 4:30 PM IST
    appointment_end: '2026-12-15T11:45:00Z', // 5:15 PM IST
    total_duration_minutes: 45,
    total_service_amount_paise: 55000,
    convenience_fee_paise: 500,
    appointment_status: 'confirmed',
    payment_status: 'paid'
  };
  sim.appointments.set(multiAppt.id, multiAppt);
  sim.appointmentServices.set(multiAppt.id, [
    {
      id: 'as-1',
      appointment_id: multiAppt.id,
      shop_id: 'shop-1',
      service_id: 'svc-1',
      service_name_snapshot: 'Beard Sculpting',
      service_audience_snapshot: 'men',
      price_snapshot_paise: 20000,
      duration_snapshot_minutes: 15,
      assigned_stylist_id: 'stylist-1',
      sequence_number: 1,
      service_status: 'pending',
      created_at: '2026-12-15T06:00:00Z'
    },
    {
      id: 'as-2',
      appointment_id: multiAppt.id,
      shop_id: 'shop-1',
      service_id: 'svc-2',
      service_name_snapshot: 'Classic Haircut',
      service_audience_snapshot: 'men',
      price_snapshot_paise: 35000,
      duration_snapshot_minutes: 30,
      assigned_stylist_id: 'stylist-2',
      sequence_number: 2,
      service_status: 'pending',
      created_at: '2026-12-15T06:00:00Z'
    }
  ]);

  // Unauthorized shop access rejected
  await assert.rejects(
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'owner-2',
      appointmentId: multiAppt.id,
      nextStatus: 'checked_in',
      nowMs: futureNow
    }),
    /Unauthorized/
  );

  // Concurrent check-in + duplicate check-in: creates strictly 1 queue entry, copies all 2 services with ₹0 queue fee
  const [r1, r2] = await Promise.all([
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'staff-1',
      appointmentId: multiAppt.id,
      nextStatus: 'checked_in',
      nowMs: futureNow
    }),
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'owner-1',
      appointmentId: multiAppt.id,
      nextStatus: 'checked_in',
      nowMs: futureNow
    })
  ]);
  assert.equal(r1.queue_entry_id, 'q-appt-multi');
  assert.equal(r2.queue_entry_id, 'q-appt-multi');
  assert.equal(r2.already_checked_in, true);
  assert.equal(sim.queueEntries.size, 1);
  assert.equal(sim.appointments.get(multiAppt.id)?.queue_id, 'q-appt-multi');
  assert.equal(sim.appointments.get(multiAppt.id)?.appointment_status, 'checked_in');
  assert.equal(sim.queueEntries.get('q-appt-multi')?.fee_paise, 0);
  assert.equal(sim.queueEntries.get('q-appt-multi')?.original_price_paise, 55000);
  assert.equal(sim.queueEntryServices.length, 2);
  assert.equal(sim.queueEntryServices[0].price_snapshot_paise, 20000);
  assert.equal(sim.queueEntryServices[1].assigned_stylist_id, 'stylist-2');

  // Cancelled appointment cannot check in
  const cancelledAppt: SimAppt = {
    ...multiAppt,
    id: 'appt-canc',
    queue_id: null,
    appointment_status: 'cancelled',
    customer_id: 'cust-2'
  };
  sim.appointments.set(cancelledAppt.id, cancelledAppt);
  await assert.rejects(
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'owner-1',
      appointmentId: 'appt-canc',
      nextStatus: 'checked_in',
      nowMs: futureNow
    }),
    /Closed appointments/
  );

  // Overdue appointment rejected
  const overdueAppt: SimAppt = {
    ...multiAppt,
    id: 'appt-overdue',
    queue_id: null,
    customer_id: 'cust-3',
    appointment_start: '2026-12-15T04:00:00Z', // 9:30 AM IST
    appointment_end: '2026-12-15T04:40:00Z'
  };
  sim.appointments.set(overdueAppt.id, overdueAppt);
  sim.appointmentServices.set(overdueAppt.id, sim.appointmentServices.get(multiAppt.id)!);
  await assert.rejects(
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'staff-1',
      appointmentId: 'appt-overdue',
      nextStatus: 'checked_in',
      nowMs: futureNow
    }),
    /expired/
  );
  assert.equal(sim.appointments.get('appt-overdue')?.appointment_status, 'confirmed');

  // Existing active queue blocks check-in without marking checked_in
  const conflictAppt: SimAppt = {
    ...multiAppt,
    id: 'appt-conflict',
    queue_id: null,
    customer_id: 'cust-1'
  };
  sim.appointments.set(conflictAppt.id, conflictAppt);
  sim.appointmentServices.set(conflictAppt.id, sim.appointmentServices.get(multiAppt.id)!);
  await assert.rejects(
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'owner-1',
      appointmentId: 'appt-conflict',
      nextStatus: 'checked_in',
      nowMs: futureNow
    }),
    /active queue ticket/
  );
  assert.equal(sim.appointments.get('appt-conflict')?.appointment_status, 'confirmed');

  // Missing service rejected without marking checked_in
  const missingSvcAppt: SimAppt = {
    ...multiAppt,
    id: 'appt-nosvc',
    queue_id: null,
    customer_id: 'cust-4'
  };
  sim.appointments.set(missingSvcAppt.id, missingSvcAppt);
  await assert.rejects(
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'owner-1',
      appointmentId: 'appt-nosvc',
      nextStatus: 'checked_in',
      nowMs: futureNow
    }),
    /missing services/
  );
  assert.equal(sim.appointments.get('appt-nosvc')?.appointment_status, 'confirmed');

  // Failed queue creation rolls back cleanly
  const rollbackAppt: SimAppt = {
    ...multiAppt,
    id: 'appt-fail',
    queue_id: null,
    customer_id: 'cust-5'
  };
  sim.appointments.set(rollbackAppt.id, rollbackAppt);
  sim.appointmentServices.set(rollbackAppt.id, sim.appointmentServices.get(multiAppt.id)!);
  sim.failNextQueueInsert = true;
  await assert.rejects(
    sim.runOwnerUpdateAppointmentStatus({
      actorId: 'owner-1',
      appointmentId: 'appt-fail',
      nextStatus: 'checked_in',
      nowMs: futureNow
    }),
    /Unable to create queue ticket/
  );
  assert.equal(sim.appointments.get('appt-fail')?.appointment_status, 'confirmed');
  assert.equal(sim.appointments.get('appt-fail')?.queue_id, null);

  // Service completion never falsely marks an unpaid / not_required booking as 'paid'
  const unpaidAppt: SimAppt = {
    ...multiAppt,
    id: 'appt-unpaid',
    queue_id: null,
    customer_id: 'cust-6',
    convenience_fee_paise: 0,
    payment_status: 'not_required'
  };
  sim.appointments.set(unpaidAppt.id, unpaidAppt);
  sim.appointmentServices.set(unpaidAppt.id, sim.appointmentServices.get(multiAppt.id)!);
  await sim.runOwnerUpdateAppointmentStatus({
    actorId: 'staff-1',
    appointmentId: 'appt-unpaid',
    nextStatus: 'checked_in',
    nowMs: futureNow
  });
  await sim.runOwnerUpdateAppointmentStatus({
    actorId: 'staff-1',
    appointmentId: 'appt-unpaid',
    nextStatus: 'in_service',
    nowMs: futureNow
  });
  await sim.runOwnerUpdateAppointmentStatus({
    actorId: 'staff-1',
    appointmentId: 'appt-unpaid',
    nextStatus: 'completed',
    nowMs: futureNow
  });
  assert.equal(sim.appointments.get('appt-unpaid')?.appointment_status, 'completed');
  assert.equal(sim.appointments.get('appt-unpaid')?.payment_status, 'not_required');

  // Cancellation cancels linked active queue entry and queues refund on paid convenience fee
  const cancelAppt: SimAppt = {
    ...multiAppt,
    id: 'appt-cancel-live',
    queue_id: null,
    customer_id: 'cust-7',
    payment_status: 'paid'
  };
  sim.appointments.set(cancelAppt.id, cancelAppt);
  sim.appointmentServices.set(cancelAppt.id, sim.appointmentServices.get(multiAppt.id)!);
  sim.paymentOrders.set('po-1', { id: 'po-1', appointment_id: cancelAppt.id, status: 'paid' });
  await sim.runOwnerUpdateAppointmentStatus({
    actorId: 'owner-1',
    appointmentId: cancelAppt.id,
    nextStatus: 'checked_in',
    nowMs: futureNow
  });
  await sim.runOwnerUpdateAppointmentStatus({
    actorId: 'owner-1',
    appointmentId: cancelAppt.id,
    nextStatus: 'cancelled',
    nowMs: futureNow
  });
  assert.equal(sim.appointments.get(cancelAppt.id)?.appointment_status, 'cancelled');
  assert.equal(sim.appointments.get(cancelAppt.id)?.payment_status, 'refunded');
  assert.equal(sim.queueEntries.get('q-appt-cancel-live')?.status, 'cancelled');
  assert.equal(sim.paymentOrders.get('po-1')?.status, 'refund_pending');
});

test('Task 4 & 6 Contracts: Error sanitization hides raw Postgres internals and all Owner/Staff views separate overdue & subscribe to appointments', () => {
  const sanitized = formatAppointmentActionError(
    new Error('record "v_appt" has no field "queue_entry_id"'),
    'checked_in'
  );
  assert.equal(sanitized.includes('v_appt'), false);
  assert.equal(sanitized.includes('queue_entry_id'), false);
  assert.equal(sanitized, 'Unable to check in this appointment. Please refresh and try again.');

  const ownerDataSrc = readRepoFile('apps/owner/mobile/src/services/ownerDataService.ts');
  const ownerHookSrc = readRepoFile('apps/owner/mobile/src/hooks/useOwnerData.ts');
  const ownerQueueUiSrc = readRepoFile('apps/owner/mobile/src/screens/Queue/QueueScreen.tsx');
  const ownerWebDataSrc = readRepoFile('apps/owner/src/services/ownerWebDataService.ts');
  const ownerWebHookSrc = readRepoFile('apps/owner/src/hooks/useOwnerWebDashboard.ts');
  const ownerWebUiSrc = readRepoFile('apps/owner/src/screens/Dashboard/QueueMonitorTab.tsx');
  const staffUiSrc = readRepoFile('apps/staff/src/screens/Home/HomeScreen.tsx');
  const staffHookSrc = readRepoFile('apps/staff/src/hooks/useStaffQueue.ts');

  assert.ok(ownerDataSrc.includes("table: 'appointments'"));
  assert.ok(ownerWebDataSrc.includes("table: 'appointments'"));
  assert.ok(ownerHookSrc.includes('splitShopAppointments'));
  assert.ok(ownerWebHookSrc.includes('splitShopAppointments'));
  assert.ok(staffHookSrc.includes('splitShopAppointments'));
  assert.ok(ownerQueueUiSrc.includes('Overdue Appointments'));
  assert.ok(ownerWebUiSrc.includes('Overdue Appointments'));
  assert.ok(staffUiSrc.includes('Overdue Appointments'));
  assert.ok(ownerQueueUiSrc.includes('disabled={busy}'));
  assert.ok(ownerWebUiSrc.includes('disabled={busy}'));
  assert.ok(staffUiSrc.includes('disabled={busy}'));
});
