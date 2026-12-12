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
    balancedTimeoutMs?: number;
    lowAccuracyTimeoutMs?: number;
    lastKnownMaxAgeMs?: number;
  }
): Promise<DeviceLocationOutcome> {
  const balancedTimeoutMs = options?.balancedTimeoutMs ?? 9_000;
  const lowAccuracyTimeoutMs = options?.lowAccuracyTimeoutMs ?? 6_000;
  const lastKnownMaxAgeMs = options?.lastKnownMaxAgeMs ?? 300_000;

  if (options?.isWeb) {
    const webResult = await getWebBrowserCoordinates({
      enableHighAccuracy: false,
      timeoutMs: balancedTimeoutMs,
      maximumAgeMs: 60_000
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
        locationApi.getCurrentPositionAsync({ accuracy: locationApi.Accuracy.Balanced }),
        balancedTimeoutMs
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
