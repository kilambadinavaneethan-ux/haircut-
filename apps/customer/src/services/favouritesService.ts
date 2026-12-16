import {
  type Barber,
  type FavouriteAlertPreference,
  type FavouriteStylistItem,
  getSupabaseClient
} from '@quickcut/shared';
import type { ShopWithQueueInfo } from '../utils/geo';

export interface BookAgainContext {
  shopId: string;
  mode: 'live_queue' | 'appointment';
  serviceNames: string[];
  barberId: string | null;
}

export async function fetchFavouriteSalonIds(customerId: string): Promise<string[] | null> {
  try {
    const { data, error } = await getSupabaseClient()
      .from('customer_favourites')
      .select('shop_id, created_at')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });
    if (error || !data) return null;
    return Array.from(
      new Set((data as Array<{ shop_id: string }>).map(row => row.shop_id).filter(Boolean))
    );
  } catch {
    return null;
  }
}

export async function syncFavouriteSalon(
  customerId: string,
  shopId: string,
  add: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (add) {
    const { error } = await client
      .from('customer_favourites')
      .upsert(
        { customer_id: customerId, shop_id: shopId } as never,
        { onConflict: 'customer_id,shop_id', ignoreDuplicates: true }
      );
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from('customer_favourites')
      .delete()
      .eq('customer_id', customerId)
      .eq('shop_id', shopId);
    if (error) throw new Error(error.message);
  }
}

export async function fetchFavouriteStylists(
  customerId: string,
  shops: readonly ShopWithQueueInfo[]
): Promise<FavouriteStylistItem<ShopWithQueueInfo>[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('customer_favourite_stylists' as never)
    .select('id, barber_id, shop_id, created_at')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });

  if (error || !Array.isArray(data) || data.length === 0) return [];
  const savedRows = data as Array<{
    id: string;
    barber_id: string;
    shop_id: string;
    created_at: string;
  }>;

  const barberIds = Array.from(new Set(savedRows.map(r => r.barber_id)));
  const { data: barberRows } = await client
    .from('barbers')
    .select('*')
    .in('id', barberIds);

  const barbersMap = new Map<string, Barber>();
  if (Array.isArray(barberRows)) {
    for (const b of barberRows as Barber[]) {
      barbersMap.set(b.id, b);
    }
  }

  // Fetch qualified services for saved stylists
  const { data: staffSvcRows } = await client
    .from('staff_services' as never)
    .select('barber_id, service_id')
    .in('barber_id', barberIds);

  const svcIds = Array.from(
    new Set(
      (Array.isArray(staffSvcRows) ? staffSvcRows : [])
        .map(r => (r as { service_id?: string }).service_id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const svcNameMap = new Map<string, string>();
  if (svcIds.length > 0) {
    const { data: svcs } = await client
      .from('services')
      .select('id, name')
      .in('id', svcIds)
      .eq('is_active', true);
    if (Array.isArray(svcs)) {
      for (const s of svcs as Array<{ id: string; name: string }>) {
        svcNameMap.set(s.id, s.name);
      }
    }
  }

  const barberServicesMap = new Map<string, string[]>();
  if (Array.isArray(staffSvcRows)) {
    for (const r of staffSvcRows as Array<{ barber_id: string; service_id: string }>) {
      const name = svcNameMap.get(r.service_id);
      if (!name) continue;
      const list = barberServicesMap.get(r.barber_id) ?? [];
      if (!list.includes(name)) list.push(name);
      barberServicesMap.set(r.barber_id, list);
    }
  }

  const shopsMap = new Map(shops.map(s => [s.id, s]));
  const items: FavouriteStylistItem<ShopWithQueueInfo>[] = [];

  for (const row of savedRows) {
    const barber = barbersMap.get(row.barber_id);
    if (!barber) continue;
    // Always display current verified salon relationship (barber.shop_id)
    const verifiedShop = shopsMap.get(barber.shop_id) ?? null;
    items.push({
      barber,
      shop: verifiedShop,
      savedAt: row.created_at,
      serviceNames: barberServicesMap.get(barber.id) ?? [],
      estimatedWaitMinutes:
        verifiedShop && !(verifiedShop as { is_paused?: boolean }).is_paused
          ? (verifiedShop.estimatedWaitMinutes ?? null)
          : null
    });
  }

  return items;
}

export async function syncFavouriteStylist(
  customerId: string,
  barberId: string,
  shopId: string,
  add: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (add) {
    const { error } = await client
      .from('customer_favourite_stylists' as never)
      .upsert(
        {
          customer_id: customerId,
          barber_id: barberId,
          shop_id: shopId
        } as never,
        { onConflict: 'customer_id,barber_id', ignoreDuplicates: true }
      );
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from('customer_favourite_stylists' as never)
      .delete()
      .eq('customer_id', customerId)
      .eq('barber_id', barberId);
    if (error) throw new Error(error.message);
  }
}

export async function fetchFavouriteAlerts(
  customerId: string
): Promise<Record<string, FavouriteAlertPreference>> {
  const { data, error } = await getSupabaseClient()
    .from('customer_favourite_alerts' as never)
    .select('*')
    .eq('customer_id', customerId);

  if (error || !Array.isArray(data)) return {};
  const map: Record<string, FavouriteAlertPreference> = {};
  for (const row of data as FavouriteAlertPreference[]) {
    map[`${row.target_type}:${row.target_id}`] = row;
  }
  return map;
}

export async function upsertFavouriteAlert(
  customerId: string,
  pref: FavouriteAlertPreference
): Promise<FavouriteAlertPreference> {
  const { data, error } = await getSupabaseClient()
    .from('customer_favourite_alerts' as never)
    .upsert(
      {
        customer_id: customerId,
        target_type: pref.target_type,
        target_id: pref.target_id,
        is_enabled: pref.is_enabled,
        alert_on_open: pref.alert_on_open,
        alert_on_queue_reopen: pref.alert_on_queue_reopen,
        alert_on_short_wait: pref.alert_on_short_wait,
        alert_on_stylist_available: pref.alert_on_stylist_available,
        alert_on_slot_available: pref.alert_on_slot_available,
        updated_at: new Date().toISOString()
      } as never,
      { onConflict: 'customer_id,target_type,target_id' }
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not update availability alert preference.');
  }
  return data as unknown as FavouriteAlertPreference;
}

export async function fetchStartingPricesAndServicesForShops(
  shopIds: readonly string[]
): Promise<{
  startingPriceMap: Record<string, number>;
  serviceNamesMap: Record<string, string[]>;
}> {
  if (shopIds.length === 0) {
    return { startingPriceMap: {}, serviceNamesMap: {} };
  }
  const { data, error } = await getSupabaseClient()
    .from('services')
    .select('shop_id, name, price_paise')
    .in('shop_id', [...shopIds])
    .eq('is_active', true);

  if (error || !Array.isArray(data)) {
    return { startingPriceMap: {}, serviceNamesMap: {} };
  }

  const startingPriceMap: Record<string, number> = {};
  const serviceNamesMap: Record<string, string[]> = {};

  for (const row of data as Array<{ shop_id: string; name: string; price_paise: number }>) {
    if (typeof row.price_paise === 'number' && row.price_paise > 0) {
      const prev = startingPriceMap[row.shop_id];
      if (prev === undefined || row.price_paise < prev) {
        startingPriceMap[row.shop_id] = row.price_paise;
      }
    }
    const list = serviceNamesMap[row.shop_id] ?? [];
    if (row.name && !list.includes(row.name)) list.push(row.name);
    serviceNamesMap[row.shop_id] = list;
  }

  return { startingPriceMap, serviceNamesMap };
}

export async function fetchCompletedBookingShopIds(customerId: string): Promise<Set<string>> {
  const client = getSupabaseClient();
  const [{ data: qRows }, { data: aRows }] = await Promise.all([
    client
      .from('queue_entries')
      .select('shop_id')
      .eq('customer_id', customerId)
      .eq('status', 'completed')
      .limit(50),
    client
      .from('appointments')
      .select('shop_id')
      .eq('customer_id', customerId)
      .eq('status', 'completed')
      .limit(50)
  ]);

  const set = new Set<string>();
  for (const row of (qRows as Array<{ shop_id?: string }> | null) ?? []) {
    if (row.shop_id) set.add(row.shop_id);
  }
  for (const row of (aRows as Array<{ shop_id?: string }> | null) ?? []) {
    if (row.shop_id) set.add(row.shop_id);
  }
  return set;
}

export async function fetchBookAgainContext(
  customerId: string,
  shopId: string
): Promise<BookAgainContext | null> {
  const client = getSupabaseClient();
  const [{ data: qRow }, { data: aRow }] = await Promise.all([
    client
      .from('queue_entries')
      .select('service_name, barber_id, created_at')
      .eq('customer_id', customerId)
      .eq('shop_id', shopId)
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    client
      .from('appointments')
      .select('service_name, barber_id, created_at')
      .eq('customer_id', customerId)
      .eq('shop_id', shopId)
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
  ]);

  const qTyped = qRow as { service_name?: string; barber_id?: string | null; created_at?: string } | null;
  const aTyped = aRow as { service_name?: string; barber_id?: string | null; created_at?: string } | null;

  if (!qTyped && !aTyped) return null;

  const useAppt =
    aTyped && (!qTyped || Date.parse(aTyped.created_at ?? '') > Date.parse(qTyped.created_at ?? ''));
  const chosen = useAppt ? aTyped! : qTyped!;
  const serviceNames = (chosen.service_name || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  return {
    shopId,
    mode: useAppt ? 'appointment' : 'live_queue',
    serviceNames,
    barberId: chosen.barber_id ?? null
  };
}
