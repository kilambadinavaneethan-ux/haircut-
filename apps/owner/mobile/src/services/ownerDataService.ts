import {
  Barber,
  PlatformSettings,
  Profile,
  QueueEntryWithDetails,
  Service,
  Shop,
  ShopStaff,
  fetchShopQueueEntries,
  getCommissionSummary,
  getPlatformSettings,
  getSupabaseClient
} from '@quickcut/shared';

export type StaffMemberWithProfile = ShopStaff & { profile?: Profile };

export const SEED_ALEX_SHOP: Shop = {
  id: '10000000-0000-0000-0000-000000000001',
  owner_id: '00000000-0000-0000-0000-000000000002',
  name: 'Crown & Blade Barbershop',
  address: '42 Brigade Road, Indiranagar, Bengaluru',
  phone: '+91 80 4123 4567',
  latitude: 12.9716,
  longitude: 77.5946,
  status: 'approved',
  is_queue_paused: false,
  opening_time: '09:00:00',
  closing_time: '21:00:00',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};

function getThirtyDaysStartIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29).toISOString();
}

export async function fetchOwnerBaseData(
  ownerId: string,
  ownerEmail: string
): Promise<{
  shops: Shop[];
  profile: Profile | null;
  platformSettings: PlatformSettings;
  usedAlexFallback: boolean;
}> {
  const supabase = getSupabaseClient();
  const [shopsRes, profileRes, settingsRes] = await Promise.all([
    supabase
      .from('shops')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false }),
    supabase.from('profiles').select('*').eq('id', ownerId).maybeSingle(),
    getPlatformSettings()
  ]);

  const profile = (profileRes.data as Profile | null) ?? null;

  if (shopsRes.error) {
    if (ownerEmail === 'owner.alex@quickcut.com') {
      return {
        shops: [SEED_ALEX_SHOP],
        profile,
        platformSettings: settingsRes,
        usedAlexFallback: true
      };
    }
    throw new Error(shopsRes.error.message || 'Could not load your shops.');
  }

  const loadedShops = (shopsRes.data as unknown as Shop[]) || [];
  if (loadedShops.length === 0 && ownerEmail === 'owner.alex@quickcut.com') {
    return {
      shops: [SEED_ALEX_SHOP],
      profile,
      platformSettings: settingsRes,
      usedAlexFallback: true
    };
  }

  return {
    shops: loadedShops,
    profile,
    platformSettings: settingsRes,
    usedAlexFallback: false
  };
}

export async function fetchOwnerShopScopedData(shopId: string): Promise<{
  services: Service[];
  activeQueueEntries: QueueEntryWithDetails[];
  completedEntries30d: QueueEntryWithDetails[];
  barbers: Barber[];
  staffList: StaffMemberWithProfile[];
  commissionThisMonth: number;
  partialError: string | null;
}> {
  const supabase = getSupabaseClient();
  const thirtyDaysAgoIso = getThirtyDaysStartIso();
  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const wrapQueueFetch = (promise: Promise<QueueEntryWithDetails[]>) =>
    promise.then(
      data => ({ data, error: null as Error | null }),
      (err: unknown) => ({
        data: [] as QueueEntryWithDetails[],
        error: err instanceof Error ? err : new Error('Failed to load queue entries')
      })
    );

  const [servicesRes, activeQueueRes, completedQueueRes, barbersRes, staffRes, commissionRes] =
    await Promise.all([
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
          statuses: ['completed'],
          since: thirtyDaysAgoIso,
          orderDesc: true
        })
      ),
      supabase.from('barbers').select('*').eq('shop_id', shopId).order('name'),
      supabase.from('shop_staff').select('*, profile:profiles(*)').eq('shop_id', shopId),
      getCommissionSummary(currentMonthStr, shopId)
    ]);

  const firstQueryErr =
    servicesRes.error ||
    activeQueueRes.error ||
    completedQueueRes.error ||
    barbersRes.error ||
    staffRes.error;

  const completedRows = (completedQueueRes.data as unknown as QueueEntryWithDetails[]) || [];

  let commissionThisMonth: number;
  if (commissionRes.success) {
    commissionThisMonth = commissionRes.total_commission;
  } else {
    const monthStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const fallbackTotal = completedRows
      .filter(row => {
        const ts = new Date(row.completed_at || row.updated_at || row.created_at).getTime();
        return !Number.isNaN(ts) && ts >= monthStartMs;
      })
      .reduce((sum, row) => sum + Number(row.platform_fee_inr || 0), 0);
    commissionThisMonth = Math.round(fallbackTotal * 100) / 100;
  }

  return {
    services: (servicesRes.data as Service[]) || [],
    activeQueueEntries: (activeQueueRes.data as unknown as QueueEntryWithDetails[]) || [],
    completedEntries30d: completedRows,
    barbers: (barbersRes.data as Barber[]) || [],
    staffList: (staffRes.data as unknown as StaffMemberWithProfile[]) || [],
    commissionThisMonth,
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
    .subscribe(status => {
      onStatusChange(status === 'SUBSCRIBED');
    });

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    onStatusChange(false);
    void supabase.removeChannel(channel);
  };
}
