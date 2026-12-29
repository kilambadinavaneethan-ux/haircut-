import assert from 'node:assert/strict';
import test from 'node:test';
import {
  initialFilters,
  mapResults,
  markerStatus,
  inViewport,
  type MapFiltersState
} from './src/components/map/mapResults';
import { DEFAULT_DISCOVERY_FILTERS } from './src/utils/discoveryFilters';
import type { ShopWithQueueInfo } from './src/utils/geo';

const kodumudi = { latitude: 11.08, longitude: 77.88 };
const chennai = { latitude: 13.08, longitude: 80.27 };
const salem = { latitude: 11.66, longitude: 78.15 };
const defaults = initialFilters(DEFAULT_DISCOVERY_FILTERS, 'all');

function salon(id: string, data: Partial<ShopWithQueueInfo> = {}): ShopWithQueueInfo {
  return {
    id,
    name: id,
    ...kodumudi,
    status: 'approved',
    opening_time: '00:00',
    closing_time: '23:59',
    queueLength: 0,
    estimatedWaitMinutes: 0,
    stale: false,
    hasAvailableBarber: true,
    supports_live_queue: true,
    ...data
  } as ShopWithQueueInfo;
}
const shops = [
  salon('Chennai', chennai),
  salon('Salem', salem),
  salon('near', { latitude: 11.1 }),
  salon('local'),
  salon('further', { latitude: 11.15 }),
  salon('missing', { latitude: null })
];
const ids = (result: ReturnType<typeof mapResults>) => result.results.map(shop => shop.id);
const apply = (data: ShopWithQueueInfo[], patch: Partial<MapFiltersState>) =>
  ids(mapResults(data, kodumudi, null, { ...defaults, ...patch }, '', []));

test('5 km default excludes other cities and sorts by real distance', () => {
  const result = mapResults(shops, kodumudi, null, defaults, '', []);
  assert.equal(defaults.radius, 5);
  assert.deepEqual(ids(result), ['local', 'near']);
  assert.ok(Math.abs(result.distances.near - 2.224) < 0.001);
  assert.deepEqual(apply(shops, { radius: 1 }), ['local']);
  assert.deepEqual(apply(shops, { radius: 10 }), ['local', 'near', 'further']);
  assert.deepEqual(apply(shops, { radius: 50 }), ['local', 'near', 'further']);
  assert.deepEqual(ids(mapResults(shops, null, null, defaults, '', [])), []);
  assert.equal(apply(shops, { radius: null }).at(-1), 'missing');
});

test('manual city and viewport override local radius, preserving search and favourites', () => {
  assert.deepEqual(ids(mapResults(shops, chennai, null, defaults, '', [])), ['Chennai']);
  assert.deepEqual(ids(mapResults(shops, salem, null, defaults, '', [])), ['Salem']);
  const area = { ...salem, north: 12, south: 11, west: 77, east: 79, zoom: 9 };
  assert.deepEqual(
    ids(
      mapResults(shops, null, area, { ...defaults, favouritesOnly: true }, 'NEAR', [
        'near',
        'Salem'
      ])
    ),
    ['near']
  );
  assert.deepEqual(ids(mapResults(shops, null, area, defaults, 'Chennai', [])), []);
  assert.ok(inViewport(11.5, -179, { ...area, west: 175, east: -175 }));
  assert.ok(!inViewport(11.5, 0, { ...area, west: 175, east: 185 }));
});

test('only verified queue estimates are used for status, wait filters and ordering', () => {
  const data = [
    salon('closed', { emergency_closed: true, supports_appointments: true }),
    salon('busy', { queueLength: 2, estimatedWaitMinutes: 20 }),
    salon('now'),
    salon('soon', { estimatedWaitMinutes: 9, queueLength: 1 }),
    salon('ten', { estimatedWaitMinutes: 10, queueLength: 1 }),
    salon('stale', { stale: true }),
    salon('unconfirmed', { hasAvailableBarber: false }),
    salon('unknown', { queueLength: null }),
    salon('paused', { is_queue_paused: true }),
    salon('full', { queueLength: 3, queue_capacity: 3 })
  ];
  assert.deepEqual(
    data.map(s => markerStatus(s).label),
    [
      'Closed',
      '20 min',
      'No wait',
      '9 min',
      '10 min',
      'Open',
      'Open',
      'Open',
      'Paused',
      'Queue full'
    ]
  );
  assert.deepEqual(apply(data, { maxWaitMinutes: 0 }), ['now']);
  assert.deepEqual(apply(data, { maxWaitMinutes: 9 }), ['now', 'soon']);
  assert.deepEqual(apply(data, { sortBy: 'wait' }).slice(0, 4), ['now', 'soon', 'ten', 'busy']);
  assert.deepEqual(apply(data, { closedOnly: true, appointmentsOnly: true }), ['closed']);
});

test('categories, price, verified ratings, services and stylist names use one result set', () => {
  const data = [
    { ...salon('A', { minPrice: 200 }), rating_avg: 5, rating_count: 0 },
    {
      ...salon('B', {
        minPrice: 199,
        salon_type: 'women',
        serviceNames: ['Layer cut'],
        barberNames: ['Janani']
      }),
      rating_avg: 4.6,
      rating_count: 12
    },
    { ...salon('C'), rating_avg: 4.9, rating_count: 3 }
  ];
  const inherited = initialFilters(
    { ...DEFAULT_DISCOVERY_FILTERS, distanceKm: 3, sortBy: 'price' },
    'women'
  );
  assert.equal(inherited.radius, 3);
  assert.equal(inherited.sortBy, 'price');
  assert.deepEqual(
    ids(mapResults(data, kodumudi, null, { ...inherited, service: 'Layer cut' }, 'jAnA', [])),
    ['B']
  );
  assert.deepEqual(apply(data, { maxPrice: 199.99 }), ['B']);
  assert.deepEqual(apply(data, { minRating: 4.5, sortBy: 'rating' }), ['C', 'B']);
  assert.deepEqual(apply(data, { sortBy: 'price' }), ['B', 'A', 'C']);
});
