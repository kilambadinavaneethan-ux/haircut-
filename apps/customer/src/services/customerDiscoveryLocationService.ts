import { evaluateShopBookingAvailability } from '@quickcut/shared';
import { customerSupabaseStorage } from './supabaseStorage';
import {
  type Coordinates,
  hasValidCoordinates,
  haversineDistanceKm,
  type ShopWithQueueInfo
} from '../utils/geo';

export interface SavedDiscoveryLocation {
  area: string;
  cityDistrict: string;
  fullAddress: string;
  latitude: number;
  longitude: number;
  source: 'gps' | 'manual';
  updatedAt: number;
}

export interface FastestSalonEstimate {
  shop: ShopWithQueueInfo;
  travelMinutes: number | null;
  waitMinutes: number;
  totalMinutes: number;
}

const SAVED_LOCATION_KEY = 'trimly-customer-discovery-location-v1';
const RECENT_LOCATIONS_KEY = 'trimly-customer-recent-locations-v1';
const MAX_RECENT_LOCATIONS = 6;
const AVG_URBAN_SPEED_KMH = 24;

function isPlusCode(value?: string | null): boolean {
  if (!value) return false;
  return /^[A-Z0-9]{4,8}\+[A-Z0-9]{2,4}$/i.test(value.trim());
}

function cleanPlacePart(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed || isPlusCode(trimmed)) return '';
  return trimmed;
}

export function formatReverseGeocodedPlace(
  place: {
    name?: string | null;
    street?: string | null;
    district?: string | null;
    subregion?: string | null;
    city?: string | null;
    region?: string | null;
    country?: string | null;
  } | null
): { area: string; cityDistrict: string; fullAddress: string } {
  if (!place) {
    return {
      area: 'Current Location',
      cityDistrict: 'Nearby area detected',
      fullAddress: 'Current Location'
    };
  }

  const district = cleanPlacePart(place.district);
  const street = cleanPlacePart(place.street);
  const name = cleanPlacePart(place.name);
  const city = cleanPlacePart(place.city);
  const subregion = cleanPlacePart(place.subregion);
  const region = cleanPlacePart(place.region);
  const country = cleanPlacePart(place.country);

  const area = district || street || name || city || subregion || 'Current Location';

  const secondaryParts: string[] = [];
  for (const part of [city, subregion, region]) {
    if (part && part.toLowerCase() !== area.toLowerCase() && !secondaryParts.includes(part)) {
      secondaryParts.push(part);
    }
  }
  if (secondaryParts.length === 0 && country) {
    secondaryParts.push(country);
  }

  const cityDistrict = secondaryParts.slice(0, 2).join(', ') || 'Location confirmed';
  const fullParts = [area, ...secondaryParts.slice(0, 2), country].filter(Boolean);
  const fullAddress = Array.from(new Set(fullParts)).join(', ') || area;

  return { area, cityDistrict, fullAddress };
}

export async function reverseGeocodeCoords(
  locationApi: {
    reverseGeocodeAsync?: (coords: Coordinates) => Promise<
      Array<{
        name?: string | null;
        street?: string | null;
        district?: string | null;
        subregion?: string | null;
        city?: string | null;
        region?: string | null;
        country?: string | null;
      }>
    >;
  },
  coords: Coordinates
): Promise<{ area: string; cityDistrict: string; fullAddress: string }> {
  try {
    if (typeof locationApi.reverseGeocodeAsync !== 'function') {
      return formatReverseGeocodedPlace(null);
    }
    const results = await locationApi.reverseGeocodeAsync(coords);
    return formatReverseGeocodedPlace(results?.[0] ?? null);
  } catch {
    return formatReverseGeocodedPlace(null);
  }
}

export async function loadSavedDiscoveryLocation(): Promise<SavedDiscoveryLocation | null> {
  try {
    const raw = await customerSupabaseStorage.getItem(SAVED_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedDiscoveryLocation>;
    if (
      typeof parsed.area === 'string' &&
      typeof parsed.latitude === 'number' &&
      typeof parsed.longitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      Number.isFinite(parsed.longitude)
    ) {
      return {
        area: parsed.area,
        cityDistrict: typeof parsed.cityDistrict === 'string' ? parsed.cityDistrict : '',
        fullAddress: typeof parsed.fullAddress === 'string' ? parsed.fullAddress : parsed.area,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        source: parsed.source === 'manual' ? 'manual' : 'gps',
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now()
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveDiscoveryLocation(loc: SavedDiscoveryLocation): Promise<void> {
  try {
    await customerSupabaseStorage.setItem(SAVED_LOCATION_KEY, JSON.stringify(loc));
  } catch {
    // Non-fatal storage error
  }
}

export async function loadRecentLocations(): Promise<SavedDiscoveryLocation[]> {
  try {
    const raw = await customerSupabaseStorage.getItem(RECENT_LOCATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedDiscoveryLocation =>
        Boolean(item) &&
        typeof item.area === 'string' &&
        typeof item.latitude === 'number' &&
        typeof item.longitude === 'number'
    );
  } catch {
    return [];
  }
}

export async function addRecentLocation(
  loc: SavedDiscoveryLocation
): Promise<SavedDiscoveryLocation[]> {
  const existing = await loadRecentLocations();
  const deduped = existing.filter(
    item =>
      item.area.toLowerCase() !== loc.area.toLowerCase() ||
      Math.abs(item.latitude - loc.latitude) > 0.01 ||
      Math.abs(item.longitude - loc.longitude) > 0.01
  );
  const next = [loc, ...deduped].slice(0, MAX_RECENT_LOCATIONS);
  try {
    await customerSupabaseStorage.setItem(RECENT_LOCATIONS_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
  return next;
}

export async function clearRecentLocations(): Promise<void> {
  try {
    await customerSupabaseStorage.removeItem(RECENT_LOCATIONS_KEY);
  } catch {
    // Non-fatal
  }
}

export async function searchLocationsByQuery(
  locationApi: {
    geocodeAsync?: (
      address: string
    ) => Promise<Array<{ latitude: number; longitude: number }>>;
    reverseGeocodeAsync?: (coords: Coordinates) => Promise<
      Array<{
        name?: string | null;
        street?: string | null;
        district?: string | null;
        subregion?: string | null;
        city?: string | null;
        region?: string | null;
        country?: string | null;
      }>
    >;
  },
  query: string,
  shops: readonly ShopWithQueueInfo[]
): Promise<SavedDiscoveryLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const results: SavedDiscoveryLocation[] = [];
  const lower = trimmed.toLowerCase();

  // 1. Match known salon areas/addresses from loaded shops (instant, works offline)
  const seenShopAreas = new Set<string>();
  for (const shop of shops) {
    if (!hasValidCoordinates(shop)) continue;
    const addr = (shop.address || '').trim();
    if (!addr || !addr.toLowerCase().includes(lower)) continue;
    const parts = addr
      .split(',')
      .map(p => p.trim())
      .filter(Boolean);
    const area = parts[0] || shop.name;
    const cityDistrict = parts.slice(1, 3).join(', ') || addr;
    const dedupeKey = `${area.toLowerCase()}|${cityDistrict.toLowerCase()}`;
    if (seenShopAreas.has(dedupeKey)) continue;
    seenShopAreas.add(dedupeKey);
    results.push({
      area,
      cityDistrict,
      fullAddress: addr,
      latitude: shop.latitude,
      longitude: shop.longitude,
      source: 'manual',
      updatedAt: Date.now()
    });
    if (results.length >= 4) break;
  }

  // 2. Device geocoder lookup (supports city, area, district, PIN code, address)
  try {
    if (typeof locationApi.geocodeAsync === 'function') {
      const geocoded = await locationApi.geocodeAsync(trimmed);
      for (const hit of geocoded.slice(0, 3)) {
        const formatted = await reverseGeocodeCoords(locationApi, {
          latitude: hit.latitude,
          longitude: hit.longitude
        });
        const area = formatted.area === 'Current Location' ? trimmed : formatted.area;
        const alreadyExists = results.some(
          r =>
            Math.abs(r.latitude - hit.latitude) < 0.01 &&
            Math.abs(r.longitude - hit.longitude) < 0.01
        );
        if (!alreadyExists) {
          results.push({
            area,
            cityDistrict: formatted.cityDistrict,
            fullAddress: formatted.fullAddress || trimmed,
            latitude: hit.latitude,
            longitude: hit.longitude,
            source: 'manual',
            updatedAt: Date.now()
          });
        }
      }
    }
  } catch {
    // Geocoder unavailable offline or unsupported
  }

  return results;
}

export function estimateTravelMinutes(
  from: Coordinates | null,
  shop: ShopWithQueueInfo,
  distancesMap: Record<string, number>
): number | null {
  if (!from || !hasValidCoordinates(shop)) return null;
  const distKm =
    typeof distancesMap[shop.id] === 'number'
      ? distancesMap[shop.id]
      : haversineDistanceKm(from, { latitude: shop.latitude, longitude: shop.longitude });
  if (!Number.isFinite(distKm) || distKm < 0) return null;
  return Math.max(2, Math.round((distKm / AVG_URBAN_SPEED_KMH) * 60));
}

export function getFastestAvailableSalons(
  shops: readonly ShopWithQueueInfo[],
  userLocation: Coordinates | null,
  distancesMap: Record<string, number>,
  now: Date = new Date()
): FastestSalonEstimate[] {
  const candidates: FastestSalonEstimate[] = [];

  for (const shop of shops) {
    const availability = evaluateShopBookingAvailability(shop, {
      now,
      queueLength: shop.queueLength
    });
    // Exclude closed, paused, or unavailable/stale queues from immediate recommendations
    if (!availability.isOpen || shop.stale || shop.estimatedWaitMinutes < 0) {
      continue;
    }

    const waitMinutes = Math.max(0, shop.estimatedWaitMinutes);
    const travelMinutes = estimateTravelMinutes(userLocation, shop, distancesMap);
    const totalMinutes = (travelMinutes ?? 0) + waitMinutes;

    candidates.push({
      shop,
      travelMinutes,
      waitMinutes,
      totalMinutes
    });
  }

  candidates.sort((a, b) => {
    if (a.totalMinutes !== b.totalMinutes) return a.totalMinutes - b.totalMinutes;
    return a.waitMinutes - b.waitMinutes;
  });

  return candidates;
}
