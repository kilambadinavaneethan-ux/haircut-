import React from 'react';
import { Alert, View } from 'react-native';
import { Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  FilterChips,
  Input,
  Screen,
  SectionCard,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT
} from '@quickcut/ui';
import { frequencies, rupees, useFinance, usePlatformOps } from '../../../../governance';

export function FeesScreen({
  shops,
  bottomInset,
  onBack
}: {
  shops: Shop[];
  bottomInset: number;
  onBack?: () => void;
}) {
  const f = useFinance(shops);
  const ops = usePlatformOps();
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
      {onBack ? (
        <Button
          label="Back to Settings Menu"
          variant="ghost"
          size="sm"
          icon="arrow-back"
          onPress={onBack}
        />
      ) : null}

      <SectionCard
        title="Payment & Convenience Fee Settings"
        subtitle="Shops keep 100% of haircut revenue"
      >
        <StatusPill
          label={f.statusSummary}
          tone={f.feesEnabled ? 'success' : 'neutral'}
          icon={f.feesEnabled ? 'checkmark-circle-outline' : 'flask-outline'}
        />
        <AppText variant="caption" color="secondary">
          Razorpay Backend:{' '}
          {!f.backendHealth.checked
            ? 'Checking...'
            : f.backendHealth.deployed && f.backendHealth.razorpayConfigured
              ? 'Ready (Test Mode Keys Active)'
              : f.backendHealth.deployed
                ? 'Edge Function deployed · Razorpay secrets missing'
                : 'Not configured (Edge Function unavailable)'}
        </AppText>
        <Button
          label="Check Payment Backend"
          variant="outline"
          size="sm"
          disabled={f.busy}
          onPress={() => void f.probeBackend()}
        />

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button
            label={`Online Fee: ${f.onlineFeeEnabled ? 'ENABLED' : 'DISABLED'}`}
            variant={f.onlineFeeEnabled ? 'primary' : 'outline'}
            size="sm"
            onPress={() => f.setOnlineFeeEnabled(!f.onlineFeeEnabled)}
          />
          <Button
            label={`Walk-in Fee: ${f.walkinFeeEnabled ? 'ENABLED' : 'DISABLED'}`}
            variant={f.walkinFeeEnabled ? 'primary' : 'outline'}
            size="sm"
            onPress={() => f.setWalkinFeeEnabled(!f.walkinFeeEnabled)}
          />
        </View>

        <Input
          label="Online Convenience Fee (₹)"
          keyboardType="decimal-pad"
          editable={f.onlineFeeEnabled}
          value={f.online}
          onChangeText={f.setOnline}
        />
        <Input
          label="Walk-in Convenience Fee (₹)"
          keyboardType="decimal-pad"
          editable={f.walkinFeeEnabled}
          value={f.walkin}
          onChangeText={f.setWalkin}
        />
        <AppText variant="caption" weight="700">
          Settlement Frequency
        </AppText>
        <FilterChips
          options={frequencies.map(k => ({ key: k, label: k.toUpperCase() }))}
          value={f.frequency}
          onChange={f.setFrequency}
        />
        <Button
          label="Save Settings"
          disabled={!f.valid || f.busy}
          onPress={() =>
            Alert.alert('Confirm Fee Settings Change', f.confirmation, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Save', onPress: () => void f.save() }
            ])
          }
        />
        <Button
          label="Reset to ₹0 Test Mode"
          variant="outline"
          size="sm"
          disabled={f.busy}
          onPress={() => {
            f.setOnlineFeeEnabled(false);
            f.setWalkinFeeEnabled(false);
            f.setOnline('0');
            f.setWalkin('0');
          }}
        />
        <Button
          label={
            ops.policy?.maintenance_mode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'
          }
          variant="outline"
          size="sm"
          disabled={ops.busy}
          onPress={() =>
            void ops.saveServerPolicy({
              onlinePaise: ops.policy?.configured_online_paise ?? 0,
              walkinPaise: ops.policy?.configured_walkin_paise ?? 0,
              frequency: ops.policy?.frequency || 'weekly',
              feesEnabled: ops.policy?.fees_enabled ?? false,
              maintenanceMode: !(ops.policy?.maintenance_mode ?? false),
              minAppVersion: ops.policy?.min_app_version || '1.0.0',
              settlementDueDays: ops.policy?.settlement_due_days ?? 7,
              recoveryDays: ops.recoveryDays
            })
          }
        />
        {ops.notice ? <AppText variant="caption">{ops.notice}</AppText> : null}
        {f.message ? <AppText variant="caption">{f.message}</AppText> : null}
      </SectionCard>

      {f.feeHistory.length > 0 ? (
        <SectionCard title="Settings Change History">
          {f.feeHistory.slice(0, 6).map(entry => {
            const nextPol = (entry.payload?.next ?? entry.payload ?? {}) as {
              online_paise?: number;
              walkin_paise?: number;
            };
            return (
              <AppText key={entry.id} variant="caption">
                {new Date(entry.created_at).toLocaleString()} · {entry.actor_name || 'Super Admin'}{' '}
                · Online ₹{(nextPol.online_paise ?? 0) / 100} / Walk-in ₹
                {(nextPol.walkin_paise ?? 0) / 100}
              </AppText>
            );
          })}
        </SectionCard>
      ) : null}

      {f.overview ? (
        <SectionCard title="Platform settlement totals">
          <AppText weight="700">
            Pending: {rupees(f.overview.total_pending_paise)} · Settled:{' '}
            {rupees(f.overview.total_settled_paise)}
          </AppText>
          <AppText variant="caption">
            Walk-in Collected: {rupees(f.overview.total_collected_paise)} · Uncollected:{' '}
            {rupees(f.overview.total_uncollected_paise)}
          </AppText>
          <AppText variant="caption">
            Online Fees: {rupees(f.overview.total_online_paise)} · Refunded:{' '}
            {rupees(f.overview.total_refunded_paise)} · Open Disputes:{' '}
            {f.overview.open_disputes_count}
          </AppText>
        </SectionCard>
      ) : null}

      <SectionCard title="Walk-in settlements">
        <Input
          label="Search shop, owner, city or district"
          value={f.query}
          onChangeText={f.setQuery}
        />
        <FilterChips
          scrollable
          options={['all', 'pending', 'partially_paid', 'disputed', 'paid'].map(key => ({
            key,
            label: key.replace('_', ' ')
          }))}
          value={f.statusFilter}
          onChange={f.setStatusFilter}
        />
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
        <AppText>Shops ({f.overviewMatches.length || f.matches.length})</AppText>
        {(f.overviewMatches.length > 0
          ? f.overviewMatches.slice(0, 20).map(s => ({
              id: s.shop_id,
              label: `${s.shop_name} · ${s.settlement_status.replace('_', ' ')} (${rupees(s.balance_paise)})`
            }))
          : f.matches.map(s => ({ id: s.id, label: s.name + ' · ' + s.address }))
        ).map(item => (
          <Button
            key={item.id}
            label={item.label}
            variant="outline"
            onPress={() => f.select(item.id)}
          />
        ))}
      </SectionCard>
    </Screen>
  );
}
