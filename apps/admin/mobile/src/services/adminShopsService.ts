import { Shop, getSupabaseClient } from '@quickcut/shared';
import { ShopDetailStats } from '../constants/admin';
import { getLocalMidnightIso } from '../utils/adminUtils';

interface TableMutationClient {
  insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
  };
}

export async function fetchShopDetailStats(shop: Shop): Promise<ShopDetailStats> {
  const supabase = getSupabaseClient();
  const thirtyDaysIso = getLocalMidnightIso(29);

  const [ownerRes, svcRes, barberRes, completedRes] = await Promise.all([
    supabase.from('profiles').select('full_name, phone').eq('id', shop.owner_id).maybeSingle(),
    supabase.from('services').select('id, is_active').eq('shop_id', shop.id),
    supabase.from('barbers').select('id', { count: 'exact', head: true }).eq('shop_id', shop.id),
    supabase
      .from('queue_entries')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', shop.id)
      .eq('status', 'completed')
      .gte('completed_at', thirtyDaysIso)
  ]);

  const ownerRow = ownerRes.data as unknown as {
    full_name?: string;
    phone?: string | null;
  } | null;
  const svcs = (svcRes.data as unknown as { id: string; is_active: boolean }[]) || [];

  return {
    ownerName: ownerRow?.full_name || 'Shop Owner',
    ownerPhone: ownerRow?.phone ?? null,
    servicesTotal: svcs.length,
    servicesActive: svcs.filter(s => s.is_active).length,
    staffCount: barberRes.count ?? 0,
    completed30d: completedRes.count ?? 0
  };
}

export async function updateShopStatusWithAudit(params: {
  shop: Shop;
  status: 'approved' | 'suspended';
  adminId?: string;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as TableMutationClient;

  const { error } = await shopsTable
    .update({
      status: params.status,
      updated_at: new Date().toISOString()
    })
    .eq('id', params.shop.id);

  if (error) {
    throw new Error(
      error.message || `Failed to ${params.status === 'approved' ? 'approve' : 'suspend'} shop.`
    );
  }

  const auditTable = supabase.from('audit_logs') as unknown as TableMutationClient;
  await auditTable.insert({
    user_id: params.adminId,
    action: params.status === 'approved' ? 'SHOP_APPROVED' : 'SHOP_SUSPENDED',
    entity_type: 'shops',
    entity_id: params.shop.id,
    payload: { shop_name: params.shop.name, status: params.status }
  });
}

export async function setShopQueuePaused(shopId: string, nextPaused: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as TableMutationClient;
  const { error } = await shopsTable
    .update({
      is_queue_paused: nextPaused,
      updated_at: new Date().toISOString()
    })
    .eq('id', shopId);

  if (error) {
    throw new Error(error.message || 'Failed to toggle queue.');
  }
}
