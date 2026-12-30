import {
  type AdminWalletSummary,
  callSupabaseRpc,
  type CustomerWallet,
  getSupabaseClient,
  type WalletLedgerEntry,
  type WalletSettings
} from '@quickcut/shared';

export interface CustomerWalletDirectoryItem extends CustomerWallet {
  customer_name: string;
  customer_code: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  customer_created_at: string | null;
  restriction_type?: 'none' | 'block_spend' | 'block_recharge' | 'block_both';
  restricted_reason?: string | null;
}

export interface WalletAuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_customer_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface WalletAdjustmentRow {
  id: string;
  wallet_id: string;
  customer_id: string;
  direction: 'credit' | 'debit';
  amount_paise: number;
  reason: string;
  supporting_reference: string | null;
  status: 'pending' | 'approved' | 'rejected';
  requested_by: string;
  requested_role: string;
  approved_by: string | null;
  created_at: string;
}

export interface WalletDisputeRow {
  id: string;
  wallet_id: string;
  customer_id: string;
  reason: string;
  status: 'open' | 'under_review' | 'resolved' | 'rejected';
  created_at: string;
}

export interface WalletRefundRow {
  id: string;
  customer_id: string;
  booking_type: string;
  booking_id: string;
  amount_paise: number;
  cash_restored_paise: number;
  credits_restored_paise: number;
  reason: string;
  status: string;
  created_at: string;
}

export interface WalletReconciliationRow {
  id: string;
  issue_type: string;
  reference_id: string | null;
  expected_paise: number;
  actual_paise: number;
  status: 'open' | 'resolved' | 'ignored';
  first_detected_at: string;
  last_checked_at: string;
}

function errMsg(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}

export async function fetchAdminWalletSummaryRpc(): Promise<AdminWalletSummary> {
  const { data, error } = await callSupabaseRpc<AdminWalletSummary>('get_admin_wallet_summary', {});
  if (error || !data) {
    throw new Error(errMsg(error, 'Could not load wallet summary.'));
  }
  return data;
}

export async function fetchWalletAnalyticsEntries(days = 30): Promise<WalletLedgerEntry[]> {
  const supabase = getSupabaseClient();
  const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('wallet_ledger_entries' as never)
    .select('*')
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(250);

  if (error) {
    throw new Error(errMsg(error, 'Unable to load wallet analytics.'));
  }
  return Array.isArray(data) ? (data as unknown as WalletLedgerEntry[]) : [];
}

export async function fetchCustomerWalletsDirectory(options?: {
  query?: string;
  filter?: 'all' | 'active' | 'frozen' | 'zero' | 'positive';
  sort?: 'highest' | 'lowest' | 'recent' | 'newest' | 'oldest';
  limit?: number;
  offset?: number;
}): Promise<CustomerWalletDirectoryItem[]> {
  const supabase = getSupabaseClient();
  const limit = options?.limit ?? 20;
  const offset = options?.offset ?? 0;

  let query = supabase
    .from('customer_wallets' as never)
    .select('*')
    .range(offset, offset + limit - 1);

  if (options?.filter === 'active') query = query.eq('status', 'active');
  if (options?.filter === 'frozen') query = query.eq('status', 'frozen');
  if (options?.filter === 'zero') query = query.eq('cash_paise', 0).eq('credits_paise', 0);
  if (options?.filter === 'positive') query = query.or('cash_paise.gt.0,credits_paise.gt.0');

  if (options?.sort === 'highest') query = query.order('cash_paise', { ascending: false });
  else if (options?.sort === 'lowest') query = query.order('cash_paise', { ascending: true });
  else if (options?.sort === 'oldest') query = query.order('created_at', { ascending: true });
  else if (options?.sort === 'newest') query = query.order('created_at', { ascending: false });
  else query = query.order('updated_at', { ascending: false });

  const { data: walletRows, error } = await query;
  if (error) throw new Error(error.message || 'Unable to load customer wallets.');
  const wallets = Array.isArray(walletRows) ? (walletRows as unknown as CustomerWallet[]) : [];
  if (wallets.length === 0) return [];

  const customerIds = Array.from(new Set(wallets.map(w => w.customer_id)));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, customer_code, phone, created_at')
    .in('id', customerIds);

  const profileMap = new Map<
    string,
    {
      full_name: string;
      customer_code: string | null;
      phone: string | null;
      created_at: string | null;
    }
  >();
  if (Array.isArray(profiles)) {
    const rows = profiles as unknown as Array<{
      id: string;
      full_name: string;
      customer_code?: string | null;
      phone?: string | null;
      created_at?: string | null;
    }>;
    for (const p of rows) {
      profileMap.set(p.id, {
        full_name: p.full_name,
        customer_code: p.customer_code ?? null,
        phone: p.phone ?? null,
        created_at: p.created_at ?? null
      });
    }
  }

  let items: CustomerWalletDirectoryItem[] = wallets.map(w => {
    const p = profileMap.get(w.customer_id);
    return {
      ...w,
      customer_name: p?.full_name || 'Customer',
      customer_code: p?.customer_code || null,
      customer_phone: p?.phone || null,
      customer_email: null,
      customer_created_at: p?.created_at || null
    };
  });

  const q = (options?.query || '').trim().toLowerCase();
  if (q) {
    items = items.filter(
      item =>
        item.customer_name.toLowerCase().includes(q) ||
        (item.customer_code || '').toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        (item.customer_phone || '').toLowerCase().includes(q)
    );
  }

  return items;
}

export async function fetchCustomerWalletForAccountModal(
  customerId: string
): Promise<CustomerWallet | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('customer_wallets' as never)
    .select('*')
    .eq('customer_id', customerId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data as unknown as CustomerWallet | null) ?? null;
}

export async function fetchWalletRecentLedgerForCustomer(
  customerId: string
): Promise<WalletLedgerEntry[]> {
  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from('wallet_ledger_entries' as never)
    .select('*')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(20);
  return Array.isArray(data) ? (data as unknown as WalletLedgerEntry[]) : [];
}

export async function freezeUnfreezeWalletRpc(params: {
  customerId: string;
  action: 'freeze' | 'unfreeze';
  restrictionType: 'none' | 'block_spend' | 'block_recharge' | 'block_both';
  reason: string;
  notes?: string;
}) {
  const { data, error } = await callSupabaseRpc('admin_freeze_unfreeze_wallet', {
    p_customer_id: params.customerId,
    p_action: params.action,
    p_restriction_type: params.restrictionType,
    p_reason: params.reason,
    p_notes: params.notes || null,
    p_review_at: null
  });
  if (error) throw new Error(errMsg(error, 'Could not update wallet restriction.'));
  return data;
}

export async function issuePromoCreditsRpc(params: {
  customerId: string;
  amountPaise: number;
  campaignName: string;
  reason: string;
  expiryDays: number;
  notes?: string;
}) {
  const { data, error } = await callSupabaseRpc('admin_issue_promo_credits', {
    p_customer_id: params.customerId,
    p_amount_paise: params.amountPaise,
    p_campaign_name: params.campaignName,
    p_reason: params.reason,
    p_expiry_days: params.expiryDays,
    p_notes: params.notes || null
  });
  if (error) throw new Error(errMsg(error, 'Could not issue promotional credits.'));
  return data;
}

export async function requestWalletAdjustmentRpc(params: {
  customerId: string;
  direction: 'credit' | 'debit';
  amountPaise: number;
  reason: string;
  reference?: string;
}) {
  const { data, error } = await callSupabaseRpc('admin_request_wallet_adjustment', {
    p_customer_id: params.customerId,
    p_direction: params.direction,
    p_amount_paise: params.amountPaise,
    p_reason: params.reason,
    p_reference: params.reference || null
  });
  if (error) throw new Error(errMsg(error, 'Could not request financial adjustment.'));
  return data;
}

export async function decideWalletAdjustmentRpc(
  adjustmentId: string,
  decision: 'approved' | 'rejected',
  notes?: string
) {
  const { data, error } = await callSupabaseRpc('admin_decide_wallet_adjustment', {
    p_adjustment_id: adjustmentId,
    p_decision: decision,
    p_notes: notes || null
  });
  if (error) throw new Error(errMsg(error, 'Could not process adjustment decision.'));
  return data;
}

export async function updateWalletSettingsRpc(
  patch: Partial<WalletSettings> & Record<string, unknown>
) {
  const { data, error } = await callSupabaseRpc<WalletSettings>('admin_update_wallet_settings', {
    p_patch: patch
  });
  if (error) throw new Error(errMsg(error, 'Could not update wallet settings.'));
  return data;
}

export interface AdminWalletSubListsResult {
  refunds: WalletRefundRow[];
  adjustments: WalletAdjustmentRow[];
  disputes: WalletDisputeRow[];
  audits: WalletAuditRow[];
  reconciliations: WalletReconciliationRow[];
  errors: {
    refunds?: string;
    adjustments?: string;
    disputes?: string;
    audits?: string;
    reconciliations?: string;
  };
}

export async function fetchAdminWalletSubLists(): Promise<AdminWalletSubListsResult> {
  const supabase = getSupabaseClient();
  const [refundsRes, adjRes, disputesRes, auditRes, reconRes] = await Promise.all([
    supabase
      .from('wallet_refunds' as never)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('wallet_adjustments' as never)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('wallet_disputes' as never)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('wallet_audit_logs' as never)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40),
    supabase
      .from('wallet_reconciliation_records' as never)
      .select('*')
      .order('first_detected_at', { ascending: false })
      .limit(30)
  ]);

  return {
    refunds: Array.isArray(refundsRes.data)
      ? (refundsRes.data as unknown as WalletRefundRow[])
      : [],
    adjustments: Array.isArray(adjRes.data)
      ? (adjRes.data as unknown as WalletAdjustmentRow[])
      : [],
    disputes: Array.isArray(disputesRes.data)
      ? (disputesRes.data as unknown as WalletDisputeRow[])
      : [],
    audits: Array.isArray(auditRes.data) ? (auditRes.data as unknown as WalletAuditRow[]) : [],
    reconciliations: Array.isArray(reconRes.data)
      ? (reconRes.data as unknown as WalletReconciliationRow[])
      : [],
    errors: {
      refunds: refundsRes.error ? errMsg(refundsRes.error, 'Unable to load refunds.') : undefined,
      adjustments: adjRes.error ? errMsg(adjRes.error, 'Unable to load adjustments.') : undefined,
      disputes: disputesRes.error
        ? errMsg(disputesRes.error, 'Unable to load disputes.')
        : undefined,
      audits: auditRes.error ? errMsg(auditRes.error, 'Unable to load audit logs.') : undefined,
      reconciliations: reconRes.error
        ? errMsg(reconRes.error, 'Unable to load reconciliation data.')
        : undefined
    }
  };
}
