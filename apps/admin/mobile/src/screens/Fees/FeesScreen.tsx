import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Shop } from '@quickcut/shared';
import {
  Button,
  Screen,
  SegmentedControl,
  UI_FLOATING_TAB_BAR_HEIGHT,
  usePreferences
} from '@quickcut/ui';
import { useFinance, usePlatformOps } from '../../../../governance';
import { fetchFeesActivityBundle } from '../../services/adminFeesService';
import { FeesOverviewTab } from './FeesOverviewTab';
import { FeesSettingsTab } from './FeesSettingsTab';
import { FeesSettlementsTab } from './FeesSettlementsTab';
import { FeesWalletsTab } from './FeesWalletsTab';
import { FeesWebhooksTab } from './FeesWebhooksTab';
import {
  type FeesDateRangeKey,
  type FeesTabKey,
  type FinancialLedgerItem,
  type FinancialOrderItem,
  resolveFeesDateRange,
  type SettlementStatusFilter,
  tFees
} from './feesUtils';

export function FeesScreen({
  shops,
  bottomInset,
  initialTab = 'overview',
  onBack,
  adminScope,
}: {
  shops: Shop[];
  bottomInset: number;
  initialTab?: FeesTabKey;
  onBack?: () => void;
  adminScope?: string | null;
}) {
  const { display } = usePreferences();
  const lang = display.language;

  const f = useFinance(shops);
  const ops = usePlatformOps();

  const [activeTab, setActiveTab] = useState<FeesTabKey>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [dateRange, setDateRange] = useState<FeesDateRangeKey>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [settlementStatusFilter, setSettlementStatusFilter] =
    useState<SettlementStatusFilter>('all');

  const [ledger, setLedger] = useState<FinancialLedgerItem[]>([]);
  const [orders, setOrders] = useState<FinancialOrderItem[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const loadPeriodActivity = useCallback(
    async (rangeKey: FeesDateRangeKey, from?: string, to?: string) => {
      const { startDate, endDate } = resolveFeesDateRange(rangeKey, from, to);
      setLoadingActivity(true);
      try {
        const bundle = await fetchFeesActivityBundle(startDate, endDate);
        setLedger(bundle.ledger);
        setOrders(bundle.orders);
      } catch {
        // Preserve previously loaded data on transient failure
      } finally {
        setLoadingActivity(false);
      }
    },
    []
  );

  useEffect(() => {
    if (dateRange !== 'custom') {
      void loadPeriodActivity(dateRange);
    }
  }, [dateRange, loadPeriodActivity]);

  const handleRefreshAll = useCallback(() => {
    void f.load();
    void ops.loadOps();
    if (f.selected) f.select(f.selected.id);
    void loadPeriodActivity(dateRange, customFrom, customTo);
  }, [customFrom, customTo, dateRange, f, loadPeriodActivity, ops]);

  const tabOptions: Array<{ key: FeesTabKey; label: string }> = [
    { key: 'overview', label: tFees('overview', lang) },
    { key: 'settlements', label: tFees('settlements', lang) },
    { key: 'wallets', label: tFees('wallets', lang) },
    { key: 'webhooks', label: tFees('webhooks', lang) },
    { key: 'settings', label: tFees('settings', lang) }
  ];

  return (
    <Screen
      scroll
      refreshing={f.busy || loadingActivity}
      onRefresh={handleRefreshAll}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + Math.max(bottomInset, 12) + 20}
      edges={['left', 'right']}
    >
      {onBack ? (
        <Button
          label="Back to Settings Menu"
          variant="ghost"
          size="sm"
          icon="arrow-back"
          onPress={onBack}
          style={styles.backBtn}
        />
      ) : null}

      <View style={styles.tabWrap}>
        <SegmentedControl
          options={tabOptions}
          value={activeTab}
          onChange={setActiveTab}
        />
      </View>

      {activeTab === 'overview' ? (
        <FeesOverviewTab
          lang={lang}
          overview={f.overview}
          overviewCsv={f.overviewCsv}
          ledger={ledger}
          orders={orders}
          loadingActivity={loadingActivity}
          dateRange={dateRange}
          customFrom={customFrom}
          customTo={customTo}
          onChangeDateRange={setDateRange}
          onChangeCustomFrom={setCustomFrom}
          onChangeCustomTo={setCustomTo}
          onApplyCustomRange={() => void loadPeriodActivity('custom', customFrom, customTo)}
          onNavigateSettlements={status => {
            if (status) setSettlementStatusFilter(status);
            setActiveTab('settlements');
          }}
        />
      ) : null}

      {activeTab === 'settlements' ? (
        <FeesSettlementsTab
          lang={lang}
          overview={f.overview}
          shops={shops}
          selectedShopId={f.selected?.id}
          balance={f.balance}
          balanceError={f.error}
          busy={f.busy}
          statusFilter={settlementStatusFilter}
          onChangeStatusFilter={setSettlementStatusFilter}
          onSelectShop={f.select}
          onDecideDispute={async (disputeId, decision) => {
            await f.decide(disputeId, decision);
          }}
          onRefresh={handleRefreshAll}
        />
      ) : null}

      {activeTab === 'wallets' ? <FeesWalletsTab lang={lang} adminScope={adminScope} /> : null}

      {activeTab === 'webhooks' ? <FeesWebhooksTab lang={lang} adminScope={adminScope} /> : null}

      {activeTab === 'settings' ? (
        <FeesSettingsTab
          lang={lang}
          online={f.online}
          walkin={f.walkin}
          onlineFeeEnabled={f.onlineFeeEnabled}
          walkinFeeEnabled={f.walkinFeeEnabled}
          frequency={f.frequency}
          feesEnabled={f.feesEnabled}
          valid={f.valid}
          busy={f.busy}
          message={f.message}
          confirmation={f.confirmation}
          backendHealth={f.backendHealth}
          feeHistory={f.feeHistory}
          policy={ops.policy}
          opsBusy={ops.busy}
          opsNotice={ops.notice}
          recoveryDays={ops.recoveryDays}
          onChangeOnline={f.setOnline}
          onChangeWalkin={f.setWalkin}
          onToggleOnlineEnabled={f.setOnlineFeeEnabled}
          onToggleWalkinEnabled={f.setWalkinFeeEnabled}
          onChangeFrequency={f.setFrequency}
          onProbeBackend={f.probeBackend}
          onSaveSettings={f.save}
          onSaveOpsPolicy={ops.saveServerPolicy}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 8
  },
  tabWrap: {
    marginBottom: 14
  }
});
