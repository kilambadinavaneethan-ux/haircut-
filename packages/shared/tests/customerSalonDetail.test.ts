import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Barber, Service, ShopOpenEvaluation } from '../src';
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

test('buildPaymentBreakdown formats free and paid fee summaries consistently', () => {
  assert.deepEqual(
    buildPaymentBreakdown({
      serviceCount: 1,
      serviceSubtotalPaise: 20000,
      feePaise: 0
    }),
    {
      serviceCountLabel: '1 service',
      subtotalText: '₹200',
      feeText: 'FREE',
      payAtSalonText: '₹200',
      payNowText: null,
      totalCustomerCostText: '₹200',
      isFreeFee: true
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
      feeText: '₹5',
      payAtSalonText: '₹550',
      payNowText: '₹5',
      totalCustomerCostText: '₹555',
      isFreeFee: false
    }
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
});
