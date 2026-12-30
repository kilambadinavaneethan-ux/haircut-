import { getSupabaseClient } from '@quickcut/shared';
import type { FinancialLedgerItem, FinancialOrderItem } from '../screens/Fees/feesUtils';

export interface FeesActivityBundle {
  ledger: FinancialLedgerItem[];
  orders: FinancialOrderItem[];
}

export async function fetchFeesActivityBundle(
  startDate: string,
  endDate: string
): Promise<FeesActivityBundle> {
  const supabase = getSupabaseClient();
  const startIso = `${startDate}T00:00:00+05:30`;
  const endIso = `${endDate}T23:59:59+05:30`;

  const [ledgerRes, ordersRes] = await Promise.all([
    supabase
      .from('financial_ledger')
      .select('id, shop_id, queue_id, order_id, kind, amount_paise, created_at, shop:shops(name)')
      .gte('created_at', startIso)
      .lte('created_at', endIso)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('payment_orders')
      .select(
        'id, shop_id, customer_id, queue_id, amount_paise, status, payment_id, refund_id, created_at, last_checked, shop:shops(name)'
      )
      .gte('created_at', startIso)
      .lte('created_at', endIso)
      .order('created_at', { ascending: false })
      .limit(200)
  ]);

  const rawLedger = (ledgerRes.data as unknown as Array<Record<string, unknown>>) || [];
  const rawOrders = (ordersRes.data as unknown as Array<Record<string, unknown>>) || [];

  const ledger: FinancialLedgerItem[] = rawLedger.map(r => {
    const shopObj = r.shop as { name?: string } | null;
    return {
      id: String(r.id),
      shop_id: String(r.shop_id),
      shop_name: shopObj?.name || 'Salon',
      queue_id: r.queue_id ? String(r.queue_id) : null,
      order_id: r.order_id ? String(r.order_id) : null,
      kind: (r.kind as FinancialLedgerItem['kind']) || 'walkin',
      amount_paise: Number(r.amount_paise ?? 0),
      payment_method: r.payment_method ? String(r.payment_method) : null,
      reference_number: r.reference_number ? String(r.reference_number) : null,
      payment_date: r.payment_date ? String(r.payment_date) : null,
      notes: r.notes ? String(r.notes) : null,
      verified_at: r.verified_at ? String(r.verified_at) : null,
      created_at: String(r.created_at)
    };
  });

  const orders: FinancialOrderItem[] = rawOrders.map(o => {
    const shopObj = o.shop as { name?: string } | null;
    return {
      id: String(o.id),
      shop_id: String(o.shop_id),
      shop_name: shopObj?.name || 'Salon',
      customer_id: String(o.customer_id),
      queue_id: o.queue_id ? String(o.queue_id) : null,
      amount_paise: Number(o.amount_paise ?? 0),
      status: String(o.status ?? 'pending'),
      payment_id: o.payment_id ? String(o.payment_id) : null,
      refund_id: o.refund_id ? String(o.refund_id) : null,
      created_at: String(o.created_at),
      last_checked: o.last_checked ? String(o.last_checked) : null
    };
  });

  return { ledger, orders };
}

export async function recordShopSettlementRpc(params: {
  shopId: string;
  amountPaise: number;
  method: 'upi' | 'bank_transfer' | 'cash' | 'gateway';
  reference: string;
  paymentDate: string;
  notes?: string;
  allowAdjustment?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient() as unknown as {
    rpc: (
      name: string,
      args: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message?: string } | null }>;
  };

  const { error } = await client.rpc('admin_record_settlement', {
    p_shop_id: params.shopId,
    p_amount_paise: params.amountPaise,
    p_method: params.method,
    p_reference: params.reference.trim(),
    p_payment_date: params.paymentDate.trim(),
    p_notes: params.notes?.trim() || null,
    p_allow_adjustment: Boolean(params.allowAdjustment)
  });

  if (error) {
    return {
      ok: false,
      error:
        error.message || 'Could not record settlement. Ensure the settlement migration is applied.'
    };
  }
  return { ok: true };
}

export interface AdminWalletTransactionRow {
  id: string;
  customer_id: string;
  customer_code?: string | null;
  full_name?: string | null;
  entry_type: string;
  direction: 'credit' | 'debit';
  status: string;
  amount_paise: number;
  cash_component_paise: number;
  credits_component_paise: number;
  payment_method?: string | null;
  related_booking_id?: string | null;
  payment_reference?: string | null;
  description: string;
  created_at: string;
}

export async function fetchAdminWalletSummary() {
  const client = getSupabaseClient() as unknown as {
    rpc: (
      name: string,
      args: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message?: string } | null }>;
  };
  const { data, error } = await client.rpc('get_admin_wallet_summary', {});
  if (error) throw new Error(error.message || 'Could not load wallet summary');
  return data;
}

export async function searchAdminWalletTransactions(
  query: string,
  limit = 30
): Promise<AdminWalletTransactionRow[]> {
  const client = getSupabaseClient() as unknown as {
    rpc: (
      name: string,
      args: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message?: string } | null }>;
  };
  const { data, error } = await client.rpc('search_admin_wallet_transactions', {
    p_query: query,
    p_limit: limit
  });
  if (error) throw new Error(error.message || 'Could not search wallet transactions');
  return Array.isArray(data) ? (data as AdminWalletTransactionRow[]) : [];
}
