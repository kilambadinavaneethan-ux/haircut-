import {
  aggregateMultiSalonOwnerWallets,
  getSupabaseClient,
  type MerchantVerificationStatus,
  type OwnerWalletSnapshot,
  type SettlementScheduleMode
} from '@quickcut/shared';

export interface OwnerEarningsWalletRecord {
  shop_id: string;
  owner_id: string;
  pending_paise: number;
  available_paise: number;
  processing_paise: number;
  on_hold_paise?: number;
  settled_total_paise: number;
  refund_deductions_paise: number;
  disputed_paise: number;
  salon_collections_paise: number;
  withdrawal_restricted?: boolean;
  withdrawal_restriction_reason?: string | null;
  last_settlement_at: string | null;
}

export interface OwnerLedgerRecord {
  id: string;
  shop_id: string;
  order_id: string | null;
  entry_type: string;
  amount_paise: number;
  pending_after_paise: number;
  available_after_paise: number;
  processing_after_paise: number;
  provider_reference: string | null;
  description: string;
  created_at: string;
}

export interface SalonMerchantAccountRecord {
  shop_id: string;
  provider: string;
  provider_account_id: string | null;
  verification_status: MerchantVerificationStatus;
  account_holder_name: string | null;
  bank_name?: string | null;
  bank_last4: string | null;
  ifsc_masked: string | null;
  is_primary_account?: boolean;
  settlement_schedule: SettlementScheduleMode;
  restriction_reason: string | null;
  verified_at: string | null;
}

export interface OwnerSettlementRequestRecord {
  id: string;
  shop_id: string;
  amount_paise: number;
  status: string;
  settlement_mode: string;
  provider_transfer_id: string | null;
  utr_reference: string | null;
  failure_reason: string | null;
  completed_at: string | null;
  created_at: string;
}

export async function fetchOwnerEarningsBundle(shopId: string): Promise<{
  wallet: OwnerEarningsWalletRecord | null;
  ledger: OwnerLedgerRecord[];
  merchantAccount: SalonMerchantAccountRecord | null;
  settlements: OwnerSettlementRequestRecord[];
  combinedSummary: ReturnType<typeof aggregateMultiSalonOwnerWallets>;
}> {
  const supabase = getSupabaseClient() as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (
          k: string,
          v: string
        ) => {
          maybeSingle: () => Promise<{ data: Record<string, unknown> | null }>;
          order: (
            col: string,
            opts: { ascending: boolean }
          ) => {
            limit: (n: number) => Promise<{ data: Array<Record<string, unknown>> | null }>;
          };
        };
      } & Promise<{ data: Array<Record<string, unknown>> | null }>;
    };
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };

  const [walletRes, allWalletsRes, ledgerRes, merchantRes, settlementsRes] = await Promise.all([
    supabase.from('owner_earnings_wallets').select('*').eq('shop_id', shopId).maybeSingle(),
    supabase.from('owner_earnings_wallets').select('*'),
    supabase
      .from('owner_earnings_ledger')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.from('salon_merchant_accounts').select('*').eq('shop_id', shopId).maybeSingle(),
    supabase
      .from('owner_settlement_requests')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(30)
  ]);

  const snapshots: OwnerWalletSnapshot[] = (allWalletsRes.data ?? []).map(row => ({
    shopId: String(row.shop_id),
    pendingPaise: Number(row.pending_paise ?? 0),
    availablePaise: Number(row.available_paise ?? 0),
    processingPaise: Number(row.processing_paise ?? 0),
    settledTotalPaise: Number(row.settled_total_paise ?? 0),
    refundDeductionsPaise: Number(row.refund_deductions_paise ?? 0),
    disputedPaise: Number(row.disputed_paise ?? 0),
    salonCollectionsPaise: Number(row.salon_collections_paise ?? 0)
  }));

  return {
    wallet: (walletRes.data as OwnerEarningsWalletRecord | null) ?? null,
    ledger: (ledgerRes.data as OwnerLedgerRecord[] | null) ?? [],
    merchantAccount: (merchantRes.data as SalonMerchantAccountRecord | null) ?? null,
    settlements: (settlementsRes.data as OwnerSettlementRequestRecord[] | null) ?? [],
    combinedSummary: aggregateMultiSalonOwnerWallets(snapshots)
  };
}

export async function submitOwnerSettlementRequest(
  shopId: string,
  amountPaise: number,
  idempotencyKey: string
): Promise<{ status: string; settlement_id?: string }> {
  const supabase = getSupabaseClient() as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await supabase.rpc('request_owner_settlement', {
    p_shop_id: shopId,
    p_amount_paise: Math.round(amountPaise),
    p_idempotency_key: idempotencyKey
  });
  if (error) {
    throw new Error(error.message || 'Unable to submit settlement request.');
  }
  return data as { status: string; settlement_id?: string };
}

export async function updateOwnerBankAccountDisplay(params: {
  shopId: string;
  accountHolderName: string;
  bankName: string;
  bankLast4: string;
  ifscMasked: string;
  settlementSchedule: SettlementScheduleMode;
}): Promise<SalonMerchantAccountRecord> {
  const supabase = getSupabaseClient() as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await supabase.rpc('owner_update_bank_account_display', {
    p_shop_id: params.shopId,
    p_account_holder_name: params.accountHolderName.trim(),
    p_bank_name: params.bankName.trim(),
    p_bank_last4: params.bankLast4.trim(),
    p_ifsc_masked: params.ifscMasked.trim().toUpperCase(),
    p_settlement_schedule: params.settlementSchedule
  });
  if (error) {
    throw new Error(error.message || 'Unable to update bank account details.');
  }
  return data as SalonMerchantAccountRecord;
}

export function buildOwnerWalletId(shopId: string): string {
  return `TR-W-${shopId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

export function buildOwnerStatementCsv(ledger: readonly OwnerLedgerRecord[]): string {
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [
    [
      'Transaction ID',
      'Date',
      'Type',
      'Amount (INR)',
      'Pending After',
      'Available After',
      'Provider Ref',
      'Description'
    ].join(',')
  ];
  for (const e of ledger) {
    rows.push(
      [
        escape(e.id),
        escape(e.created_at),
        escape(e.entry_type),
        (e.amount_paise / 100).toFixed(2),
        (e.pending_after_paise / 100).toFixed(2),
        (e.available_after_paise / 100).toFixed(2),
        escape(e.provider_reference ?? ''),
        escape(e.description)
      ].join(',')
    );
  }
  return rows.join('\n');
}

export type OwnerLedgerFilterTab =
  'all' | 'earnings' | 'pending' | 'withdrawals' | 'refunds' | 'adjustments' | 'direct_collections';

export function filterOwnerLedgerByTab(
  ledger: readonly OwnerLedgerRecord[],
  tab: OwnerLedgerFilterTab,
  query = ''
): OwnerLedgerRecord[] {
  const q = query.trim().toLowerCase();
  return ledger.filter(entry => {
    const t = entry.entry_type;
    const matchesTab =
      tab === 'all'
        ? true
        : tab === 'earnings'
          ? t === 'online_service_release_to_available' || t === 'online_service_pending_credit'
          : tab === 'pending'
            ? t === 'online_service_pending_credit'
            : tab === 'withdrawals'
              ? t === 'settlement_reserve' ||
                t === 'settlement_completed' ||
                t === 'settlement_failed_release'
              : tab === 'refunds'
                ? t === 'refund_reversal_pending' ||
                  t === 'refund_reversal_available' ||
                  t === 'transfer_reversal_recovery'
                : tab === 'adjustments'
                  ? t === 'admin_adjustment' || t === 'dispute_hold' || t === 'dispute_release'
                  : t === 'salon_collection_info';
    if (!matchesTab) return false;
    if (!q) return true;
    return (
      entry.id.toLowerCase().includes(q) ||
      entry.description.toLowerCase().includes(q) ||
      (entry.provider_reference ?? '').toLowerCase().includes(q) ||
      (entry.order_id ?? '').toLowerCase().includes(q)
    );
  });
}
