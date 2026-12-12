import { Linking, Share, View } from 'react-native';
import { AppText, Button, Input, SectionCard } from '@quickcut/ui';
import { useFinance, money } from '../../../../src/utils/finance';
export function FinanceCard({ shopId }: { shopId: string }) {
  const f = useFinance(shopId, url => Linking.openURL(url));
  const s = f.data;
  return (
    <View style={{ gap: 16 }}>
      <SectionCard title="Walk-in settlements" subtitle="Keep 100% of service revenue">
        <View style={{ gap: 10 }}>
          {f.message && <AppText>{f.message}</AppText>}
          {s && (
            <>
              <AppText variant="subheading">
                {money(s.balance_paise)} pending · Due {s.next_due}
              </AppText>
              <AppText>
                Today {money(s.today_paise)} · {s.eligible_count} eligible visits
              </AppText>
              <AppText variant="caption">
                Collected {money(s.collected_paise)} · Settled {money(s.settled_paise)} ·
                Uncollected {money(s.uncollected_paise)}
              </AppText>
              {s.balance_paise > 0 && (
                <>
                  <Input
                    label="Full or partial payment (₹)"
                    keyboardType="decimal-pad"
                    value={f.payment}
                    onChangeText={f.setPayment}
                  />
                  <Button label="Pay now" onPress={f.pay} disabled={f.busy} />
                </>
              )}
              {f.entries.slice(0, 5).map((e, i) => (
                <AppText key={i} variant="caption">
                  {e.created_at.slice(0, 10)} · {e.kind} · {money(e.amount_paise)}
                </AppText>
              ))}
              <Button
                label="Share statement"
                variant="outline"
                onPress={() => void Share.share({ message: f.statement })}
              />
              <Input
                label="Dispute reason"
                value={f.reason}
                onChangeText={f.setReason}
                maxLength={500}
              />
              {f.data?.disputes.map(d => (
                <AppText key={d.id}>
                  {d.status} · {d.reason}
                </AppText>
              ))}
              <Button
                label="Raise dispute"
                variant="outline"
                onPress={f.dispute}
                disabled={f.busy}
              />
            </>
          )}
          <Button label="Refresh balances" variant="outline" onPress={f.refresh} />
        </View>
      </SectionCard>
      <SectionCard title="Shop expenses">
        <View style={{ gap: 10 }}>
          <AppText>
            {f.expenseTotal == null
              ? 'Expenses unavailable'
              : 'Last ' + f.expenses?.length + ' expenses · ' + money(f.expenseTotal)}
          </AppText>
          {f.expenses?.slice(0, 5).map(e => (
            <AppText key={e.id} variant="caption">
              {e.created_at.slice(0, 10)} · {e.category} · {money(e.amount_paise)}
            </AppText>
          ))}
          <Input
            label="Category"
            placeholder="Rent, salary, supplies…"
            value={f.category}
            onChangeText={f.setCategory}
            maxLength={60}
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
    </View>
  );
}
