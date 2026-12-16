import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildFreeMapHtml,
  type CustomerLocationPreference,
  parseValidCoordinatePair,
  type Profile,
  type Shop,
  toApproximateCoordinates
} from '../src';
import {
  buildAdminMapAccounts,
  computeAdminMapDiagnostics,
  computeAdminMapRoleStats,
  filterAdminMapAccounts,
  getRolePinVisual
} from '../../../apps/admin/mobile/src/utils/accountMapUtils';
import type {
  AdminBarberItem,
  AdminShopStaffItem
} from '../../../apps/admin/mobile/src/constants/admin';

const SHOP_BLR_1: Shop = {
  id: 'shop-1',
  owner_id: 'owner-1',
  name: 'Crown & Blade Barbershop',
  address: '42 Brigade Road, Indiranagar, Bengaluru',
  city: 'Bengaluru',
  district: 'Bengaluru Urban',
  phone: null,
  latitude: 11.231926,
  longitude: 77.838231,
  status: 'approved',
  is_queue_paused: false,
  opening_time: '09:00:00',
  closing_time: '21:00:00',
  created_at: '2026-12-01T09:00:00Z',
  updated_at: '2026-12-01T09:00:00Z'
};

const SHOP_BLR_2: Shop = {
  id: 'shop-2',
  owner_id: 'owner-1',
  name: 'Urban Fades Lounge',
  address: '18 Koramangala 5th Block, Bengaluru',
  city: 'Bengaluru',
  district: 'Bengaluru Urban',
  phone: null,
  latitude: 12.9352,
  longitude: 77.6245,
  status: 'approved',
  is_queue_paused: false,
  opening_time: '10:00:00',
  closing_time: '22:00:00',
  created_at: '2026-12-02T09:00:00Z',
  updated_at: '2026-12-02T09:00:00Z'
};

const SHOP_NO_GPS: Shop = {
  id: 'shop-3',
  owner_id: 'owner-2',
  name: 'Erode Classic Trim',
  address: 'Perundurai Road, Erode',
  city: 'Erode',
  district: 'Erode',
  phone: null,
  latitude: null,
  longitude: null,
  status: 'pending',
  is_queue_paused: false,
  opening_time: '09:00:00',
  closing_time: '21:00:00',
  created_at: '2026-12-02T09:00:00Z',
  updated_at: '2026-12-02T09:00:00Z'
};

const PROFILES: Profile[] = [
  {
    id: 'cust-1',
    role: 'customer',
    full_name: 'Navaneethan S S',
    phone: '+91 9000000001',
    avatar_url: null,
    customer_code: 'QC-123456',
    account_state: 'active',
    created_at: '2026-12-12T10:00:00Z',
    updated_at: '2026-12-12T10:00:00Z'
  },
  {
    id: 'cust-2',
    role: 'customer',
    full_name: 'Rahul Sharma',
    phone: '+91 9000000002',
    avatar_url: null,
    customer_code: 'QC-776003',
    account_state: 'active',
    created_at: '2026-12-12T11:00:00Z',
    updated_at: '2026-12-12T11:00:00Z'
  },
  {
    id: 'staff-1',
    role: 'staff',
    full_name: 'Sam Wilson',
    phone: null,
    avatar_url: null,
    referral_code: 'STF-SAM01',
    account_state: 'active',
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:00:00Z'
  },
  {
    id: 'staff-2',
    role: 'staff',
    full_name: 'Unassigned Barber',
    phone: null,
    avatar_url: null,
    referral_code: 'STF-UNA02',
    account_state: 'active',
    created_at: '2026-12-06T10:00:00Z',
    updated_at: '2026-12-06T10:00:00Z'
  },
  {
    id: 'owner-1',
    role: 'owner',
    full_name: 'Alex Miller',
    phone: null,
    avatar_url: null,
    account_state: 'active',
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z'
  },
  {
    id: 'owner-2',
    role: 'owner',
    full_name: 'Karthik Raja',
    phone: null,
    avatar_url: null,
    account_state: 'suspended',
    created_at: '2026-12-02T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z'
  },
  {
    id: 'admin-1',
    role: 'admin',
    full_name: 'Platform Administrator',
    phone: null,
    avatar_url: null,
    account_state: 'active',
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z'
  }
];

const SHOP_STAFF: AdminShopStaffItem[] = [
  {
    id: 'ss-1',
    shop_id: 'shop-1',
    user_id: 'staff-1',
    role: 'senior_barber',
    created_at: '2026-12-05T10:00:00Z'
  }
];

const BARBERS: AdminBarberItem[] = [];

const CUSTOMER_LOCATIONS: CustomerLocationPreference[] = [
  {
    user_id: 'cust-1',
    location_sharing_enabled: true,
    approximate_latitude: 11.34,
    approximate_longitude: 77.72,
    city: 'Erode',
    district: 'Erode',
    location_updated_at: '2026-12-13T08:00:00Z',
    created_at: '2026-12-13T08:00:00Z',
    updated_at: '2026-12-13T08:00:00Z'
  },
  {
    // Disabled sharing must never expose coordinates even if stale fields are present in memory
    user_id: 'cust-2',
    location_sharing_enabled: false,
    approximate_latitude: 12.97,
    approximate_longitude: 77.59,
    city: 'Bengaluru',
    district: 'Bengaluru Urban',
    location_updated_at: null,
    created_at: '2026-12-13T08:00:00Z',
    updated_at: '2026-12-13T08:00:00Z'
  }
];

test('Coordinate parsing validates bounds, coerces strings, allows valid zero coordinates, and coarsens customer GPS', () => {
  assert.deepEqual(parseValidCoordinatePair(0, 0), { latitude: 0, longitude: 0 });
  assert.deepEqual(parseValidCoordinatePair('12.9716', '77.5946'), {
    latitude: 12.9716,
    longitude: 77.5946
  });
  assert.equal(parseValidCoordinatePair(null, 77.5), null);
  assert.equal(parseValidCoordinatePair('', 77.5), null);
  assert.equal(parseValidCoordinatePair(95, 77.5), null);
  assert.equal(parseValidCoordinatePair(12, 185), null);

  // Coarsens precise coordinates to ~1.1 km neighborhood (2 decimal places)
  assert.deepEqual(toApproximateCoordinates(11.34189, 77.71719), {
    latitude: 11.34,
    longitude: 77.72
  });
});

test('Multi-branch owners render every registered shop while unconfigured owners and disabled customers stay off map', () => {
  const mapped = buildAdminMapAccounts({
    profiles: PROFILES,
    shops: [SHOP_BLR_1, SHOP_BLR_2, SHOP_NO_GPS],
    shopStaff: SHOP_STAFF,
    barbers: BARBERS,
    customerLocations: CUSTOMER_LOCATIONS
  });

  // Owner-1 has 2 shops with GPS -> 2 distinct branch items sharing owner-1 account id
  const owner1Items = mapped.filter(item => item.id === 'owner-1');
  assert.equal(owner1Items.length, 2);
  assert.equal(owner1Items[0]?.markerKey, 'owner-1::shop-1');
  assert.equal(owner1Items[1]?.markerKey, 'owner-1::shop-2');
  assert.equal(owner1Items[0]?.branchIndex, 1);
  assert.equal(owner1Items[0]?.branchCount, 2);
  assert.equal(owner1Items[1]?.shopName, 'Urban Fades Lounge');

  // Owner-2 has 1 shop without GPS -> 1 item with hasLocation=false and explicit label
  const owner2 = mapped.find(item => item.id === 'owner-2')!;
  assert.equal(owner2.hasLocation, false);
  assert.equal(owner2.locationLabel, 'Shop location not configured');

  // Customer-1 enabled sharing -> plotted; Customer-2 disabled -> private
  const cust1 = mapped.find(item => item.id === 'cust-1')!;
  const cust2 = mapped.find(item => item.id === 'cust-2')!;
  assert.equal(cust1.hasLocation, true);
  assert.equal(cust1.locationSource, 'customer_shared');
  assert.equal(cust1.latitude, 11.34);
  assert.equal(cust2.hasLocation, false);
  assert.equal(cust2.locationSource, 'none');

  // Staff-1 shares Crown & Blade coords with Owner-1 branch 1; Staff-2 unassigned
  const staff1 = mapped.find(item => item.id === 'staff-1')!;
  const staff2 = mapped.find(item => item.id === 'staff-2')!;
  assert.equal(staff1.hasLocation, true);
  assert.equal(staff1.latitude, SHOP_BLR_1.latitude);
  assert.equal(staff2.hasLocation, false);
  assert.equal(staff2.locationLabel, 'No assigned shop');

  // Unique account stats vs total owner branch markers
  const stats = computeAdminMapRoleStats(mapped);
  assert.deepEqual(stats.all, { mapped: 3, total: 7, unmapped: 4 });
  assert.deepEqual(stats.customer, { mapped: 1, total: 2, unmapped: 1 });
  assert.deepEqual(stats.owner, { mapped: 1, total: 2, unmapped: 1 });
  assert.deepEqual(stats.staff, { mapped: 1, total: 2, unmapped: 1 });
  assert.deepEqual(stats.admin, { mapped: 0, total: 1, unmapped: 1 });
  assert.equal(stats.totalOwnerBranchMarkers, 2);
  assert.equal(stats.ownersMissingShopCoords, 1);
  assert.equal(stats.customersWithoutSharedLocation, 1);
  assert.equal(stats.staffWithoutAssignedShops, 1);

  const diag = computeAdminMapDiagnostics({
    profiles: PROFILES,
    shops: [SHOP_BLR_1, SHOP_BLR_2, SHOP_NO_GPS],
    customerLocations: CUSTOMER_LOCATIONS,
    allItems: mapped,
    renderedMarkerCount: mapped.filter(i => i.hasLocation).length
  });
  assert.equal(diag.totalAccountsFetched, 7);
  assert.equal(diag.shopsWithCoordinates, 2);
  assert.equal(diag.ownersLinkedToShops, 1);
  assert.equal(diag.ownerBranchMarkers, 2);
  assert.equal(diag.customersWithSharedLocations, 1);
  assert.equal(diag.customersWithoutSharedLocation, 1);
  assert.equal(diag.ownersWithoutShop, 0);
  assert.equal(diag.ownersMissingShopCoords, 1);
  assert.equal(diag.staffWithoutAssignedShop, 1);
  assert.equal(diag.staffWithUnmappedShop, 0);
  assert.equal(diag.adminsWithoutShopLocation, 1);
  assert.equal(diag.renderedMarkerCount, 4);
});

test('Role filters, search, visuals, clustering HTML, and view-only invariants pass', () => {
  const mapped = buildAdminMapAccounts({
    profiles: PROFILES,
    shops: [SHOP_BLR_1, SHOP_BLR_2, SHOP_NO_GPS],
    shopStaff: SHOP_STAFF,
    barbers: BARBERS,
    customerLocations: CUSTOMER_LOCATIONS
  });

  const customerMatch = filterAdminMapAccounts(mapped, 'customer', 'QC-123456', false);
  assert.equal(customerMatch.length, 1);
  assert.equal(customerMatch[0]?.id, 'cust-1');

  const ownerBranches = filterAdminMapAccounts(mapped, 'owner', 'Urban Fades', false);
  assert.equal(ownerBranches.length, 1);
  assert.equal(ownerBranches[0]?.shopId, 'shop-2');

  const unmappedOnly = filterAdminMapAccounts(mapped, 'all', '', true);
  assert.equal(unmappedOnly.length, 4);

  assert.equal(getRolePinVisual('owner').color, '#D97706');
  assert.equal(getRolePinVisual('owner').icon, 'store');
  assert.equal(getRolePinVisual('customer').color, '#2563EB');
  assert.equal(getRolePinVisual('customer').icon, 'person');
  assert.equal(getRolePinVisual('staff').color, '#7C3AED');
  assert.equal(getRolePinVisual('staff').icon, 'scissors');
  assert.equal(getRolePinVisual('admin').color, '#DC2626');
  assert.equal(getRolePinVisual('admin').icon, 'shield');

  const html = buildFreeMapHtml({
    mode: 'discovery',
    initialRegion: { latitude: 11.23, longitude: 77.83, latitudeDelta: 0.1, longitudeDelta: 0.1 },
    initialDiscoveryState: {
      enableClustering: true,
      userLocation: null,
      padding: { top: 20, right: 16, bottom: 180, left: 16 },
      shops: [
        {
          id: 'owner-1::shop-1',
          latitude: 11.231926,
          longitude: 77.838231,
          isSelected: true,
          isDimmed: false,
          icon: 'store',
          color: '#D97706'
        }
      ]
    },
    theme: {
      background: '#FAF7F2',
      surface: '#FFFFFF',
      ink: '#3C2415',
      onInk: '#FFFFFF',
      accent: '#C9963B',
      borderStrong: '#E2D6C5',
      textMuted: '#786858',
      overlay: 'rgba(0,0,0,0.4)'
    }
  });

  assert.match(html, /clusterPinsForZoom/);
  assert.match(html, /clusterMemberIds/);
  assert.match(html, /PERSON_SVG/);
  assert.match(html, /STORE_SVG/);

  const accountsDir = path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Accounts');
  for (const file of ['AccountsDirectoryMap.tsx', 'AccountMapPreviewCard.tsx']) {
    const content = fs.readFileSync(path.join(accountsDir, file), 'utf8');
    for (const forbidden of [
      'Delete Account',
      'Suspend Account',
      'Approve Shop',
      'Pause Queue',
      'Resume Queue',
      'admin_set_user_role',
      'admin_delete_user_account',
      'draggable: true'
    ]) {
      assert.equal(
        content.includes(forbidden),
        false,
        `${file} map card/preview must stay view-only`
      );
    }
  }

  const dashboardSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Dashboard/DashboardScreen.tsx'),
    'utf8'
  );
  assert.equal(dashboardSource.includes('AdminHomeAccountsMap'), false);
  assert.equal(dashboardSource.includes('AccountsDirectoryMap'), false);
});
