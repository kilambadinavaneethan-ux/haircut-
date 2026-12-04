import { Barber, QueueEntryWithDetails, Service, Shop, getSupabaseClient } from '@quickcut/shared';
import { OwnerStaffMember } from '../utils/ownerStats';

export interface ShopDetailsBundle {
  services: Service[];
  barbers: Barber[];
  staff: OwnerStaffMember[];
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

  const [svcRes, barberRes, staffRes, queueRes, allRes] = await Promise.all([
    supabase.from('services').select('*').eq('shop_id', shopId).order('price'),
    supabase.from('barbers').select('*').eq('shop_id', shopId),
    supabase
      .from('shop_staff')
      .select('*, profile:profiles(full_name, phone)')
      .eq('shop_id', shopId),
    supabase
      .from('queue_entries')
      .select('*, service:services(*), barber:barbers(*)')
      .eq('shop_id', shopId)
      .in('status', ['waiting', 'in_service'])
      .order('queue_number', { ascending: true }),
    supabase
      .from('queue_entries')
      .select('*, service:services(*), barber:barbers(*)')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
  ]);

  return {
    services: (svcRes.data as unknown as Service[]) || [],
    barbers: (barberRes.data as unknown as Barber[]) || [],
    staff: (staffRes.data as unknown as OwnerStaffMember[]) || [],
    liveQueue: (queueRes.data as unknown as QueueEntryWithDetails[]) || [],
    allQueueEntries: (allRes.data as unknown as QueueEntryWithDetails[]) || []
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
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
