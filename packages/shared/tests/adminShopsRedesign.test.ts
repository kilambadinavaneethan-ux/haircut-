import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildFreeMapHtml, type Shop } from '../src/index';
import {
  computeShopSummaryCounts,
  countActiveShopFilters,
  DEFAULT_SHOP_FILTERS,
  filterAndSortAdminShops,
  getShopMarkerVisual,
  getShopQueueStatusCategory,
  hasValidShopCoordinates,
  tShops
} from '../../../apps/admin/mobile/src/screens/Shops/shopFilters';

function makeShop(overrides: Partial<Shop> & { id: string; name: string }): Shop {
  return {
    owner_id: 'owner-1',
    address: '123 Main St',
    phone: '9876543210',
    latitude: 11.341,
    longitude: 77.7172,
    status: 'approved',
    is_queue_paused: false,
    opening_time: '09:00:00',
    closing_time: '21:00:00',
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    city: 'Erode',
    district: 'Erode',
    salon_type: 'men',
    emergency_closed: false,
    weekly_holidays: [],
    timezone: 'Asia/Kolkata',
    ...overrides
  } as Shop;
}

const SAMPLE_SHOPS: Shop[] = [
  makeShop({
    id: 'shop-1',
    name: 'Royal Men Salon',
    owner_id: 'o1',
    salon_type: 'men',
    status: 'approved',
    city: 'Erode',
    district: 'Erode',
    latitude: 11.341,
    longitude: 77.7172,
    created_at: '2026-12-05T10:00:00Z'
  }),
  makeShop({
    id: 'shop-2',
    name: 'Luxe Women Studio',
    owner_id: 'o2',
    salon_type: 'women',
    status: 'approved',
    city: 'Erode',
    district: 'Erode',
    latitude: 11.341,
    longitude: 77.7172, // Identical coordinate to test clustering/overlapping
    created_at: '2026-12-10T10:00:00Z'
  }),
  makeShop({
    id: 'shop-3',
    name: 'Crown Unisex Hub',
    owner_id: 'o3',
    salon_type: 'unisex',
    status: 'pending',
    is_queue_paused: true,
    city: 'Salem',
    district: 'Salem',
    latitude: null,
    longitude: null,
    created_at: '2026-12-12T10:00:00Z'
  }),
  makeShop({
    id: 'shop-4',
    name: 'Classic Cuts',
    owner_id: 'o4',
    salon_type: null,
    status: 'suspended',
    city: 'Coimbatore',
    district: 'Coimbatore',
    latitude: 0,
    longitude: 0, // Zero coordinates treated as missing GPS
    created_at: '2026-12-01T10:00:00Z'
  })
];

const OWNER_MAP = {
  o1: { full_name: 'Karthik Raja', phone: '9000011111' },
  o2: { full_name: 'Priya Devi', phone: '9000022222' },
  o3: { full_name: 'Arjun Kumar', phone: '9000033333' },
  o4: { full_name: 'Suresh Babu', phone: '9000044444' }
};

test('Admin Shops Map Redesign Suite', async t => {
  await t.test(
    '1. Platform Map remains removed from Admin Home and permanent filter rows removed from ShopsScreen',
    () => {
      const dashboardSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Dashboard/DashboardScreen.tsx'),
        'utf8'
      );
      assert.equal(dashboardSrc.includes('HomePlatformMapCard'), false);

      const shopsScreenSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Shops/ShopsScreen.tsx'),
        'utf8'
      );
      assert.equal(shopsScreenSrc.includes('FilterChips'), false);
      assert.equal(shopsScreenSrc.includes('ShopFilterSheet'), true);
      assert.equal(shopsScreenSrc.includes('ShopManageSheet'), true);
      assert.equal(shopsScreenSrc.includes('ShopActionConfirmModal'), true);
    }
  );

  await t.test(
    '2. Search matches salon name, ID, owner name, phone, address, city, district',
    () => {
      const byOwner = filterAndSortAdminShops({
        shops: SAMPLE_SHOPS,
        search: 'Priya',
        filters: DEFAULT_SHOP_FILTERS,
        ownerMap: OWNER_MAP
      });
      assert.deepEqual(
        byOwner.map(s => s.id),
        ['shop-2']
      );

      const byOwnerPhone = filterAndSortAdminShops({
        shops: SAMPLE_SHOPS,
        search: '9000033333',
        filters: DEFAULT_SHOP_FILTERS,
        ownerMap: OWNER_MAP
      });
      assert.deepEqual(
        byOwnerPhone.map(s => s.id),
        ['shop-3']
      );

      const byDistrict = filterAndSortAdminShops({
        shops: SAMPLE_SHOPS,
        search: 'Coimbatore',
        filters: DEFAULT_SHOP_FILTERS,
        ownerMap: OWNER_MAP
      });
      assert.deepEqual(
        byDistrict.map(s => s.id),
        ['shop-4']
      );

      const byId = filterAndSortAdminShops({
        shops: SAMPLE_SHOPS,
        search: 'shop-1',
        filters: DEFAULT_SHOP_FILTERS,
        ownerMap: OWNER_MAP
      });
      assert.deepEqual(
        byId.map(s => s.id),
        ['shop-1']
      );
    }
  );

  await t.test(
    '3. Combined filters (Approval + Salon Type + City + Location Status) work together',
    () => {
      const combined = filterAndSortAdminShops({
        shops: SAMPLE_SHOPS,
        search: '',
        filters: {
          ...DEFAULT_SHOP_FILTERS,
          approval: 'approved',
          salonType: 'women',
          city: 'Erode'
        },
        ownerMap: OWNER_MAP
      });
      assert.deepEqual(
        combined.map(s => s.id),
        ['shop-2']
      );

      const missingGpsOnly = filterAndSortAdminShops({
        shops: SAMPLE_SHOPS,
        search: '',
        filters: {
          ...DEFAULT_SHOP_FILTERS,
          locationStatus: 'missing'
        }
      });
      assert.deepEqual(
        missingGpsOnly.map(s => s.id),
        ['shop-3', 'shop-4']
      );
    }
  );

  await t.test('4. Queue status separates scheduled opening hours from queue pause status', () => {
    // 10:00 AM IST on 2026-12-16
    const openHour = new Date('2026-12-16T04:30:00Z').getTime();
    // 11:30 PM IST on 2026-12-16
    const closedHour = new Date('2026-12-16T18:00:00Z').getTime();

    assert.equal(getShopQueueStatusCategory(SAMPLE_SHOPS[0], openHour), 'accepting');
    assert.equal(getShopQueueStatusCategory(SAMPLE_SHOPS[0], closedHour), 'closed');
    assert.equal(getShopQueueStatusCategory(SAMPLE_SHOPS[2], openHour), 'paused');
    assert.equal(getShopQueueStatusCategory(SAMPLE_SHOPS[2], closedHour), 'paused');
  });

  await t.test('5. Summary counts & Missing GPS never fake coordinates', () => {
    const summary = computeShopSummaryCounts(SAMPLE_SHOPS);
    assert.deepEqual(summary, { total: 4, mapped: 2, missingGps: 2 });
    assert.equal(hasValidShopCoordinates(SAMPLE_SHOPS[2]), false);
    assert.equal(hasValidShopCoordinates(SAMPLE_SHOPS[3]), false);
    assert.equal(
      countActiveShopFilters({
        ...DEFAULT_SHOP_FILTERS,
        approval: 'approved',
        salonType: 'women',
        city: 'Erode'
      }),
      3
    );
  });

  await t.test(
    '6. Marker visuals match salon type & approval status, and freeMapHtml renders clustering + status dot',
    () => {
      assert.deepEqual(getShopMarkerVisual(SAMPLE_SHOPS[0]), {
        icon: 'scissors',
        color: '#2563EB',
        statusColor: '#2E7D32'
      });
      assert.deepEqual(getShopMarkerVisual(SAMPLE_SHOPS[1]), {
        icon: 'sparkles',
        color: '#7C3AED',
        statusColor: '#2E7D32'
      });
      assert.deepEqual(getShopMarkerVisual(SAMPLE_SHOPS[2]), {
        icon: 'store',
        color: '#C6923A',
        statusColor: '#D97706'
      });
      assert.deepEqual(getShopMarkerVisual(SAMPLE_SHOPS[3]), {
        icon: 'store',
        color: '#6B7280',
        statusColor: '#B91C1C'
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
      assert.equal(html.includes('qc-status-dot'), true);
      assert.equal(html.includes('clusterPinsForZoom'), true);
    }
  );

  await t.test('7. Tamil and English translations resolve cleanly', () => {
    assert.equal(tShops('filter_salons', 'en'), 'Filter Salons');
    assert.ok(tShops('filter_salons', 'ta').length > 0);
    assert.notEqual(tShops('filter_salons', 'ta'), 'Filter Salons');
    assert.ok(tShops('search_placeholder', 'ta').length > 0);
  });
});
