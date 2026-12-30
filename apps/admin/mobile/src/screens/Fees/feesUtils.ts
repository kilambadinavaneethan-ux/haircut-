import { type Language } from '@quickcut/shared';
import type { SettlementShopRow } from '../../../../governance';

export type FeesTabKey =
  | 'overview'
  | 'settlements'
  | 'wallets'
  | 'owner_wallets'
  | 'webhooks'
  | 'payment_controls'
  | 'settings';

export type FeesDateRangeKey =
  'today' | 'yesterday' | '7d' | '30d' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export type TrendGranularity = 'daily' | 'weekly' | 'monthly';

export type SettlementStatusFilter =
  'all' | 'pending' | 'partially_paid' | 'paid' | 'disputed' | 'overdue' | 'no_balance';

export type SettlementSortKey =
  'highest_pending' | 'lowest_pending' | 'oldest_balance' | 'salon_name';

export interface FinancialOrderItem {
  id: string;
  shop_id: string;
  shop_name: string;
  customer_id: string;
  queue_id: string | null;
  amount_paise: number;
  status: string;
  payment_id: string | null;
  refund_id: string | null;
  created_at: string;
  last_checked: string | null;
}

export interface FinancialLedgerItem {
  id: string;
  shop_id: string;
  shop_name: string;
  queue_id: string | null;
  order_id: string | null;
  kind: 'walkin' | 'settlement' | 'online' | 'refund' | 'reversal';
  amount_paise: number;
  payment_method?: string | null;
  reference_number?: string | null;
  payment_date?: string | null;
  notes?: string | null;
  verified_at?: string | null;
  created_at: string;
}

export interface UnifiedTransactionItem {
  id: string;
  reference: string;
  salonName: string;
  shopId: string;
  type: 'Online Fee' | 'Walk-in Settlement' | 'Walk-in Collection' | 'Refund' | 'Reversal';
  amountPaise: number;
  status: 'Succeeded' | 'Pending' | 'Failed' | 'Refunded';
  createdAt: string;
  verifiedAt: string | null;
  razorpayPaymentId: string | null;
  bookingId: string | null;
  customerRef: string | null;
  paymentMethod: string | null;
  refundStatus: string | null;
}

export function formatInr(paise: number, withDecimals = true): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  const rupees = safe / 100;
  return (
    '₹' +
    rupees.toLocaleString('en-IN', {
      minimumFractionDigits: withDecimals ? 2 : 0,
      maximumFractionDigits: withDecimals ? 2 : 0
    })
  );
}

export function resolveFeesDateRange(
  key: FeesDateRangeKey,
  customFrom?: string,
  customTo?: string,
  nowMs: number = Date.now()
): { startDate: string; endDate: string; label: string } {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(nowMs + istOffsetMs);
  const todayStr = nowIst.toISOString().slice(0, 10);

  if (key === 'today') {
    return { startDate: todayStr, endDate: todayStr, label: 'Today' };
  }
  if (key === 'yesterday') {
    const yest = new Date(nowIst.getTime() - 86_400_000).toISOString().slice(0, 10);
    return { startDate: yest, endDate: yest, label: 'Yesterday' };
  }
  if (key === '7d') {
    const start = new Date(nowIst.getTime() - 6 * 86_400_000).toISOString().slice(0, 10);
    return { startDate: start, endDate: todayStr, label: 'Last 7 Days' };
  }
  if (key === '30d') {
    const start = new Date(nowIst.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
    return { startDate: start, endDate: todayStr, label: 'Last 30 Days' };
  }
  if (key === 'this_month') {
    return { startDate: `${todayStr.slice(0, 7)}-01`, endDate: todayStr, label: 'This Month' };
  }
  if (key === 'last_month') {
    const y = nowIst.getUTCFullYear();
    const m = nowIst.getUTCMonth(); // 0-indexed
    const firstOfLast = new Date(Date.UTC(y, m - 1, 1));
    const lastOfLast = new Date(Date.UTC(y, m, 0));
    return {
      startDate: firstOfLast.toISOString().slice(0, 10),
      endDate: lastOfLast.toISOString().slice(0, 10),
      label: 'Last Month'
    };
  }
  if (key === 'this_year') {
    return { startDate: `${todayStr.slice(0, 4)}-01-01`, endDate: todayStr, label: 'This Year' };
  }
  const s = customFrom?.trim() || todayStr;
  const e = customTo?.trim() || todayStr;
  return { startDate: s, endDate: e, label: `${s} – ${e}` };
}

export interface QuickCutRevenueBreakdown {
  onlineReceivedPaise: number;
  walkinSettlementsReceivedPaise: number;
  refundsCompletedPaise: number;
  netFeesReceivedPaise: number;
  failedPaymentsCount: number;
}

export function computeQuickCutPeriodRevenue(
  ledger: readonly FinancialLedgerItem[],
  orders: readonly FinancialOrderItem[]
): QuickCutRevenueBreakdown {
  let onlineReceivedPaise = 0;
  let walkinSettlementsReceivedPaise = 0;
  let refundsCompletedPaise = 0;

  for (const entry of ledger) {
    if (entry.kind === 'online') {
      onlineReceivedPaise += Math.max(0, entry.amount_paise);
    } else if (entry.kind === 'settlement') {
      walkinSettlementsReceivedPaise += Math.abs(entry.amount_paise);
    } else if (entry.kind === 'refund') {
      refundsCompletedPaise += Math.abs(entry.amount_paise);
    }
  }

  const failedPaymentsCount = orders.filter(o => o.status === 'expired').length;
  const netFeesReceivedPaise = Math.max(
    0,
    onlineReceivedPaise + walkinSettlementsReceivedPaise - refundsCompletedPaise
  );

  return {
    onlineReceivedPaise,
    walkinSettlementsReceivedPaise,
    refundsCompletedPaise,
    netFeesReceivedPaise,
    failedPaymentsCount
  };
}

export interface RevenueTrendBucket {
  label: string;
  onlinePaise: number;
  settlementPaise: number;
  totalPaise: number;
}

export function computeRevenueTrend(
  ledger: readonly FinancialLedgerItem[],
  granularity: TrendGranularity
): RevenueTrendBucket[] {
  const map = new Map<string, RevenueTrendBucket>();

  for (const entry of ledger) {
    if (entry.kind !== 'online' && entry.kind !== 'settlement') continue;
    const d = new Date(entry.created_at);
    if (Number.isNaN(d.getTime())) continue;

    let key: string;
    let label: string;
    if (granularity === 'daily') {
      key = d.toISOString().slice(0, 10);
      label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    } else if (granularity === 'weekly') {
      const copy = new Date(d);
      const day = copy.getUTCDay();
      copy.setUTCDate(copy.getUTCDate() - day);
      key = copy.toISOString().slice(0, 10);
      label = `W/${copy.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
    } else {
      key = d.toISOString().slice(0, 7);
      label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    }

    const existing = map.get(key) ?? {
      label,
      onlinePaise: 0,
      settlementPaise: 0,
      totalPaise: 0
    };
    const amt = Math.abs(entry.amount_paise);
    if (entry.kind === 'online') existing.onlinePaise += amt;
    else existing.settlementPaise += amt;
    existing.totalPaise = existing.onlinePaise + existing.settlementPaise;
    map.set(key, existing);
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-7)
    .map(([, val]) => val);
}

export function computePaymentDistribution(
  onlinePaise: number,
  walkinPaise: number
): { onlinePct: number; walkinPct: number; totalPaise: number } {
  const safeOnline = Math.max(0, onlinePaise);
  const safeWalkin = Math.max(0, walkinPaise);
  const total = safeOnline + safeWalkin;
  if (total === 0) return { onlinePct: 0, walkinPct: 0, totalPaise: 0 };
  const onlinePct = Math.round((safeOnline / total) * 100);
  return { onlinePct, walkinPct: 100 - onlinePct, totalPaise: total };
}

export function mapSettlementStatusMeta(row: SettlementShopRow): {
  key: SettlementStatusFilter;
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  color: string;
} {
  if (row.open_disputes > 0 || row.settlement_status === 'disputed') {
    return { key: 'disputed', label: 'Disputed', tone: 'info', color: '#7C3AED' };
  }
  if (row.settlement_status === 'overdue') {
    return { key: 'overdue', label: 'Overdue', tone: 'danger', color: '#DC2626' };
  }
  if (row.balance_paise === 0 && row.settled_paise > 0) {
    return { key: 'paid', label: 'Settled', tone: 'success', color: '#16A34A' };
  }
  if (row.balance_paise > 0 && row.settled_paise > 0) {
    return { key: 'partially_paid', label: 'Partially Paid', tone: 'info', color: '#2563EB' };
  }
  if (row.balance_paise > 0) {
    return { key: 'pending', label: 'Pending', tone: 'warning', color: '#D97706' };
  }
  return { key: 'no_balance', label: 'No Balance', tone: 'neutral', color: '#6B7280' };
}

export function filterAndSortSettlements(
  rows: readonly SettlementShopRow[],
  opts: {
    search: string;
    statusFilter: SettlementStatusFilter;
    district?: string;
    city?: string;
    sortBy: SettlementSortKey;
  }
): SettlementShopRow[] {
  const q = opts.search.trim().toLowerCase();
  const filtered = rows.filter(row => {
    const meta = mapSettlementStatusMeta(row);
    if (opts.statusFilter !== 'all' && meta.key !== opts.statusFilter) return false;
    if (opts.district && opts.district !== 'all' && (row.district || '').trim() !== opts.district) {
      return false;
    }
    if (opts.city && opts.city !== 'all' && (row.city || '').trim() !== opts.city) {
      return false;
    }
    if (!q) return true;
    return [
      row.shop_name,
      row.owner_name ?? '',
      row.address,
      row.city ?? '',
      row.district ?? '',
      row.shop_id
    ]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (opts.sortBy) {
      case 'lowest_pending':
        return a.balance_paise - b.balance_paise;
      case 'oldest_balance':
        return b.collected_paise - b.settled_paise - (a.collected_paise - a.settled_paise);
      case 'salon_name':
        return a.shop_name.localeCompare(b.shop_name);
      case 'highest_pending':
      default:
        return b.balance_paise - a.balance_paise;
    }
  });
  return sorted;
}

export function validateSettlementForm(input: {
  amountInr: string;
  outstandingPaise: number;
  reference: string;
  paymentDate: string;
  allowAdjustment?: boolean;
}): { valid: boolean; errors: Record<string, string>; amountPaise: number } {
  const errors: Record<string, string> = {};
  const parsed = Number(input.amountInr.trim());
  const amountPaise = Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;

  if (!input.amountInr.trim() || !Number.isFinite(parsed) || amountPaise <= 0) {
    errors.amount = 'Amount must be greater than ₹0.';
  } else if (!input.allowAdjustment && amountPaise > input.outstandingPaise) {
    errors.amount = `Amount cannot exceed outstanding balance (${formatInr(input.outstandingPaise)}).`;
  }

  if (!input.reference.trim()) {
    errors.reference = 'Transaction reference is required.';
  } else if (input.reference.trim().length < 3) {
    errors.reference = 'Reference must be at least 3 characters.';
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paymentDate.trim())) {
    errors.paymentDate = 'Enter a valid date (YYYY-MM-DD).';
  } else {
    const dt = new Date(`${input.paymentDate.trim()}T00:00:00Z`);
    if (Number.isNaN(dt.getTime())) {
      errors.paymentDate = 'Invalid calendar date.';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors, amountPaise };
}

export function buildUnifiedTransactions(
  ledger: readonly FinancialLedgerItem[],
  orders: readonly FinancialOrderItem[]
): UnifiedTransactionItem[] {
  const list: UnifiedTransactionItem[] = [];
  const orderById = new Map(orders.map(o => [o.id, o]));

  for (const entry of ledger) {
    const linkedOrder = entry.order_id ? orderById.get(entry.order_id) : undefined;
    const typeMap: Record<FinancialLedgerItem['kind'], UnifiedTransactionItem['type']> = {
      online: 'Online Fee',
      settlement: 'Walk-in Settlement',
      walkin: 'Walk-in Collection',
      refund: 'Refund',
      reversal: 'Reversal'
    };
    list.push({
      id: entry.id,
      reference:
        entry.reference_number ||
        linkedOrder?.payment_id ||
        `TXN-${entry.id.slice(0, 8).toUpperCase()}`,
      salonName: entry.shop_name,
      shopId: entry.shop_id,
      type: typeMap[entry.kind],
      amountPaise: Math.abs(entry.amount_paise),
      status: entry.kind === 'refund' ? 'Refunded' : 'Succeeded',
      createdAt: entry.created_at,
      verifiedAt: entry.verified_at ?? linkedOrder?.last_checked ?? null,
      razorpayPaymentId: linkedOrder?.payment_id ?? null,
      bookingId: entry.queue_id ?? linkedOrder?.queue_id ?? null,
      customerRef: linkedOrder?.customer_id
        ? `CUS-${linkedOrder.customer_id.slice(0, 6).toUpperCase()}`
        : null,
      paymentMethod: entry.payment_method ?? (entry.kind === 'online' ? 'Razorpay' : null),
      refundStatus: linkedOrder?.refund_id ? 'Refunded' : null
    });
  }

  for (const ord of orders) {
    if (ord.status === 'pending' || ord.status === 'expired' || ord.status === 'refund_pending') {
      list.push({
        id: `ord-${ord.id}`,
        reference: ord.payment_id || `ORD-${ord.id.slice(0, 8).toUpperCase()}`,
        salonName: ord.shop_name,
        shopId: ord.shop_id,
        type: 'Online Fee',
        amountPaise: ord.amount_paise,
        status: ord.status === 'expired' ? 'Failed' : 'Pending',
        createdAt: ord.created_at,
        verifiedAt: ord.last_checked,
        razorpayPaymentId: ord.payment_id,
        bookingId: ord.queue_id,
        customerRef: `CUS-${ord.customer_id.slice(0, 6).toUpperCase()}`,
        paymentMethod: 'Razorpay',
        refundStatus: ord.status === 'refund_pending' ? 'Pending' : null
      });
    }
  }

  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return list;
}

const FEES_TRANSLATIONS: Record<string, { en: string; ta: string }> = {
  fees_payments: { en: 'Fees & Payments', ta: 'கட்டணம் & தீர்வுகள்' },
  fees_subtitle: {
    en: 'Manage customer fees and salon settlements',
    ta: 'வாடிக்கையாளர் கட்டணம் மற்றும் சலூன் தீர்வுகளை நிர்வகிக்கவும்'
  },
  overview: { en: 'Overview', ta: 'மேலோட்டம்' },
  settlements: { en: 'Settlements', ta: 'தீர்வுகள்' },
  wallets: { en: 'Wallets', ta: 'பணப்பைகள்' },
  webhooks: { en: 'Razorpay', ta: 'ரேசர்பே' },
  settings: { en: 'Settings', ta: 'அமைப்புகள்' },
  quickcut_fees_received: { en: 'Trimmly Fees Received', ta: 'டிரிம்லி பெற்ற கட்டணம்' },
  no_payment_activity: {
    en: 'No payment activity during this period.',
    ta: 'இந்த காலகட்டத்தில் கட்டண செயல்பாடு இல்லை.'
  },
  recent_transactions: { en: 'Recent Transactions', ta: 'சமீபத்திய பரிவர்த்தனைகள்' },
  view_all_transactions: { en: 'View All Transactions', ta: 'அனைத்து பரிவர்த்தனைகள்' },
  search_salons: { en: 'Search salon, owner or location...', ta: 'சலூன், உரிமையாளர் அல்லது இடம்...' },
  no_balance_due: { en: 'No balance due', ta: 'நிலுவை இல்லை' },
  record_settlement: { en: 'Record Settlement', ta: 'தீர்வை பதிவு செய்' },
  save_changes: { en: 'Save Changes', ta: 'மாற்றங்களைச் சேமி' }
};

export function tFees(key: keyof typeof FEES_TRANSLATIONS, lang: Language = 'en'): string {
  const entry = FEES_TRANSLATIONS[key];
  if (!entry) return String(key);
  return lang === 'ta' ? entry.ta : entry.en;
}
