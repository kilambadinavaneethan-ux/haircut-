import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { evaluateShopBookingAvailability } from '../src';
import {
  buildCompactPreviewSummary,
  countActiveDiscoveryFilters,
  DEFAULT_DISCOVERY_FILTERS,
  deriveRealPriceCapOptions,
  filterAndSortDiscoveryShops,
  formatCompactDistance,
  resolveSalonPrimaryAction
} from '../../../apps/customer/src/utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../../../apps/customer/src/utils/geo';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function makeShop(overrides: Partial<ShopWithQueueInfo> = {}): ShopWithQueueInfo {
  return {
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
    salon_type: 'unisex',
    supports_live_queue: true,
    supports_appointments: true,
    supports_walkins: true,
    queueLength: 1,
    estimatedWaitMinutes: 10,
    stale: false,
    syncedAt: Date.now(),
    minPrice: 200,
    serviceNames: ['Beard Sculpting', 'Fade Haircut'],
    barberNames: ['Arjun Rao'],
    hasAvailableBarber: true,
    ...overrides
  };
}

const OPEN_TIME = new Date('2026-12-15T06:00:00Z'); // 11:30 AM IST (open)
const CLOSED_TIME = new Date('2026-12-15T00:47:00Z'); // 6:17 AM IST (closed)

test('Test 1: Search filters by salon name, service name, city/address, and stylist name', () => {
  const shops = [
    makeShop({
      id: 's1',
      name: 'Crown & Blade',
      serviceNames: ['Hot Towel'],
      barberNames: ['Sam']
    }),
    makeShop({
      id: 's2',
      name: 'Silk Beauty Studio',
      address: 'RS Puram, Coimbatore',
      serviceNames: ['Keratin Spa'],
      barberNames: ['Divya']
    })
  ];

  assert.deepEqual(
    filterAndSortDiscoveryShops({
      shops,
      salonCategory: 'all',
      searchQuery: 'keratin',
      filters: DEFAULT_DISCOVERY_FILTERS,
      favourites: [],
      distancesMap: {},
      hasLocation: false,
      now: OPEN_TIME
    }).map(s => s.id),
    ['s2']
  );

  assert.deepEqual(
    filterAndSortDiscoveryShops({
      shops,
      salonCategory: 'all',
      searchQuery: 'Divya',
      filters: DEFAULT_DISCOVERY_FILTERS,
      favourites: [],
      distancesMap: {},
      hasLocation: false,
      now: OPEN_TIME
    }).map(s => s.id),
    ['s2']
  );

  assert.deepEqual(
    filterAndSortDiscoveryShops({
      shops,
      salonCategory: 'all',
      searchQuery: 'Coimbatore',
      filters: DEFAULT_DISCOVERY_FILTERS,
      favourites: [],
      distancesMap: {},
      hasLocation: false,
      now: OPEN_TIME
    }).map(s => s.id),
    ['s2']
  );
});

test('Test 2: Category filters for Men, Women, and Unisex apply salon visibility accurately', () => {
  const shops = [
    makeShop({ id: 'men-1', salon_type: 'men' }),
    makeShop({ id: 'women-1', salon_type: 'women' }),
    makeShop({ id: 'unisex-1', salon_type: 'unisex' }),
    makeShop({ id: 'unclassified-1', salon_type: null })
  ];

  const menIds = filterAndSortDiscoveryShops({
    shops,
    salonCategory: 'men',
    searchQuery: '',
    filters: DEFAULT_DISCOVERY_FILTERS,
    favourites: [],
    distancesMap: {},
    hasLocation: false,
    now: OPEN_TIME
  }).map(s => s.id);
  assert.deepEqual(menIds.sort(), ['men-1']);

  const womenIds = filterAndSortDiscoveryShops({
    shops,
    salonCategory: 'women',
    searchQuery: '',
    filters: DEFAULT_DISCOVERY_FILTERS,
    favourites: [],
    distancesMap: {},
    hasLocation: false,
    now: OPEN_TIME
  }).map(s => s.id);
  assert.deepEqual(womenIds.sort(), ['women-1']);

  const unisexIds = filterAndSortDiscoveryShops({
    shops,
    salonCategory: 'unisex',
    searchQuery: '',
    filters: DEFAULT_DISCOVERY_FILTERS,
    favourites: [],
    distancesMap: {},
    hasLocation: false,
    now: OPEN_TIME
  }).map(s => s.id);
  assert.deepEqual(unisexIds, ['unisex-1']);
});

test('Test 3: Advanced filters (Favourites, Open now, Distance, Max wait, Walk-in/Appointment, Price) and active count badge', () => {
  const shops = [
    makeShop({
      id: 'a',
      minPrice: 150,
      estimatedWaitMinutes: 0,
      queueLength: 0,
      supports_appointments: false,
      supports_walkins: true
    }),
    makeShop({
      id: 'b',
      minPrice: 300,
      estimatedWaitMinutes: 20,
      queueLength: 2,
      supports_appointments: true,
      supports_walkins: false
    }),
    makeShop({
      id: 'c',
      minPrice: 500,
      estimatedWaitMinutes: 45,
      queueLength: 4,
      is_queue_paused: true
    })
  ];
  const distances = { a: 0.8, b: 2.5, c: 7.0 };

  assert.deepEqual(deriveRealPriceCapOptions(shops), [150, 300, 500]);

  const filters = {
    ...DEFAULT_DISCOVERY_FILTERS,
    sortBy: 'fastest' as const,
    favouritesOnly: true,
    distanceKm: 3 as const,
    maxWaitMinutes: 30 as const,
    appointmentsOnly: true,
    maxPrice: 350
  };
  assert.equal(countActiveDiscoveryFilters(filters), 6);

  const res = filterAndSortDiscoveryShops({
    shops,
    salonCategory: 'all',
    searchQuery: '',
    filters,
    favourites: ['b', 'c'],
    distancesMap: distances,
    hasLocation: true,
    now: OPEN_TIME
  });
  assert.deepEqual(
    res.map(s => s.id),
    ['b']
  );
});

test('Test 4: Travel + Wait sorting picks fastest combined arrival + waiting salon', () => {
  const nearbyLongWait = makeShop({ id: 'near-slow', estimatedWaitMinutes: 35, queueLength: 4 });
  const slightlyFurtherShortWait = makeShop({
    id: 'far-fast',
    estimatedWaitMinutes: 5,
    queueLength: 1
  });
  const distances = { 'near-slow': 0.5, 'far-fast': 2.5 }; // ~1m + 35m = 36m vs ~6m + 5m = 11m

  const sorted = filterAndSortDiscoveryShops({
    shops: [nearbyLongWait, slightlyFurtherShortWait],
    salonCategory: 'all',
    searchQuery: '',
    filters: { ...DEFAULT_DISCOVERY_FILTERS, sortBy: 'fastest' },
    favourites: [],
    distancesMap: distances,
    hasLocation: true,
    now: OPEN_TIME
  });
  assert.deepEqual(
    sorted.map(s => s.id),
    ['far-fast', 'near-slow']
  );
});

test('Test 5: Smart Primary Action handles View My Queue, Book Now, Join Queue, Book Appointment, Queue Paused, and Closed', () => {
  const openBoth = makeShop({ supports_live_queue: true, supports_appointments: true });
  const evalOpen = evaluateShopBookingAvailability(openBoth, { now: OPEN_TIME, queueLength: 1 });
  assert.equal(
    resolveSalonPrimaryAction({
      shop: openBoth,
      openEval: evalOpen,
      hasActiveTicket: true,
      activeTicketShopId: openBoth.id
    }).label,
    'View My Queue'
  );
  assert.equal(
    resolveSalonPrimaryAction({ shop: openBoth, openEval: evalOpen, hasActiveTicket: false }).label,
    'Book Now'
  );

  const openQueueOnly = makeShop({ supports_live_queue: true, supports_appointments: false });
  assert.equal(
    resolveSalonPrimaryAction({ shop: openQueueOnly, openEval: evalOpen, hasActiveTicket: false })
      .label,
    'Join Queue'
  );

  const apptOnly = makeShop({ supports_live_queue: false, supports_appointments: true });
  assert.equal(
    resolveSalonPrimaryAction({ shop: apptOnly, openEval: evalOpen, hasActiveTicket: false }).label,
    'Book Appointment'
  );

  const paused = makeShop({ is_queue_paused: true });
  const evalPaused = evaluateShopBookingAvailability(paused, { now: OPEN_TIME });
  const pausedAction = resolveSalonPrimaryAction({
    shop: paused,
    openEval: evalPaused,
    hasActiveTicket: false
  });
  assert.equal(pausedAction.label, 'Queue Paused');
  assert.equal(pausedAction.disabled, true);
  const appointmentAction = resolveSalonPrimaryAction({
    shop: { ...paused, supports_appointments: true },
    openEval: evalPaused,
    hasActiveTicket: true,
    activeTicketShopId: paused.id,
    preferAppointment: true
  });
  assert.equal(appointmentAction.label, 'Book Appointment');
  assert.equal(appointmentAction.targetMode, 'appointment');
  assert.equal(appointmentAction.disabled, false);

  const closedNoAppt = makeShop({ supports_appointments: false });
  const evalClosed = evaluateShopBookingAvailability(closedNoAppt, { now: CLOSED_TIME });
  const closedAction = resolveSalonPrimaryAction({
    shop: closedNoAppt,
    openEval: evalClosed,
    hasActiveTicket: false
  });
  assert.equal(closedAction.label, 'Closed • Opens at 9 AM');
  assert.equal(closedAction.disabled, true);
});

test('Test 6: Compact distance & preview summary never hide stale/unavailable queue as 0 waiting', () => {
  assert.equal(formatCompactDistance(0.1, 'km'), '100 m');
  assert.equal(formatCompactDistance(2.46, 'km'), '2.5 km');
  assert.equal(formatCompactDistance(null, 'km'), null);

  const openShop = makeShop({
    queueLength: 0,
    estimatedWaitMinutes: 0,
    minPrice: 200,
    stale: false
  });
  const evalOpen = evaluateShopBookingAvailability(openShop, { now: OPEN_TIME, queueLength: 0 });
  const okSummary = buildCompactPreviewSummary(openShop, evalOpen);
  assert.equal(okSummary.metaLine, 'Unisex • Open until 6 PM');
  assert.equal(okSummary.waitingText, '0 waiting');
  assert.equal(okSummary.waitTimeText, '< 5 mins');
  assert.equal(okSummary.priceText, 'From ₹200');
  assert.equal(okSummary.isQueueUnavailable, false);

  const failedQueueShop = makeShop({
    queueLength: null,
    estimatedWaitMinutes: -1,
    stale: true
  });
  const evalUnknown = evaluateShopBookingAvailability(failedQueueShop, { now: OPEN_TIME });
  const failSummary = buildCompactPreviewSummary(failedQueueShop, evalUnknown);
  assert.equal(failSummary.isQueueUnavailable, true);
  assert.equal(failSummary.waitingText, 'Queue unavailable');
  assert.equal(failSummary.waitTimeText, 'Offline');
});

test('Test 7: Redesigned DiscoverScreen, ShopCard, ShopDetailHeader, and RootNavigator match UI requirements', () => {
  const discover = readRepoFile('apps/customer/src/screens/Discover/DiscoverScreen.tsx');
  const search = readRepoFile('apps/customer/src/components/map/MapSearch.tsx');
  const map = readRepoFile('apps/customer/src/components/map/MapDiscovery.tsx');
  const chips = readRepoFile('apps/customer/src/components/map/MapFilters.tsx');
  assert.ok(discover.includes('<MapDiscovery'));
  assert.ok(search.includes('Search salons, services or stylists'));
  assert.ok(discover.includes('FilterSortSheet'));
  assert.ok(discover.includes('BookingSelectionSheet'));
  assert.equal(discover.includes('SHOP_FILTER_OPTIONS'), false);
  assert.ok(chips.includes('options-outline'));
  assert.ok(map.includes('list-outline'));
  assert.ok(map.includes('My location') && map.includes('locate(true)'));

  const card = readRepoFile('apps/customer/src/components/ShopCard.tsx');
  assert.equal(card.includes('QUEUE_SEGMENTS'), false);
  assert.ok(card.includes('PanResponder'));
  assert.ok(card.includes('navigate-outline'));

  const detailHeader = readRepoFile('apps/customer/src/screens/ShopDetail/ShopDetailHeader.tsx');
  assert.ok(detailHeader.includes('Ready in under 5 minutes'));
  assert.ok(detailHeader.includes('Queue offline'));

  const rootNav = readRepoFile('apps/customer/src/app/RootNavigator.tsx');
  assert.ok(rootNav.includes('AnimatedBottomTabBar'));
});
