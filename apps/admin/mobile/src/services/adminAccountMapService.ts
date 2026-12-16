import { type CustomerLocationPreference, getSupabaseClient, type Profile } from '@quickcut/shared';

const MAX_DIRECTORY_PROFILES = 600;

export interface AdminAccountMapDirectoryPayload {
  profiles: Profile[];
  customerLocations: CustomerLocationPreference[];
}

function isMissingLocationTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    Boolean(err.message && err.message.includes('customer_location_preferences'))
  );
}

/**
 * Fetches read-only authorized profile fields plus explicitly shared customer
 * approximate locations for the Admin Home Account Overview Map.
 * Intentionally omits private phone numbers, exact GPS, and auth secrets.
 */
export async function fetchAdminMapDirectoryData(): Promise<AdminAccountMapDirectoryPayload> {
  const supabase = getSupabaseClient();

  const [profilesRes, locationsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, role, full_name, phone, gender, avatar_url, customer_code, referral_code, account_state, created_at, updated_at'
      )
      .order('created_at', { ascending: false })
      .range(0, MAX_DIRECTORY_PROFILES - 1),
    supabase
      .from('customer_location_preferences')
      .select(
        'user_id, location_sharing_enabled, approximate_latitude, approximate_longitude, city, district, location_updated_at, created_at, updated_at'
      )
      .eq('location_sharing_enabled', true)
      .not('approximate_latitude', 'is', null)
      .not('approximate_longitude', 'is', null)
      .range(0, MAX_DIRECTORY_PROFILES - 1)
  ]);

  if (profilesRes.error) {
    throw new Error(profilesRes.error.message || 'Could not load account directory locations.');
  }

  let customerLocations: CustomerLocationPreference[] = [];
  if (locationsRes.error) {
    if (!isMissingLocationTableError(locationsRes.error)) {
      throw new Error(locationsRes.error.message || 'Could not load shared customer locations.');
    }
  } else {
    customerLocations = (locationsRes.data as unknown as CustomerLocationPreference[]) || [];
  }

  return {
    profiles: (profilesRes.data as unknown as Profile[]) || [],
    customerLocations
  };
}
