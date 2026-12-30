import React from 'react';
import { Shop } from '@quickcut/shared';
import { frequencies, rupees, useFinance } from '../../../governance';
import {
  showTrimlyWebAlert,
  showTrimlyWebConfirm,
  showTrimlyWebPrompt
} from '../../utils/webDialog';

const SETTLEMENT_STATUS_FILTERS = ['all', 'pending', 'partially_paid', 'disputed', 'paid', 'open'];

export function Finance({ shops }: { shops: Shop[] }) {
  const f = useFinance(shops);

  function download() {
    if (!f.balance || !f.selected) return;
    const csv = [
      'Date,Kind,Paise',
      ...(f.balance.entries ?? []).map(e =>
        [
          new Date(e.created_at).toISOString(),
          e.kind.replace(/[^a-z_]/gi, ''),
          Number(e.amount_paise)
        ].join(',')
      )
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'ledger-' + f.selected.id + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function downloadAllOverview() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([f.overviewCsv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'trimmly-settlements-overview.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <section className="admin-card" style={{ display: 'grid', gap: 16, marginBottom: 20 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Payment and Convenience Fee Settings</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            Shop owners retain 100% of haircut revenue.{' '}
            {f.feeEffectiveAt ? `Last updated ${new Date(f.feeEffectiveAt).toLocaleString()}.` : ''}
          </p>
        </div>
        <span
          className="badge"
          style={{
            background: f.feesEnabled ? 'var(--accent-green)' : 'var(--bg-subtle)',
            color: f.feesEnabled ? 'var(--text-inverse)' : 'var(--text-primary)',
            border: '1px solid var(--border-color)'
          }}
        >
          {f.statusSummary}
        </span>
      </div>

      <div
        style={{
          padding: 12,
          borderRadius: 10,
          background: 'var(--bg-subtle)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10
        }}
      >
        <div style={{ fontSize: 13 }}>
          <strong>Razorpay Payment Backend Status:</strong>{' '}
          {!f.backendHealth.checked
            ? 'Checking...'
            : f.backendHealth.deployed && f.backendHealth.razorpayConfigured
              ? 'Ready (Test Mode Keys Active)'
              : f.backendHealth.deployed
                ? 'Edge Function deployed · Razorpay secrets missing'
                : 'Not configured (Edge Function unavailable — zero-fee mode safe)'}
        </div>
        <button type="button" disabled={f.busy} onClick={() => void f.probeBackend()}>
          Check Payment Backend
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={f.onlineFeeEnabled}
            onChange={e => f.setOnlineFeeEnabled(e.target.checked)}
          />
          <span>Enable Online Convenience Fee</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={f.walkinFeeEnabled}
            onChange={e => f.setWalkinFeeEnabled(e.target.checked)}
          />
          <span>Enable Walk-in Convenience Fee</span>
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <label>
          Online Convenience Fee Amount (₹)
          <input
            inputMode="decimal"
            value={f.online}
            disabled={!f.onlineFeeEnabled}
            onChange={e => f.setOnline(e.target.value)}
          />
        </label>
        <label>
          Walk-in Convenience Fee Amount (₹)
          <input
            inputMode="decimal"
            value={f.walkin}
            disabled={!f.walkinFeeEnabled}
            onChange={e => f.setWalkin(e.target.value)}
          />
        </label>
        <label>
          Settlement Frequency
          <select value={f.frequency} onChange={e => f.setFrequency(e.target.value)}>
            {frequencies.map(k => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <button
          style={{ padding: 12, background: 'var(--accent-gold)', borderRadius: 8 }}
          disabled={f.busy || !f.valid}
          onClick={() => {
            void showTrimlyWebConfirm('Save Fee Settings?', f.confirmation, {
              confirmLabel: 'Save Settings'
            }).then(ok => {
              if (ok) void f.save();
            });
          }}
        >
          Save Fee Settings
        </button>
        <button
          type="button"
          disabled={f.busy}
          onClick={() => {
            f.setOnlineFeeEnabled(false);
            f.setWalkinFeeEnabled(false);
            f.setOnline('0');
            f.setWalkin('0');
          }}
        >
          Reset to ₹0 Test Mode
        </button>
        <button type="button" disabled={f.busy} onClick={() => void f.load()}>
          Reload Policy
        </button>
      </div>
      <p role="status" style={{ fontWeight: 600 }}>
        {f.message}
      </p>

      {f.feeHistory.length > 0 && (
        <div
          style={{
            display: 'grid',
            gap: 6,
            padding: 12,
            borderRadius: 10,
            background: 'var(--bg-subtle)'
          }}
        >
          <strong style={{ fontSize: 13 }}>Settings Change History</strong>
          {f.feeHistory.slice(0, 8).map(entry => {
            const nextPol = (entry.payload?.next ?? entry.payload ?? {}) as {
              online_paise?: number;
              walkin_paise?: number;
              fees_enabled?: boolean;
            };
            return (
              <small key={entry.id}>
                {new Date(entry.created_at).toLocaleString()} · {entry.actor_name || 'Super Admin'}{' '}
                · Online ₹{(nextPol.online_paise ?? 0) / 100} / Walk-in ₹
                {(nextPol.walkin_paise ?? 0) / 100}{' '}
                {nextPol.fees_enabled === false ? '(Disabled / Test Mode)' : ''}
              </small>
            );
          })}
        </div>
      )}

      {f.overview && (
        <div
          className="stack-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
            padding: 12,
            borderRadius: 10,
            background: 'var(--bg-subtle)'
          }}
        >
          <div>
            <small>Pending Settlement</small>
            <div>
              <strong>{rupees(f.overview.total_pending_paise)}</strong>
            </div>
          </div>
          <div>
            <small>Walk-in Collected</small>
            <div>
              <strong>{rupees(f.overview.total_collected_paise)}</strong>
            </div>
          </div>
          <div>
            <small>Settled to Trimmly</small>
            <div>
              <strong>{rupees(f.overview.total_settled_paise)}</strong>
            </div>
          </div>
          <div>
            <small>Uncollected Walk-in</small>
            <div>
              <strong>{rupees(f.overview.total_uncollected_paise)}</strong>
            </div>
          </div>
          <div>
            <small>Online Fees</small>
            <div>
              <strong>{rupees(f.overview.total_online_paise)}</strong>
            </div>
          </div>
          <div>
            <small>Refunded / Open Disputes</small>
            <div>
              <strong>
                {rupees(f.overview.total_refunded_paise)} · {f.overview.open_disputes_count} open
              </strong>
            </div>
          </div>
        </div>
      )}

      <h3>Walk-in settlements</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <input
          aria-label="Search shop, owner, city or district"
          placeholder="Search shop, owner, city, or district"
          value={f.query}
          onChange={e => f.setQuery(e.target.value)}
          style={{ flex: 1, minWidth: 220 }}
        />
        <select
          aria-label="Filter by settlement status"
          value={f.statusFilter}
          onChange={e => f.setStatusFilter(e.target.value)}
        >
          {SETTLEMENT_STATUS_FILTERS.map(st => (
            <option key={st} value={st}>
              Status: {st.replace('_', ' ')}
            </option>
          ))}
        </select>
        <button type="button" onClick={downloadAllOverview}>
          Export All Settlements CSV
        </button>
      </div>

      {f.overviewMatches.length > 0 && (
        <div style={{ display: 'grid', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
          {f.overviewMatches.slice(0, 30).map(row => (
            <button
              key={row.shop_id}
              type="button"
              onClick={() => f.select(row.shop_id)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: 8,
                background:
                  f.selected?.id === row.shop_id ? 'var(--accent-gold-light)' : 'var(--bg-subtle)',
                border: '1px solid var(--border-color)',
                textAlign: 'left',
                color: 'var(--text-primary)'
              }}
            >
              <span>
                <strong>{row.shop_name}</strong> · {row.owner_name || 'Owner'}
                {row.city || row.district
                  ? ` (${[row.city, row.district].filter(Boolean).join(', ')})`
                  : ''}
              </span>
              <span>
                {row.settlement_status.replace('_', ' ').toUpperCase()} · Due{' '}
                {rupees(row.balance_paise)}
              </span>
            </button>
          ))}
        </div>
      )}

      <select
        aria-label="View shop balance"
        value={f.selected?.id || ''}
        onChange={e => f.select(e.target.value)}
      >
        <option value="">Select a shop · first 20 matches</option>
        {f.matches.map(s => (
          <option value={s.id} key={s.id}>
            {s.name} · {s.address}
          </option>
        ))}
      </select>
      {f.selected && (
        <>
          <h4>{f.selected.name}</h4>
          <button onClick={() => f.select(f.selected!.id)}>Refresh balance</button>
          <p role="status">{f.error || f.rows.join(' · ') || 'Loading ledger…'}</p>
          {f.balance && (
            <>
              {f.balance.disputes.map(d => (
                <div key={d.id}>
                  <p>
                    {d.status} · {d.reason}
                  </p>
                  {d.status === 'open' ? (
                    <>
                      <button
                        disabled={f.busy}
                        onClick={() => {
                          void showTrimlyWebConfirm(
                            'Resolve Dispute?',
                            'Close without adjustment?',
                            { confirmLabel: 'Resolve' }
                          ).then(ok => {
                            if (ok) void f.decide(d.id, 'resolved');
                          });
                        }}
                      >
                        Resolve
                      </button>
                      <button
                        disabled={f.busy}
                        onClick={() => {
                          void showTrimlyWebConfirm('Reject Dispute?', 'Reject this dispute?', {
                            confirmLabel: 'Reject',
                            destructive: true
                          }).then(ok => {
                            if (ok) void f.decide(d.id, 'rejected');
                          });
                        }}
                      >
                        Reject
                      </button>
                      <button
                        disabled={f.busy}
                        onClick={() => {
                          void (async () => {
                            const id = await showTrimlyWebPrompt(
                              'Reverse Collection',
                              'Enter the walk-in ledger ID to reverse.',
                              'Ledger ID'
                            );
                            if (!id) return;
                            const item = f.balance?.entries.find(
                              e => e.kind === 'walkin' && e.id === id
                            );
                            if (!item) {
                              await showTrimlyWebAlert(
                                'Not Found',
                                'Select an existing walk-in ledger ID.'
                              );
                              return;
                            }
                            const ok = await showTrimlyWebConfirm(
                              'Confirm Reversal',
                              'Reverse ₹' +
                                (item.amount_paise / 100).toFixed(2) +
                                ' for ' +
                                item.created_at +
                                '?',
                              { confirmLabel: 'Reverse', destructive: true }
                            );
                            if (ok) void f.decide(d.id, 'resolved', item.id);
                          })();
                        }}
                      >
                        Reverse a collection
                      </button>
                    </>
                  ) : null}
                </div>
              ))}
              <button onClick={download}>Download displayed ledger CSV</button>
              {(f.balance.entries ?? []).map((entry, i) => (
                <div key={i}>
                  {new Date(entry.created_at).toLocaleString()} · {entry.kind} ·{' '}
                  {rupees(entry.amount_paise)} {entry.id}
                </div>
              ))}
            </>
          )}
        </>
      )}
    </section>
  );
}
