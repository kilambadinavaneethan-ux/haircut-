import {
  getSupabaseClient,
  parseSalonImageEdgeError,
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
  if (error) {
    await parseSalonImageEdgeError(error, { action: 'admin_preview_url', imageType });
    return null;
  }
  if (!data || typeof data !== 'object') return null;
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

  if (error) {
    throw await parseSalonImageEdgeError(error, { action: `moderate:${decision}`, imageType });
  }

  if (data && typeof data === 'object' && 'error' in data) {
    throw await parseSalonImageEdgeError(
      {
        message: String(
          (data as { error?: unknown }).error ?? `Unable to moderate salon ${imageType}.`
        ),
        context: { status: 400, text: async () => JSON.stringify(data) }
      },
      { action: `moderate:${decision}`, imageType }
    );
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
  if (error) {
    await parseSalonImageEdgeError(error, { action: 'get_storage_stats' });
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  return (data as { stats?: SalonImageStorageStats | null }).stats ?? null;
}

export async function fetchSalonImageSettings(): Promise<SalonImageSettings | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: { action: 'get_settings' }
  });
  if (error) {
    await parseSalonImageEdgeError(error, { action: 'get_settings' });
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  return (data as { settings?: SalonImageSettings | null }).settings ?? null;
}

export async function updateSalonImageSettings(
  settings: Partial<SalonImageSettings>
): Promise<SalonImageSettings> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: { action: 'update_settings', settings }
  });
  if (error) {
    throw await parseSalonImageEdgeError(error, { action: 'update_settings' });
  }
  if (data && typeof data === 'object' && 'error' in data) {
    throw await parseSalonImageEdgeError(
      {
        message: String(
          (data as { error?: unknown }).error ?? 'Unable to update salon image settings.'
        ),
        context: { status: 400, text: async () => JSON.stringify(data) }
      },
      { action: 'update_settings' }
    );
  }
  return (data as { settings: SalonImageSettings }).settings;
}
