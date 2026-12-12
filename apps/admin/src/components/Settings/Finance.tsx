import React from 'react';
import { Shop } from '@quickcut/shared';
import { frequencies, rupees, useFinance } from '../../../governance';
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
  return (
    <section className="admin-card" style={{ display: 'grid', gap: 14, marginBottom: 20 }}>
      <h2>Customer convenience fees</h2>
      <p>Owners retain all service revenue. Set a fee to zero to disable it for new bookings.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <label>
          Online (₹)
          <input inputMode="decimal" value={f.online} onChange={e => f.setOnline(e.target.value)} />
        </label>
        <label>
          Walk-in (₹)
          <input inputMode="decimal" value={f.walkin} onChange={e => f.setWalkin(e.target.value)} />
        </label>
        <label>
          Settlement frequency
          <select value={f.frequency} onChange={e => f.setFrequency(e.target.value)}>
            {frequencies.map(k => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>
      <div style={{ display: 'flex', gap: 12 }}>
        <button
          style={{ padding: 12, background: 'var(--accent-gold)', borderRadius: 8 }}
          disabled={f.busy || !f.valid}
          onClick={() => {
            if (window.confirm(f.confirmation)) void f.save();
          }}
        >
          Save customer fees
        </button>
        <button disabled={f.busy} onClick={() => void f.load()}>
          Reload policy
        </button>
      </div>
      <p role="status">{f.message}</p>
      <h3>Walk-in settlements</h3>
      <input
        aria-label="Search shop name or address"
        placeholder="Search shop name or address"
        value={f.query}
        onChange={e => f.setQuery(e.target.value)}
      />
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
                          if (window.confirm('Close without adjustment?'))
                            void f.decide(d.id, 'resolved');
                        }}
                      >
                        Resolve
                      </button>
                      <button
                        disabled={f.busy}
                        onClick={() => {
                          if (window.confirm('Reject dispute?')) void f.decide(d.id, 'rejected');
                        }}
                      >
                        Reject
                      </button>
                      <button
                        disabled={f.busy}
                        onClick={() => {
                          const id = window.prompt('Enter the walk-in ledger ID to reverse');
                          const item = f.balance?.entries.find(
                            e => e.kind === 'walkin' && e.id === id
                          );
                          if (!item) return window.alert('Select an existing walk-in ledger ID.');
                          if (
                            window.confirm(
                              'Reverse ' +
                                rupees(item.amount_paise) +
                                ' for ' +
                                item.created_at +
                                '?'
                            )
                          )
                            void f.decide(d.id, 'resolved', item.id);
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
