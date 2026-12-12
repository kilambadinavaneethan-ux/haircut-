import {
  Barber,
  Database,
  getSupabaseClient,
  QueueEntry,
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

interface JoinQueueRpcResult {
  entry_id?: string;
  queue_number?: number;
}

export interface ShopCatalogResult {
  services: Service[];
  barbers: Barber[];
}

export interface JoinQueueParams {
  shopId: string;
  customerId: string;
  serviceId: string;
  currentQueueLength: number;
}

export interface JoinQueueResult {
  entryId: string;
  queueNumber: number;
}

const FALLBACK_SERVICES = (shopId: string): Service[] => [
  {
    id: '40000000-0000-0000-0000-000000000001',
    shop_id: shopId,
    name: 'Classic Cut & Style',
    price: 350,
    avg_minutes: 25,
    is_active: true,
    created_at: new Date().toISOString()
  },
  {
    id: '40000000-0000-0000-0000-000000000002',
    shop_id: shopId,
    name: 'Beard Sculpting & Hot Towel',
    price: 200,
    avg_minutes: 15,
    is_active: true,
    created_at: new Date().toISOString()
  }
];

export async function fetchShopsQueueSummary(): Promise<Record<string, ShopQueueSummaryMetric>> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as {
    rpc: (fn: string) => Promise<{ data: QueueSummaryRow[] | null; error: unknown }>;
  };
  const { data: queueSummary, error: queueError } = await rpcClient.rpc('get_shops_queue_summary');
  if (queueError) throw queueError;

  const shopInfoMap: Record<string, ShopQueueSummaryMetric> = {};
  if (Array.isArray(queueSummary)) {
    queueSummary.forEach(row => {
      shopInfoMap[row.shop_id] = {
        count: Number(row.waiting_count) || 0,
        totalWait: Number(row.estimated_wait_minutes) || 0
      };
    });
  }
  return shopInfoMap;
}

export async function fetchApprovedShopsWithQueue(): Promise<ShopWithQueueInfo[]> {
  const supabase = getSupabaseClient();
  const { data: shopsData, error: shopsError } = await supabase
    .from('shops')
    .select('*')
    .eq('status', 'approved')
    .order('name');

  if (shopsError) throw shopsError;

  let shopInfoMap: Record<string, ShopQueueSummaryMetric> = {};
  try {
    shopInfoMap = await fetchShopsQueueSummary();
  } catch {
    shopInfoMap = {};
  }

  return ((shopsData as unknown as Shop[]) || []).map(shop => ({
    ...shop,
    queueLength: shopInfoMap[shop.id]?.count || 0,
    estimatedWaitMinutes: shopInfoMap[shop.id]?.totalWait || 0
  }));
}

export async function fetchShopCatalog(shopId: string): Promise<ShopCatalogResult> {
  const supabase = getSupabaseClient();
  try {
    const [svcRes, barberRes] = await Promise.all([
      supabase
        .from('services')
        .select('*')
        .eq('shop_id', shopId)
        .eq('is_active', true)
        .order('price', { ascending: true }),
      supabase.from('barbers').select('*').eq('shop_id', shopId).eq('is_active', true)
    ]);

    if (svcRes.error) throw svcRes.error;
    if (barberRes.error) throw barberRes.error;

    return {
      services: (svcRes.data as unknown as Service[]) || [],
      barbers: (barberRes.data as unknown as Barber[]) || []
    };
  } catch (err) {
    console.warn('Failed to fetch services:', err);
    return {
      services: FALLBACK_SERVICES(shopId),
      barbers: []
    };
  }
}

type QueueEntryInsert = Database['public']['Tables']['queue_entries']['Insert'];

export async function joinShopQueue(params: JoinQueueParams): Promise<JoinQueueResult> {
  const supabase = getSupabaseClient();

  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: { p_shop_id: string; p_service_id: string }
    ) => Promise<{
      data: JoinQueueRpcResult | null;
      error: { message?: string; code?: string } | null;
    }>;
  };

  const { data: rpcData, error: rpcError } = await rpcClient.rpc('join_queue', {
    p_shop_id: params.shopId,
    p_service_id: params.serviceId
  });

  if (!rpcError && rpcData?.entry_id && typeof rpcData.queue_number === 'number') {
    return {
      entryId: rpcData.entry_id,
      queueNumber: rpcData.queue_number
    };
  }

  if (rpcError) {
    const isMissingRpc = rpcError.code === 'PGRST202' || rpcError.code === '42883';
    if (!isMissingRpc) {
      throw new Error(rpcError.message || 'Could not join queue');
    }
  }

  const insertPayload: QueueEntryInsert = {
    shop_id: params.shopId,
    customer_id: params.customerId,
    service_id: params.serviceId,
    status: 'waiting',
    is_walkin: false,
    queue_number: params.currentQueueLength + 1
  };

  const insertClient = supabase as unknown as {
    from: (table: 'queue_entries') => {
      insert: (values: QueueEntryInsert) => {
        select: () => {
          single: () => Promise<{ data: QueueEntry | null; error: Error | null }>;
        };
      };
    };
  };

  const { data, error } = await insertClient
    .from('queue_entries')
    .insert(insertPayload)
    .select()
    .single();

  if (error || !data) {
    throw error ?? new Error('Could not join queue');
  }

  return {
    entryId: data.id,
    queueNumber: data.queue_number
  };
}
