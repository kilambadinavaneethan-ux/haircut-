import React, { useState } from 'react';
import { calculateProfitAndLoss, formatShopLocalDate } from '@quickcut/shared';
import { EXPENSE_CATEGORIES, money, useFinance } from '../../utils/finance';
import { OwnerStaffMember } from '../../utils/ownerStats';
import { THEME } from '../../theme';

export function FinancePanel({
  shopId,
  periodRevenuePaise = 0,
  staff = []
}: {
  shopId: string;
  periodRevenuePaise?: number;
  staff?: OwnerStaffMember[];
}) {
  const f = useFinance(shopId, async url => window.location.assign(url));
  const s = f.data;
  const pnl = calculateProfitAndLoss(periodRevenuePaise, f.expenseTotal ?? 0);
  const [salaryStaffId, setSalaryStaffId] = useState(staff[0]?.user_id ?? '');
  const [salaryAmount, setSalaryAmount] = useState('');
  const [salaryMonth, setSalaryMonth] = useState(() =>
    formatShopLocalDate(Date.now(), 'Asia/Kolkata').slice(0, 7)
  );
  const style = {
    padding: 20,
    borderRadius: 16,
    backgroundColor: THEME.colors.card,
    border: `1px solid ${THEME.colors.border}`,
    display: 'grid',
    gap: 12,
    alignContent: 'start'
  };

  return (
    <div
      className="stack-grid"
      style={{
        display: 'grid',
        gap: 16,
        gridTemplateColumns: 'repeat(auto-fit,minmax(290px,1fr))'
      }}
    >
      <section style={style}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Walk-in settlements</h3>
          {f.settlementStatus && (
            <span className="badge" style={{ textTransform: 'uppercase' }}>
              {f.settlementStatus.replace('_', ' ')}
            </span>
          )}
        </div>
        {f.message && <p role="status">{f.message}</p>}
        {s && (
          <>
            <strong>
              {s.balance_paise === 0 && s.collected_paise === 0
                ? '₹0.00 due · Zero-fee mode (100% service revenue kept by shop)'
                : `${money(s.balance_paise)} pending · Due ${s.next_due} (${s.frequency ?? 'weekly'})`}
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
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    aria-label="Payment in rupees"
                    placeholder="Partial or full (₹)"
                    value={f.payment}
                    onChange={event => f.setPayment(event.target.value)}
                    style={{ flex: 1, minWidth: 130 }}
                  />
                  <button className="btn-primary" disabled={f.busy} onClick={f.pay}>
                    Pay Now
                  </button>
                  <button type="button" disabled={f.busy} onClick={f.payFull}>
                    Pay Full ({money(s.balance_paise)})
                  </button>
                </div>
              </>
            )}
            {f.entries.slice(0, 6).map((e, i) => (
              <small key={i}>
                {formatShopLocalDate(e.created_at, 'Asia/Kolkata')} · {e.kind} ·{' '}
                {money(e.amount_paise)}
              </small>
            ))}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <a
                download="settlement.csv"
                href={'data:text/csv;charset=utf-8,' + encodeURIComponent(f.statement)}
              >
                Download CSV Statement
              </a>
              <button type="button" onClick={() => window.print()}>
                Print / Save Receipt
              </button>
            </div>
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
        <h3 style={{ margin: 0 }}>Shop expenses &amp; Profit &amp; Loss</h3>
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            backgroundColor: THEME.colors.bgSubtle,
            display: 'grid',
            gap: 4
          }}
        >
          <strong style={{ fontSize: 13 }}>
            Period Net Profit: {money(pnl.netProfitPaise)}
            {pnl.marginPercent != null ? ` (${pnl.marginPercent}% margin)` : ''}
          </strong>
          <small>
            Service Revenue {money(pnl.revenuePaise)} − Expenses {money(pnl.expensesPaise)}
          </small>
        </div>
        <strong>
          {f.expenseTotal == null
            ? 'Expenses unavailable'
            : 'Last ' + f.expenses?.length + ' expenses · ' + money(f.expenseTotal)}
        </strong>
        {f.expenses?.slice(0, 8).map(e => (
          <small key={e.id}>
            {e.expense_date || formatShopLocalDate(e.created_at, 'Asia/Kolkata')} · {e.category} ·{' '}
            {money(e.amount_paise)}
            {e.description ? ` — ${e.description}` : ''}
          </small>
        ))}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EXPENSE_CATEGORIES.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => f.setCategory(cat)}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                fontSize: 11,
                border: `1px solid ${THEME.colors.border}`
              }}
            >
              {cat}
            </button>
          ))}
        </div>
        <input
          aria-label="Expense category"
          maxLength={60}
          placeholder="Category (Rent, Electricity, Products…)"
          value={f.category}
          onChange={event => f.setCategory(event.target.value)}
        />
        <input
          aria-label="Expense date"
          type="date"
          value={f.expenseDate}
          onChange={event => f.setExpenseDate(event.target.value)}
        />
        <input
          aria-label="Expense description"
          maxLength={200}
          placeholder="Notes / bill reference (optional)"
          value={f.expenseDesc}
          onChange={event => f.setExpenseDesc(event.target.value)}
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

      <section style={style}>
        <h3 style={{ margin: 0 }}>Staff salary records ({f.salaries.length})</h3>
        <small>Holiday dates are configured under Shop Settings.</small>
        {staff.length > 0 ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <select
              aria-label="Select staff member"
              value={salaryStaffId || staff[0].user_id}
              onChange={e => setSalaryStaffId(e.target.value)}
            >
              {staff.map(member => (
                <option key={member.id} value={member.user_id}>
                  {member.profile?.full_name || member.user_id} ({member.role})
                </option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                aria-label="Pay month"
                placeholder="YYYY-MM"
                value={salaryMonth}
                maxLength={7}
                onChange={e => setSalaryMonth(e.target.value)}
                style={{ width: 110 }}
              />
              <input
                aria-label="Salary amount in rupees"
                placeholder="Salary (₹)"
                value={salaryAmount}
                onChange={e => setSalaryAmount(e.target.value)}
                style={{ flex: 1, minWidth: 110 }}
              />
              <button
                type="button"
                disabled={f.busy}
                onClick={() => {
                  const chosenId = salaryStaffId || staff[0]?.user_id || '';
                  const chosen = staff.find(m => m.user_id === chosenId);
                  void f
                    .addSalaryRecord({
                      userId: chosenId,
                      staffName: chosen?.profile?.full_name || 'Staff Member',
                      amountRupees: salaryAmount,
                      payMonth: salaryMonth
                    })
                    .then(() => setSalaryAmount(''));
                }}
              >
                Add Salary
              </button>
            </div>
          </div>
        ) : null}
        <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
          {f.salaries.length === 0 ? (
            <small>No staff salary records yet.</small>
          ) : (
            f.salaries.slice(0, 8).map(sal => (
              <div
                key={sal.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8
                }}
              >
                <small>
                  {sal.pay_month} · {sal.staff_name} · {money(sal.amount_paise)} ({sal.status})
                </small>
                {sal.status !== 'paid' ? (
                  <button
                    type="button"
                    disabled={f.busy}
                    onClick={() => void f.markSalaryPaid(sal.id)}
                  >
                    Mark Paid
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
