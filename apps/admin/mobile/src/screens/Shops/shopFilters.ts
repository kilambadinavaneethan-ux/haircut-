import {
  type DeviceLatLng,
  type FreeMapPinIcon,
  getShopLocalClock,
  isWithinShopOperatingHours,
  type Language,
  SALON_TYPE_COLORS,
  type SalonType,
  type Shop
} from '@quickcut/shared';
import type { OwnerSummary, ShopFilterKey } from '../../constants/admin';

export type ShopApprovalFilter = ShopFilterKey | 'rejected';
export type ShopSalonTypeFilter = 'all' | SalonType | 'unclassified';
export type ShopQueueFilter = 'all' | 'accepting' | 'paused' | 'closed';
export type ShopLocationFilter = 'all' | 'configured' | 'missing';
export type ShopSortKey = 'newest' | 'oldest' | 'name_asc' | 'name_desc' | 'nearest';

export interface ShopFilterState {
  approval: ShopApprovalFilter;
  salonType: ShopSalonTypeFilter;
  queueStatus: ShopQueueFilter;
  locationStatus: ShopLocationFilter;
  district: string;
  city: string;
  sortBy: ShopSortKey;
}

export const DEFAULT_SHOP_FILTERS: ShopFilterState = {
  approval: 'all',
  salonType: 'all',
  queueStatus: 'all',
  locationStatus: 'all',
  district: 'all',
  city: 'all',
  sortBy: 'newest'
};

export interface ShopSummaryCounts {
  total: number;
  mapped: number;
  missingGps: number;
}

export interface ShopMarkerVisual {
  icon: FreeMapPinIcon;
  color: string;
  statusColor: string;
}

export function hasValidShopCoordinates<T extends Pick<Shop, 'latitude' | 'longitude'>>(
  shop: T
): shop is T & { latitude: number; longitude: number } {
  return (
    typeof shop.latitude === 'number' &&
    Number.isFinite(shop.latitude) &&
    typeof shop.longitude === 'number' &&
    Number.isFinite(shop.longitude) &&
    shop.latitude >= -90 &&
    shop.latitude <= 90 &&
    shop.longitude >= -180 &&
    shop.longitude <= 180 &&
    !(shop.latitude === 0 && shop.longitude === 0)
  );
}

/**
 * Evaluates live queue status separately from scheduled opening hours.
 */
export function getShopQueueStatusCategory(
  shop: Pick<
    Shop,
    | 'is_queue_paused'
    | 'emergency_closed'
    | 'weekly_holidays'
    | 'opening_time'
    | 'closing_time'
    | 'timezone'
  >,
  now: Date | number = Date.now()
): 'accepting' | 'paused' | 'closed' {
  if (shop.is_queue_paused) return 'paused';
  if (shop.emergency_closed) return 'closed';
  const tz = shop.timezone || 'Asia/Kolkata';
  const { dayOfWeek } = getShopLocalClock(now, tz);
  if (Array.isArray(shop.weekly_holidays) && shop.weekly_holidays.includes(dayOfWeek)) {
    return 'closed';
  }
  if (!isWithinShopOperatingHours(shop, now)) {
    return 'closed';
  }
  return 'accepting';
}

export function countActiveShopFilters(filters: ShopFilterState): number {
  let count = 0;
  if (filters.approval !== 'all') count += 1;
  if (filters.salonType !== 'all') count += 1;
  if (filters.queueStatus !== 'all') count += 1;
  if (filters.locationStatus !== 'all') count += 1;
  if (filters.district !== 'all') count += 1;
  if (filters.city !== 'all') count += 1;
  if (filters.sortBy !== 'newest') count += 1;
  return count;
}

export function haversineDistanceKm(a: DeviceLatLng, b: DeviceLatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function matchesShopSearch(
  shop: Shop,
  query: string,
  ownerMap?: Record<string, OwnerSummary>
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const owner = ownerMap?.[shop.owner_id];
  return (
    shop.name.toLowerCase().includes(q) ||
    shop.id.toLowerCase().includes(q) ||
    shop.address.toLowerCase().includes(q) ||
    (shop.city || '').toLowerCase().includes(q) ||
    (shop.district || '').toLowerCase().includes(q) ||
    (shop.phone || '').toLowerCase().includes(q) ||
    (owner?.full_name || '').toLowerCase().includes(q) ||
    (owner?.phone || '').toLowerCase().includes(q)
  );
}

export function filterAndSortAdminShops(params: {
  shops: readonly Shop[];
  search: string;
  filters: ShopFilterState;
  ownerMap?: Record<string, OwnerSummary>;
  userLocation?: DeviceLatLng | null;
  now?: Date | number;
}): Shop[] {
  const { shops, search, filters, ownerMap, userLocation, now = Date.now() } = params;

  const filtered = shops.filter(shop => {
    if (!matchesShopSearch(shop, search, ownerMap)) return false;

    if (filters.approval !== 'all') {
      if ((shop.status as string) !== filters.approval) return false;
    }

    if (filters.salonType !== 'all') {
      if (filters.salonType === 'unclassified') {
        if (shop.salon_type) return false;
      } else if (shop.salon_type !== filters.salonType) {
        return false;
      }
    }

    if (filters.queueStatus !== 'all') {
      if (getShopQueueStatusCategory(shop, now) !== filters.queueStatus) return false;
    }

    if (filters.locationStatus !== 'all') {
      const hasCoords = hasValidShopCoordinates(shop);
      if (filters.locationStatus === 'configured' && !hasCoords) return false;
      if (filters.locationStatus === 'missing' && hasCoords) return false;
    }

    if (filters.district !== 'all' && (shop.district || '').trim() !== filters.district) {
      return false;
    }

    if (filters.city !== 'all' && (shop.city || '').trim() !== filters.city) {
      return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sortBy) {
      case 'oldest':
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      case 'name_asc':
        return a.name.localeCompare(b.name);
      case 'name_desc':
        return b.name.localeCompare(a.name);
      case 'nearest': {
        if (!userLocation) {
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }
        const aValid = hasValidShopCoordinates(a);
        const bValid = hasValidShopCoordinates(b);
        if (!aValid && !bValid) return 0;
        if (!aValid) return 1;
        if (!bValid) return -1;
        return (
          haversineDistanceKm(userLocation, { latitude: a.latitude, longitude: a.longitude }) -
          haversineDistanceKm(userLocation, { latitude: b.latitude, longitude: b.longitude })
        );
      }
      case 'newest':
      default:
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
  });

  return sorted;
}

export function computeShopSummaryCounts(shops: readonly Shop[]): ShopSummaryCounts {
  let mapped = 0;
  for (const shop of shops) {
    if (hasValidShopCoordinates(shop)) mapped += 1;
  }
  return {
    total: shops.length,
    mapped,
    missingGps: shops.length - mapped
  };
}

export function getShopMarkerVisual(shop: Pick<Shop, 'salon_type' | 'status'>): ShopMarkerVisual {
  let icon: FreeMapPinIcon = 'store';
  let color: string = SALON_TYPE_COLORS.closed;

  if (shop.salon_type === 'men') {
    icon = 'scissors';
    color = SALON_TYPE_COLORS.men;
  } else if (shop.salon_type === 'women') {
    icon = 'sparkles';
    color = SALON_TYPE_COLORS.women;
  } else if (shop.salon_type === 'unisex') {
    icon = 'store';
    color = SALON_TYPE_COLORS.unisex;
  }

  let statusColor = '#D97706'; // orange for pending
  if (shop.status === 'approved')
    statusColor = '#2E7D32'; // green
  else if (shop.status === 'suspended') statusColor = '#B91C1C'; // red

  return { icon, color, statusColor };
}

export function formatShortShopAddress(shop: Pick<Shop, 'address' | 'city' | 'district'>): string {
  const parts = [shop.city?.trim(), shop.district?.trim()].filter(Boolean) as string[];
  if (parts.length > 0 && shop.address.trim()) {
    const addr = shop.address.trim();
    if (addr.length <= 42) return addr;
    return `${addr.slice(0, 39).trim()}... · ${parts[0]}`;
  }
  return shop.address.trim() || parts.join(', ') || 'Address not set';
}

const SHOPS_TRANSLATIONS: Record<string, { en: string; ta: string }> = {
  search_placeholder: {
    en: 'Search salons, owners or locations...',
    ta: 'சலூன், உரிமையாளர் அல்லது இடத்தைத் தேடுங்கள்...'
  },
  filter_salons: { en: 'Filter Salons', ta: 'சலூன்களை வடிகட்டு' },
  approval_status: { en: 'Approval Status', ta: 'ஒப்புதல் நிலை' },
  salon_type: { en: 'Salon Type', ta: 'சலூன் வகை' },
  queue_status: { en: 'Queue Status', ta: 'வரிசை நிலை' },
  location_status: { en: 'Location Status', ta: 'இருப்பிட நிலை' },
  location_filters: { en: 'Location Filters', ta: 'பகுதி வடிகட்டி' },
  district: { en: 'District', ta: 'மாவட்டம்' },
  city: { en: 'City', ta: 'நகரம்' },
  sort_by: { en: 'Sort By', ta: 'வரிசைப்படுத்து' },
  reset_filters: { en: 'Reset Filters', ta: 'மீட்டமை' },
  apply_filters: { en: 'Apply Filters', ta: 'பயன்படுத்து' },
  clear_filters: { en: 'Clear Filters', ta: 'வடிகட்டிகளை நீக்கு' },
  all: { en: 'All', ta: 'அனைத்தும்' },
  pending: { en: 'Pending', ta: 'நிலுவை' },
  approved: { en: 'Approved', ta: 'அங்கீகரிக்கப்பட்டது' },
  suspended: { en: 'Suspended', ta: 'நிறுத்தப்பட்டது' },
  rejected: { en: 'Rejected', ta: 'நிராகரிக்கப்பட்டது' },
  all_salons: { en: 'All Salons', ta: 'அனைத்து சலூன்கள்' },
  mens_salons: { en: "Men's Salons", ta: 'ஆண்கள் சலூன்' },
  womens_salons: { en: "Women's Salons", ta: 'பெண்கள் சலூன்' },
  unisex_salons: { en: 'Unisex Salons', ta: 'இருபாலர் சலூன்' },
  unclassified_salons: { en: 'Unclassified Salons', ta: 'வகைப்படுத்தப்படாதவை' },
  accepting_customers: { en: 'Accepting customers', ta: 'வாடிக்கையாளர்களை ஏற்கிறது' },
  queue_paused: { en: 'Queue paused', ta: 'வரிசை நிறுத்தப்பட்டது' },
  closed: { en: 'Closed', ta: 'மூடப்பட்டது' },
  gps_configured: { en: 'GPS configured', ta: 'GPS உள்ளது' },
  missing_gps: { en: 'Missing GPS location', ta: 'GPS இல்லை' },
  missing_gps_short: { en: 'Missing GPS', ta: 'GPS இல்லை' },
  mapped: { en: 'Mapped', ta: 'வரைபடத்தில்' },
  salons: { en: 'Salons', ta: 'சலூன்கள்' },
  results: { en: 'Results', ta: 'முடிவுகள்' },
  recently_registered: { en: 'Recently registered', ta: 'சமீபத்திய பதிவு' },
  oldest_registered: { en: 'Oldest registered', ta: 'பழைய பதிவு' },
  name_az: { en: 'Salon name A–Z', ta: 'பெயர் A–Z' },
  name_za: { en: 'Salon name Z–A', ta: 'பெயர் Z–A' },
  nearest_salons: { en: 'Nearest salons', ta: 'அருகிலுள்ள சலூன்கள்' },
  view_details: { en: 'View Details', ta: 'விவரங்கள்' },
  manage: { en: 'Manage', ta: 'நிர்வகி' },
  manage_salon: { en: 'Manage Salon', ta: 'சலூனை நிர்வகி' },
  no_salons: { en: 'No salons registered yet.', ta: 'இதுவரை சலூன்கள் பதிவு செய்யப்படவில்லை.' },
  no_filter_results: {
    en: 'No salons match your filters.',
    ta: 'வடிகட்டிக்கு பொருந்தும் சலூன்கள் இல்லை.'
  },
  no_valid_gps: {
    en: 'These salons do not have map locations yet.',
    ta: 'இந்த சலூன்களுக்கு வரைபட இருப்பிடம் இன்னும் இல்லை.'
  },
  view_salon_list: { en: 'View Salon List', ta: 'சலூன் பட்டியலைக் காண்க' },
  network_error: { en: 'Unable to load salons.', ta: 'சலூன்களை ஏற்ற முடியவில்லை.' },
  retry: { en: 'Retry', ta: 'மீண்டும் முயற்சி' },
  map_unavailable: { en: 'Map is currently unavailable.', ta: 'வரைபடம் தற்போது கிடைக்கவில்லை.' },
  retry_map: { en: 'Retry Map', ta: 'வரைபடம் மீண்டும்' },
  view_list: { en: 'View List', ta: 'பட்டியல்' },
  select_salon: { en: 'Select Salon', ta: 'சலூனைத் தேர்ந்தெடுக்கவும்' }
};

export function tShops(key: keyof typeof SHOPS_TRANSLATIONS, lang: Language = 'en'): string {
  const entry = SHOPS_TRANSLATIONS[key];
  if (!entry) return String(key);
  return lang === 'ta' ? entry.ta : entry.en;
}
