import { queueSnapshot, checkoutUrl } from '../utils/queueState';
import {
  Barber,
  getSupabaseClient,
  Service,
  Shop,
  type ShopQueueSummaryMetric
} from '@quickcut/shared';
import type { ShopWithQueueInfo } from '../utils/geo';

interface QueueSummaryRow {
  shop_id: string;
  waiting_count: number;
  estimated_wait_minutes: number;
}

export async function fetchShopsQueueSummary(
  ids: string[]
): Promise<Record<string, ShopQueueSummaryMetric>> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: { ids: string[] }
    ) => Promise<{ data: QueueSummaryRow[] | null; error: unknown }>;
  };
  const { data: queueSummary, error: queueError } = await rpcClient.rpc('queue_summary_for', {
    ids
  });
  if (queueError) throw queueError;

  const shopInfoMap: Record<string, ShopQueueSummaryMetric> = {};
  if (!Array.isArray(queueSummary)) throw new Error('Queue unavailable');
  queueSummary.forEach(row => {
    shopInfoMap[row.shop_id] = {
      count: row.waiting_count,
      totalWait: row.estimated_wait_minutes
    };
  });
  return shopInfoMap;
}

export async function fetchApprovedShops(
  center: { latitude: number; longitude: number } | null,
  radius: number
) {
  let query = getSupabaseClient()
    .from('shops')
    .select('*, services(price,is_active)')
    .eq('status', 'approved');
  if (center) {
    const lat = radius / 110,
      lon = lat / Math.max(0.1, Math.cos((center.latitude * Math.PI) / 180));
    query = query
      .gte('latitude', center.latitude - lat)
      .lte('latitude', center.latitude + lat)
      .gte('longitude', center.longitude - lon)
      .lte('longitude', center.longitude + lon);
  }
  const { data, error } = await query.order('name').limit(250);
  if (error || !data) throw new Error('Could not refresh shops. Check your connection.');
  return (data as unknown as (Shop & { services: Pick<Service, 'price' | 'is_active'>[] })[]).map(
    ({ services, ...shop }): ShopWithQueueInfo => {
      const prices = services.filter(s => s.is_active && s.price != null).map(s => s.price);
      return {
        ...shop,
        minPrice: prices.length ? Math.min(...prices) : undefined,
        ...queueSnapshot()
      };
    }
  );
}
export async function fetchShopCatalog(shopId: string) {
  const supabase = getSupabaseClient();
  const [svc, barbers, policy] = await Promise.all([
    supabase
      .from('services')
      .select('*')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .order('price'),
    supabase.from('barbers').select('*').eq('shop_id', shopId).eq('is_active', true),
    supabase.rpc('get_fee_policy')
  ]);
  const fee = (policy.data as { online_paise: number } | null)?.online_paise;
  if (
    svc.error ||
    barbers.error ||
    policy.error ||
    fee == null ||
    !Number.isSafeInteger(fee) ||
    fee < 0
  )
    throw new Error('Could not verify prices. Please retry.');
  return { services: svc.data as Service[], barbers: barbers.data as Barber[], fee };
}

export async function joinShopQueue(body: {
  shop_id: string;
  service_id: string;
  barber_id: string | null;
  expected_fee_paise: number;
}) {
  const { data, error } = await getSupabaseClient().functions.invoke('checkout', { body });
  if (error || !data)
    throw new Error('Could not start checkout. Check History and refresh prices before retrying.');
  const ticket =
    typeof data.ticket === 'string' ? data.ticket : (data.ticket?.entry_id ?? data.ticket?.id);
  if (typeof ticket === 'string' && ticket && body.expected_fee_paise === 0) {
    return { entryId: ticket };
  }
  return { url: checkoutUrl(data.url) };
}
