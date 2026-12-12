import type { QueueSnapshot } from './queueState';
import { Linking, Platform } from 'react-native';
import { formatShopTime12h, parseShopTimeToMinutes, type Shop } from '@quickcut/shared';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface ShopWithQueueInfo extends Shop, QueueSnapshot {
  minPrice?: number;
}

const EARTH_RADIUS_KM = 6371;
const AVERAGE_TRAVEL_SPEED_KMH = 25;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Type guard verifying a shop has non-null, finite map coordinates.
 */
export function hasValidCoordinates<T extends Pick<Shop, 'latitude' | 'longitude'>>(
  shop: T
): shop is T & { latitude: number; longitude: number } {
  return (
    typeof shop.latitude === 'number' &&
    Number.isFinite(shop.latitude) &&
    typeof shop.longitude === 'number' &&
    Number.isFinite(shop.longitude)
  );
}

/**
 * Computes straight-line distance in kilometers between two coordinates via Haversine.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_KM * c;
}

/**
 * Estimates travel minutes from straight-line distance assuming 25 km/h urban speed.
 */
export function estimateTravelMinutes(distanceKm: number): number {
  return Math.max(1, Math.round((distanceKm / AVERAGE_TRAVEL_SPEED_KMH) * 60));
}

/**
 * Formats distance and approximate ETA as e.g. "1.7 km direct · est. 4 min".
 */
export function formatDistanceAndEta(distanceKm: number, unit: 'km' | 'mi' = 'km'): string {
  const etaMins = estimateTravelMinutes(distanceKm);
  if (unit === 'mi') {
    const miles = distanceKm * 0.621371;
    return `${miles.toFixed(1)} mi direct · est. ${etaMins} min`;
  }
  return `${distanceKm.toFixed(1)} km direct · est. ${etaMins} min`;
}

/**
 * Formats "09:00:00" or "21:00:00" into "9:00 am" / "9:00 pm".
 */
export function formatTime12h(timeStr: string | null | undefined): string {
  return formatShopTime12h(timeStr);
}

/**
 * Returns true if the current local time is within the shop's opening and closing hours.
 */
export function isShopWithinHours(
  shop: Pick<Shop, 'opening_time' | 'closing_time'>,
  now: Date = new Date()
): boolean {
  const openMins = parseShopTimeToMinutes(shop.opening_time);
  const closeMins = parseShopTimeToMinutes(shop.closing_time);
  if (openMins === null || closeMins === null) return true;

  const nowMins = now.getHours() * 60 + now.getMinutes();
  if (closeMins >= openMins) {
    return nowMins >= openMins && nowMins < closeMins;
  }
  return nowMins >= openMins || nowMins < closeMins;
}

/**
 * Returns true when the shop is within operating hours and its queue is not paused.
 */
export function isShopOpenNow(
  shop: Pick<Shop, 'opening_time' | 'closing_time' | 'is_queue_paused'>,
  now: Date = new Date()
): boolean {
  return !shop.is_queue_paused && isShopWithinHours(shop, now);
}

/**
 * Opens external Maps app (Apple Maps on iOS, Geo intent on Android, Google Maps web fallback).
 */
export function openShopDirections(
  shop: Pick<Shop, 'name' | 'address' | 'latitude' | 'longitude'>
): void {
  if (hasValidCoordinates(shop)) {
    const lat = shop.latitude;
    const lng = shop.longitude;
    const label = encodeURIComponent(shop.name);
    const webFallback = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    const url =
      Platform.select({
        ios: `maps:0,0?q=${label}@${lat},${lng}`,
        android: `geo:0,0?q=${lat},${lng}(${label})`
      }) || webFallback;

    Linking.openURL(url).catch(() => {
      Linking.openURL(webFallback).catch(() => undefined);
    });
    return;
  }

  const query = encodeURIComponent(`${shop.name} ${shop.address}`.trim());
  Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`).catch(
    () => undefined
  );
}

/**
 * Map view uses OpenFreeMap / MapLibre inside react-native-webview on iOS and Android,
 * requiring no native Google Maps API key in Expo Go or standalone builds.
 */
export function isMapViewSupported(): boolean {
  return Platform.OS !== 'web';
}
