import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PLATFORM_PAYMENT_CONTROLS,
  formatCompactRupees,
  formatCurrencyIndianPaise,
  formatMaskedBankAccount,
  getSupabaseClient,
  type Shop
} from '@quickcut/shared';
import { THEME } from '../../theme';

interface WalletRow {
  shop_id: string;
  pending_paise: number;
  available_paise: number;
  processing_paise: number;
  on_hold_paise?: number;
  settled_total_paise: number;
  refund_deductions_paise: number;
  salon_collections_paise: number;
  withdrawal_restricted?: boolean;
}

interface LedgerRow {
  id: string;
  entry_type: string;
  amount_paise: number;
  description: string;
  provider_reference: string | null;
  created_at: string;
}

export function OwnerWalletWebTab({ activeShop, shops }: { activeShop: Shop; shops: Shop[] }) {
  const [wallet, setWallet] = useState<WalletRow | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [merchantStatus, setMerchantStatus] = useState('not_configured');
  const [merchantBankLast4, setMerchantBankLast4] = useState<string | null>(null);
  const [hideBalance, setHideBalance] = useState(false);
  const [filter, setFilter] = useState<'all' | 'earnings' | 'withdrawals' | 'refunds' | 'direct'>(
    'all'
  );
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sb = getSupabaseClient() as unknown as {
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
          };
        };
      };
      const [wRes, lRes, mRes] = await Promise.all([
        sb.from('owner_earnings_wallets').select('*').eq('shop_id', activeShop.id).maybeSingle(),
        sb
          .from('owner_earnings_ledger')
          .select('*')
          .eq('shop_id', activeShop.id)
          .order('created_at', { ascending: false })
          .limit(50),
        sb
          .from('salon_merchant_accounts')
          .select('verification_status, bank_last4')
          .eq('shop_id', activeShop.id)
          .maybeSingle()
      ]);
      if (wRes.data) setWallet(wRes.data as unknown as WalletRow);
      setLedger((lRes.data ?? []) as unknown as LedgerRow[]);
      setMerchantStatus(String(mRes.data?.verification_status ?? 'not_configured'));
      setMerchantBankLast4(typeof mRes.data?.bank_last4 === 'string' ? mRes.data.bank_last4 : null);
    } catch {
      // Safe fallback before migration 20261227000001/2 is applied
    } finally {
      setLoading(false);
    }
  }, [activeShop.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (filter === 'all') return ledger;
    if (filter === 'earnings') return ledger.filter(e => e.entry_type.includes('online_service'));
    if (filter === 'withdrawals') return ledger.filter(e => e.entry_type.includes('settlement'));
    if (filter === 'refunds') return ledger.filter(e => e.entry_type.includes('refund'));
    return ledger.filter(e => e.entry_type === 'salon_collection_info');
  }, [filter, ledger]);

  const downloadCsv = () => {
    const rows = [
      'ID,Date,Type,Amount INR,Provider Ref,Description',
      ...filtered.map(e =>
        [
          e.id,
          e.created_at,
          e.entry_type,
          (e.amount_paise / 100).toFixed(2),
          e.provider_reference ?? '',
          `"${e.description.replace(/"/g, '""')}"`
        ].join(',')
      )
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trimmly-owner-wallet-${activeShop.id.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmt = (p: number) =>
    hideBalance ? '₹ ••••••' : formatCurrencyIndianPaise(p, { decimals: 2 });
  const avail = wallet?.available_paise ?? 0;
  const walletId = `TR-W-${activeShop.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Chocolate & Gold Hero Card */}
      <div
        style={{
          background: '#3B2118',
          border: '1.5px solid #E4BA68',
          borderRadius: 20,
          padding: 24,
          color: '#FFF8EF',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <img
              src="/trimly-logo-transparent.png"
              alt="Trimmly"
              style={{ width: 28, height: 28 }}
            />
            <span style={{ fontSize: 18, fontWeight: 800 }}>Trimmly Business Wallet</span>
            <span style={{ fontSize: 12, color: '#E4BA68', fontWeight: 700 }}>{walletId}</span>
          </div>
          <div style={{ fontSize: 12, color: '#E4BA68', fontWeight: 700, letterSpacing: 0.8 }}>
            AVAILABLE BALANCE · {activeShop.name} ({shops.length} salon
            {shops.length === 1 ? '' : 's'})
          </div>
          <div style={{ fontSize: 36, fontWeight: 800, marginTop: 4 }}>{fmt(avail)}</div>
          <div style={{ fontSize: 12, color: '#D8C8BD', marginTop: 4 }}>
            Bank status: <strong>{merchantStatus.replace(/_/g, ' ').toUpperCase()}</strong> (
            {formatMaskedBankAccount(merchantBankLast4)}) · Min withdrawal{' '}
            {formatCompactRupees(DEFAULT_PLATFORM_PAYMENT_CONTROLS.minSettlementPaise)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setHideBalance(h => !h)}
            style={{
              background: '#241914',
              color: '#E4BA68',
              border: '1px solid #E4BA68',
              borderRadius: 10,
              padding: '10px 14px',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            {hideBalance ? 'Show Balance' : 'Hide Balance'}
          </button>
          <button
            type="button"
            onClick={downloadCsv}
            style={{
              background: '#E4BA68',
              color: '#21130D',
              border: 'none',
              borderRadius: 10,
              padding: '10px 16px',
              fontWeight: 800,
              cursor: 'pointer'
            }}
          >
            Download CSV Statement
          </button>
        </div>
      </div>

      {/* Balance Categories */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 12
        }}
      >
        {[
          { label: 'Pending Earnings', val: wallet?.pending_paise ?? 0 },
          { label: 'Processing Withdrawals', val: wallet?.processing_paise ?? 0 },
          { label: 'On-Hold Balance', val: wallet?.on_hold_paise ?? 0 },
          { label: 'Total Withdrawn', val: wallet?.settled_total_paise ?? 0 },
          { label: 'Refund Deductions', val: wallet?.refund_deductions_paise ?? 0 },
          { label: 'Direct Salon Collections', val: wallet?.salon_collections_paise ?? 0 }
        ].map(c => (
          <div
            key={c.label}
            style={{
              background: THEME.colors.card,
              border: `1px solid ${THEME.colors.border}`,
              borderRadius: 14,
              padding: 16
            }}
          >
            <div style={{ fontSize: 12, color: THEME.colors.textSecondary, fontWeight: 600 }}>
              {c.label}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>{fmt(c.val)}</div>
          </div>
        ))}
      </div>

      {/* Transaction History */}
      <div
        style={{
          background: THEME.colors.card,
          border: `1px solid ${THEME.colors.border}`,
          borderRadius: 16,
          padding: 18
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14
          }}
        >
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Wallet Transaction History</h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['all', 'earnings', 'withdrawals', 'refunds', 'direct'] as const).map(k => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: `1px solid ${filter === k ? '#E4BA68' : THEME.colors.border}`,
                  background: filter === k ? '#E4BA68' : 'transparent',
                  color: filter === k ? '#21130D' : THEME.colors.textPrimary,
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                {k.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p style={{ color: THEME.colors.textSecondary }}>Loading wallet records...</p>
        ) : filtered.length === 0 ? (
          <p style={{ color: THEME.colors.textSecondary }}>
            No owner wallet ledger entries found yet for this salon.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${THEME.colors.border}`, textAlign: 'left' }}>
                  <th style={{ padding: '8px 6px' }}>Date</th>
                  <th style={{ padding: '8px 6px' }}>Type</th>
                  <th style={{ padding: '8px 6px' }}>Description</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(row => (
                  <tr key={row.id} style={{ borderBottom: `1px solid ${THEME.colors.border}` }}>
                    <td style={{ padding: '10px 6px', whiteSpace: 'nowrap' }}>
                      {new Date(row.created_at).toLocaleString()}
                    </td>
                    <td style={{ padding: '10px 6px' }}>{row.entry_type.replace(/_/g, ' ')}</td>
                    <td style={{ padding: '10px 6px' }}>{row.description}</td>
                    <td style={{ padding: '10px 6px', textAlign: 'right', fontWeight: 700 }}>
                      {formatCurrencyIndianPaise(row.amount_paise, { decimals: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
