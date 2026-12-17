import { getSupabaseClient } from '@quickcut/shared';

export async function fetchAdminLogoPreviewUrl(path: string): Promise<string | null> {
  if (!path) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: {
      action: 'admin_preview_url',
      path
    }
  });
  if (error || !data || typeof data !== 'object') return null;
  return (data as { url?: string | null }).url ?? null;
}

export async function moderateSalonLogo(
  shopId: string,
  decision: 'approve' | 'reject' | 'remove',
  reason?: string
): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: {
      action: 'moderate',
      shop_id: shopId,
      decision,
      reason: reason?.trim() || null
    }
  });

  if (error || (data && typeof data === 'object' && 'error' in data)) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : error?.message || 'Unable to moderate salon logo.';
    throw new Error(msg);
  }
}
