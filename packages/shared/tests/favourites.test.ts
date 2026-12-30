import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  countActiveFavouriteFilters,
  DEFAULT_FAVOURITE_FILTERS,
  filterAndSortFavouriteSalons,
  filterAndSortFavouriteStylists,
  filterValidMapSalons,
  getCombinedFavouritesCount,
  getFavouriteSalonQueueDisplay,
  getStylistAvailabilityInfo,
  type Barber,
  type FavouriteShopInfo,
  type FavouriteStylistItem,
  translate
} from '../src';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function makeShop(overrides: Partial<FavouriteShopInfo> = {}): FavouriteShopInfo {
  return {
    id: 'shop-1',
    owner_id: 'owner-1',
    name: 'Crown & Blade Barbershop',
    address: '12 MG Road',
    city: 'Bengaluru',
    pincode: '560001',
    salon_type: 'unisex',
    latitude: 12.9716,
    longitude: 77.5946,
    phone: '+919999999999',
    opening_time: '09:00:00',
    closing_time: '21:00:00',
    open_days: [0, 1, 2, 3, 4, 5, 6],
    is_accepting_queue: true,
    status: 'approved',
    rating_avg: 4.8,
    rating_count: 42,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    waiting_count: 2,
    serving_count: 1,
    estimated_wait_minutes: 15,
    ...overrides
  } as FavouriteShopInfo;
}

function makeBarber(overrides: Partial<Barber> = {}): Barber {
  return {
    id: 'barber-1',
    shop_id: 'shop-1',
    name: 'Arjun',
    display_name: 'Arjun Verma',
    specialization: 'Fade & Beard',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides
  } as Barber;
}

test('getCombinedFavouritesCount deduplicates and combines salons + stylists', () => {
  assert.equal(getCombinedFavouritesCount(['s1', 's2', 's1'], ['b1', 'b2']), 4);
  assert.equal(getCombinedFavouritesCount([], []), 0);
});

test('getFavouriteSalonQueueDisplay handles open, no waiting, paused, closed, and suspended salons', () => {
  const midday = new Date('2026-12-16T12:00:00+05:30');
  const lateNight = new Date('2026-12-16T23:30:00+05:30');

  const noWait = getFavouriteSalonQueueDisplay(
    makeShop({ waiting_count: 0, estimated_wait_minutes: 0 }),
    midday
  );
  assert.equal(noWait.isOpen, true);
  assert.equal(noWait.queueSummary, 'No waiting');

  const paused = getFavouriteSalonQueueDisplay(makeShop({ is_accepting_queue: false }), midday);
  assert.equal(paused.isPaused, true);
  assert.equal(paused.queueSummary, 'Queue temporarily paused');

  const closed = getFavouriteSalonQueueDisplay(makeShop(), lateNight);
  assert.equal(closed.isOpen, false);
  assert.ok(closed.statusHeadline.includes('Opens at'));

  const suspended = getFavouriteSalonQueueDisplay(makeShop({ status: 'suspended' }), midday);
  assert.equal(suspended.isSuspended, true);
  assert.equal(suspended.statusHeadline, 'Currently unavailable');
});

test('getStylistAvailabilityInfo returns Green/Orange/Grey/Red states accurately', () => {
  const midday = new Date('2026-12-16T12:00:00+05:30');
  const openShop = makeShop();
  const pausedShop = makeShop({ is_accepting_queue: false });
  const suspendedShop = makeShop({ status: 'suspended' });

  assert.equal(
    getStylistAvailabilityInfo(makeBarber({ is_active: true }), openShop, midday).state,
    'available'
  );
  assert.equal(
    getStylistAvailabilityInfo(makeBarber({ is_active: true }), pausedShop, midday).state,
    'busy'
  );
  assert.equal(
    getStylistAvailabilityInfo(makeBarber({ is_active: false }), openShop, midday).state,
    'off_duty'
  );
  assert.equal(
    getStylistAvailabilityInfo(makeBarber({ is_active: true }), suspendedShop, midday).state,
    'unavailable'
  );
});

test('filterAndSortFavouriteSalons supports search, filters, and sort orders', () => {
  const midday = new Date('2026-12-16T12:00:00+05:30');
  const s1 = makeShop({
    id: 's1',
    name: 'Alpha Studio',
    salon_type: 'men',
    waiting_count: 4,
    estimated_wait_minutes: 25,
    rating_avg: 4.5
  });
  const s2 = makeShop({
    id: 's2',
    name: 'Zeta Salon',
    salon_type: 'women',
    waiting_count: 0,
    estimated_wait_minutes: 0,
    rating_avg: 4.9
  });

  const searchRes = filterAndSortFavouriteSalons([s1, s2], {
    query: 'Haircut',
    filters: DEFAULT_FAVOURITE_FILTERS,
    serviceNamesMap: { s1: ['Haircut'], s2: ['Facial'] },
    now: midday
  });
  assert.deepEqual(
    searchRes.map(s => s.id),
    ['s1']
  );

  const womenNoWait = filterAndSortFavouriteSalons([s1, s2], {
    query: '',
    filters: { salonType: 'women', availability: 'no_waiting', sortBy: 'highest_rated' },
    now: midday
  });
  assert.deepEqual(
    womenNoWait.map(s => s.id),
    ['s2']
  );

  assert.equal(countActiveFavouriteFilters(DEFAULT_FAVOURITE_FILTERS), 0);
  assert.equal(
    countActiveFavouriteFilters({
      salonType: 'women',
      availability: 'no_waiting',
      sortBy: 'nearest'
    }),
    3
  );
});

test('filterAndSortFavouriteStylists filters by name, salon, or specialisation', () => {
  const midday = new Date('2026-12-16T12:00:00+05:30');
  const items: FavouriteStylistItem[] = [
    {
      barber: makeBarber({ id: 'b1', display_name: 'Arjun', specialization: 'Beard Trim' }),
      shop: makeShop({ id: 's1', name: 'Crown & Blade' }),
      savedAt: '2026-12-16T10:00:00Z',
      serviceNames: ['Beard'],
      estimatedWaitMinutes: 10
    },
    {
      barber: makeBarber({ id: 'b2', display_name: 'Meera', specialization: 'Bridal Makeup' }),
      shop: makeShop({ id: 's2', name: 'Aura Studio', salon_type: 'women' }),
      savedAt: '2026-12-16T11:00:00Z',
      serviceNames: ['Bridal'],
      estimatedWaitMinutes: 5
    }
  ];

  const res = filterAndSortFavouriteStylists(items, {
    query: 'Bridal',
    filters: DEFAULT_FAVOURITE_FILTERS,
    now: midday
  });
  assert.deepEqual(
    res.map(r => r.barber.id),
    ['b2']
  );
});

test('filterValidMapSalons excludes null, NaN, and (0,0) coordinates', () => {
  const valid = makeShop({ id: 'v1', latitude: 12.97, longitude: 77.59 });
  const zero = makeShop({ id: 'z1', latitude: 0, longitude: 0 });
  const missing = makeShop({
    id: 'm1',
    latitude: null as unknown as number,
    longitude: null as unknown as number
  });
  const res = filterValidMapSalons([valid, zero, missing]);
  assert.deepEqual(
    res.map(s => s.id),
    ['v1']
  );
});

test('English & Tamil Favourites translations resolve cleanly without raw keys', () => {
  assert.equal(translate('favourites.title', 'en'), 'Favourites');
  assert.equal(translate('favourites.title', 'ta'), 'பிடித்தவை');
  assert.equal(translate('favourites.salons_tab', 'ta'), 'பிடித்த சலூன்கள்');
  assert.equal(translate('favourites.stylists_tab', 'ta'), 'பிடித்த சிகை அலங்கார நிபுணர்கள்');
  assert.equal(translate('favourites.added', 'ta'), 'பிடித்தவையில் சேர்க்கப்பட்டது');
  assert.equal(translate('favourites.removed', 'ta'), 'பிடித்தவையிலிருந்து நீக்கப்பட்டது');
  assert.equal(translate('favourites.book_again', 'ta'), 'மீண்டும் முன்பதிவு செய்');
  assert.equal(translate('favourites.no_waiting', 'ta'), 'காத்திருப்பு இல்லை');
  assert.equal(translate('favourites.view_salon', 'ta'), 'சலூனைப் பார்க்கவும்');
});

test('Favourites SQL migration, Profile badge, and Screen wiring contracts are in place', () => {
  const sql = readRepoFile(
    'supabase/migrations/20261216000007_customer_favourites_stylists_alerts.sql'
  );
  assert.ok(sql.includes('customer_favourite_stylists'));
  assert.ok(sql.includes('customer_favourite_alerts'));
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('uq_customer_favourite_stylist'));

  const profile = readRepoFile('apps/customer/src/screens/Profile/ProfileScreen.tsx');
  assert.ok(profile.includes('totalFavouritesCount'));
  assert.ok(profile.includes('onOpenFavourites'));

  const favScreen = readRepoFile('apps/customer/src/screens/Favourites/FavouritesScreen.tsx');
  assert.ok(favScreen.includes('ShopsMap'));
  assert.ok(favScreen.includes('StylistDetailSheet'));
  assert.ok(favScreen.includes('FavouritesFilterSheet'));
});
