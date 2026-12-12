import { getSupabaseClient } from '../supabase/client';
import type { QueueEntryWithDetails } from '../types/models';

export const PRIVATE_CUSTOMER_LABEL = 'Private Customer';

export interface CustomerLookupMatch {
  id: string;
  customer_code: string;
  full_name: string;
  phone: string | null;
  hide_name_from_shop?: boolean;
  hide_phone_from_shop?: boolean;
  has_active_ticket: boolean;
}

export interface AddWalkinInput {
  shopId: string;
  serviceId: string;
  guestName?: string;
  customerId?: string | null;
  barberId?: string | null;
}

export interface AddWalkinResult {
  id: string;
  queue_number: number;
  customer_id: string | null;
  guest_name: string;
}

interface RpcError {
  code?: string;
  message?: string;
}

interface RpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: RpcError | null }>;
}

interface QueueEntriesInsertClient {
  insert: (row: Record<string, unknown>) => {
    select: (cols: string) => {
      single: () => Promise<{
        data: { id: string; queue_number: number; guest_name: string | null } | null;
        error: RpcError | null;
      }>;
    };
  };
}

/**
 * Normalizes a customer code or search query entered by staff or owner.
 */
export function normalizeCustomerCodeQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function isMissingRpcError(err: RpcError | null | undefined): boolean {
  if (!err) return false;
  if (err.code === 'PGRST202' || err.code === '42883') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('could not find the function') || msg.includes('does not exist');
}

/**
 * Resolves the customer display name shown to shop owners and staff while
 * honoring the customer's hide_name_from_shop privacy setting.
 */
export function getQueueEntryCustomerDisplayName(
  entry: QueueEntryWithDetails,
  fallback = 'App Customer'
): string {
  if (entry.customer?.hide_name_from_shop) {
    return PRIVATE_CUSTOMER_LABEL;
  }
  return entry.customer?.full_name || entry.guest_name || fallback;
}

/**
 * Resolves the customer phone number shown to shop owners and staff while
 * honoring the customer's hide_phone_from_shop privacy setting.
 */
export function getQueueEntryCustomerPhone(entry: QueueEntryWithDetails): string | null {
  if (entry.customer?.hide_phone_from_shop) {
    return null;
  }
  return entry.customer?.phone || entry.guest_phone || null;
}

/**
 * Defensively strips hidden customer names and phone numbers from queue entries
 * returned to shop owner and staff clients.
 */
export function sanitizeShopQueueEntries(
  entries: QueueEntryWithDetails[]
): QueueEntryWithDetails[] {
  return entries.map(entry => {
    const cust = entry.customer;
    if (!cust || (!cust.hide_name_from_shop && !cust.hide_phone_from_shop)) {
      return entry;
    }

    return {
      ...entry,
      guest_name: cust.hide_name_from_shop ? PRIVATE_CUSTOMER_LABEL : entry.guest_name,
      guest_phone: cust.hide_phone_from_shop ? null : entry.guest_phone,
      customer: {
        ...cust,
        full_name: cust.hide_name_from_shop ? PRIVATE_CUSTOMER_LABEL : cust.full_name,
        phone: cust.hide_phone_from_shop ? null : cust.phone,
        avatar_url: cust.hide_name_from_shop ? null : cust.avatar_url
      }
    };
  });
}

export interface FetchShopQueueOptions {
  shopId: string;
  statuses?: string[] | null;
  since?: string | null;
  orderDesc?: boolean;
}

interface QueueSelectBuilder {
  select: (cols: string) => QueueSelectFilterChain;
}

interface QueueSelectFilterChain {
  eq: (col: string, val: string) => QueueSelectFilterChain;
  in: (col: string, vals: string[]) => QueueSelectFilterChain;
  or: (filter: string) => QueueSelectFilterChain;
  order: (
    col: string,
    opts: { ascending: boolean }
  ) => Promise<{ data: unknown; error: RpcError | null }>;
}

/**
 * Fetches shop queue entries through the privacy-aware `get_shop_queue_entries` RPC
 * (with safe PostgREST fallback when the RPC is not yet deployed).
 */
export async function fetchShopQueueEntries(
  options: FetchShopQueueOptions
): Promise<QueueEntryWithDetails[]> {
  const { shopId, statuses = null, since = null, orderDesc = false } = options;
  if (!shopId) return [];

  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;
  const { data, error } = await rpcClient.rpc('get_shop_queue_entries', {
    p_shop_id: shopId,
    p_statuses: statuses,
    p_since: since,
    p_order_desc: orderDesc
  });

  if (!error) {
    return Array.isArray(data) ? sanitizeShopQueueEntries(data as QueueEntryWithDetails[]) : [];
  }

  if (!isMissingRpcError(error)) {
    throw new Error(error.message || 'Could not load shop queue entries.');
  }

  let query = (supabase.from('queue_entries') as unknown as QueueSelectBuilder)
    .select(
      '*, service:services(*), barber:barbers(*), customer:profiles!queue_entries_customer_id_fkey(*)'
    )
    .eq('shop_id', shopId);

  if (statuses && statuses.length > 0) {
    query = query.in('status', statuses);
  }
  if (since) {
    query = query.or(`completed_at.gte.${since},and(completed_at.is.null,created_at.gte.${since})`);
  }

  const { data: fallbackRows, error: fallbackError } = orderDesc
    ? await query.order('created_at', { ascending: false })
    : await query.order('queue_number', { ascending: true });

  if (fallbackError) {
    throw new Error(fallbackError.message || 'Could not load shop queue entries.');
  }

  return Array.isArray(fallbackRows)
    ? sanitizeShopQueueEntries(fallbackRows as QueueEntryWithDetails[])
    : [];
}

/**
 * Searches registered customers by short Customer ID (e.g. QC-482910), name, or phone
 * via the shop-scoped `lookup_customer_by_code` RPC.
 */
export async function searchShopCustomersByCode(
  shopId: string,
  query: string
): Promise<CustomerLookupMatch[]> {
  const cleaned = normalizeCustomerCodeQuery(query);
  if (!shopId || cleaned.length < 2) {
    return [];
  }

  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;
  const { data, error } = await rpcClient.rpc('lookup_customer_by_code', {
    p_shop_id: shopId,
    p_query: cleaned
  });

  if (error) {
    throw new Error(error.message || 'Could not search customers.');
  }

  if (!Array.isArray(data)) return [];
  return (data as CustomerLookupMatch[]).map(match => ({
    ...match,
    full_name: match.hide_name_from_shop ? PRIVATE_CUSTOMER_LABEL : match.full_name,
    phone: match.hide_phone_from_shop ? null : match.phone
  }));
}

/**
 * Adds a walk-in customer (either linked to a registered customer ID or a guest name)
 * via the atomic `add_walkin_customer` RPC.
 */
export async function addShopWalkinCustomer(input: AddWalkinInput): Promise<AddWalkinResult> {
  const trimmedName = (input.guestName || '').trim();
  if (!input.customerId && !trimmedName) {
    throw new Error('Please enter a customer name or select a Customer ID.');
  }

  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;
  const { data, error } = await rpcClient.rpc('add_walkin_customer', {
    p_shop_id: input.shopId,
    p_service_id: input.serviceId,
    p_guest_name: trimmedName || null,
    p_customer_id: input.customerId || null,
    p_barber_id: input.barberId || null
  });

  if (!error && data && typeof data === 'object') {
    const row = data as Partial<AddWalkinResult>;
    if (row.id && typeof row.queue_number === 'number') {
      return {
        id: row.id,
        queue_number: row.queue_number,
        customer_id: row.customer_id ?? input.customerId ?? null,
        guest_name: row.guest_name || trimmedName
      };
    }
  }

  if (error && !isMissingRpcError(error)) {
    throw new Error(error.message || 'Could not add walk-in customer.');
  }

  // Fallback for guest-only walk-ins if the database migration has not been applied yet
  if (input.customerId) {
    throw new Error(
      'Customer ID walk-in linking requires the latest database migration (add_walkin_customer).'
    );
  }

  const tableClient = supabase.from('queue_entries') as unknown as QueueEntriesInsertClient;
  const guestLabel = /\(walk-in\)$/i.test(trimmedName) ? trimmedName : `${trimmedName} (Walk-in)`;
  const { data: inserted, error: insertError } = await tableClient
    .insert({
      shop_id: input.shopId,
      guest_name: guestLabel,
      service_id: input.serviceId,
      barber_id: input.barberId || null,
      is_walkin: true,
      is_billable: false,
      checked_in_at: new Date().toISOString(),
      status: 'waiting'
    })
    .select('id, queue_number, guest_name')
    .single();

  if (insertError || !inserted) {
    throw new Error(insertError?.message || 'Could not add walk-in customer.');
  }

  return {
    id: inserted.id,
    queue_number: inserted.queue_number,
    customer_id: null,
    guest_name: inserted.guest_name || guestLabel
  };
}
