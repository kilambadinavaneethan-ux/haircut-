import {
  getSupabaseClient,
  type SalonImageSettings,
  type SalonImageStorageStats,
  type SalonImageType
} from '@quickcut/shared';

export async function fetchAdminImagePreviewUrl(
  path: string,
  imageType: SalonImageType = 'logo'
): Promise<string | null> {
  if (!path) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: {
      action: 'admin_preview_url',
      image_type: imageType,
      path
    }
  });
  if (error || !data || typeof data !== 'object') return null;
  return (data as { url?: string | null }).url ?? null;
}

export async function fetchAdminLogoPreviewUrl(path: string): Promise<string | null> {
  return fetchAdminImagePreviewUrl(path, 'logo');
}

export async function moderateSalonImage(
  shopId: string,
  imageType: SalonImageType,
  decision: 'approve' | 'reject' | 'remove' | 'request_replacement',
  reason?: string
): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: {
      action: 'moderate',
      image_type: imageType,
      shop_id: shopId,
      decision,
      reason: reason?.trim() || null
    }
  });

  if (error || (data && typeof data === 'object' && 'error' in data)) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : error?.message || `Unable to moderate salon ${imageType}.`;
    throw new Error(msg);
  }
}

export async function moderateSalonLogo(
  shopId: string,
  decision: 'approve' | 'reject' | 'remove',
  reason?: string
): Promise<void> {
  return moderateSalonImage(shopId, 'logo', decision, reason);
}

export async function fetchAdminSalonImageStorageStats(): Promise<SalonImageStorageStats | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: { action: 'get_storage_stats' }
  });
  if (error || !data || typeof data !== 'object') return null;
  return (data as { stats?: SalonImageStorageStats | null }).stats ?? null;
}

export async function fetchSalonImageSettings(): Promise<SalonImageSettings | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: { action: 'get_settings' }
  });
  if (error || !data || typeof data !== 'object') return null;
  return (data as { settings?: SalonImageSettings | null }).settings ?? null;
}

export async function updateSalonImageSettings(
  settings: Partial<SalonImageSettings>
): Promise<SalonImageSettings> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: { action: 'update_settings', settings }
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : error?.message || 'Unable to update salon image settings.';
    throw new Error(msg);
  }
  return (data as { settings: SalonImageSettings }).settings;
}
