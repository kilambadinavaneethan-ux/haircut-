import {
  evaluateShopBookingAvailability,
  filterSalonsByCategory,
  formatShopTime12h,
  getSalonTypeBadge,
  type SalonFilterCategory,
  type ShopOpenEvaluation
} from '@quickcut/shared';
import type { ShopWithQueueInfo } from './geo';

export type DiscoverySortKey = 'recommended' | 'nearest' | 'wait' | 'fastest' | 'price';
export type DiscoveryDistanceKm = null | 1 | 3 | 5 | 10;
export type DiscoveryMaxWaitMinutes = null | 0 | 15 | 30 | 60;

export interface DiscoveryFiltersState {
  sortBy: DiscoverySortKey;
  openNow: boolean;
  favouritesOnly: boolean;
  availableNow: boolean;
  appointmentsOnly: boolean;
  walkinsOnly: boolean;
  distanceKm: DiscoveryDistanceKm;
  maxWaitMinutes: DiscoveryMaxWaitMinutes;
  maxPrice: number | null;
}

export const DEFAULT_DISCOVERY_FILTERS: DiscoveryFiltersState = {
  sortBy: 'recommended',
  openNow: false,
  favouritesOnly: false,
  availableNow: false,
  appointmentsOnly: false,
  walkinsOnly: false,
  distanceKm: null,
  maxWaitMinutes: null,
  maxPrice: null
};

const AVERAGE_TRAVEL_SPEED_KMH = 25;

export function estimateDiscoveryTravelMinutes(distanceKm: number): number {
  return Math.max(1, Math.round((distanceKm / AVERAGE_TRAVEL_SPEED_KMH) * 60));
}

export function formatCompactDistance(
  distanceKm: number | null | undefined,
  unit: 'km' | 'mi' = 'km'
): string | null {
  if (distanceKm == null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return null;
  }
  if (unit === 'mi') {
    const miles = distanceKm * 0.621371;
    if (miles < 0.1) {
      return `${Math.max(50, Math.round(miles * 5280))} ft`;
    }
    return `${miles.toFixed(1)} mi`;
  }
  if (distanceKm < 1) {
    return `${Math.max(10, Math.round((distanceKm * 1000) / 10) * 10)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export function formatShortTime12h(timeStr: string | null | undefined): string {
  const full = formatShopTime12h(timeStr);
  return full.replace(':00 ', ' ');
}

export function countActiveDiscoveryFilters(filters: DiscoveryFiltersState): number {
  let count = 0;
  if (filters.sortBy !== 'recommended') count += 1;
  if (filters.openNow) count += 1;
  if (filters.favouritesOnly) count += 1;
  if (filters.availableNow) count += 1;
  if (filters.appointmentsOnly) count += 1;
  if (filters.walkinsOnly) count += 1;
  if (filters.distanceKm !== null) count += 1;
  if (filters.maxWaitMinutes !== null) count += 1;
  if (filters.maxPrice !== null) count += 1;
  return count;
}

export function deriveRealPriceCapOptions(shops: readonly ShopWithQueueInfo[]): number[] {
  const prices = shops
    .map(s => s.minPrice)
    .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p >= 0)
    .sort((a, b) => a - b);

  if (prices.length === 0) return [];
  const unique = Array.from(new Set(prices));
  if (unique.length <= 3) return unique;

  const q1 = unique[Math.floor((unique.length - 1) * 0.25)];
  const q2 = unique[Math.floor((unique.length - 1) * 0.6)];
  const q3 = unique[unique.length - 1];
  return Array.from(new Set([q1, q2, q3])).sort((a, b) => a - b);
}

export function isDiscoveryShopOpen(
  shop: Pick<
    ShopWithQueueInfo,
    | 'status'
    | 'opening_time'
    | 'closing_time'
    | 'is_queue_paused'
    | 'emergency_closed'
    | 'weekly_holidays'
    | 'timezone'
    | 'queue_capacity'
  >,
  now: Date = new Date()
): boolean {
  return evaluateShopBookingAvailability(shop, { now }).isOpen;
}

export function filterAndSortDiscoveryShops(params: {
  shops: readonly ShopWithQueueInfo[];
  salonCategory: SalonFilterCategory;
  searchQuery: string;
  filters: DiscoveryFiltersState;
  favourites: readonly string[];
  distancesMap: Record<string, number>;
  hasLocation: boolean;
  now?: Date;
}): ShopWithQueueInfo[] {
  const {
    shops,
    salonCategory,
    searchQuery,
    filters,
    favourites,
    distancesMap,
    hasLocation,
    now = new Date()
  } = params;

  const categoryScoped = filterSalonsByCategory([...shops], salonCategory);
  const query = searchQuery.trim().toLowerCase();

  const filtered = categoryScoped.filter(shop => {
    if (query) {
      const nameMatch = shop.name.toLowerCase().includes(query);
      const addrMatch = shop.address?.toLowerCase().includes(query) ?? false;
      const cityMatch = shop.city?.toLowerCase().includes(query) ?? false;
      const districtMatch = shop.district?.toLowerCase().includes(query) ?? false;
      const typeMatch = (shop.salon_type ?? '').toLowerCase().includes(query);
      const serviceMatch = (shop.serviceNames ?? []).some(svc => svc.toLowerCase().includes(query));
      const stylistMatch = (shop.barberNames ?? []).some(b => b.toLowerCase().includes(query));
      if (
        !nameMatch &&
        !addrMatch &&
        !cityMatch &&
        !districtMatch &&
        !typeMatch &&
        !serviceMatch &&
        !stylistMatch
      ) {
        return false;
      }
    }

    const open = isDiscoveryShopOpen(shop, now);
    if (filters.openNow && !open) return false;
    if (filters.favouritesOnly && !favourites.includes(shop.id)) return false;
    if (filters.availableNow && (!open || !shop.hasAvailableBarber)) return false;
    if (filters.appointmentsOnly && shop.supports_appointments === false) return false;
    if (filters.walkinsOnly && shop.supports_walkins === false) return false;

    if (filters.distanceKm !== null) {
      const dist = distancesMap[shop.id];
      if (hasLocation) {
        if (!Number.isFinite(dist) || dist > filters.distanceKm) return false;
      }
    }

    if (filters.maxWaitMinutes !== null) {
      if (!open || shop.stale || shop.queueLength == null || shop.estimatedWaitMinutes < 0) {
        return false;
      }
      if (filters.maxWaitMinutes === 0) {
        if (shop.queueLength > 0 && shop.estimatedWaitMinutes > 0) return false;
      } else if (shop.estimatedWaitMinutes > filters.maxWaitMinutes) {
        return false;
      }
    }

    if (filters.maxPrice !== null) {
      if (shop.minPrice == null || shop.minPrice > filters.maxPrice) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    const aOpen = isDiscoveryShopOpen(a, now);
    const bOpen = isDiscoveryShopOpen(b, now);
    const distA = distancesMap[a.id] ?? Infinity;
    const distB = distancesMap[b.id] ?? Infinity;
    const waitA =
      !a.stale && a.estimatedWaitMinutes >= 0 && aOpen ? a.estimatedWaitMinutes : Infinity;
    const waitB =
      !b.stale && b.estimatedWaitMinutes >= 0 && bOpen ? b.estimatedWaitMinutes : Infinity;

    if (filters.sortBy === 'fastest') {
      const totalA =
        Number.isFinite(waitA) && Number.isFinite(distA)
          ? waitA + estimateDiscoveryTravelMinutes(distA)
          : Infinity;
      const totalB =
        Number.isFinite(waitB) && Number.isFinite(distB)
          ? waitB + estimateDiscoveryTravelMinutes(distB)
          : Infinity;
      if (totalA !== totalB) return totalA - totalB;
    } else if (filters.sortBy === 'wait') {
      if (waitA !== waitB) return waitA - waitB;
    } else if (filters.sortBy === 'price') {
      const priceA = a.minPrice ?? Infinity;
      const priceB = b.minPrice ?? Infinity;
      if (priceA !== priceB) return priceA - priceB;
    } else if (filters.sortBy === 'nearest') {
      if (distA !== distB) return distA - distB;
    } else {
      // 'recommended': open salons first, then closer distance, then shorter wait
      if (aOpen !== bOpen) return aOpen ? -1 : 1;
      if (distA !== distB) return distA - distB;
      if (waitA !== waitB) return waitA - waitB;
    }

    if (distA !== distB) return distA - distB;
    return a.name.localeCompare(b.name);
  });
}

export type SalonPrimaryActionKind =
  'view_queue' | 'book_now' | 'join_queue' | 'book_appointment' | 'paused' | 'closed';

export interface SalonPrimaryAction {
  kind: SalonPrimaryActionKind;
  label: string;
  disabled: boolean;
  icon:
    | 'ticket-outline'
    | 'calendar-outline'
    | 'arrow-forward'
    | 'pause-circle-outline'
    | 'time-outline';
  targetMode?: 'live_queue' | 'appointment';
}

export function resolveSalonPrimaryAction(params: {
  shop: Pick<
    ShopWithQueueInfo,
    'id' | 'opening_time' | 'supports_live_queue' | 'supports_appointments'
  >;
  openEval: ShopOpenEvaluation;
  hasActiveTicket: boolean;
  activeTicketShopId?: string | null;
  preferAppointment?: boolean;
}): SalonPrimaryAction {
  const { shop, openEval, hasActiveTicket, activeTicketShopId, preferAppointment } = params;

  if (preferAppointment && shop.supports_appointments !== false) {
    return {
      kind: 'book_appointment',
      label: 'Book Appointment',
      disabled: false,
      icon: 'calendar-outline',
      targetMode: 'appointment'
    };
  }

  if (hasActiveTicket && activeTicketShopId === shop.id) {
    return {
      kind: 'view_queue',
      label: 'View My Queue',
      disabled: false,
      icon: 'ticket-outline'
    };
  }

  const supportsLiveQueue = shop.supports_live_queue !== false;
  const supportsAppointments = shop.supports_appointments !== false;

  if (openEval.reason === 'paused') {
    return {
      kind: 'paused',
      label: 'Queue Paused',
      disabled: true,
      icon: 'pause-circle-outline'
    };
  }

  if (!openEval.isOpen) {
    if (openEval.reason === 'outside_hours' && supportsAppointments) {
      return {
        kind: 'book_appointment',
        label: 'Book Appointment',
        disabled: false,
        icon: 'calendar-outline',
        targetMode: 'appointment'
      };
    }

    const opensAt = formatShortTime12h(shop.opening_time);
    return {
      kind: 'closed',
      label:
        openEval.reason === 'outside_hours'
          ? `Closed • Opens at ${opensAt}`
          : openEval.reason === 'queue_full'
            ? 'Queue Full'
            : 'Closed Today',
      disabled: true,
      icon: 'time-outline'
    };
  }

  if (supportsLiveQueue && supportsAppointments) {
    return {
      kind: 'book_now',
      label: 'Book Now',
      disabled: false,
      icon: 'calendar-outline'
    };
  }

  if (!supportsLiveQueue && supportsAppointments) {
    return {
      kind: 'book_appointment',
      label: 'Book Appointment',
      disabled: false,
      icon: 'calendar-outline',
      targetMode: 'appointment'
    };
  }

  return {
    kind: 'join_queue',
    label: 'Join Queue',
    disabled: false,
    icon: 'arrow-forward',
    targetMode: 'live_queue'
  };
}

export function buildCompactPreviewSummary(
  shop: Pick<
    ShopWithQueueInfo,
    | 'salon_type'
    | 'opening_time'
    | 'closing_time'
    | 'queueLength'
    | 'estimatedWaitMinutes'
    | 'minPrice'
    | 'stale'
  >,
  openEval: ShopOpenEvaluation
): {
  metaLine: string;
  waitingText: string;
  waitTimeText: string;
  priceText: string;
  isQueueUnavailable: boolean;
} {
  const typeMeta = getSalonTypeBadge(shop.salon_type, 'en');
  const statusShort =
    openEval.reason === 'emergency_closed'
      ? 'Closed today'
      : openEval.reason === 'holiday'
        ? 'Holiday · Closed'
        : openEval.reason === 'paused'
          ? 'Queue Paused'
          : openEval.reason === 'queue_full'
            ? 'Queue Full'
            : openEval.isOpen
              ? `Open until ${formatShortTime12h(shop.closing_time)}`
              : `Closed · Opens at ${formatShortTime12h(shop.opening_time)}`;

  const metaLine = `${typeMeta.shortLabel} • ${statusShort}`;
  const isQueueUnavailable =
    openEval.isOpen && (shop.queueLength == null || shop.estimatedWaitMinutes < 0);

  let waitingText: string;
  let waitTimeText: string;

  if (
    !openEval.withinHours ||
    openEval.reason === 'holiday' ||
    openEval.reason === 'emergency_closed' ||
    openEval.reason === 'unapproved'
  ) {
    waitingText = 'Closed';
    waitTimeText = `Opens ${formatShortTime12h(shop.opening_time)}`;
  } else if (openEval.reason === 'paused') {
    waitingText = shop.queueLength == null ? 'Paused' : `${shop.queueLength} waiting`;
    waitTimeText = 'Queue paused';
  } else if (shop.queueLength == null) {
    waitingText = 'Queue unavailable';
    waitTimeText = shop.stale ? 'Offline' : 'Unavailable';
  } else {
    waitingText = `${shop.queueLength} waiting`;
    if (shop.estimatedWaitMinutes < 0) {
      waitTimeText = 'Unavailable';
    } else if (shop.estimatedWaitMinutes < 5) {
      waitTimeText = '< 5 mins';
    } else {
      waitTimeText = `~${shop.estimatedWaitMinutes} mins`;
    }
  }

  const priceText = shop.minPrice != null ? `From ₹${shop.minPrice}` : 'View prices';

  return {
    metaLine,
    waitingText,
    waitTimeText,
    priceText,
    isQueueUnavailable
  };
}
