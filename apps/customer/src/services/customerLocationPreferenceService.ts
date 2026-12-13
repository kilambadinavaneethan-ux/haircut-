import { Platform } from 'react-native';
import {
  type CustomerLocationPreference,
  type Database,
  type DeviceLocationFailureReason,
  type ExpoLocationAdapter,
  getSupabaseClient,
  parseValidCoordinatePair,
  resolveDeviceCoordinates
} from '@quickcut/shared';

type CustomerLocPrefInsert =
  Database['public']['Tables']['customer_location_preferences']['Insert'];

interface LocationPrefMutationClient {
  from: (table: 'customer_location_preferences') => {
    upsert: (
      values: CustomerLocPrefInsert,
      options: { onConflict: string }
    ) => {
      select: (columns: string) => {
        single: () => Promise<{
          data: CustomerLocationPreference | null;
          error: { code?: string; message?: string } | null;
        }>;
      };
    };
  };
}

export interface ReverseGeocodableLocationAdapter extends ExpoLocationAdapter {
  reverseGeocodeAsync?: (location: { latitude: number; longitude: number }) => Promise<
    Array<{
      city?: string | null;
      district?: string | null;
      subregion?: string | null;
      region?: string | null;
    }>
  >;
}

export type CustomerLocationSyncOutcome =
  | { ok: true; preference: CustomerLocationPreference }
  | {
      ok: false;
      reason: DeviceLocationFailureReason | 'save_failed';
      canAskAgain?: boolean;
      message: string;
    };

function isMissingPreferenceTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    Boolean(err.message && err.message.includes('customer_location_preferences'))
  );
}

export async function fetchMyLocationPreference(
  userId: string
): Promise<CustomerLocationPreference | null> {
  if (!userId) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('customer_location_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isMissingPreferenceTableError(error)) {
      return null;
    }
    throw new Error(error.message || 'Could not load location sharing preference.');
  }

  return (data as unknown as CustomerLocationPreference | null) ?? null;
}

async function resolveAreaLabels(
  locationApi: ReverseGeocodableLocationAdapter,
  latitude: number,
  longitude: number
): Promise<{ city: string | null; district: string | null }> {
  if (Platform.OS === 'web' || typeof locationApi.reverseGeocodeAsync !== 'function') {
    return { city: null, district: null };
  }
  try {
    const places = await locationApi.reverseGeocodeAsync({
      latitude,
      longitude
    });
    const first = places?.[0];
    if (!first) return { city: null, district: null };
    const city = (first.city || first.subregion || '').trim() || null;
    const district = (first.district || first.subregion || first.region || '').trim() || null;
    return { city, district };
  } catch {
    return { city: null, district: null };
  }
}

export async function enableAndSyncExactLocation(
  userId: string,
  locationApi: ReverseGeocodableLocationAdapter
): Promise<CustomerLocationSyncOutcome> {
  const outcome = await resolveDeviceCoordinates(locationApi, {
    isWeb: Platform.OS === 'web',
    preferHighAccuracy: true
  });

  if (!outcome.ok) {
    const message =
      outcome.reason === 'permission_denied'
        ? 'Allow foreground location access to share your exact location.'
        : outcome.reason === 'services_disabled'
          ? 'Turn on device location services to refresh your exact location.'
          : 'Unable to determine your exact location right now.';
    return {
      ok: false,
      reason: outcome.reason,
      canAskAgain: outcome.canAskAgain,
      message
    };
  }

  const exactCoords = parseValidCoordinatePair(outcome.coords.latitude, outcome.coords.longitude);
  if (!exactCoords) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Received invalid coordinates from device.'
    };
  }

  const area = await resolveAreaLabels(locationApi, exactCoords.latitude, exactCoords.longitude);
  const nowIso = new Date().toISOString();
  const client = getSupabaseClient() as unknown as LocationPrefMutationClient;

  const { data, error } = await client
    .from('customer_location_preferences')
    .upsert(
      {
        user_id: userId,
        location_sharing_enabled: true,
        approximate_latitude: exactCoords.latitude,
        approximate_longitude: exactCoords.longitude,
        city: area.city,
        district: area.district,
        location_updated_at: nowIso
      },
      { onConflict: 'user_id' }
    )
    .select('*')
    .single();

  if (error || !data) {
    return {
      ok: false,
      reason: 'save_failed',
      message: error?.message || 'Could not save location sharing preference.'
    };
  }

  return {
    ok: true,
    preference: data as unknown as CustomerLocationPreference
  };
}

export async function disableLocationSharing(userId: string): Promise<CustomerLocationPreference> {
  const client = getSupabaseClient() as unknown as LocationPrefMutationClient;
  const { data, error } = await client
    .from('customer_location_preferences')
    .upsert(
      {
        user_id: userId,
        location_sharing_enabled: false,
        approximate_latitude: null,
        approximate_longitude: null,
        city: null,
        district: null,
        location_updated_at: null
      },
      { onConflict: 'user_id' }
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not disable location sharing.');
  }

  return data as unknown as CustomerLocationPreference;
}

/**
 * Updates exact GPS location once on app open by default (or when enabled).
 * Respects explicit opt-out when location_sharing_enabled is saved as false.
 */
export async function syncExactLocationIfEnabled(
  userId: string,
  locationApi: ReverseGeocodableLocationAdapter
): Promise<CustomerLocationPreference | null> {
  try {
    const existing = await fetchMyLocationPreference(userId);
    if (existing && existing.location_sharing_enabled === false) {
      return existing;
    }
    const res = await enableAndSyncExactLocation(userId, locationApi);
    return res.ok ? res.preference : existing;
  } catch {
    return null;
  }
}
