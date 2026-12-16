import type { Barber, SalonType, Shop } from '../types/models';
import { formatShopTime12h, isWithinShopOperatingHours } from './shopHours';

export interface FavouriteShopInfo extends Shop {
  queueLength?: number | null;
  estimatedWaitMinutes?: number;
  waiting_count?: number | null;
  serving_count?: number | null;
  estimated_wait_minutes?: number | null;
  is_accepting_queue?: boolean | null;
  is_paused?: boolean | null;
  rating_avg?: number | null;
  rating_count?: number | null;
  city?: string | null;
  photo_url?: string | null;
}

export type FavouritesTabKey = 'salons' | 'stylists';
export type FavouriteSalonTypeFilter = 'all' | SalonType | 'unclassified';
export type FavouriteAvailabilityFilter =
  | 'all'
  | 'open_now'
  | 'accepting_queue'
  | 'appointment_available'
  | 'no_waiting';

export type FavouriteSortKey =
  | 'recently_saved'
  | 'nearest'
  | 'shortest_wait'
  | 'highest_rated'
  | 'lowest_price'
  | 'name_az';

export interface FavouriteFiltersState {
  salonType: FavouriteSalonTypeFilter;
  availability: FavouriteAvailabilityFilter;
  sortBy: FavouriteSortKey;
}

export const DEFAULT_FAVOURITE_FILTERS: FavouriteFiltersState = {
  salonType: 'all',
  availability: 'all',
  sortBy: 'recently_saved'
};

export interface FavouriteStylistRecord {
  id: string;
  customer_id: string;
  barber_id: string;
  shop_id: string;
  created_at: string;
}

export interface FavouriteStylistItem<TShop extends FavouriteShopInfo = FavouriteShopInfo> {
  barber: Barber;
  shop: TShop | null;
  savedAt: string;
  serviceNames: string[];
  estimatedWaitMinutes: number | null;
}

export type StylistAvailabilityState = 'available' | 'busy' | 'off_duty' | 'unavailable';

export interface StylistAvailabilityInfo {
  state: StylistAvailabilityState;
  label: string;
  color: string;
}

export interface FavouriteAlertPreference {
  target_type: 'salon' | 'stylist';
  target_id: string;
  is_enabled: boolean;
  alert_on_open: boolean;
  alert_on_queue_reopen: boolean;
  alert_on_short_wait: boolean;
  alert_on_stylist_available: boolean;
  alert_on_slot_available: boolean;
}

export interface FavouriteSalonQueueDisplay {
  isOpen: boolean;
  isSuspended: boolean;
  isPaused: boolean;
  waitingCount: number;
  servingCount: number;
  estimatedWaitMinutes: number | null;
  statusHeadline: string;
  queueSummary: string;
}

export function getCombinedFavouritesCount(
  salonIds: readonly string[],
  stylistIds: readonly string[]
): number {
  return new Set(salonIds).size + new Set(stylistIds).size;
}

export function countActiveFavouriteFilters(filters: FavouriteFiltersState): number {
  let count = 0;
  if (filters.salonType !== 'all') count += 1;
  if (filters.availability !== 'all') count += 1;
  if (filters.sortBy !== 'recently_saved') count += 1;
  return count;
}

export function getStylistAvailabilityInfo(
  barber: Pick<Barber, 'is_active'>,
  shop: Pick<FavouriteShopInfo, 'status' | 'is_accepting_queue' | 'is_paused' | 'opening_time' | 'closing_time' | 'timezone'> | null,
  now: Date = new Date()
): StylistAvailabilityInfo {
  if (!shop || shop.status === 'suspended') {
    return { state: 'unavailable', label: 'Unavailable', color: '#DC2626' };
  }
  const shopOpen = isWithinShopOperatingHours(shop, now);
  if (!shopOpen || !barber.is_active) {
    return { state: 'off_duty', label: 'Off duty', color: '#6B7280' };
  }
  if (shop.is_accepting_queue === false || shop.is_paused) {
    return { state: 'busy', label: 'Busy', color: '#D97706' };
  }
  return { state: 'available', label: 'Available', color: '#16A34A' };
}

export function getFavouriteSalonQueueDisplay(
  shop: FavouriteShopInfo,
  now: Date = new Date()
): FavouriteSalonQueueDisplay {
  const isSuspended = shop.status === 'suspended';
  const isOpen = !isSuspended && isWithinShopOperatingHours(shop, now);
  const isPaused = isOpen && (shop.is_accepting_queue === false || Boolean(shop.is_paused));
  const waitingCount = Math.max(0, shop.waiting_count ?? shop.queueLength ?? 0);
  const servingCount = Math.max(0, shop.serving_count ?? 0);
  const rawWait = shop.estimated_wait_minutes ?? shop.estimatedWaitMinutes;
  const estimatedWaitMinutes =
    isOpen && !isPaused ? Math.max(0, rawWait ?? 0) : null;

  if (isSuspended) {
    return {
      isOpen: false,
      isSuspended: true,
      isPaused: false,
      waitingCount: 0,
      servingCount: 0,
      estimatedWaitMinutes: null,
      statusHeadline: 'Currently unavailable',
      queueSummary: 'Salon temporarily unavailable'
    };
  }

  if (!isOpen) {
    const opensLabel = shop.opening_time ? `Opens at ${formatShopTime12h(shop.opening_time)}` : 'Closed';
    return {
      isOpen: false,
      isSuspended: false,
      isPaused: false,
      waitingCount: 0,
      servingCount: 0,
      estimatedWaitMinutes: null,
      statusHeadline: opensLabel,
      queueSummary: 'Closed right now'
    };
  }

  if (isPaused) {
    return {
      isOpen: true,
      isSuspended: false,
      isPaused: true,
      waitingCount,
      servingCount,
      estimatedWaitMinutes: null,
      statusHeadline: shop.closing_time ? `Open until ${formatShopTime12h(shop.closing_time)}` : 'Open now',
      queueSummary: 'Queue temporarily paused'
    };
  }

  const statusHeadline = shop.closing_time
    ? `Open until ${formatShopTime12h(shop.closing_time)}`
    : 'Open now';

  if (waitingCount === 0) {
    return {
      isOpen: true,
      isSuspended: false,
      isPaused: false,
      waitingCount: 0,
      servingCount,
      estimatedWaitMinutes: 0,
      statusHeadline,
      queueSummary: 'No waiting'
    };
  }

  const waitPart =
    estimatedWaitMinutes !== null ? ` · Estimated ${estimatedWaitMinutes} min` : '';
  return {
    isOpen: true,
    isSuspended: false,
    isPaused: false,
    waitingCount,
    servingCount,
    estimatedWaitMinutes,
    statusHeadline,
    queueSummary: `${waitingCount} waiting${waitPart}`
  };
}

export function filterValidMapSalons<T extends Pick<FavouriteShopInfo, 'latitude' | 'longitude'>>(
  salons: readonly T[]
): T[] {
  return salons.filter(
    s =>
      typeof s.latitude === 'number' &&
      typeof s.longitude === 'number' &&
      Number.isFinite(s.latitude) &&
      Number.isFinite(s.longitude) &&
      s.latitude >= -90 &&
      s.latitude <= 90 &&
      s.longitude >= -180 &&
      s.longitude <= 180 &&
      !(s.latitude === 0 && s.longitude === 0)
  );
}

export function filterAndSortFavouriteSalons<T extends FavouriteShopInfo>(
  salons: readonly T[],
  options: {
    query: string;
    filters: FavouriteFiltersState;
    savedOrderIds?: readonly string[];
    distancesMap?: Record<string, number>;
    startingPriceMap?: Record<string, number>;
    serviceNamesMap?: Record<string, string[]>;
    now?: Date;
  }
): T[] {
  const now = options.now ?? new Date();
  const q = options.query.trim().toLowerCase();
  const savedIdx = new Map<string, number>();
  (options.savedOrderIds ?? []).forEach((id, idx) => savedIdx.set(id, idx));

  const filtered = salons.filter(shop => {
    if (q) {
      const services = (options.serviceNamesMap?.[shop.id] ?? []).join(' ').toLowerCase();
      const hay = `${shop.name} ${shop.address || ''} ${shop.city || ''} ${services}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (options.filters.salonType !== 'all') {
      if (options.filters.salonType === 'unclassified') {
        if (shop.salon_type) return false;
      } else if (shop.salon_type !== options.filters.salonType) {
        return false;
      }
    }

    if (options.filters.availability !== 'all') {
      const qd = getFavouriteSalonQueueDisplay(shop, now);
      if (options.filters.availability === 'open_now' && !qd.isOpen) return false;
      if (options.filters.availability === 'accepting_queue' && (!qd.isOpen || qd.isPaused)) {
        return false;
      }
      if (options.filters.availability === 'appointment_available' && qd.isSuspended) return false;
      if (
        options.filters.availability === 'no_waiting' &&
        (!qd.isOpen || qd.isPaused || qd.waitingCount > 0)
      ) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  switch (options.filters.sortBy) {
    case 'nearest':
      sorted.sort(
        (a, b) =>
          (options.distancesMap?.[a.id] ?? Number.MAX_SAFE_INTEGER) -
          (options.distancesMap?.[b.id] ?? Number.MAX_SAFE_INTEGER)
      );
      break;
    case 'shortest_wait':
      sorted.sort((a, b) => {
        const qa = getFavouriteSalonQueueDisplay(a, now);
        const qb = getFavouriteSalonQueueDisplay(b, now);
        const wa = qa.estimatedWaitMinutes ?? Number.MAX_SAFE_INTEGER;
        const wb = qb.estimatedWaitMinutes ?? Number.MAX_SAFE_INTEGER;
        return wa - wb;
      });
      break;
    case 'highest_rated':
      sorted.sort((a, b) => (b.rating_avg ?? 0) - (a.rating_avg ?? 0));
      break;
    case 'lowest_price':
      sorted.sort(
        (a, b) =>
          (options.startingPriceMap?.[a.id] ?? Number.MAX_SAFE_INTEGER) -
          (options.startingPriceMap?.[b.id] ?? Number.MAX_SAFE_INTEGER)
      );
      break;
    case 'name_az':
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'recently_saved':
    default:
      sorted.sort(
        (a, b) =>
          (savedIdx.get(b.id) ?? 0) - (savedIdx.get(a.id) ?? 0)
      );
      break;
  }

  return sorted;
}

export function filterAndSortFavouriteStylists<TShop extends FavouriteShopInfo = FavouriteShopInfo>(
  stylists: readonly FavouriteStylistItem<TShop>[],
  options: {
    query: string;
    filters: FavouriteFiltersState;
    now?: Date;
  }
): FavouriteStylistItem<TShop>[] {
  const now = options.now ?? new Date();
  const q = options.query.trim().toLowerCase();

  const filtered = stylists.filter(item => {
    if (q) {
      const hay = [
        item.barber.display_name || item.barber.name,
        item.barber.specialization || '',
        item.shop?.name || '',
        item.shop?.address || '',
        item.shop?.city || '',
        item.serviceNames.join(' ')
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (options.filters.salonType !== 'all') {
      if (options.filters.salonType === 'unclassified') {
        if (item.shop?.salon_type) return false;
      } else if (item.shop?.salon_type !== options.filters.salonType) {
        return false;
      }
    }

    if (options.filters.availability !== 'all') {
      const avail = getStylistAvailabilityInfo(item.barber, item.shop, now);
      if (options.filters.availability === 'open_now' && avail.state === 'off_duty') return false;
      if (options.filters.availability === 'accepting_queue' && avail.state !== 'available') {
        return false;
      }
      if (options.filters.availability === 'no_waiting' && avail.state !== 'available') {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  if (options.filters.sortBy === 'name_az') {
    sorted.sort((a, b) =>
      (a.barber.display_name || a.barber.name).localeCompare(
        b.barber.display_name || b.barber.name
      )
    );
  } else if (options.filters.sortBy === 'shortest_wait') {
    sorted.sort(
      (a, b) =>
        (a.estimatedWaitMinutes ?? Number.MAX_SAFE_INTEGER) -
        (b.estimatedWaitMinutes ?? Number.MAX_SAFE_INTEGER)
    );
  } else {
    sorted.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  }

  return sorted;
}
