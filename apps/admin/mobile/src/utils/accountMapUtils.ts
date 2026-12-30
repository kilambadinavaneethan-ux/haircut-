import {
  classifyCustomerGender,
  type CustomerLocationPreference,
  type FreeMapPinIcon,
  MAP_ROLE_PIN_COLORS,
  parseValidCoordinatePair,
  type Profile,
  type Shop,
  type ShopStatus,
  type UserRole
} from '@quickcut/shared';
import type { AdminBarberItem, AdminShopStaffItem } from '../constants/admin';

export type AdminMapAccountState = 'active' | 'deactivated' | 'suspended' | 'deletion_requested';

export type AdminMapLocationSource =
  'shop_registered' | 'shop_assigned' | 'customer_shared' | 'none';

export interface AdminMapAccountItem {
  markerKey: string;
  id: string;
  fullName: string;
  role: UserRole;
  roleLabel: string;
  accountCode: string;
  accountState: AdminMapAccountState;
  gender?: Profile['gender'];
  phone?: string | null;
  avatarUrl: string | null;
  createdAt: string;
  shopId: string | null;
  shopName: string | null;
  shopAddress: string | null;
  shopStatus: ShopStatus | null;
  branchIndex: number | null;
  branchCount: number;
  city: string | null;
  district: string | null;
  locationLabel: string;
  locationSource: AdminMapLocationSource;
  locationSharingEnabled: boolean;
  locationUpdatedAt: string | null;
  latitude: number | null;
  longitude: number | null;
  hasLocation: boolean;
}

export interface RoleFilterStat {
  mapped: number;
  total: number;
  unmapped: number;
}

export interface AdminMapRoleFilterStats {
  all: RoleFilterStat;
  customer: RoleFilterStat;
  owner: RoleFilterStat;
  staff: RoleFilterStat;
  admin: RoleFilterStat;
  accountsWithLocation: number;
  accountsWithoutLocation: number;
  ownersMissingShopCoords: number;
  customersWithoutSharedLocation: number;
  staffWithoutAssignedShops: number;
  totalOwnerBranchMarkers: number;
}

export interface AdminMapDiagnostics {
  totalAccountsFetched: number;
  totalCustomerAccounts: number;
  totalOwnerAccounts: number;
  shopsWithCoordinates: number;
  ownersLinkedToShops: number;
  ownerBranchMarkers: number;
  customersWithSharedLocations: number;
  customersWithoutSharedLocation: number;
  ownersWithoutShop: number;
  ownersMissingShopCoords: number;
  staffWithoutAssignedShop: number;
  staffWithUnmappedShop: number;
  adminsWithoutShopLocation: number;
  missingCoordinateCount: number;
  invalidCoordinateCount: number;
  renderedMarkerCount: number;
}

export interface RolePinVisual {
  icon: FreeMapPinIcon;
  color: string;
  label: string;
  tone: 'info' | 'warning' | 'accent' | 'danger';
}

const ROLE_PIN_VISUALS: Record<UserRole, RolePinVisual> = {
  customer: {
    icon: 'person',
    color: MAP_ROLE_PIN_COLORS.customer,
    label: 'Customer',
    tone: 'info'
  },
  staff: {
    icon: 'scissors',
    color: MAP_ROLE_PIN_COLORS.staff,
    label: 'Staff',
    tone: 'warning'
  },
  owner: {
    icon: 'store',
    color: MAP_ROLE_PIN_COLORS.owner,
    label: 'Shop Owner',
    tone: 'accent'
  },
  admin: {
    icon: 'shield',
    color: MAP_ROLE_PIN_COLORS.admin,
    label: 'Administrator',
    tone: 'danger'
  }
};

export function getRolePinVisual(role: UserRole): RolePinVisual {
  return ROLE_PIN_VISUALS[role] ?? ROLE_PIN_VISUALS.customer;
}

export interface AccountMarkerVisual {
  icon: FreeMapPinIcon;
  color: string;
  genderBadge?: 'male' | 'female';
}

export function getAccountMarkerVisual(
  role: UserRole,
  gender?: Profile['gender'] | null
): AccountMarkerVisual {
  const bucket = classifyCustomerGender(gender);
  if (role === 'customer') {
    if (bucket === 'male') return { icon: 'male', color: '#2563EB' };
    if (bucket === 'female') return { icon: 'female', color: '#DB2777' };
    return { icon: 'person', color: '#6B7280' };
  }
  const base = getRolePinVisual(role);
  if ((role === 'owner' || role === 'staff') && (bucket === 'male' || bucket === 'female')) {
    return { icon: base.icon, color: base.color, genderBadge: bucket };
  }
  return { icon: base.icon, color: base.color };
}

export interface AccountGenderCounts {
  all: number;
  male: number;
  female: number;
  unspecified: number;
}

export function computeAdminAccountGenderCounts(
  items: readonly AdminMapAccountItem[],
  roleFilter: 'all' | UserRole = 'all'
): AccountGenderCounts {
  const sets = {
    all: new Set<string>(),
    male: new Set<string>(),
    female: new Set<string>(),
    unspecified: new Set<string>()
  };
  for (const item of items) {
    if (roleFilter !== 'all' && item.role !== roleFilter) continue;
    sets.all.add(item.id);
    const bucket = classifyCustomerGender(item.gender);
    sets[bucket].add(item.id);
  }
  return {
    all: sets.all.size,
    male: sets.male.size,
    female: sets.female.size,
    unspecified: sets.unspecified.size
  };
}

export function isValidCoordinatePair(rawLat: unknown, rawLng: unknown): boolean {
  return parseValidCoordinatePair(rawLat, rawLng) !== null;
}

function hasAnyRawCoordinateValue(rawLat: unknown, rawLng: unknown): boolean {
  return (
    (rawLat !== null && rawLat !== undefined && String(rawLat).trim() !== '') ||
    (rawLng !== null && rawLng !== undefined && String(rawLng).trim() !== '')
  );
}

function buildShopAreaLabel(shop?: Shop | null): string {
  if (!shop) return 'Shop location not configured';
  const city = (shop.city || '').trim();
  const district = (shop.district || '').trim();
  if (city && district && city.toLowerCase() !== district.toLowerCase()) {
    return `${city}, ${district}`;
  }
  if (city) return city;
  if (district) return district;
  const parts = (shop.address || '')
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts.slice(-2).join(', ');
  }
  return shop.address?.trim() || 'Registered shop area';
}

function buildCustomerAreaLabel(pref?: CustomerLocationPreference | null): string {
  if (!pref || !pref.location_sharing_enabled) return 'Not shared (Private)';
  const city = (pref.city || '').trim();
  const district = (pref.district || '').trim();
  if (city && district && city.toLowerCase() !== district.toLowerCase()) {
    return `${city}, ${district}`;
  }
  if (city) return city;
  if (district) return district;
  return 'Exact location shared';
}

function formatAccountCode(
  profile: Pick<Profile, 'id' | 'role' | 'customer_code' | 'referral_code'>,
  linkedBarber?: AdminBarberItem
): string {
  if (profile.role === 'customer') {
    return profile.customer_code?.trim() || `QC-${profile.id.slice(0, 6).toUpperCase()}`;
  }
  if (profile.role === 'staff') {
    const code = linkedBarber?.referral_code || profile.referral_code;
    if (code?.trim()) return code.trim().toUpperCase();
    return `STF-${profile.id.slice(0, 6).toUpperCase()}`;
  }
  if (profile.role === 'owner') {
    return `OWN-${profile.id.slice(0, 6).toUpperCase()}`;
  }
  return `ADM-${profile.id.slice(0, 6).toUpperCase()}`;
}

export interface BuildAdminMapAccountsInput {
  profiles: Profile[];
  shops: Shop[];
  shopStaff: AdminShopStaffItem[];
  barbers: AdminBarberItem[];
  customerLocations?: CustomerLocationPreference[];
}

/**
 * Enriches read-only profile rows with authorized shop coordinates and opt-in
 * customer approximate neighborhood areas. Emits one pin item per branch for
 * multi-shop owners and never fabricates GPS coordinates.
 */
export function buildAdminMapAccounts({
  profiles,
  shops,
  shopStaff,
  barbers,
  customerLocations = []
}: BuildAdminMapAccountsInput): AdminMapAccountItem[] {
  const shopById = new Map<string, Shop>();
  const shopsByOwnerId = new Map<string, Shop[]>();

  for (const shop of shops) {
    shopById.set(shop.id, shop);
    const list = shopsByOwnerId.get(shop.owner_id);
    if (list) list.push(shop);
    else shopsByOwnerId.set(shop.owner_id, [shop]);
  }

  const staffShopByUserId = new Map<string, Shop>();
  for (const member of shopStaff) {
    if (!staffShopByUserId.has(member.user_id)) {
      const resolved = shopById.get(member.shop_id);
      if (resolved) staffShopByUserId.set(member.user_id, resolved);
    }
  }

  const barberByUserId = new Map<string, AdminBarberItem>();
  for (const barber of barbers) {
    if (barber.user_id && !barberByUserId.has(barber.user_id)) {
      barberByUserId.set(barber.user_id, barber);
    }
  }

  const customerLocByUserId = new Map<string, CustomerLocationPreference>();
  for (const pref of customerLocations) {
    if (pref.location_sharing_enabled) {
      customerLocByUserId.set(pref.user_id, pref);
    }
  }

  const results: AdminMapAccountItem[] = [];

  for (const profile of profiles) {
    const linkedBarber = barberByUserId.get(profile.id);
    const baseCode = formatAccountCode(profile, linkedBarber);
    const baseName = (profile.full_name || 'Unnamed Account').trim();
    const accountState = (profile.account_state ?? 'active') as AdminMapAccountState;

    if (profile.role === 'owner') {
      const ownerShops = shopsByOwnerId.get(profile.id) ?? [];
      const mappedOwnerShops = ownerShops.filter(
        s => parseValidCoordinatePair(s.latitude, s.longitude) !== null
      );

      if (mappedOwnerShops.length > 0) {
        const totalBranches = mappedOwnerShops.length;
        mappedOwnerShops.forEach((shop, index) => {
          const coords = parseValidCoordinatePair(shop.latitude, shop.longitude)!;
          results.push({
            markerKey: `${profile.id}::${shop.id}`,
            id: profile.id,
            fullName: baseName,
            role: 'owner',
            roleLabel: getRolePinVisual('owner').label,
            accountCode: baseCode,
            accountState,
            gender: profile.gender ?? null,
            phone: profile.phone ?? null,
            avatarUrl: profile.avatar_url ?? null,
            createdAt: profile.created_at,
            shopId: shop.id,
            shopName: shop.name,
            shopAddress: shop.address,
            shopStatus: shop.status,
            branchIndex: totalBranches > 1 ? index + 1 : null,
            branchCount: totalBranches,
            city: shop.city ?? null,
            district: shop.district ?? null,
            locationLabel: buildShopAreaLabel(shop),
            locationSource: 'shop_registered',
            locationSharingEnabled: true,
            locationUpdatedAt: shop.updated_at ?? shop.created_at,
            latitude: coords.latitude,
            longitude: coords.longitude,
            hasLocation: true
          });
        });
        continue;
      }

      const fallbackShop = ownerShops[0] ?? null;
      results.push({
        markerKey: profile.id,
        id: profile.id,
        fullName: baseName,
        role: 'owner',
        roleLabel: getRolePinVisual('owner').label,
        accountCode: baseCode,
        accountState,
        gender: profile.gender ?? null,
        phone: profile.phone ?? null,
        avatarUrl: profile.avatar_url ?? null,
        createdAt: profile.created_at,
        shopId: fallbackShop?.id ?? null,
        shopName: fallbackShop?.name ?? null,
        shopAddress: fallbackShop?.address ?? null,
        shopStatus: fallbackShop?.status ?? null,
        branchIndex: null,
        branchCount: ownerShops.length,
        city: fallbackShop?.city ?? null,
        district: fallbackShop?.district ?? null,
        locationLabel: 'Shop location not configured',
        locationSource: 'none',
        locationSharingEnabled: false,
        locationUpdatedAt: fallbackShop?.updated_at ?? null,
        latitude: null,
        longitude: null,
        hasLocation: false
      });
      continue;
    }

    if (profile.role === 'customer') {
      const sharedPref = customerLocByUserId.get(profile.id) ?? null;
      const coords = sharedPref
        ? parseValidCoordinatePair(
            sharedPref.approximate_latitude,
            sharedPref.approximate_longitude
          )
        : null;

      results.push({
        markerKey: profile.id,
        id: profile.id,
        fullName: baseName,
        role: 'customer',
        roleLabel: getRolePinVisual('customer').label,
        accountCode: baseCode,
        accountState,
        gender: profile.gender ?? null,
        phone: profile.phone ?? null,
        avatarUrl: profile.avatar_url ?? null,
        createdAt: profile.created_at,
        shopId: null,
        shopName: null,
        shopAddress: null,
        shopStatus: null,
        branchIndex: null,
        branchCount: 0,
        city: sharedPref?.city ?? null,
        district: sharedPref?.district ?? null,
        locationLabel: coords
          ? buildCustomerAreaLabel(sharedPref)
          : 'Not shared (Privacy preserved)',
        locationSource: coords ? 'customer_shared' : 'none',
        locationSharingEnabled: Boolean(coords),
        locationUpdatedAt: coords ? (sharedPref?.location_updated_at ?? null) : null,
        latitude: coords ? coords.latitude : null,
        longitude: coords ? coords.longitude : null,
        hasLocation: Boolean(coords)
      });
      continue;
    }

    const barberShop = linkedBarber ? (shopById.get(linkedBarber.shop_id) ?? null) : null;
    const assignedShop =
      staffShopByUserId.get(profile.id) ??
      barberShop ??
      (profile.role === 'admin' ? (shopsByOwnerId.get(profile.id)?.[0] ?? null) : null);
    const assignedCoords = assignedShop
      ? parseValidCoordinatePair(assignedShop.latitude, assignedShop.longitude)
      : null;

    const locationSource: AdminMapLocationSource = assignedCoords
      ? profile.role === 'staff'
        ? 'shop_assigned'
        : 'shop_registered'
      : 'none';

    results.push({
      markerKey: profile.id,
      id: profile.id,
      fullName: baseName,
      role: profile.role,
      roleLabel: getRolePinVisual(profile.role).label,
      accountCode: baseCode,
      accountState,
      gender: profile.gender ?? null,
      phone: profile.phone ?? null,
      avatarUrl: profile.avatar_url ?? null,
      createdAt: profile.created_at,
      shopId: assignedShop?.id ?? null,
      shopName: assignedShop?.name ?? null,
      shopAddress: assignedShop?.address ?? null,
      shopStatus: assignedShop?.status ?? null,
      branchIndex: null,
      branchCount: assignedShop ? 1 : 0,
      city: assignedShop?.city ?? null,
      district: assignedShop?.district ?? null,
      locationLabel: assignedCoords
        ? buildShopAreaLabel(assignedShop)
        : profile.role === 'staff' && !assignedShop
          ? 'No assigned shop'
          : profile.role === 'staff'
            ? 'Shop location not configured'
            : 'No authorized shop location',
      locationSource,
      locationSharingEnabled: Boolean(assignedCoords),
      locationUpdatedAt: assignedShop?.updated_at ?? null,
      latitude: assignedCoords ? assignedCoords.latitude : null,
      longitude: assignedCoords ? assignedCoords.longitude : null,
      hasLocation: Boolean(assignedCoords)
    });
  }

  return results;
}

export function computeAdminMapRoleStats(
  items: readonly AdminMapAccountItem[]
): AdminMapRoleFilterStats {
  const uniqueByRole: Record<UserRole, { total: Set<string>; mapped: Set<string> }> = {
    customer: { total: new Set(), mapped: new Set() },
    owner: { total: new Set(), mapped: new Set() },
    staff: { total: new Set(), mapped: new Set() },
    admin: { total: new Set(), mapped: new Set() }
  };

  let staffWithoutAssignedShops = 0;
  let totalOwnerBranchMarkers = 0;

  for (const item of items) {
    const bucket = uniqueByRole[item.role];
    bucket.total.add(item.id);
    if (item.hasLocation) {
      bucket.mapped.add(item.id);
      if (item.role === 'owner') {
        totalOwnerBranchMarkers += 1;
      }
    } else if (item.role === 'staff' && !item.shopId) {
      staffWithoutAssignedShops += 1;
    }
  }

  const statFor = (r: UserRole): RoleFilterStat => ({
    mapped: uniqueByRole[r].mapped.size,
    total: uniqueByRole[r].total.size,
    unmapped: uniqueByRole[r].total.size - uniqueByRole[r].mapped.size
  });

  const customer = statFor('customer');
  const owner = statFor('owner');
  const staff = statFor('staff');
  const admin = statFor('admin');

  const accountsWithLocation = customer.mapped + owner.mapped + staff.mapped + admin.mapped;
  const totalUnique = customer.total + owner.total + staff.total + admin.total;
  const accountsWithoutLocation = totalUnique - accountsWithLocation;

  return {
    all: {
      mapped: accountsWithLocation,
      total: totalUnique,
      unmapped: accountsWithoutLocation
    },
    customer,
    owner,
    staff,
    admin,
    accountsWithLocation,
    accountsWithoutLocation,
    ownersMissingShopCoords: owner.unmapped,
    customersWithoutSharedLocation: customer.unmapped,
    staffWithoutAssignedShops,
    totalOwnerBranchMarkers
  };
}

export function computeAdminAccountRoleCounts(accounts: readonly AdminMapAccountItem[]) {
  const stats = computeAdminMapRoleStats(accounts);
  return {
    all: stats.all.total,
    customer: stats.customer.total,
    staff: stats.staff.total,
    owner: stats.owner.total,
    admin: stats.admin.total
  };
}

export function filterAdminMapAccounts(
  accounts: readonly AdminMapAccountItem[],
  roleFilter: 'all' | UserRole,
  searchQuery: string,
  onlyMissingLocation = false
): AdminMapAccountItem[] {
  const q = searchQuery.trim().toLowerCase();
  return accounts.filter(item => {
    if (roleFilter !== 'all' && item.role !== roleFilter) return false;
    if (onlyMissingLocation && item.hasLocation) return false;
    if (!q) return true;
    return (
      item.fullName.toLowerCase().includes(q) ||
      item.accountCode.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      item.roleLabel.toLowerCase().includes(q) ||
      item.role.toLowerCase().includes(q) ||
      (item.phone || '').toLowerCase().includes(q) ||
      (item.shopName || '').toLowerCase().includes(q) ||
      (item.shopAddress || '').toLowerCase().includes(q) ||
      (item.city || '').toLowerCase().includes(q) ||
      (item.district || '').toLowerCase().includes(q) ||
      item.locationLabel.toLowerCase().includes(q)
    );
  });
}

export interface AdminMapAdvancedFilterOptions {
  roleFilter: 'all' | UserRole;
  genderFilter?: 'all' | 'male' | 'female' | 'unspecified';
  statusFilter?: 'all' | 'active' | 'suspended' | 'deactivated';
  locationFilter?: 'all' | 'available' | 'unavailable';
  dateFilter?: 'all' | 'today' | '7d' | '30d' | 'custom';
  customDateFrom?: string;
  customDateTo?: string;
  sortOrder?: 'newest' | 'oldest' | 'name_az' | 'name_za';
  searchQuery: string;
}

export function filterAndSortAdminMapAccounts(
  accounts: readonly AdminMapAccountItem[],
  opts: AdminMapAdvancedFilterOptions
): AdminMapAccountItem[] {
  const locationOnlyMissing = opts.locationFilter === 'unavailable';
  const base = filterAdminMapAccounts(
    accounts,
    opts.roleFilter,
    opts.searchQuery,
    locationOnlyMissing
  );

  const now = Date.now();
  const filtered = base.filter(item => {
    if (opts.locationFilter === 'available' && !item.hasLocation) return false;

    if (opts.genderFilter && opts.genderFilter !== 'all') {
      const bucket = classifyCustomerGender(item.gender);
      if (bucket !== opts.genderFilter) return false;
    }

    if (opts.statusFilter && opts.statusFilter !== 'all') {
      if (item.accountState !== opts.statusFilter) return false;
    }

    if (opts.dateFilter && opts.dateFilter !== 'all') {
      const createdMs = new Date(item.createdAt).getTime();
      if (Number.isNaN(createdMs)) return false;
      if (opts.dateFilter === 'custom') {
        if (opts.customDateFrom?.trim()) {
          const fromMs = new Date(`${opts.customDateFrom.trim()}T00:00:00`).getTime();
          if (!Number.isNaN(fromMs) && createdMs < fromMs) return false;
        }
        if (opts.customDateTo?.trim()) {
          const toMs = new Date(`${opts.customDateTo.trim()}T23:59:59`).getTime();
          if (!Number.isNaN(toMs) && createdMs > toMs) return false;
        }
      } else {
        const days = opts.dateFilter === 'today' ? 1 : opts.dateFilter === '7d' ? 7 : 30;
        if (now - createdMs > days * 86_400_000) return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  const sortOrder = opts.sortOrder ?? 'newest';
  sorted.sort((a, b) => {
    if (sortOrder === 'oldest') {
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    }
    if (sortOrder === 'name_az') {
      return a.fullName.localeCompare(b.fullName);
    }
    if (sortOrder === 'name_za') {
      return b.fullName.localeCompare(a.fullName);
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return sorted;
}

export function formatRelativeTimeShort(iso?: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 1) return 'Updated just now';
  if (diffMin < 60) return `Updated ${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr} hr ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `Updated ${diffDays}d ago`;
  return `Updated ${new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
}

export function computeAdminMapDiagnostics(params: {
  profiles: Profile[];
  shops: Shop[];
  customerLocations: CustomerLocationPreference[];
  allItems: readonly AdminMapAccountItem[];
  renderedMarkerCount: number;
}): AdminMapDiagnostics {
  let shopsWithCoordinates = 0;
  let invalidCoordinateCount = 0;

  for (const shop of params.shops) {
    if (parseValidCoordinatePair(shop.latitude, shop.longitude) !== null) {
      shopsWithCoordinates += 1;
    } else if (hasAnyRawCoordinateValue(shop.latitude, shop.longitude)) {
      invalidCoordinateCount += 1;
    }
  }

  let customersWithSharedLocations = 0;
  for (const loc of params.customerLocations) {
    if (loc.location_sharing_enabled) {
      if (parseValidCoordinatePair(loc.approximate_latitude, loc.approximate_longitude) !== null) {
        customersWithSharedLocations += 1;
      } else if (hasAnyRawCoordinateValue(loc.approximate_latitude, loc.approximate_longitude)) {
        invalidCoordinateCount += 1;
      }
    }
  }

  const stats = computeAdminMapRoleStats(params.allItems);

  let ownersWithoutShop = 0;
  let staffWithUnmappedShop = 0;
  for (const item of params.allItems) {
    if (item.hasLocation) continue;
    if (item.role === 'owner' && item.branchCount === 0) {
      ownersWithoutShop += 1;
    } else if (item.role === 'staff' && item.shopId) {
      staffWithUnmappedShop += 1;
    }
  }

  return {
    totalAccountsFetched: params.profiles.length,
    totalCustomerAccounts: stats.customer.total,
    totalOwnerAccounts: stats.owner.total,
    shopsWithCoordinates,
    ownersLinkedToShops: stats.owner.mapped,
    ownerBranchMarkers: stats.totalOwnerBranchMarkers,
    customersWithSharedLocations,
    customersWithoutSharedLocation: stats.customersWithoutSharedLocation,
    ownersWithoutShop,
    ownersMissingShopCoords: Math.max(0, stats.ownersMissingShopCoords - ownersWithoutShop),
    staffWithoutAssignedShop: stats.staffWithoutAssignedShops,
    staffWithUnmappedShop,
    adminsWithoutShopLocation: stats.admin.unmapped,
    missingCoordinateCount: stats.accountsWithoutLocation,
    invalidCoordinateCount,
    renderedMarkerCount: params.renderedMarkerCount
  };
}

export function formatAccountRegistrationDate(iso?: string | null): string {
  if (!iso) return 'Unknown';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}
