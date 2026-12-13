export interface DeviceLatLng {
  latitude: number;
  longitude: number;
}

export type DeviceLocationFailureReason = 'permission_denied' | 'services_disabled' | 'unavailable';

export type DeviceLocationOutcome =
  | { ok: true; coords: DeviceLatLng }
  | {
      ok: false;
      reason: DeviceLocationFailureReason;
      canAskAgain: boolean;
    };

export interface ExpoLocationAdapter {
  Accuracy: {
    Low: number;
    Balanced: number;
    High?: number;
  };
  requestForegroundPermissionsAsync: () => Promise<{ status: string; canAskAgain?: boolean }>;
  hasServicesEnabledAsync?: () => Promise<boolean>;
  getCurrentPositionAsync: (options?: {
    accuracy?: number;
  }) => Promise<{ coords: { latitude: number; longitude: number } }>;
  getLastKnownPositionAsync?: (options?: {
    maxAge?: number;
    requiredAccuracy?: number;
  }) => Promise<{ coords: { latitude: number; longitude: number } } | null>;
}

interface BrowserGeolocationLike {
  getCurrentPosition: (
    success: (pos: { coords: { latitude: number; longitude: number } }) => void,
    error: (err: { code?: number }) => void,
    options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number }
  ) => void;
}

type GlobalWithBrowserGeo = typeof globalThis & {
  navigator?: { geolocation?: BrowserGeolocationLike };
};

function isFiniteCoord(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Safely parses numeric or numeric-string coordinates without rejecting valid 0 latitude/longitude.
 */
export function parseValidCoordinatePair(rawLat: unknown, rawLng: unknown): DeviceLatLng | null {
  if (rawLat === null || rawLat === undefined || rawLng === null || rawLng === undefined) {
    return null;
  }
  if (typeof rawLat === 'string' && rawLat.trim() === '') return null;
  if (typeof rawLng === 'string' && rawLng.trim() === '') return null;

  const lat = typeof rawLat === 'number' ? rawLat : Number(rawLat);
  const lng = typeof rawLng === 'number' ? rawLng : Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { latitude: lat, longitude: lng };
}

/**
 * Coarsens coordinates to a ~1.1 km neighborhood grid (2 decimal places) so
 * optional customer sharing never transmits or stores precise residential GPS.
 */
export function toApproximateCoordinates(rawLat: unknown, rawLng: unknown): DeviceLatLng | null {
  const parsed = parseValidCoordinatePair(rawLat, rawLng);
  if (!parsed) return null;
  const approxLat = Math.round(parsed.latitude * 100) / 100;
  const approxLng = Math.round(parsed.longitude * 100) / 100;
  return {
    latitude: Object.is(approxLat, -0) ? 0 : approxLat,
    longitude: Object.is(approxLng, -0) ? 0 : approxLng
  };
}

function toLatLng(
  raw: { coords?: { latitude?: unknown; longitude?: unknown } } | null | undefined
): DeviceLatLng | null {
  const lat = raw?.coords?.latitude;
  const lng = raw?.coords?.longitude;
  if (!isFiniteCoord(lat) || !isFiniteCoord(lng)) return null;
  return { latitude: lat, longitude: lng };
}

function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      timerId = setTimeout(() => reject(new Error('Location request timed out')), timeoutMs);
    })
  ]).finally(() => {
    if (timerId !== undefined) clearTimeout(timerId);
  });
}

/**
 * Resolves device coordinates via browser `navigator.geolocation` (Web / Expo Web).
 */
export function getWebBrowserCoordinates(options?: {
  enableHighAccuracy?: boolean;
  timeoutMs?: number;
  maximumAgeMs?: number;
}): Promise<DeviceLocationOutcome> {
  const geolocation = (globalThis as GlobalWithBrowserGeo).navigator?.geolocation;
  if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
    return Promise.resolve({ ok: false, reason: 'unavailable', canAskAgain: true });
  }

  return new Promise(resolve => {
    geolocation.getCurrentPosition(
      pos => {
        const coords = toLatLng(pos);
        if (coords) {
          resolve({ ok: true, coords });
        } else {
          resolve({ ok: false, reason: 'unavailable', canAskAgain: true });
        }
      },
      err => {
        // Error code 1 = PERMISSION_DENIED across standard GeolocationPositionError
        if (err && err.code === 1) {
          resolve({ ok: false, reason: 'permission_denied', canAskAgain: false });
          return;
        }
        resolve({ ok: false, reason: 'unavailable', canAskAgain: true });
      },
      {
        enableHighAccuracy: options?.enableHighAccuracy ?? false,
        timeout: options?.timeoutMs ?? 10_000,
        maximumAge: options?.maximumAgeMs ?? 60_000
      }
    );
  });
}

/**
 * Resilient cross-platform coordinate resolver with permission/service checks,
 * Balanced -> Low accuracy fallback, and guarded last-known position fallback.
 */
export async function resolveDeviceCoordinates(
  locationApi: ExpoLocationAdapter,
  options?: {
    isWeb?: boolean;
    preferHighAccuracy?: boolean;
    highAccuracyTimeoutMs?: number;
    balancedTimeoutMs?: number;
    lowAccuracyTimeoutMs?: number;
    lastKnownMaxAgeMs?: number;
  }
): Promise<DeviceLocationOutcome> {
  const highAccuracyTimeoutMs = options?.highAccuracyTimeoutMs ?? 12_000;
  const balancedTimeoutMs = options?.balancedTimeoutMs ?? 9_000;
  const lowAccuracyTimeoutMs = options?.lowAccuracyTimeoutMs ?? 6_000;
  const lastKnownMaxAgeMs = options?.lastKnownMaxAgeMs ?? 300_000;

  if (options?.isWeb) {
    const webResult = await getWebBrowserCoordinates({
      enableHighAccuracy: Boolean(options?.preferHighAccuracy),
      timeoutMs: options?.preferHighAccuracy ? highAccuracyTimeoutMs : balancedTimeoutMs,
      maximumAgeMs: options?.preferHighAccuracy ? 0 : 60_000
    });
    if (webResult.ok || webResult.reason === 'permission_denied') {
      return webResult;
    }
    try {
      const perm = await locationApi.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        return {
          ok: false,
          reason: 'permission_denied',
          canAskAgain: perm.canAskAgain !== false
        };
      }
      const pos = await runWithTimeout(
        locationApi.getCurrentPositionAsync({
          accuracy:
            options?.preferHighAccuracy && locationApi.Accuracy.High != null
              ? locationApi.Accuracy.High
              : locationApi.Accuracy.Balanced
        }),
        options?.preferHighAccuracy ? highAccuracyTimeoutMs : balancedTimeoutMs
      );
      const coords = toLatLng(pos);
      return coords
        ? { ok: true, coords }
        : { ok: false, reason: 'unavailable', canAskAgain: true };
    } catch {
      return { ok: false, reason: 'unavailable', canAskAgain: true };
    }
  }

  try {
    const permission = await locationApi.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      return {
        ok: false,
        reason: 'permission_denied',
        canAskAgain: permission.canAskAgain !== false
      };
    }

    if (typeof locationApi.hasServicesEnabledAsync === 'function') {
      try {
        const enabled = await locationApi.hasServicesEnabledAsync();
        if (!enabled) {
          return { ok: false, reason: 'services_disabled', canAskAgain: true };
        }
      } catch {
        // Proceed if service status check isn't supported on this device/runtime
      }
    }

    if (options?.preferHighAccuracy && locationApi.Accuracy.High != null) {
      try {
        const high = await runWithTimeout(
          locationApi.getCurrentPositionAsync({ accuracy: locationApi.Accuracy.High }),
          highAccuracyTimeoutMs
        );
        const coords = toLatLng(high);
        if (coords) return { ok: true, coords };
      } catch {
        // Fall through to Balanced -> Low -> cached last-known position
      }
    }

    try {
      const balanced = await runWithTimeout(
        locationApi.getCurrentPositionAsync({ accuracy: locationApi.Accuracy.Balanced }),
        balancedTimeoutMs
      );
      const coords = toLatLng(balanced);
      if (coords) return { ok: true, coords };
    } catch {
      // Fall through to faster Wi-Fi/cell Low accuracy fix
    }

    try {
      const low = await runWithTimeout(
        locationApi.getCurrentPositionAsync({ accuracy: locationApi.Accuracy.Low }),
        lowAccuracyTimeoutMs
      );
      const coords = toLatLng(low);
      if (coords) return { ok: true, coords };
    } catch {
      // Fall through to cached last-known position
    }

    if (typeof locationApi.getLastKnownPositionAsync === 'function') {
      try {
        const lastKnown = await locationApi.getLastKnownPositionAsync({
          maxAge: lastKnownMaxAgeMs
        });
        const coords = toLatLng(lastKnown);
        if (coords) return { ok: true, coords };
      } catch {
        // Guarded against platforms where lastKnown throws
      }
    }

    return { ok: false, reason: 'unavailable', canAskAgain: true };
  } catch {
    return { ok: false, reason: 'unavailable', canAskAgain: true };
  }
}
