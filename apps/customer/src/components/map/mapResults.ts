import {
  COLORS,
  SALON_TYPE_COLORS,
  evaluateShopBookingAvailability,
  filterSalonsByCategory,
  haversineDistanceMeters,
  type SalonFilterCategory
} from '@quickcut/shared';
import {
  estimateDiscoveryTravelMinutes,
  type DiscoveryFiltersState,
  type DiscoverySortKey
} from '../../utils/discoveryFilters';
import type { Coordinates, ShopWithQueueInfo } from '../../utils/geo';
import { homeRating } from '../../utils/homeShelves';

export type Viewport = Coordinates & {
  north: number;
  south: number;
  west: number;
  east: number;
  zoom: number;
};

export type MapFiltersState = Omit<
  DiscoveryFiltersState,
  'distanceKm' | 'sortBy' | 'maxWaitMinutes'
> & {
  radius: number | null;
  category: SalonFilterCategory;
  sortBy: DiscoverySortKey | 'rating';
  maxWaitMinutes: number | null;
  minRating: number | null;
  service: string;
  closedOnly: boolean;
};

export function initialFilters(
  { distanceKm, sortBy, ...filters }: DiscoveryFiltersState,
  category: SalonFilterCategory
): MapFiltersState {
  return {
    ...filters,
    category,
    radius: distanceKm ?? 5,
    sortBy: sortBy === 'recommended' ? 'nearest' : sortBy,
    minRating: null,
    service: '',
    closedOnly: false
  };
}

export function inViewport(lat: number, lon: number, bounds: Viewport) {
  const { north, south, west, east } = bounds;
  if (lat < south || lat > north) return false;
  // The map may report unwrapped longitudes after dragging across the date line.
  const width = east < west ? east - west + 360 : east - west;
  return (((lon - west) % 360) + 360) % 360 <= width + 1e-9;
}

// Queue refreshes replace shop snapshots. Reuse the expensive local time evaluation
// during swipes and filter edits only while the snapshot and minute are unchanged.
const hours = new WeakMap<
  ShopWithQueueInfo,
  {
    minute: number;
    status: ReturnType<typeof evaluateShopBookingAvailability>;
  }
>();

function availability(shop: ShopWithQueueInfo, now: number) {
  const minute = Math.floor(now / 60000);
  const cached = hours.get(shop);
  if (cached?.minute === minute) return cached.status;
  const status = evaluateShopBookingAvailability(shop, {
    now,
    queueLength: shop.stale || shop.supports_live_queue === false ? null : shop.queueLength
  });
  hours.set(shop, { minute, status });
  return status;
}

export function verifiedWait(shop: ShopWithQueueInfo): number | null {
  const { estimatedWaitMinutes: wait, queueLength } = shop;
  if (
    shop.stale ||
    shop.supports_live_queue === false ||
    queueLength == null ||
    !Number.isSafeInteger(queueLength) ||
    queueLength < 0 ||
    !Number.isFinite(wait) ||
    wait < 0
  )
    return null;
  if (wait === 0 && (queueLength > 0 || !shop.hasAvailableBarber)) return null;
  return wait;
}

export function markerStatus(shop: ShopWithQueueInfo) {
  const { isOpen, reason } = availability(shop, Date.now());
  if (!isOpen) {
    const label =
      reason === 'paused' ? 'Paused' : reason === 'queue_full' ? 'Queue full' : 'Closed';
    return { label, color: SALON_TYPE_COLORS.closed, open: false };
  }
  const wait = verifiedWait(shop);
  return {
    label: wait == null ? 'Open' : wait === 0 ? 'No wait' : wait + ' min',
    color:
      wait != null && wait >= 20
        ? COLORS.light.status.warning.default
        : COLORS.light.status.success.default,
    open: true
  };
}

export function mapResults(
  shops: ShopWithQueueInfo[],
  center: Coordinates | null,
  bounds: Viewport | null,
  filters: MapFiltersState,
  query: string,
  favourites: string[]
) {
  const distances: Record<string, number> = {};
  const ranks: Record<string, number> = {};
  const origin = center ?? bounds;
  const search = query.trim().toLowerCase();
  const saved = new Set(favourites);
  const now = Date.now();
  const { sortBy, radius, maxPrice, minRating, maxWaitMinutes } = filters;
  const needsHours =
    filters.openNow ||
    filters.closedOnly ||
    filters.availableNow ||
    maxWaitMinutes != null ||
    sortBy === 'fastest' ||
    sortBy === 'wait' ||
    sortBy === 'recommended';
  const results = filterSalonsByCategory(shops, filters.category).filter(shop => {
    const { latitude: lat, longitude: lon, id } = shop;
    if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      if (bounds && !inViewport(lat, lon, bounds)) return false;
      if (origin) {
        const km = haversineDistanceMeters(origin.latitude, origin.longitude, lat, lon) / 1000;
        if (Number.isFinite(km)) distances[id] = km;
      }
    } else if (bounds) return false;
    const distance = distances[id] ?? Infinity;
    if (!bounds && radius != null && distance > radius) return false;
    if (filters.favouritesOnly && !saved.has(id)) return false;
    if (filters.appointmentsOnly && !shop.supports_appointments) return false;
    if (filters.walkinsOnly && !shop.supports_walkins) return false;
    if (filters.service && !shop.serviceNames?.includes(filters.service)) return false;
    if (
      search &&
      ![
        shop.name,
        shop.address,
        shop.city,
        shop.district,
        shop.salon_type,
        ...(shop.serviceNames ?? []),
        ...(shop.barberNames ?? [])
      ].some(s => s?.toLowerCase().includes(search))
    )
      return false;
    const rating = homeRating(shop);
    if (minRating != null && rating < minRating) return false;
    const price = shop.minPrice != null && shop.minPrice >= 0 ? shop.minPrice : Infinity;
    if (maxPrice != null && price > maxPrice) return false;
    // Evaluate the local clock at most once per candidate, outside the sort comparator.
    const status = needsHours ? availability(shop, now) : null;
    const open = status?.isOpen;
    if (filters.openNow && !open) return false;
    if (
      filters.closedOnly &&
      (open || status?.reason === 'paused' || status?.reason === 'queue_full')
    )
      return false;
    if (filters.availableNow && (!open || !shop.hasAvailableBarber)) return false;
    const wait = open ? (verifiedWait(shop) ?? Infinity) : Infinity;
    if (maxWaitMinutes != null && wait > maxWaitMinutes) return false;
    switch (sortBy) {
      case 'price':
        ranks[id] = price;
        break;
      case 'rating':
        ranks[id] = -rating;
        break;
      case 'wait':
        ranks[id] = wait;
        break;
      case 'fastest':
        ranks[id] = wait + estimateDiscoveryTravelMinutes(distance);
        break;
      case 'recommended':
        ranks[id] = open ? 0 : 1;
        break;
      default:
        ranks[id] = distance;
    }
    return true;
  });
  results.sort(
    (a, b) =>
      ranks[a.id] - ranks[b.id] ||
      (distances[a.id] ?? Infinity) - (distances[b.id] ?? Infinity) ||
      a.id.localeCompare(b.id)
  );
  return { results, distances };
}
