import type { Coordinates } from '../../utils/geo';
import type { Viewport } from './mapResults';

export type CameraTarget =
  | { kind: 'area'; center: Coordinates; radius: number; durationMs: number }
  | { kind: 'shop'; id: string; onlyIfHidden: boolean; durationMs: number };

export function regionFor(center: Coordinates | null, radius: number) {
  if (!center)
    return { latitude: 20.5937, longitude: 78.9629, latitudeDelta: 18, longitudeDelta: 18 };
  const latitudeDelta = (radius * 2.3) / 110;
  return {
    latitude: center.latitude,
    longitude: center.longitude,
    latitudeDelta,
    longitudeDelta: latitudeDelta / Math.max(0.1, Math.cos((center.latitude * Math.PI) / 180))
  };
}

export function selectedSalon<T extends { id: string }>(rows: T[], id: string | null) {
  return rows.find(shop => shop.id === id) ?? rows[0] ?? null;
}

export function isViewport(value: Viewport) {
  return (
    [
      value.latitude,
      value.longitude,
      value.north,
      value.south,
      value.east,
      value.west,
      value.zoom
    ].every(Number.isFinite) &&
    value.north > value.south &&
    value.east !== value.west
  );
}

export function cameraCommand(
  target: CameraTarget,
  selected: (Coordinates & { id: string }) | null,
  motion: boolean
) {
  const durationMs = motion ? target.durationMs : 0;
  if (target.kind === 'area')
    return {
      method: 'animateToRegion' as const,
      payload: { region: regionFor(target.center, target.radius), durationMs }
    };
  // Never replay a stale card after a slow WebView boot or a filter change.
  if (!selected || selected.id !== target.id) return null;
  return {
    method: 'focusShop' as const,
    payload: {
      latitude: selected.latitude,
      longitude: selected.longitude,
      onlyIfHidden: target.onlyIfHidden,
      durationMs
    }
  };
}
