import {
  callSupabaseRpc,
  getSupabaseClient,
  parseAndFormatShopTime,
  type SalonFacilities,
  type SalonType,
  type ServiceAudience,
  Shop
} from '@quickcut/shared';

export interface SubmitShopInput {
  ownerId: string;
  name: string;
  salonType?: SalonType | null;
  address: string;
  phone: string | null;
  openingTime: string;
  closingTime: string;
  latitude: number;
  longitude: number;
}

export interface UpdateShopInput {
  shopId: string;
  ownerId: string;
  name: string;
  address: string;
  phone: string | null;
  openingTime: string;
  closingTime: string;
  city?: string | null;
  district?: string | null;
  queueCapacity?: number | null;
  emergencyClosed?: boolean;
  offerLabel?: string | null;
  weeklyHolidays?: number[];
}

export async function submitNewShop(input: SubmitShopInput): Promise<Shop> {
  const supabase = getSupabaseClient();
  const normalizedOpen = parseAndFormatShopTime(input.openingTime) || '09:00:00';
  const normalizedClose = parseAndFormatShopTime(input.closingTime) || '21:00:00';
  const nowIso = new Date().toISOString();
  const { data, error } = await (
    supabase.from('shops') as unknown as {
      insert: (payload: Record<string, unknown>) => {
        select: (cols: string) => {
          single: () => Promise<{ data: unknown; error: Error | null }>;
        };
      };
    }
  )
    .insert({
      owner_id: input.ownerId,
      name: input.name,
      address: input.address,
      phone: input.phone,
      opening_time: normalizedOpen,
      closing_time: normalizedClose,
      latitude: input.latitude,
      longitude: input.longitude,
      salon_type: input.salonType ?? null,
      salon_type_confirmed: Boolean(input.salonType),
      salon_type_updated_at: input.salonType ? nowIso : null,
      status: 'pending'
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as Shop;
}

export async function fetchOwnerWebFacilities(shopId: string): Promise<SalonFacilities | null> {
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

export async function saveOwnerWebSalonProfileAndFacilities(
  shopId: string,
  payload: {
    salon_type?: SalonType | null;
    salon_description?: string | null;
    supports_live_queue?: boolean;
    supports_appointments?: boolean;
    supports_walkins?: boolean;
    private_room_available?: boolean;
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
    throw error instanceof Error
      ? error
      : new Error('Could not save salon profile and facilities.');
  }
  return data ?? {};
}

export async function updateOwnerShop(input: UpdateShopInput): Promise<Shop> {
  const supabase = getSupabaseClient();
  const normalizedOpen = parseAndFormatShopTime(input.openingTime);
  const normalizedClose = parseAndFormatShopTime(input.closingTime);

  if (!normalizedOpen) {
    throw new Error('Please enter a valid opening time.');
  }
  if (!normalizedClose) {
    throw new Error('Please enter a valid closing time.');
  }

  const { data, error } = await (
    supabase.from('shops') as unknown as {
      update: (payload: Record<string, unknown>) => {
        eq: (
          col: string,
          val: string
        ) => {
          eq: (
            col2: string,
            val2: string
          ) => {
            select: (cols: string) => {
              single: () => Promise<{ data: unknown; error: Error | null }>;
            };
          };
        };
      };
    }
  )
    .update({
      name: input.name,
      address: input.address,
      phone: input.phone,
      opening_time: normalizedOpen,
      closing_time: normalizedClose,
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.district !== undefined ? { district: input.district } : {}),
      ...(input.queueCapacity !== undefined ? { queue_capacity: input.queueCapacity } : {}),
      ...(input.emergencyClosed !== undefined ? { emergency_closed: input.emergencyClosed } : {}),
      ...(input.offerLabel !== undefined ? { offer_label: input.offerLabel } : {}),
      ...(input.weeklyHolidays !== undefined ? { weekly_holidays: input.weeklyHolidays } : {}),
      updated_at: new Date().toISOString()
    })
    .eq('id', input.shopId)
    .eq('owner_id', input.ownerId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Shop;
}

export async function setOwnerShopQueuePaused(
  shopId: string,
  ownerId: string,
  isPaused: boolean
): Promise<Shop> {
  const supabase = getSupabaseClient();
  const { data, error } = await (
    supabase.from('shops') as unknown as {
      update: (payload: Record<string, unknown>) => {
        eq: (
          col: string,
          val: string
        ) => {
          eq: (
            col2: string,
            val2: string
          ) => {
            select: (cols: string) => {
              single: () => Promise<{ data: unknown; error: Error | null }>;
            };
          };
        };
      };
    }
  )
    .update({
      is_queue_paused: isPaused,
      updated_at: new Date().toISOString()
    })
    .eq('id', shopId)
    .eq('owner_id', ownerId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Shop;
}

export async function saveShopService(params: {
  shopId: string;
  serviceId?: string;
  name: string;
  price: number;
  avgMinutes: number;
  isActive: boolean;
  serviceAudience?: ServiceAudience;
  supportsLiveQueue?: boolean;
  supportsAppointments?: boolean;
  requiredResource?: string | null;
}): Promise<void> {
  const supabase = getSupabaseClient();

  if (params.serviceId) {
    const { error } = await (
      supabase.from('services') as unknown as {
        update: (payload: Record<string, unknown>) => {
          eq: (col: string, val: string) => Promise<{ error: Error | null }>;
        };
      }
    )
      .update({
        name: params.name,
        price: params.price,
        avg_minutes: params.avgMinutes,
        is_active: params.isActive,
        ...(params.serviceAudience ? { service_audience: params.serviceAudience } : {}),
        ...(params.supportsLiveQueue !== undefined
          ? { supports_live_queue: params.supportsLiveQueue }
          : {}),
        ...(params.supportsAppointments !== undefined
          ? { supports_appointments: params.supportsAppointments }
          : {}),
        ...(params.requiredResource !== undefined
          ? { required_resource: params.requiredResource }
          : {})
      })
      .eq('id', params.serviceId);

    if (error) throw error;
    return;
  }

  const { error } = await (
    supabase.from('services') as unknown as {
      insert: (payload: Record<string, unknown>) => Promise<{ error: Error | null }>;
    }
  ).insert({
    shop_id: params.shopId,
    name: params.name,
    price: params.price,
    avg_minutes: params.avgMinutes,
    is_active: params.isActive,
    service_audience: params.serviceAudience ?? 'all',
    supports_live_queue: params.supportsLiveQueue ?? true,
    supports_appointments: params.supportsAppointments ?? true,
    required_resource: params.requiredResource ?? null
  });

  if (error) throw error;
}

export async function deleteShopService(serviceId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await (
    supabase.from('services') as unknown as {
      delete: () => {
        eq: (col: string, val: string) => Promise<{ error: Error | null }>;
      };
    }
  )
    .delete()
    .eq('id', serviceId);

  if (error) throw error;
}
