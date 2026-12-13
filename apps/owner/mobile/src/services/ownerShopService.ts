import { getSupabaseClient, Service, Shop } from '@quickcut/shared';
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
      closing_time: values.closing_time || '21:00:00'
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to register shop.');
  }

  const servicesTable = supabase.from('services') as unknown as ShopTableClient<Service>;
  await servicesTable.insert([
    {
      shop_id: data.id,
      name: 'Classic Haircut',
      price: 250,
      avg_minutes: 25,
      is_active: true
    },
    {
      shop_id: data.id,
      name: 'Beard Trim & Shape',
      price: 150,
      avg_minutes: 15,
      is_active: true
    }
  ]);

  return data;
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
