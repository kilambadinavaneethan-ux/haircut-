import {
  callSupabaseRpc,
  getSupabaseClient,
  type SalonFacilities,
  type SalonType,
  Shop
} from '@quickcut/shared';
import type { LatLngPoint } from './ownerAuthService';

interface ShopTableClient<TRow> {
  insert: (values: Record<string, unknown> | Record<string, unknown>[]) => {
    select: () => {
      single: () => Promise<{
        data: TRow | null;
        error: { message?: string } | null;
      }>;
    };
  } & Promise<{ error: { message?: string } | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (
      col: string,
      val: string
    ) => {
      eq: (
        col2: string,
        val2: string
      ) => {
        select: () => {
          single: () => Promise<{
            data: TRow | null;
            error: { message?: string } | null;
          }>;
        };
      };
    } & Promise<{ error: { message?: string } | null }>;
  };
}

export async function createOwnerShop(
  ownerId: string,
  values: {
    name: string;
    salon_type?: SalonType | null;
    address: string;
    phone: string | null;
    opening_time?: string;
    closing_time?: string;
    latitude: number | null;
    longitude: number | null;
  }
): Promise<Shop> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as ShopTableClient<Shop>;
  const nowIso = new Date().toISOString();

  const { data, error } = await shopsTable
    .insert({
      owner_id: ownerId,
      name: values.name,
      address: values.address,
      phone: values.phone,
      latitude: values.latitude,
      longitude: values.longitude,
      status: 'pending',
      is_queue_paused: false,
      opening_time: values.opening_time || '09:00:00',
      closing_time: values.closing_time || '21:00:00',
      salon_type: values.salon_type ?? null,
      salon_type_confirmed: Boolean(values.salon_type),
      salon_type_updated_at: values.salon_type ? nowIso : null
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to register shop.');
  }

  return data;
}

export async function fetchOwnerShopFacilities(shopId: string): Promise<SalonFacilities | null> {
  try {
    const { data, error } = await getSupabaseClient()
      .from('salon_facilities')
      .select('*')
      .eq('shop_id', shopId)
      .maybeSingle();
    if (error || !data) return null;
    return data as SalonFacilities;
  } catch {
    return null;
  }
}

export async function saveOwnerSalonProfileAndFacilities(
  shopId: string,
  payload: {
    salon_type?: SalonType | null;
    salon_description?: string | null;
    supports_live_queue?: boolean;
    supports_appointments?: boolean;
    supports_walkins?: boolean;
    private_room_available?: boolean;
    accepts_cash?: boolean;
    accepts_upi?: boolean;
    facilities?: Record<string, boolean>;
  }
): Promise<{ salon_type?: string | null; pending_salon_type?: string | null }> {
  const { data, error } = await callSupabaseRpc<{
    salon_type?: string | null;
    pending_salon_type?: string | null;
  }>('owner_set_salon_profile_and_facilities', {
    p_shop_id: shopId,
    p_payload: payload
  });
  if (error) {
    const msg =
      typeof error === 'object' && error && 'message' in error
        ? String((error as { message?: string }).message)
        : 'Could not save salon profile and facilities';
    throw new Error(msg);
  }
  return data ?? {};
}

export async function toggleOwnerShopQueuePaused(
  shopId: string,
  nextState: boolean
): Promise<void> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as ShopTableClient<Shop>;
  const { error } = await shopsTable
    .update({
      is_queue_paused: nextState,
      updated_at: new Date().toISOString()
    })
    .eq('id', shopId);

  if (error) {
    throw new Error(error.message || 'Failed to toggle queue.');
  }
}

export async function updateOwnerShopDetails(
  shopId: string,
  ownerId: string,
  values: {
    name: string;
    address: string;
    phone: string | null;
    opening_time: string;
    closing_time: string;
    city?: string | null;
    district?: string | null;
    queue_capacity?: number | null;
    emergency_closed?: boolean;
    offer_label?: string | null;
    weekly_holidays?: number[];
  }
): Promise<Shop> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as ShopTableClient<Shop>;
  const { data, error } = await shopsTable
    .update({
      name: values.name,
      address: values.address,
      phone: values.phone,
      opening_time: values.opening_time,
      closing_time: values.closing_time,
      ...(values.city !== undefined ? { city: values.city } : {}),
      ...(values.district !== undefined ? { district: values.district } : {}),
      ...(values.queue_capacity !== undefined ? { queue_capacity: values.queue_capacity } : {}),
      ...(values.emergency_closed !== undefined
        ? { emergency_closed: values.emergency_closed }
        : {}),
      ...(values.offer_label !== undefined ? { offer_label: values.offer_label } : {}),
      ...(values.weekly_holidays !== undefined ? { weekly_holidays: values.weekly_holidays } : {}),
      updated_at: new Date().toISOString()
    })
    .eq('id', shopId)
    .eq('owner_id', ownerId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not update shop details.');
  }
  return data;
}

export async function updateOwnerShopLocation(
  shopId: string,
  ownerId: string,
  coords: LatLngPoint
): Promise<Shop> {
  const supabase = getSupabaseClient();
  const shopsTable = supabase.from('shops') as unknown as ShopTableClient<Shop>;
  const { data, error } = await shopsTable
    .update({
      latitude: coords.latitude,
      longitude: coords.longitude,
      updated_at: new Date().toISOString()
    })
    .eq('id', shopId)
    .eq('owner_id', ownerId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not save shop location.');
  }
  return data;
}
