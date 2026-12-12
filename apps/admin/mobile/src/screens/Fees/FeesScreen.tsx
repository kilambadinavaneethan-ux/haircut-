import React from 'react';
import { Alert } from 'react-native';
import { Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  Input,
  Screen,
  SectionCard,
  UI_FLOATING_TAB_BAR_HEIGHT
} from '@quickcut/ui';
import { frequencies, rupees, useFinance } from '../../../../governance';
export function FeesScreen({ shops, bottomInset }: { shops: Shop[]; bottomInset: number }) {
  const f = useFinance(shops);
  return (
    <Screen
      scroll
      refreshing={f.busy}
      onRefresh={() => {
        void f.load();
        if (f.selected) f.select(f.selected.id);
      }}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
      edges={['left', 'right']}
    >
      <SectionCard title="Customer convenience fees">
        <AppText>
          Shops keep all service revenue. Enter zero to disable a fee for new bookings.
        </AppText>
        <Input
          label="Online (₹)"
          keyboardType="decimal-pad"
          value={f.online}
          onChangeText={f.setOnline}
        />
        <Input
          label="Walk-in (₹)"
          keyboardType="decimal-pad"
          value={f.walkin}
          onChangeText={f.setWalkin}
        />
        <AppText>Settlement frequency</AppText>
        {frequencies.map(k => (
          <Button
            key={k}
            label={k}
            variant={k === f.frequency ? 'primary' : 'outline'}
            onPress={() => f.setFrequency(k)}
          />
        ))}
        <Button
          label="Save customer fees"
          disabled={!f.valid || f.busy}
          onPress={() =>
            Alert.alert('Apply new policy?', f.confirmation, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Save', onPress: () => void f.save() }
            ])
          }
        />
        <AppText>{f.message}</AppText>
      </SectionCard>
      <SectionCard title="Walk-in settlements">
        <Input label="Search shop name or address" value={f.query} onChangeText={f.setQuery} />
        {f.selected && (
          <>
            <AppText weight="800">{f.selected.name}</AppText>
            <Button
              label="Refresh balance"
              variant="outline"
              onPress={() => f.select(f.selected!.id)}
            />
            <AppText>{f.error || f.rows.join('\n') || 'Loading ledger…'}</AppText>
            {f.balance?.disputes.map(d => (
              <React.Fragment key={d.id}>
                <AppText>
                  {d.status} · {d.reason}
                </AppText>
                {d.status === 'open' ? (
                  <Button
                    label="Review dispute"
                    disabled={f.busy}
                    onPress={() =>
                      Alert.alert('Close without adjustment?', d.reason, [
                        { text: 'Resolve', onPress: () => void f.decide(d.id, 'resolved') },
                        { text: 'Reject', onPress: () => void f.decide(d.id, 'rejected') },
                        { text: 'Cancel' }
                      ])
                    }
                  />
                ) : null}
              </React.Fragment>
            ))}
            {(f.balance?.entries ?? []).map((e, i) => (
              <AppText key={i}>
                {new Date(e.created_at).toLocaleString()} · {e.kind} · {rupees(e.amount_paise)}
              </AppText>
            ))}
          </>
        )}
        <AppText>First 20 matches</AppText>
        {f.matches.map(s => (
          <Button
            key={s.id}
            label={s.name + ' · ' + s.address}
            variant="outline"
            onPress={() => f.select(s.id)}
          />
        ))}
      </SectionCard>
    </Screen>
  );
}
