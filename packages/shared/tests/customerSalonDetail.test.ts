import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Barber, Service, ShopOpenEvaluation } from '../src';
import { generateAppointmentSlots, getEligibleAppointmentDates } from '../src';
import {
  buildPaymentBreakdown,
  getAvailableServiceAudiences,
  getStylistPreferenceLabel,
  resolveFooterActionState
} from '../../../apps/customer/src/utils/salonBookingUi';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function makeService(overrides: Partial<Service> = {}): Service {
  return {
    id: 'svc-1',
    shop_id: 'shop-1',
    name: 'Classic Haircut',
    price: 200,
    avg_minutes: 20,
    is_active: true,
    service_audience: 'all',
    created_at: '2026-12-01T00:00:00Z',
    ...overrides
  };
}

function makeBarber(overrides: Partial<Barber> = {}): Barber {
  return {
    id: 'barber-1',
    shop_id: 'shop-1',
    name: 'Marco Rossi',
    display_name: 'Marco Rossi',
    is_active: true,
    gender: 'male',
    created_at: '2026-12-01T00:00:00Z',
    ...overrides
  };
}

function openShopEval(overrides: Partial<ShopOpenEvaluation> = {}): ShopOpenEvaluation {
  return {
    isOpen: true,
    withinHours: true,
    reason: 'open',
    buttonLabel: 'Open',
    bannerMessage: null,
    nextOpenText: 'Today at 9:00 AM',
    ...overrides
  };
}

test('getAvailableServiceAudiences hides filter when catalog has zero or one category', () => {
  assert.deepEqual(getAvailableServiceAudiences([]), []);

  const menOnly = [
    makeService({ id: 's1', service_audience: 'men' }),
    makeService({ id: 's2', service_audience: 'men' })
  ];
  assert.deepEqual(getAvailableServiceAudiences(menOnly), []);

  const commonOnly = [makeService({ id: 's1', service_audience: 'all' })];
  assert.deepEqual(getAvailableServiceAudiences(commonOnly), []);
});

test('getAvailableServiceAudiences includes only categories present in multi-audience catalog', () => {
  const mixed = [
    makeService({ id: 's1', service_audience: 'men' }),
    makeService({ id: 's2', service_audience: 'all' })
  ];
  assert.deepEqual(
    getAvailableServiceAudiences(mixed).map(o => o.key),
    ['all', 'men', 'common']
  );

  const unisexAll = [
    makeService({ id: 's1', service_audience: 'men' }),
    makeService({ id: 's2', service_audience: 'women' }),
    makeService({ id: 's3', service_audience: 'all' })
  ];
  assert.deepEqual(
    getAvailableServiceAudiences(unisexAll).map(o => o.key),
    ['all', 'men', 'women', 'common']
  );
});

test('getStylistPreferenceLabel resolves single source of truth cleanly', () => {
  const barbers = [
    makeBarber({ id: 'b1', display_name: 'Marco Rossi' }),
    makeBarber({ id: 'b2', name: 'Priya Nair', display_name: 'Priya Nair', gender: 'female' })
  ];

  assert.equal(
    getStylistPreferenceLabel({ barberId: null, preferredGender: 'any', barbers }),
    'Any qualified stylist'
  );
  assert.equal(
    getStylistPreferenceLabel({ barberId: null, preferredGender: 'male', barbers }),
    'Male stylist'
  );
  assert.equal(
    getStylistPreferenceLabel({ barberId: null, preferredGender: 'female', barbers }),
    'Female stylist'
  );
  assert.equal(
    getStylistPreferenceLabel({ barberId: 'b2', preferredGender: 'male', barbers }),
    'Priya Nair'
  );
});

test('resolveFooterActionState computes all CTA labels and disabled states dynamically', () => {
  const baseEval = openShopEval();

  assert.deepEqual(
    resolveFooterActionState({
      fee: 0,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: baseEval,
      hasActiveTicket: true,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'View My Queue', disabled: false, actionKind: 'view_queue' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 0,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: openShopEval({ isOpen: false, reason: 'outside_hours' }),
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'Shop Closed', disabled: true, actionKind: 'closed' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 0,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: openShopEval({ isOpen: false, reason: 'paused' }),
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'Queue Paused', disabled: true, actionKind: 'paused' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 0,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: baseEval,
      hasActiveTicket: false,
      serviceCount: 0,
      isJoining: false
    }),
    { label: 'Select a Service', disabled: true, actionKind: 'select_service' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: null,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: baseEval,
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'Loading pricing...', disabled: true, actionKind: 'loading_price' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 500,
      bookingMode: 'appointment',
      selectedSlotIso: null,
      openEvaluation: baseEval,
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'Select Date & Time', disabled: true, actionKind: 'select_slot' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 0,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: baseEval,
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'Join Queue →', disabled: false, actionKind: 'submit_booking' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 500,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: baseEval,
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'Pay ₹5 & Join Queue →', disabled: false, actionKind: 'submit_booking' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 1000,
      bookingMode: 'appointment',
      selectedSlotIso: '2026-12-16T04:30:00Z',
      openEvaluation: openShopEval({ isOpen: false, reason: 'outside_hours' }),
      hasActiveTicket: false,
      serviceCount: 2,
      isJoining: true
    }),
    { label: 'Pay ₹10 & Confirm Appointment →', disabled: true, actionKind: 'submit_booking' }
  );

  assert.deepEqual(
    resolveFooterActionState({
      fee: 0,
      bookingMode: 'appointment',
      selectedSlotIso: '2026-12-16T04:30:00Z',
      openEvaluation: baseEval,
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }),
    { label: 'Confirm Appointment →', disabled: false, actionKind: 'submit_booking' }
  );
});

test('buildPaymentBreakdown formats free, waived, and paid fee summaries consistently (EN & TA)', () => {
  assert.deepEqual(
    buildPaymentBreakdown({
      serviceCount: 1,
      serviceSubtotalPaise: 20000,
      feePaise: 0
    }),
    {
      serviceCountLabel: '1 service',
      subtotalText: '₹200',
      feeState: 'free',
      feeText: 'FREE',
      feeSummaryLine: 'Convenience fee: FREE',
      showFeeNote: false,
      feeNoteText: null,
      payAtSalonText: '₹200',
      payNowText: null,
      totalCustomerCostText: '₹200',
      isFreeFee: true,
      isWaivedFee: false
    }
  );

  assert.deepEqual(
    buildPaymentBreakdown({
      serviceCount: 2,
      serviceSubtotalPaise: 55000,
      feePaise: 500
    }),
    {
      serviceCountLabel: '2 services',
      subtotalText: '₹550',
      feeState: 'paid',
      feeText: '₹5',
      feeSummaryLine: 'Convenience fee: ₹5',
      showFeeNote: true,
      feeNoteText:
        'Sorry for the extra charge! This small fee helps us maintain and improve Trimmly. Thank you for supporting us. ❤️',
      payAtSalonText: '₹550',
      payNowText: '₹5',
      totalCustomerCostText: '₹555',
      isFreeFee: false,
      isWaivedFee: false
    }
  );

  // Dynamic admin fee (₹10) in Tamil
  const taPaid = buildPaymentBreakdown({
    serviceCount: 1,
    serviceSubtotalPaise: 20000,
    feePaise: 1000,
    lang: 'ta'
  });
  assert.equal(taPaid.feeState, 'paid');
  assert.equal(taPaid.feeSummaryLine, 'வசதிக் கட்டணம்: ₹10');
  assert.equal(taPaid.totalCustomerCostText, '₹210');
  assert.equal(taPaid.showFeeNote, true);
  assert.equal(
    taPaid.feeNoteText,
    'கூடுதல் கட்டணத்திற்கு மன்னிக்கவும்! இந்தச் சிறிய கட்டணம் Trimmly செயலியைப் பராமரிக்கவும் மேம்படுத்தவும் உதவுகிறது. உங்கள் ஆதரவுக்கு நன்றி. ❤️'
  );

  // Credits fully waive convenience fee
  const waived = buildPaymentBreakdown({
    serviceCount: 1,
    serviceSubtotalPaise: 20000,
    feePaise: 500,
    creditsWaived: true
  });
  assert.equal(waived.feeState, 'waived');
  assert.equal(waived.feeSummaryLine, 'Convenience fee: Waived');
  assert.equal(waived.showFeeNote, false);
  assert.equal(waived.feeNoteText, null);
  assert.equal(waived.payNowText, null);
  assert.equal(waived.totalCustomerCostText, '₹200');
  assert.equal(
    resolveFooterActionState({
      fee: 500,
      creditsWaived: true,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: openShopEval(),
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }).label,
    'Join Queue →'
  );
  // Loading state never displays FREE
  assert.equal(
    resolveFooterActionState({
      fee: null,
      bookingMode: 'live_queue',
      selectedSlotIso: null,
      openEvaluation: openShopEval(),
      hasActiveTicket: false,
      serviceCount: 1,
      isJoining: false
    }).actionKind,
    'loading_price'
  );
});

test('Salon details redesign source contracts preserve simplicity and single sources of truth', () => {
  const hookSrc = readRepoFile('apps/customer/src/hooks/useShopDetail.ts');
  const modalSrc = readRepoFile('apps/customer/src/screens/ShopDetail/ShopDetailModal.tsx');
  const headerSrc = readRepoFile('apps/customer/src/screens/ShopDetail/ShopDetailHeader.tsx');
  const servicesSrc = readRepoFile('apps/customer/src/screens/ShopDetail/ShopServicesSection.tsx');
  const stylistSrc = readRepoFile('apps/customer/src/components/StylistSelectorSheet.tsx');
  const footerSrc = readRepoFile('apps/customer/src/screens/ShopDetail/JoinQueueFooter.tsx');

  // Fresh bookings should not auto-select the first service behind the user's back
  assert.ok(hookSrc.includes('initialSelectedServiceIds ?? []'));
  assert.ok(!hookSrc.includes('setSelectedServiceIds([result.services[0].id])'));

  // 4 tabs on header (Services, Reviews, Analysis, Info), heart icon present, last synced hidden
  assert.ok(headerSrc.includes("'services' | 'reviews' | 'analysis' | 'info'"));
  assert.ok(headerSrc.includes('heart-outline'));
  assert.ok(!headerSrc.includes('Last synced'));

  // Modal uses compact bottom sheet, booking type sheet, and unified stylist sheet
  assert.ok(modalSrc.includes('SalonDetailBottomSheet'));
  assert.ok(modalSrc.includes('BookingTypeSheet'));
  assert.ok(modalSrc.includes('StylistSelectorSheet'));
  assert.ok(!modalSrc.includes('Save to favourites'));
  assert.ok(
    !modalSrc.includes('FilterChips') || modalSrc.includes("bookingMode === 'appointment'")
  );

  // Services section uses dropdown modal instead of horizontal FilterChips row
  assert.ok(!servicesSrc.includes('FilterChips'));
  assert.ok(servicesSrc.includes('getAvailableServiceAudiences'));

  // Stylist selector uses single source of truth & "Choose your stylist" sheet
  assert.ok(stylistSrc.includes('Choose your stylist'));
  assert.ok(stylistSrc.includes('onSelectBarber(null)'));
  assert.ok(stylistSrc.includes("onSelectGender('any')"));

  // Footer uses expandable state and avoids hardcoded ₹5
  assert.ok(footerSrc.includes('expanded'));
  assert.ok(!footerSrc.includes('Pay ₹5'));

  // Collapsible salon header + sticky tabs + bidirectional 3-state Animated.ScrollView
  const sheetSrc = readRepoFile('apps/customer/src/screens/ShopDetail/SalonDetailBottomSheet.tsx');
  assert.ok(sheetSrc.includes('Animated.ScrollView'));
  assert.ok(sheetSrc.includes('useNativeDriver: true'));
  assert.ok(sheetSrc.includes('compactHeader'));
  assert.ok(sheetSrc.includes('compactOverlay'));
  assert.ok(sheetSrc.includes('stickyTabsOverlay'));
  assert.ok(sheetSrc.includes('bodyPullResponder'));
  assert.ok(!sheetSrc.includes('LayoutAnimation'));
  assert.ok(!sheetSrc.includes('heroTranslateY'));
  assert.ok(headerSrc.includes('export function ShopDetailCompactHeader'));
  assert.ok(headerSrc.includes('export function ShopDetailTabs'));
  assert.ok(modalSrc.includes("footer={activeTab === 'services' ? footerElement : undefined}"));
});

test('getEligibleAppointmentDates & generateAppointmentSlots exclude holidays, respect durations, multi-stylists, and IST rollovers', () => {
  const baseShop = {
    opening_time: '09:00:00',
    closing_time: '18:00:00',
    timezone: 'Asia/Kolkata',
    weekly_holidays: [] as number[],
    slot_interval_minutes: 30,
    min_prep_minutes: 15,
    advance_booking_days: 5,
    emergency_closed: false,
    supports_appointments: true
  };

  // Fixed now: 2026-12-20 08:00 IST (02:30 UTC)
  const morningIstMs = Date.parse('2026-12-20T02:30:00.000Z');

  // 1. Today & tomorrow are holidays -> both hidden, first eligible is 2026-12-22, window NOT extended past 5 days
  const skipTwo = getEligibleAppointmentDates({
    shop: baseShop,
    holidayDates: ['2026-12-20', '2026-12-21'],
    durationMinutes: 30,
    nowMs: morningIstMs
  });
  assert.deepEqual(
    skipTwo.map(d => d.date),
    ['2026-12-22', '2026-12-23', '2026-12-24']
  );

  // 2. Weekly holiday (Tuesday = 2, 2026-12-22) excluded; Sunday (0) NOT blocked unless configured
  const weeklyFiltered = getEligibleAppointmentDates({
    shop: { ...baseShop, weekly_holidays: [2] },
    holidayDates: [],
    durationMinutes: 30,
    nowMs: morningIstMs
  });
  assert.ok(weeklyFiltered.some(d => d.date === '2026-12-20')); // Sunday open!
  assert.equal(
    weeklyFiltered.some(d => d.date === '2026-12-22'),
    false
  ); // Tuesday closed!

  // 3. All dates are holidays -> returns empty array
  const allClosed = getEligibleAppointmentDates({
    shop: baseShop,
    holidayDates: ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    durationMinutes: 30,
    nowMs: morningIstMs
  });
  assert.deepEqual(allClosed, []);

  // 4. Today has no remaining slots (2026-12-20 17:45 IST -> 12:15 UTC) -> skips Today, selects Tomorrow
  const lateIstMs = Date.parse('2026-12-20T12:15:00.000Z');
  const afterClose = getEligibleAppointmentDates({
    shop: baseShop,
    durationMinutes: 30,
    nowMs: lateIstMs
  });
  assert.equal(afterClose[0].date, '2026-12-21');
  assert.equal(afterClose[0].label, 'Tomorrow');

  // 5. Emergency closed today -> excludes today only, future appointment dates remain bookable!
  const emergencyToday = getEligibleAppointmentDates({
    shop: { ...baseShop, emergency_closed: true },
    durationMinutes: 30,
    nowMs: morningIstMs
  });
  assert.equal(
    emergencyToday.some(d => d.date === '2026-12-20'),
    false
  );
  assert.equal(emergencyToday[0].date, '2026-12-21');

  // 6. Combined duration 45 min with closing 18:00 -> 5:30 PM (17:30) MUST NOT appear!
  const slots45 = generateAppointmentSlots({
    shop: baseShop,
    localDate: '2026-12-20',
    durationMinutes: 45,
    nowMs: morningIstMs
  });
  assert.equal(
    slots45.some(s => s.label === '5:30 PM'),
    false
  );
  assert.equal(
    slots45.some(s => s.label === '5:00 PM'),
    true
  );

  // 7. "Any qualified stylist" stays available if stylist b1 is booked but b2 is free
  const apptB1 = {
    id: 'a1',
    selected_stylist_id: 'b1',
    appointment_start: '2026-12-20T04:30:00.000Z', // 10:00 IST
    appointment_end: '2026-12-20T05:00:00.000Z', // 10:30 IST
    appointment_status: 'confirmed' as const
  };
  const anyStylistSlots = generateAppointmentSlots({
    shop: baseShop,
    localDate: '2026-12-20',
    durationMinutes: 30,
    existingAppointments: [apptB1],
    stylistId: null,
    qualifiedStylistIds: ['b1', 'b2'],
    nowMs: morningIstMs
  });
  assert.equal(anyStylistSlots.find(s => s.label === '10:00 AM')?.available, true);

  // Specific stylist b1 is blocked at 10:00 AM
  const b1Slots = generateAppointmentSlots({
    shop: baseShop,
    localDate: '2026-12-20',
    durationMinutes: 30,
    existingAppointments: [apptB1],
    stylistId: 'b1',
    nowMs: morningIstMs
  });
  assert.equal(b1Slots.find(s => s.label === '10:00 AM')?.available, false);

  // 8. Year-end midnight IST rollover (2026-12-31 23:30 IST = 2026-12-31T18:00:00Z -> next day 2027-01-01)
  const yearEndIstMs = Date.parse('2026-12-31T18:00:00.000Z');
  const yearEndDates = getEligibleAppointmentDates({
    shop: { ...baseShop, advance_booking_days: 3 },
    holidayDates: ['2027-01-01'],
    durationMinutes: 30,
    nowMs: yearEndIstMs
  });
  assert.deepEqual(
    yearEndDates.map(d => d.date),
    ['2027-01-02']
  );

  // 9. Hook fails closed on holiday error & subscribes to realtime shop_holidays changes
  const hookSrc = readRepoFile('apps/customer/src/hooks/useShopDetail.ts');
  const shopsSvcSrc = readRepoFile('apps/customer/src/services/shopsService.ts');
  assert.ok(hookSrc.includes('getEligibleAppointmentDates'));
  assert.ok(hookSrc.includes("table: 'shop_holidays'"));
  assert.ok(hookSrc.includes('The salon has updated its availability.'));
  assert.ok(shopsSvcSrc.includes('holidays.error'));
});
