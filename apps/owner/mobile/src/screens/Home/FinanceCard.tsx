import { Linking, Share, View } from 'react-native';
import { formatShopLocalDate } from '@quickcut/shared';
import { AppText, Button, FilterChips, Input, SectionCard, SettlementCard } from '@quickcut/ui';
import { EXPENSE_CATEGORIES, money, useFinance } from '../../../../src/utils/finance';

export function FinanceCard({ shopId }: { shopId: string }) {
  const f = useFinance(shopId, url => Linking.openURL(url));
  const s = f.data;

  return (
    <View style={{ gap: 16 }}>
      {s ? (
        <SettlementCard
          status={f.settlementStatus ?? 'open'}
          balancePaise={s.balance_paise}
          collectedPaise={s.collected_paise}
          settledPaise={s.settled_paise}
          uncollectedPaise={s.uncollected_paise}
          nextDue={s.next_due}
          eligibleCount={s.eligible_count}
        >
          {f.message ? <AppText>{f.message}</AppText> : null}
          {s.balance_paise > 0 ? (
            <>
              <Input
                label="Full or partial payment (₹)"
                keyboardType="decimal-pad"
                value={f.payment}
                onChangeText={f.setPayment}
              />
              <Button label="Pay now" onPress={f.pay} disabled={f.busy} />
              <Button
                label={`Pay Full Balance (${money(s.balance_paise)})`}
                variant="accent"
                onPress={f.payFull}
                disabled={f.busy}
              />
            </>
          ) : null}
          {f.entries.slice(0, 5).map((e, i) => (
            <AppText key={i} variant="caption">
              {formatShopLocalDate(e.created_at, 'Asia/Kolkata')} · {e.kind} ·{' '}
              {money(e.amount_paise)}
            </AppText>
          ))}
          <Button
            label="Share Statement"
            variant="outline"
            onPress={() => void Share.share({ message: f.receiptText + '\n\n' + f.statement })}
          />
          <Input
            label="Dispute reason"
            value={f.reason}
            onChangeText={f.setReason}
            maxLength={500}
          />
          {s.disputes.map(d => (
            <AppText key={d.id}>
              {d.status} · {d.reason}
            </AppText>
          ))}
          <Button label="Raise dispute" variant="outline" onPress={f.dispute} disabled={f.busy} />
          <Button label="Refresh balances" variant="outline" onPress={f.refresh} />
        </SettlementCard>
      ) : (
        <SectionCard title="Walk-in settlements" subtitle="Keep 100% of service revenue">
          <View style={{ gap: 10 }}>
            {f.message ? <AppText>{f.message}</AppText> : null}
            <Button label="Refresh balances" variant="outline" onPress={f.refresh} />
          </View>
        </SectionCard>
      )}

      <SectionCard title="Shop expenses">
        <View style={{ gap: 10 }}>
          <AppText>
            {f.expenseTotal == null
              ? 'Expenses unavailable'
              : 'Last ' + f.expenses?.length + ' expenses · ' + money(f.expenseTotal)}
          </AppText>
          {f.expenses?.slice(0, 5).map(e => (
            <AppText key={e.id} variant="caption">
              {e.expense_date || formatShopLocalDate(e.created_at, 'Asia/Kolkata')} · {e.category} ·{' '}
              {money(e.amount_paise)}
              {e.description ? ` (${e.description})` : ''}
            </AppText>
          ))}
          <FilterChips
            scrollable
            options={EXPENSE_CATEGORIES.map(c => ({ key: c, label: c }))}
            value={f.category}
            onChange={f.setCategory}
          />
          <Input
            label="Category"
            placeholder="Rent, salary, supplies…"
            value={f.category}
            onChangeText={f.setCategory}
            maxLength={60}
          />
          <Input
            label="Date (YYYY-MM-DD)"
            placeholder="2026-12-13"
            value={f.expenseDate}
            onChangeText={f.setExpenseDate}
            maxLength={10}
          />
          <Input
            label="Description (optional)"
            placeholder="Receipt note or vendor"
            value={f.expenseDesc}
            onChangeText={f.setExpenseDesc}
            maxLength={200}
          />
          <Input
            label="Expense (₹)"
            keyboardType="decimal-pad"
            value={f.amount}
            onChangeText={f.setAmount}
          />
          <Button label="Record expense" onPress={f.save} disabled={f.busy} />
        </View>
      </SectionCard>

      <SectionCard title={`Staff salaries (${f.salaries.length})`}>
        <View style={{ gap: 8 }}>
          {f.salaries.length === 0 ? (
            <AppText variant="caption" color="muted">
              No staff salary records recorded yet.
            </AppText>
          ) : (
            f.salaries.slice(0, 5).map(sal => (
              <AppText key={sal.id} variant="caption">
                {sal.pay_month} · {sal.staff_name} · {money(sal.amount_paise)} ({sal.status})
              </AppText>
            ))
          )}
        </View>
      </SectionCard>
    </View>
  );
}
