import {
  type Appointment,
  Barber,
  QueueEntryWithDetails,
  Service,
  Shop,
  type StaffService,
  fetchShopQueueEntries,
  getSupabaseClient
} from '@quickcut/shared';
import { OwnerStaffMember } from '../utils/ownerStats';

export interface ShopDetailsBundle {
  services: Service[];
  barbers: Barber[];
  staff: OwnerStaffMember[];
  staffServices: StaffService[];
  appointments: Appointment[];
  liveQueue: QueueEntryWithDetails[];
  allQueueEntries: QueueEntryWithDetails[];
}

export async function fetchOwnerShops(ownerId: string): Promise<Shop[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('shops')
    .select('*')
    .eq('owner_id', ownerId)
    .order('name');

  if (error) throw error;
  return (data as unknown as Shop[]) || [];
}

export async function fetchShopDetailsBundle(shopId: string): Promise<ShopDetailsBundle> {
  const supabase = getSupabaseClient();

  const [svcRes, barberRes, staffRes, staffSvcRes, apptsRes, liveQueue, allQueueEntries] =
    await Promise.all([
      supabase.from('services').select('*').eq('shop_id', shopId).order('price'),
      supabase.from('barbers').select('*').eq('shop_id', shopId),
      supabase
        .from('shop_staff')
        .select('*, profile:profiles(full_name, phone)')
        .eq('shop_id', shopId),
      supabase.from('staff_services').select('*').eq('shop_id', shopId).eq('is_active', true),
      supabase
        .from('appointments')
        .select('*')
        .eq('shop_id', shopId)
        .in('appointment_status', ['pending_payment', 'confirmed', 'checked_in', 'in_service'])
        .gte('appointment_end', new Date(Date.now() - 24 * 3600_000).toISOString())
        .order('appointment_start', { ascending: true })
        .limit(60),
      fetchShopQueueEntries({
        shopId,
        statuses: ['waiting', 'in_service']
      }),
      fetchShopQueueEntries({
        shopId,
        since: new Date(Date.now() - 366 * 86400000).toISOString(),
        orderDesc: true
      })
    ]);

  return {
    services: (svcRes.data as unknown as Service[]) || [],
    barbers: (barberRes.data as unknown as Barber[]) || [],
    staff: (staffRes.data as unknown as OwnerStaffMember[]) || [],
    staffServices: (staffSvcRes.data as unknown as StaffService[]) || [],
    appointments: (apptsRes.data as unknown as Appointment[]) || [],
    liveQueue,
    allQueueEntries
  };
}

export function subscribeToShopQueueChanges(shopId: string, onChange: () => void): () => void {
  const supabase = getSupabaseClient();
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
      onChange
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'appointments',
        filter: `shop_id=eq.${shopId}`
      },
      onChange
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
