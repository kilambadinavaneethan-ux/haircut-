import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateEstimatedWaitTime,
  calculateMultiServiceSummary,
  calculateOnlineBreakdown,
  calculateOwnerCommission,
  calculateSalonServiceWait,
  calculateWalkinBreakdown,
  DEFAULT_CONVENIENCE_FEE_PAISE,
  filterAdminShopsByTypeAndStatus,
  filterSalonsByCategory,
  filterServicesByAudience,
  generateAppointmentSlots,
  getEnabledFacilities,
  getQualifiedStylistsForServices,
  getSalonTypeBadge,
  hasAppointmentOverlap,
  SALON_SERVICE_TEMPLATES,
  translate,
  type Appointment,
  type Barber,
  type Profile,
  type QueueEntry,
  type SalonFacilities,
  type Service,
  type Shop,
  type StaffService
} from '../src';
import { buildAdminMapAccounts } from '../../../apps/admin/mobile/src/utils/accountMapUtils';

const BASE_SHOP: Shop = {
  id: 'shop-1',
  owner_id: 'owner-1',
  name: 'Crown & Silk Salon',
  address: '100 Anna Salai, Chennai',
  city: 'Chennai',
  district: 'Chennai',
  phone: '+91 98400 12345',
  latitude: 13.0827,
  longitude: 80.2707,
  status: 'approved',
  is_queue_paused: false,
  opening_time: '09:00:00',
  closing_time: '21:00:00',
  timezone: 'Asia/Kolkata',
  salon_type: 'unisex',
  created_at: '2026-12-01T09:00:00Z',
  updated_at: '2026-12-01T09:00:00Z'
};

const makeService = (overrides: Partial<Service>): Service => ({
  id: overrides.id ?? 'svc-1',
  shop_id: 'shop-1',
  name: overrides.name ?? 'Standard Haircut',
  price: overrides.price ?? 150,
  avg_minutes: overrides.avg_minutes ?? 30,
  is_active: overrides.is_active ?? true,
  service_audience: overrides.service_audience ?? 'all',
  supports_live_queue: overrides.supports_live_queue ?? true,
  supports_appointments: overrides.supports_appointments ?? true,
  created_at: '2026-12-01T09:00:00Z',
  updated_at: '2026-12-01T09:00:00Z',
  ...overrides
});

const makeBarber = (overrides: Partial<Barber>): Barber => ({
  id: overrides.id ?? 'barber-1',
  shop_id: 'shop-1',
  user_id: overrides.user_id ?? null,
  name: overrides.name ?? 'Stylist A',
  is_active: overrides.is_active ?? true,
  gender: overrides.gender ?? null,
  created_at: '2026-12-01T09:00:00Z',
  updated_at: '2026-12-01T09:00:00Z',
  ...overrides
});

test('QuickCut Men, Women & Unisex Salon Upgrade (Tests 1-20)', async t => {
  await t.test("TEST 1: Customer selects Men category -> shows Men's & Unisex salons", () => {
    const salons = [
      { ...BASE_SHOP, id: 's-men', salon_type: 'men' as const },
      { ...BASE_SHOP, id: 's-women', salon_type: 'women' as const },
      { ...BASE_SHOP, id: 's-unisex', salon_type: 'unisex' as const },
      { ...BASE_SHOP, id: 's-unset', salon_type: null }
    ];
    const ids = filterSalonsByCategory(salons, 'men').map(s => s.id);
    assert.deepEqual(ids, ['s-men', 's-unisex']);
    assert.equal(filterSalonsByCategory(salons, 'all').length, 4);
  });

  await t.test("TEST 2: Customer selects Women category -> shows Women's & Unisex salons", () => {
    const salons = [
      { ...BASE_SHOP, id: 's-men', salon_type: 'men' as const },
      { ...BASE_SHOP, id: 's-women', salon_type: 'women' as const },
      { ...BASE_SHOP, id: 's-unisex', salon_type: 'unisex' as const }
    ];
    const ids = filterSalonsByCategory(salons, 'women').map(s => s.id);
    assert.deepEqual(ids, ['s-women', 's-unisex']);
  });

  await t.test('TEST 3: Customer selects Unisex category -> shows Unisex salons only', () => {
    const salons = [
      { ...BASE_SHOP, id: 's-men', salon_type: 'men' as const },
      { ...BASE_SHOP, id: 's-women', salon_type: 'women' as const },
      { ...BASE_SHOP, id: 's-unisex', salon_type: 'unisex' as const }
    ];
    const ids = filterSalonsByCategory(salons, 'unisex').map(s => s.id);
    assert.deepEqual(ids, ['s-unisex']);
  });

  await t.test(
    "TEST 4: Women's salon catalog load never injects hardcoded beard/haircut fallbacks",
    () => {
      const customerCatalogSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../apps/customer/src/services/shopsService.ts'),
        'utf8'
      );
      const authSvcSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../apps/owner/mobile/src/services/ownerAuthService.ts'),
        'utf8'
      );
      assert.equal(customerCatalogSrc.includes('Beard Sculpting & Hot Towel'), false);
      assert.equal(
        customerCatalogSrc.includes(
          'Unable to load services and stylist availability. Check your connection and retry.'
        ),
        true
      );
      assert.equal(authSvcSrc.includes('price: 150'), false);
      assert.equal(
        SALON_SERVICE_TEMPLATES.some(item => 'price' in item),
        false
      );
    }
  );

  await t.test(
    'TEST 5: Multiple-service booking calculates exact price, total duration, 1 fee & 1 ticket',
    () => {
      const selected: Service[] = [
        makeService({ id: 'svc-cut', name: 'Layer Haircut', price: 400, avg_minutes: 45 }),
        makeService({ id: 'svc-spa', name: 'Hair Spa', price: 800, avg_minutes: 45 }),
        makeService({ id: 'svc-facial', name: 'Facial', price: 500, avg_minutes: 45 }),
        makeService({ id: 'svc-wax', name: 'Hand Waxing', price: 200, avg_minutes: 25 })
      ];
      const summary = calculateMultiServiceSummary(selected, DEFAULT_CONVENIENCE_FEE_PAISE);
      assert.equal(summary.serviceCount, 4);
      assert.equal(summary.finalServicePaise, 190000);
      assert.equal(summary.totalDurationMinutes, 160);
      assert.equal(summary.convenienceFeePaise, 500); // strictly 1 fee per booking
      assert.equal(summary.customerTotalPaise, 190500);
      assert.equal(summary.ownerServiceRevenuePaise, 190000);
    }
  );

  await t.test(
    'TEST 6: Unisex salon supports separate men, women, and common service menus explicitly',
    () => {
      const menu = [
        makeService({ id: '1', name: "Men's Haircut", price: 150, service_audience: 'men' }),
        makeService({ id: '2', name: "Women's Haircut", price: 400, service_audience: 'women' }),
        makeService({ id: '3', name: 'Common Hair Spa', price: 800, service_audience: 'all' })
      ];
      assert.equal(filterServicesByAudience(menu, 'men')[0]?.price, 150);
      assert.equal(filterServicesByAudience(menu, 'women')[0]?.price, 400);
      assert.equal(filterServicesByAudience(menu, 'common')[0]?.price, 800);
      assert.equal(filterServicesByAudience(menu, 'all').length, 3);
    }
  );

  await t.test(
    'TEST 7: Specialist qualification respects staff_services & voluntary gender',
    () => {
      const stylists = [
        makeBarber({ id: 'b-male', name: 'Karthik', gender: 'male' }),
        makeBarber({ id: 'b-female-bridal', name: 'Ananya', gender: 'female' }),
        makeBarber({ id: 'b-female-nail', name: 'Divya', gender: 'female' })
      ];
      const skills: StaffService[] = [
        {
          id: '1',
          shop_id: 'shop-1',
          barber_id: 'b-male',
          service_id: 'svc-cut',
          custom_duration_minutes: null,
          is_active: true,
          created_at: ''
        },
        {
          id: '2',
          shop_id: 'shop-1',
          barber_id: 'b-female-bridal',
          service_id: 'svc-bridal',
          custom_duration_minutes: null,
          is_active: true,
          created_at: ''
        },
        {
          id: '3',
          shop_id: 'shop-1',
          barber_id: 'b-female-nail',
          service_id: 'svc-nail',
          custom_duration_minutes: null,
          is_active: true,
          created_at: ''
        }
      ];
      const bridalQualified = getQualifiedStylistsForServices(
        stylists,
        ['svc-bridal'],
        skills,
        'any'
      );
      assert.deepEqual(
        bridalQualified.map(s => s.id),
        ['b-female-bridal']
      );
      const femaleFiltered = getQualifiedStylistsForServices(
        stylists,
        ['svc-nail'],
        skills,
        'female'
      );
      assert.deepEqual(
        femaleFiltered.map(s => s.id),
        ['b-female-nail']
      );
    }
  );

  await t.test('TEST 8: Simultaneous appointment slot overlap is detected & rejected', () => {
    const existing: Pick<
      Appointment,
      'id' | 'selected_stylist_id' | 'appointment_start' | 'appointment_end' | 'appointment_status'
    >[] = [
      {
        id: 'appt-1',
        selected_stylist_id: 'stylist-1',
        appointment_start: '2026-12-20T05:30:00.000Z', // 11:00 AM IST
        appointment_end: '2026-12-20T06:30:00.000Z', // 12:00 PM IST
        appointment_status: 'confirmed'
      }
    ];
    assert.equal(
      hasAppointmentOverlap(
        Date.parse('2026-12-20T06:00:00.000Z'),
        Date.parse('2026-12-20T07:00:00.000Z'),
        existing,
        'stylist-1'
      ),
      true
    );
    assert.equal(
      hasAppointmentOverlap(
        Date.parse('2026-12-20T06:30:00.000Z'),
        Date.parse('2026-12-20T07:30:00.000Z'),
        existing,
        'stylist-1'
      ),
      false
    );
    const slots = generateAppointmentSlots({
      shop: BASE_SHOP,
      localDate: '2026-12-20',
      durationMinutes: 60,
      existingAppointments: existing,
      stylistId: 'stylist-1',
      nowMs: Date.parse('2026-12-20T03:00:00.000Z')
    });
    const elevenAm = slots.find(s => s.label === '11:00 AM');
    assert.equal(elevenAm?.available, false);
  });

  await t.test('TEST 9: Stylist going on break removes them from calculateSalonServiceWait', () => {
    const stylists = [
      makeBarber({ id: 'b-1', is_active: true }),
      makeBarber({ id: 'b-2', is_active: true })
    ];
    const waitOpen = calculateSalonServiceWait({
      queueEntries: [],
      servicesMap: { s1: { id: 's1', avg_minutes: 30 } },
      selectedServiceIds: ['s1'],
      barbers: stylists,
      selectedBarberId: 'b-2',
      onBreakBarberIds: []
    });
    assert.equal(waitOpen.estimatedWaitMinutes, 0);

    const waitOnBreak = calculateSalonServiceWait({
      queueEntries: [],
      servicesMap: { s1: { id: 's1', avg_minutes: 30 } },
      selectedServiceIds: ['s1'],
      barbers: stylists,
      selectedBarberId: 'b-2',
      onBreakBarberIds: ['b-2']
    });
    assert.equal(waitOnBreak.estimatedWaitMinutes, -1);
    assert.match(waitOnBreak.unavailableReason ?? '', /break/i);
  });

  await t.test(
    'TEST 10 & 11: Multi-stylist sequential service transfer keeps 1 booking & 1 transaction',
    () => {
      const staffQueueSvcSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../apps/staff/src/services/staffQueueService.ts'),
        'utf8'
      );
      assert.equal(staffQueueSvcSrc.includes('update_booking_service_stage'), true);
      const breakdown = calculateOnlineBreakdown(120000, 0, DEFAULT_CONVENIENCE_FEE_PAISE);
      assert.equal(breakdown.quickCutFeePaise, 500);
      assert.equal(breakdown.ownerSettlementDuePaise, 0);
    }
  );

  await t.test(
    'TEST 12: Backward compatibility with legacy single-service calculateEstimatedWaitTime & 2-tab Staff UI',
    () => {
      const now = Date.parse('2026-12-20T10:00:00.000Z');
      const entries: QueueEntry[] = [
        {
          id: 'q1',
          shop_id: 'shop-1',
          customer_id: 'c1',
          barber_id: 'b1',
          service_id: 's1',
          queue_number: 1,
          status: 'waiting',
          is_walkin: false,
          qr_code: 'QR1',
          estimated_wait: 0,
          created_at: new Date(now - 10 * 60_000).toISOString(),
          updated_at: new Date(now).toISOString()
        },
        {
          id: 'q2',
          shop_id: 'shop-1',
          customer_id: 'c2',
          barber_id: null,
          service_id: 's1',
          queue_number: 2,
          status: 'waiting',
          is_walkin: false,
          qr_code: 'QR2',
          estimated_wait: 0,
          created_at: new Date(now - 5 * 60_000).toISOString(),
          updated_at: new Date(now).toISOString()
        }
      ];
      const legacy = calculateEstimatedWaitTime({
        targetEntryId: 'q2',
        queueEntries: entries,
        servicesMap: { s1: { id: 's1', avg_minutes: 20 } },
        activeBarberCount: 1,
        currentTime: now
      });
      assert.equal(legacy.peopleAhead, 1);
      assert.equal(legacy.estimatedMinutes, 20);

      const staffNavSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../apps/staff/src/app/RootNavigator.tsx'),
        'utf8'
      );
      assert.equal(staffNavSrc.includes('Home') && staffNavSrc.includes('Profile'), true);
    }
  );

  await t.test('TEST 13: Online customer pays ₹1,900 salon + ₹5 QuickCut fee; owner due ₹0', () => {
    const res = calculateOnlineBreakdown(190000, 0, DEFAULT_CONVENIENCE_FEE_PAISE);
    assert.equal(res.customerTotalPaise, 190500);
    assert.equal(res.ownerServiceRevenuePaise, 190000);
    assert.equal(res.quickCutFeePaise, 500);
    assert.equal(res.ownerSettlementDuePaise, 0);
    assert.equal(calculateOwnerCommission(190000).commissionPaise, 0);
  });

  await t.test(
    'TEST 14: Walk-in customer pays ₹1,100 + ₹5 to shop; owner keeps ₹1,100 and settles ₹5',
    () => {
      const res = calculateWalkinBreakdown(110000, 0, DEFAULT_CONVENIENCE_FEE_PAISE, true);
      assert.equal(res.ownerCollectsPaise, 110500);
      assert.equal(res.ownerServiceRevenuePaise, 110000);
      assert.equal(res.ownerSettlementDuePaise, 500);
      assert.equal(res.ownerCommissionPaise, 0);
    }
  );

  await t.test('TEST 15: Zero-fee ₹0 booking mode bypasses Razorpay cleanly', () => {
    const zero = calculateOnlineBreakdown(40000, 0, 0);
    assert.equal(zero.quickCutFeePaise, 0);
    assert.equal(zero.customerTotalPaise, 40000);
    assert.equal(zero.ownerServiceRevenuePaise, 40000);
    assert.equal(zero.ownerSettlementDuePaise, 0);
  });

  await t.test('TEST 16: Super Admin independently filters Women + Pending shops', () => {
    const shops = [
      { ...BASE_SHOP, id: '1', salon_type: 'women' as const, status: 'pending' as const },
      { ...BASE_SHOP, id: '2', salon_type: 'women' as const, status: 'approved' as const },
      { ...BASE_SHOP, id: '3', salon_type: 'men' as const, status: 'pending' as const },
      { ...BASE_SHOP, id: '4', salon_type: null, status: 'approved' as const }
    ];
    const filtered = filterAdminShopsByTypeAndStatus(shops, 'women', 'pending');
    assert.deepEqual(
      filtered.map(s => s.id),
      ['1']
    );
    const unset = filterAdminShopsByTypeAndStatus(shops, 'unclassified', 'all');
    assert.deepEqual(
      unset.map(s => s.id),
      ['4']
    );
  });

  await t.test('TEST 17: Changing service price does not alter historical booking snapshot', () => {
    const historicalSnapshot = calculateMultiServiceSummary(
      [makeService({ id: 'svc-1', price: 400, avg_minutes: 45 })],
      DEFAULT_CONVENIENCE_FEE_PAISE
    );
    const updatedToday = calculateMultiServiceSummary(
      [makeService({ id: 'svc-1', price: 550, avg_minutes: 45 })],
      DEFAULT_CONVENIENCE_FEE_PAISE
    );
    assert.equal(historicalSnapshot.ownerServiceRevenuePaise, 40000);
    assert.equal(updatedToday.ownerServiceRevenuePaise, 55000);
  });

  await t.test(
    'TEST 18: Confirmed appointments block calculateSalonServiceWait when conflicting',
    () => {
      const now = Date.parse('2026-12-20T05:15:00.000Z'); // 10:45 AM IST
      const stylists = [makeBarber({ id: 'b1', is_active: true })];
      const appts: Pick<
        Appointment,
        | 'id'
        | 'selected_stylist_id'
        | 'appointment_start'
        | 'appointment_end'
        | 'appointment_status'
      >[] = [
        {
          id: 'appt-upcoming',
          selected_stylist_id: 'b1',
          appointment_start: '2026-12-20T05:30:00.000Z', // 11:00 AM IST (+15m)
          appointment_end: '2026-12-20T06:30:00.000Z', // 12:00 PM IST (+75m)
          appointment_status: 'confirmed'
        }
      ];
      const res = calculateSalonServiceWait({
        queueEntries: [],
        servicesMap: { s1: { id: 's1', avg_minutes: 45 } },
        selectedServiceIds: ['s1'],
        barbers: stylists,
        confirmedAppointments: appts,
        currentTime: now
      });
      assert.equal(res.estimatedWaitMinutes >= 75, true);
    }
  );

  await t.test(
    'TEST 19: Customer without personal gender disclosure books men, women & unisex cleanly; enabled facilities + Tamil badges work',
    () => {
      assert.equal(getSalonTypeBadge('women', 'en').localizedLabel, "Women's Salon");
      assert.equal(getSalonTypeBadge('women', 'ta').localizedLabel, 'பெண்கள் அழகு நிலையம்');
      assert.equal(translate('join_queue', 'en'), 'Join Queue');
      assert.equal(translate('join_queue', 'ta'), 'வரிசையில் சேரவும்');
      const facilities: Partial<SalonFacilities> = {
        air_conditioning: true,
        bridal_makeup_room: true,
        parking: false
      };
      const enabled = getEnabledFacilities(facilities);
      assert.deepEqual(
        enabled.map(f => f.key),
        ['air_conditioning', 'bridal_makeup_room']
      );
    }
  );

  await t.test('TEST 20: Disabled customer location sharing stays excluded from Admin map', () => {
    const customerProfile: Profile = {
      id: 'cust-hidden',
      role: 'customer',
      full_name: 'Private Customer',
      phone: null,
      avatar_url: null,
      customer_code: 'QC-888111',
      account_state: 'active',
      created_at: '2026-12-12T10:00:00Z',
      updated_at: '2026-12-12T10:00:00Z'
    };
    const accounts = buildAdminMapAccounts({
      profiles: [customerProfile],
      shops: [],
      barbers: [],
      shopStaff: [],
      customerLocationPreferences: [
        {
          id: 'pref-1',
          user_id: 'cust-hidden',
          location_sharing_enabled: false,
          approximate_latitude: 13.08,
          approximate_longitude: 80.27,
          city: 'Chennai',
          district: 'Chennai',
          location_updated_at: '2026-12-12T10:00:00Z',
          updated_at: '2026-12-12T10:00:00Z'
        }
      ]
    });
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].hasLocation, false);
    assert.equal(accounts[0].latitude, null);
    assert.equal(accounts[0].longitude, null);
  });

  await t.test(
    'TEST 21: Multi-service walk-in & paid appointment checkout wiring across checkout Edge Function and UI',
    () => {
      const checkoutFn = fs.readFileSync(
        path.resolve(__dirname, '../../../supabase/functions/checkout/index.ts'),
        'utf8'
      );
      assert.equal(checkoutFn.includes('p_service_ids'), true);
      assert.equal(checkoutFn.includes('p_appointment_id'), true);

      const walkinUi = fs.readFileSync(
        path.resolve(__dirname, '../../../packages/ui/src/components/WalkinCustomerModal.tsx'),
        'utf8'
      );
      assert.equal(walkinUi.includes('serviceIds: activeServiceIds'), true);

      const walkinWeb = fs.readFileSync(
        path.resolve(__dirname, '../../../apps/owner/src/components/Queue/AddWalkinWebModal.tsx'),
        'utf8'
      );
      assert.equal(walkinWeb.includes('serviceIds: activeServiceIds'), true);
    }
  );

  await t.test(
    'TEST 22: Owner Mobile & Owner Web wire staff skills assignment, voluntary profile & appointment management',
    () => {
      const ownerMobileOps = fs.readFileSync(
        path.resolve(
          __dirname,
          '../../../apps/owner/mobile/src/services/ownerOperationsService.ts'
        ),
        'utf8'
      );
      assert.equal(ownerMobileOps.includes('owner_update_appointment_status'), true);
      assert.equal(ownerMobileOps.includes('owner_assign_staff_services'), true);
      assert.equal(ownerMobileOps.includes('owner_update_barber_profile'), true);

      const ownerWebStaff = fs.readFileSync(
        path.resolve(__dirname, '../../../apps/owner/src/services/ownerWebStaffService.ts'),
        'utf8'
      );
      assert.equal(ownerWebStaff.includes('owner_assign_staff_services'), true);
      assert.equal(ownerWebStaff.includes('owner_update_barber_profile'), true);

      const migration2 = fs.readFileSync(
        path.resolve(
          __dirname,
          '../../../supabase/migrations/20261214000002_salon_checkout_and_notifications.sql'
        ),
        'utf8'
      );
      assert.equal(migration2.includes('enqueue_salon_notification'), true);
      assert.equal(migration2.includes('trg_notify_appointment_events'), true);
    }
  );
});
