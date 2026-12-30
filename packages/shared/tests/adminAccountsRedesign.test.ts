import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildFreeMapHtml,
  filterSalonsByCategory,
  type Profile,
  type Shop,
  translate
} from '../src/index';
import {
  buildAdminMapAccounts,
  computeAdminAccountGenderCounts,
  filterAndSortAdminMapAccounts,
  getAccountMarkerVisual,
  getRolePinVisual
} from '../../../apps/admin/mobile/src/utils/accountMapUtils';
import { resolveAnalyticsDateBounds } from '../../../apps/admin/mobile/src/services/adminAnalyticsService';
import {
  countActiveAccountFilters,
  DEFAULT_ACCOUNT_FILTERS,
  tAccounts
} from '../../../apps/admin/mobile/src/screens/Accounts/accountFilters';

const SHOPS: Shop[] = [
  {
    id: 'shop-erode-1',
    owner_id: 'own-1',
    name: 'Erode Royal Cuts',
    address: '10 Perundurai Rd, Erode',
    city: 'Erode',
    district: 'Erode',
    phone: '9876543210',
    latitude: 11.341,
    longitude: 77.7172,
    status: 'approved',
    is_queue_paused: false,
    opening_time: '09:00:00',
    closing_time: '21:00:00',
    salon_type: 'men',
    created_at: '2026-12-01T09:00:00Z',
    updated_at: '2026-12-01T09:00:00Z'
  },
  {
    id: 'shop-erode-2',
    owner_id: 'own-1',
    name: 'Erode Glow Studio',
    address: '22 Brough Rd, Erode',
    city: 'Erode',
    district: 'Erode',
    phone: '9876543211',
    latitude: 11.341,
    longitude: 77.7172,
    status: 'approved',
    is_queue_paused: false,
    opening_time: '09:00:00',
    closing_time: '21:00:00',
    salon_type: 'women',
    created_at: '2026-12-02T09:00:00Z',
    updated_at: '2026-12-02T09:00:00Z'
  }
];

const PROFILES: Profile[] = [
  {
    id: 'cust-male',
    role: 'customer',
    full_name: 'Rahul Kumar',
    phone: '9000011111',
    gender: 'male',
    customer_code: 'QC-537588',
    account_state: 'active',
    avatar_url: null,
    created_at: '2026-12-10T10:00:00Z',
    updated_at: '2026-12-10T10:00:00Z'
  },
  {
    id: 'cust-legacy',
    role: 'customer',
    full_name: 'Ananya Legacy',
    phone: '9000022222',
    gender: null,
    customer_code: 'QC-111222',
    account_state: 'suspended',
    avatar_url: null,
    created_at: '2026-12-02T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z'
  },
  {
    id: 'own-1',
    role: 'owner',
    full_name: 'Alex Miller',
    phone: '9000033333',
    account_state: 'active',
    avatar_url: null,
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:00:00Z'
  }
];

test('Admin Accounts Redesign Suite', async t => {
  await t.test(
    '1. UI removes excessive FilterChips rows and uses compact controls & filter sheet',
    () => {
      const accountsSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Accounts/AccountsScreen.tsx'),
        'utf8'
      );
      const mapSrc = fs.readFileSync(
        path.resolve(
          process.cwd(),
          'apps/admin/mobile/src/screens/Accounts/AccountsDirectoryMap.tsx'
        ),
        'utf8'
      );
      assert.equal(accountsSrc.includes('FilterChips'), false);
      assert.equal(mapSrc.includes('FilterChips'), false);
      assert.equal(mapSrc.includes('Hide Preview'), false);
      assert.equal(accountsSrc.includes('AccountFilterSheet'), true);
      assert.equal(mapSrc.includes("msg.type === 'mapPress'"), true);
    }
  );

  await t.test('2. Search, gender, status, location, custom date & sort work together', () => {
    const items = buildAdminMapAccounts({
      profiles: PROFILES,
      shops: SHOPS,
      shopStaff: [],
      barbers: [],
      customerLocations: [
        {
          user_id: 'cust-male',
          location_sharing_enabled: true,
          approximate_latitude: 11.34,
          approximate_longitude: 77.72,
          city: 'Erode',
          district: 'Erode',
          location_updated_at: '2026-12-15T10:00:00Z',
          created_at: '2026-12-10T10:00:00Z',
          updated_at: '2026-12-15T10:00:00Z'
        }
      ]
    });

    const byCode = filterAndSortAdminMapAccounts(items, {
      roleFilter: 'all',
      searchQuery: 'QC-537588'
    });
    assert.deepEqual(
      byCode.map(i => i.id),
      ['cust-male']
    );

    const bySalon = filterAndSortAdminMapAccounts(items, {
      roleFilter: 'owner',
      searchQuery: 'Erode Glow'
    });
    assert.deepEqual(
      bySalon.map(i => i.id),
      ['own-1']
    );

    const legacyUnspecifiedSuspended = filterAndSortAdminMapAccounts(items, {
      roleFilter: 'customer',
      genderFilter: 'unspecified',
      statusFilter: 'suspended',
      locationFilter: 'unavailable',
      searchQuery: ''
    });
    assert.deepEqual(
      legacyUnspecifiedSuspended.map(i => i.id),
      ['cust-legacy']
    );

    const customRange = filterAndSortAdminMapAccounts(items, {
      roleFilter: 'all',
      dateFilter: 'custom',
      customDateFrom: '2026-12-04',
      customDateTo: '2026-12-06',
      searchQuery: ''
    });
    assert.deepEqual(
      customRange.map(i => i.id),
      ['own-1', 'own-1']
    );

    const sortedAZ = filterAndSortAdminMapAccounts(items, {
      roleFilter: 'all',
      sortOrder: 'name_az',
      searchQuery: ''
    });
    assert.equal(sortedAZ[0].fullName, 'Alex Miller');
  });

  await t.test('3. Active filter count, role marker visuals & mapPress HTML bridge work', () => {
    assert.equal(
      countActiveAccountFilters({
        ...DEFAULT_ACCOUNT_FILTERS,
        gender: 'male',
        location: 'unavailable'
      }),
      2
    );

    assert.equal(getRolePinVisual('customer').icon, 'person');
    assert.equal(getRolePinVisual('owner').icon, 'store');
    assert.equal(getRolePinVisual('staff').icon, 'scissors');
    assert.equal(getRolePinVisual('admin').icon, 'shield');

    assert.deepEqual(getAccountMarkerVisual('customer', 'male'), {
      icon: 'male',
      color: '#2563EB'
    });
    assert.deepEqual(getAccountMarkerVisual('customer', 'female'), {
      icon: 'female',
      color: '#DB2777'
    });
    assert.deepEqual(getAccountMarkerVisual('customer', null), {
      icon: 'person',
      color: '#6B7280'
    });
    assert.deepEqual(getAccountMarkerVisual('owner', 'female'), {
      icon: 'store',
      color: '#D97706',
      genderBadge: 'female'
    });
    assert.deepEqual(getAccountMarkerVisual('staff', 'male'), {
      icon: 'scissors',
      color: '#7C3AED',
      genderBadge: 'male'
    });

    const html = buildFreeMapHtml({
      mode: 'discovery',
      initialRegion: {
        latitude: 11.341,
        longitude: 77.7172,
        latitudeDelta: 0.1,
        longitudeDelta: 0.1
      },
      theme: {
        background: '#FAF7F2',
        surface: '#FFFFFF',
        ink: '#3C2415',
        onInk: '#FAF7F2',
        accent: '#C8A96E',
        borderStrong: '#C5B49E',
        textMuted: '#8C7D70',
        overlay: 'rgba(0,0,0,0.4)'
      }
    });
    assert.equal(html.includes("type: 'mapPress'"), true);
    assert.equal(html.includes('qc-gender-badge'), true);
  });

  await t.test(
    '4. Gender translations (EN/TA), analytics bounds & salon discovery independence preserved',
    () => {
      assert.equal(translate('gender.required', 'en'), 'Please select your gender.');
      assert.equal(translate('gender.optional', 'en'), 'Gender');
      assert.equal(translate('gender.prefer_not_to_say', 'en'), 'Unspecified');
      assert.equal(translate('gender.all', 'en'), 'All Genders');
      assert.notEqual(translate('gender.all', 'ta'), 'All Genders');
      assert.notEqual(tAccounts('accounts', 'ta'), 'Accounts');
      assert.notEqual(tAccounts('without_location', 'ta'), 'without location');

      const thisYear = resolveAnalyticsDateBounds('this_year');
      assert.ok(thisYear.startDate?.endsWith('-01-01'));
      const custom = resolveAnalyticsDateBounds('custom', {
        startDate: '2026-12-01',
        endDate: '2026-12-15'
      });
      assert.equal(custom.startDate, '2026-12-01');
      assert.equal(custom.endDate, '2026-12-15');

      const items = buildAdminMapAccounts({
        profiles: PROFILES,
        shops: SHOPS,
        shopStaff: [],
        barbers: [],
        customerLocations: []
      });
      assert.deepEqual(computeAdminAccountGenderCounts(items, 'customer'), {
        all: 2,
        male: 1,
        female: 0,
        unspecified: 1
      });

      const dashboardSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Dashboard/DashboardScreen.tsx'),
        'utf8'
      );
      assert.equal(dashboardSrc.includes('DemographicsDonut'), true);
      assert.equal(dashboardSrc.includes('onOpenAccountsByGender'), true);

      // Male and female customers both see all eligible salons when browsing 'all'
      assert.equal(filterSalonsByCategory(SHOPS, 'all').length, 2);
    }
  );
});
