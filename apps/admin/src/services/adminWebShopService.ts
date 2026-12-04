import { Shop, getSupabaseClient } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';

type ShopTableOps = {
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: Error | null }>;
  };
};

export async function updateWebShopStatus(params: {
  adminId: string;
  shop: Shop;
  nextStatus: Shop['status'];
  reason: string;
}): Promise<Shop> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const shopsTable = supabase.from('shops') as unknown as ShopTableOps;

  const { error } = await shopsTable
    .update({
      status: params.nextStatus,
      updated_at: now
    })
    .eq('id', params.shop.id);

  if (error) throw error;

  await logAdminAction(
    params.adminId,
    `SHOP_${params.nextStatus.toUpperCase()}`,
    'shops',
    params.shop.id,
    {
      shop_name: params.shop.name,
      previous_status: params.shop.status,
      new_status: params.nextStatus,
      reason: params.reason || 'Status modified by admin'
    }
  );

  return {
    ...params.shop,
    status: params.nextStatus,
    updated_at: now
  };
}
