import {
  type Appointment,
  Barber,
  Profile,
  QueueEntryWithDetails,
  Service,
  Shop,
  ShopStaff,
  type StaffService,
  fetchShopQueueEntries,
  getSupabaseClient
} from '@quickcut/shared';

export type StaffMemberWithProfile = ShopStaff & { profile?: Profile };

export async function fetchOwnerBaseData(ownerId: string) {
  const db = getSupabaseClient();
  const [shops, profile] = await Promise.all([
    db.from('shops').select('*').eq('owner_id', ownerId).order('created_at', { ascending: false }),
    db.from('profiles').select('*').eq('id', ownerId).maybeSingle()
  ]);
  if (shops.error || profile.error) throw new Error('Could not load your shops and profile.');
  return { shops: (shops.data ?? []) as Shop[], profile: profile.data as Profile | null };
}
export async function fetchOwnerShopScopedData(shopId: string): Promise<{
  services: Service[];
  activeQueueEntries: QueueEntryWithDetails[];
  completedEntries30d: QueueEntryWithDetails[];
  barbers: Barber[];
  staffList: StaffMemberWithProfile[];
  staffServices: StaffService[];
  appointments: Appointment[];
  partialError: string | null;
}> {
  const supabase = getSupabaseClient();
  const thirtyDaysAgoIso = new Date(Date.now() - 366 * 86400000).toISOString();
  const wrapQueueFetch = (promise: Promise<QueueEntryWithDetails[]>) =>
    promise.then(
      data => ({ data, error: null as Error | null }),
      (err: unknown) => ({
        data: [] as QueueEntryWithDetails[],
        error: err instanceof Error ? err : new Error('Failed to load queue entries')
      })
    );

  const [
    servicesRes,
    activeQueueRes,
    completedQueueRes,
    barbersRes,
    staffRes,
    staffSvcRes,
    apptsRes
  ] = await Promise.all([
    supabase.from('services').select('*').eq('shop_id', shopId).order('name'),
    wrapQueueFetch(
      fetchShopQueueEntries({
        shopId,
        statuses: ['waiting', 'in_service']
      })
    ),
    wrapQueueFetch(
      fetchShopQueueEntries({
        shopId,
        statuses: ['completed', 'cancelled', 'no_show'],
        since: thirtyDaysAgoIso,
        orderDesc: true
      })
    ),
    supabase.from('barbers').select('*').eq('shop_id', shopId).order('name'),
    supabase.from('shop_staff').select('*, profile:profiles(*)').eq('shop_id', shopId),
    supabase.from('staff_services').select('*').eq('shop_id', shopId).eq('is_active', true),
    supabase
      .from('appointments')
      .select('*')
      .eq('shop_id', shopId)
      .in('appointment_status', ['pending_payment', 'confirmed', 'checked_in', 'in_service'])
      .gte('appointment_end', new Date(Date.now() - 24 * 3600_000).toISOString())
      .order('appointment_start', { ascending: true })
      .limit(60)
  ]);

  const firstQueryErr =
    servicesRes.error ||
    activeQueueRes.error ||
    completedQueueRes.error ||
    barbersRes.error ||
    staffRes.error;

  const completedRows = (completedQueueRes.data as unknown as QueueEntryWithDetails[]) || [];

  return {
    services: (servicesRes.data as Service[]) || [],
    activeQueueEntries: (activeQueueRes.data as unknown as QueueEntryWithDetails[]) || [],
    completedEntries30d: completedRows,
    barbers: (barbersRes.data as Barber[]) || [],
    staffList: (staffRes.data as unknown as StaffMemberWithProfile[]) || [],
    staffServices: (staffSvcRes.data as unknown as StaffService[]) || [],
    appointments: (apptsRes.data as unknown as Appointment[]) || [],

    partialError: firstQueryErr
      ? firstQueryErr.message || 'Some shop data failed to load. Tap Retry to refresh.'
      : null
  };
}

export function subscribeToOwnerShopQueue(
  shopId: string,
  onChange: () => void,
  onStatusChange: (isLive: boolean) => void
): () => void {
  const supabase = getSupabaseClient();
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const channel = supabase
    .channel(`owner-queue-${shopId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'queue_entries',
        filter: `shop_id=eq.${shopId}`
      },
      () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(onChange, 500);
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'appointments',
        filter: `shop_id=eq.${shopId}`
      },
      () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(onChange, 500);
      }
    )
    .subscribe(status => {
      onStatusChange(status === 'SUBSCRIBED');
    });

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    onStatusChange(false);
    void supabase.removeChannel(channel);
  };
}
