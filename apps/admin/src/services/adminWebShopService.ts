import { callSupabaseRpc, SalonType, Shop, getSupabaseClient } from '@quickcut/shared';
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

export async function approveWebSalonTypeChange(params: {
  adminId: string;
  shop: Shop;
  approved: boolean;
  nextSalonType?: SalonType;
}): Promise<Shop> {
  const { error } = await callSupabaseRpc('admin_approve_salon_type', {
    p_shop_id: params.shop.id,
    p_approved: params.approved,
    p_salon_type: params.nextSalonType ?? params.shop.pending_salon_type ?? params.shop.salon_type,
    p_note: params.approved ? 'Approved by admin web dashboard' : 'Rejected by admin web dashboard'
  });
  if (error) throw error;

  await logAdminAction(
    params.adminId,
    params.approved ? 'SALON_TYPE_APPROVED' : 'SALON_TYPE_REJECTED',
    'shops',
    params.shop.id,
    {
      shop_name: params.shop.name,
      pending_salon_type: params.shop.pending_salon_type,
      approved: params.approved
    }
  );

  const now = new Date().toISOString();
  return {
    ...params.shop,
    salon_type: params.approved
      ? (params.nextSalonType ?? params.shop.pending_salon_type ?? params.shop.salon_type)
      : params.shop.salon_type,
    pending_salon_type: null,
    salon_type_confirmed: params.approved ? true : params.shop.salon_type_confirmed,
    salon_type_updated_at: now,
    updated_at: now
  };
}
