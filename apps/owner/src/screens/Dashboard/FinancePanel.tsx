import { money, useFinance } from '../../utils/finance';
import { THEME } from '../../theme';
export function FinancePanel({ shopId }: { shopId: string }) {
  const f = useFinance(shopId, async url => window.location.assign(url));
  const s = f.data;
  const style = {
    padding: 20,
    borderRadius: 16,
    backgroundColor: THEME.colors.card,
    display: 'grid',
    gap: 12,
    alignContent: 'start'
  };
  return (
    <div
      style={{
        display: 'grid',
        gap: 16,
        gridTemplateColumns: 'repeat(auto-fit,minmax(270px,1fr))'
      }}
    >
      <section style={style}>
        <h3>Walk-in settlements</h3>
        {f.message && <p role="status">{f.message}</p>}
        {s && (
          <>
            <strong>
              {money(s.balance_paise)} pending · Due {s.next_due}
            </strong>
            <span>
              Today {money(s.today_paise)} · {s.eligible_count} eligible visits
            </span>
            <small>
              Collected {money(s.collected_paise)} · Settled {money(s.settled_paise)} · Uncollected{' '}
              {money(s.uncollected_paise)}
            </small>
            {s.balance_paise > 0 && (
              <>
                <input
                  aria-label="Payment in rupees"
                  placeholder="Full or partial payment (₹)"
                  value={f.payment}
                  onChange={event => f.setPayment(event.target.value)}
                />
                <button className="btn-primary" disabled={f.busy} onClick={f.pay}>
                  Pay now
                </button>
              </>
            )}
            {f.entries.slice(0, 5).map((e, i) => (
              <small key={i}>
                {e.created_at.slice(0, 10)} · {e.kind} · {money(e.amount_paise)}
              </small>
            ))}
            <a
              download="settlement.csv"
              href={'data:text/csv;charset=utf-8,' + encodeURIComponent(f.statement)}
            >
              Download statement
            </a>
            <input
              aria-label="Dispute reason"
              placeholder="Dispute reason"
              value={f.reason}
              maxLength={500}
              onChange={event => f.setReason(event.target.value)}
            />
            {f.data?.disputes.map(d => (
              <small key={d.id}>
                {d.status} · {d.reason}
              </small>
            ))}
            <button disabled={f.busy} onClick={f.dispute}>
              Raise dispute
            </button>
          </>
        )}
        <button onClick={f.refresh}>Refresh balances</button>
      </section>
      <section style={style}>
        <h3>Shop expenses</h3>
        <strong>
          {f.expenseTotal == null
            ? 'Expenses unavailable'
            : 'Last ' + f.expenses?.length + ' expenses · ' + money(f.expenseTotal)}
        </strong>
        {f.expenses?.map(e => (
          <small key={e.id}>
            {e.created_at.slice(0, 10)} · {e.category} · {money(e.amount_paise)}
          </small>
        ))}
        <input
          aria-label="Expense category"
          maxLength={60}
          placeholder="Rent, salaries, supplies…"
          value={f.category}
          onChange={event => f.setCategory(event.target.value)}
        />
        <input
          aria-label="Expense in rupees"
          placeholder="Amount (₹)"
          value={f.amount}
          onChange={event => f.setAmount(event.target.value)}
        />
        <button className="btn-primary" onClick={f.save} disabled={f.busy}>
          Record expense
        </button>
      </section>
    </div>
  );
}
