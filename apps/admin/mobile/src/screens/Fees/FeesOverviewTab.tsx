import { useResponsiveLayout } from '@quickcut/ui';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Share,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  DetailRow,
  Input,
  ModalSheet,
  SearchBar,
  SectionCard,
  StatusPill,
  useTheme
} from '@quickcut/ui';
import type { SettlementOverview } from '../../../../governance';
import {
  buildUnifiedTransactions,
  computePaymentDistribution,
  computeQuickCutPeriodRevenue,
  computeRevenueTrend,
  type FeesDateRangeKey,
  type FinancialLedgerItem,
  type FinancialOrderItem,
  formatInr,
  resolveFeesDateRange,
  tFees,
  type TrendGranularity,
  type UnifiedTransactionItem
} from './feesUtils';

interface FeesOverviewTabProps {
  lang: Language;
  overview: SettlementOverview | null;
  overviewCsv: string;
  ledger: FinancialLedgerItem[];
  orders: FinancialOrderItem[];
  loadingActivity: boolean;
  dateRange: FeesDateRangeKey;
  customFrom: string;
  customTo: string;
  onChangeDateRange: (next: FeesDateRangeKey) => void;
  onChangeCustomFrom: (val: string) => void;
  onChangeCustomTo: (val: string) => void;
  onApplyCustomRange: () => void;
  onNavigateSettlements: (statusFilter?: 'pending' | 'disputed' | 'paid') => void;
}

const DATE_RANGE_OPTIONS: Array<{ key: FeesDateRangeKey; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'custom', label: 'Custom Date Range' }
];

export function FeesOverviewTab({
  lang,
  overview,
  overviewCsv,
  ledger,
  orders,
  loadingActivity,
  dateRange,
  customFrom,
  customTo,
  onChangeDateRange,
  onChangeCustomFrom,
  onChangeCustomTo,
  onApplyCustomRange,
  onNavigateSettlements
}: FeesOverviewTabProps) {
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(4);
  const theme = useTheme();
  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [trendGranularity, setTrendGranularity] = useState<TrendGranularity>('daily');
  const [allTxOpen, setAllTxOpen] = useState(false);
  const [txSearch, setTxSearch] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | UnifiedTransactionItem['status']>(
    'all'
  );
  const [selectedTx, setSelectedTx] = useState<UnifiedTransactionItem | null>(null);

  const rangeInfo = useMemo(
    () => resolveFeesDateRange(dateRange, customFrom, customTo),
    [customFrom, customTo, dateRange]
  );

  const periodRev = useMemo(() => computeQuickCutPeriodRevenue(ledger, orders), [ledger, orders]);

  const trendBuckets = useMemo(
    () => computeRevenueTrend(ledger, trendGranularity),
    [ledger, trendGranularity]
  );

  const maxBucketPaise = useMemo(
    () => Math.max(1, ...trendBuckets.map(b => b.totalPaise)),
    [trendBuckets]
  );

  const dist = useMemo(
    () =>
      computePaymentDistribution(
        periodRev.onlineReceivedPaise,
        periodRev.walkinSettlementsReceivedPaise
      ),
    [periodRev.onlineReceivedPaise, periodRev.walkinSettlementsReceivedPaise]
  );

  const allTransactions = useMemo(() => buildUnifiedTransactions(ledger, orders), [ledger, orders]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return allTransactions.filter(tx => {
      if (txStatusFilter !== 'all' && tx.status !== txStatusFilter) return false;
      if (!q) return true;
      return [tx.reference, tx.salonName, tx.type, tx.razorpayPaymentId ?? '', tx.bookingId ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allTransactions, txSearch, txStatusFilter]);

  const handleShareReport = async () => {
    const summaryLines = [
      `Trimmly Financial Report (${rangeInfo.label})`,
      `Net Fees Received: ${formatInr(periodRev.netFeesReceivedPaise)}`,
      `Verified Online Fees: ${formatInr(periodRev.onlineReceivedPaise)}`,
      `Verified Walk-in Settlements: ${formatInr(periodRev.walkinSettlementsReceivedPaise)}`,
      `Completed Refunds: ${formatInr(periodRev.refundsCompletedPaise)}`,
      `Current Pending Settlements: ${formatInr(overview?.total_pending_paise ?? 0)}`,
      `Current Settled All-Time: ${formatInr(overview?.total_settled_paise ?? 0)}`,
      '',
      overviewCsv
    ].join('\n');

    await Share.share({
      title: `Trimmly Financial Report (${rangeInfo.label})`,
      message: summaryLines
    }).catch(() => undefined);
  };

  const secondaryCards: Array<{
    key: string;
    label: string;
    value: string;
    tone?: 'default' | 'success' | 'warning' | 'danger';
    onPress?: () => void;
  }> = [
    {
      key: 'online',
      label: 'Online Fees',
      value: formatInr(overview?.total_online_paise ?? 0),
      tone: 'success',
      onPress: () => {
        setTxStatusFilter('Succeeded');
        setAllTxOpen(true);
      }
    },
    {
      key: 'walkin_collected',
      label: 'Walk-in Fees Collected',
      value: formatInr(overview?.total_collected_paise ?? 0)
    },
    {
      key: 'pending',
      label: 'Pending Settlements',
      value: formatInr(overview?.total_pending_paise ?? 0),
      tone: (overview?.total_pending_paise ?? 0) > 0 ? 'warning' : 'default',
      onPress: () => onNavigateSettlements('pending')
    },
    {
      key: 'settled',
      label: 'Settled Amount',
      value: formatInr(overview?.total_settled_paise ?? 0),
      tone: 'success',
      onPress: () => onNavigateSettlements('paid')
    },
    {
      key: 'uncollected',
      label: 'Uncollected Fees',
      value: formatInr(overview?.total_uncollected_paise ?? 0)
    },
    {
      key: 'refunded',
      label: 'Refunded Amount',
      value: formatInr(overview?.total_refunded_paise ?? 0),
      tone: (overview?.total_refunded_paise ?? 0) > 0 ? 'danger' : 'default',
      onPress: () => {
        setTxStatusFilter('Refunded');
        setAllTxOpen(true);
      }
    },
    {
      key: 'disputes',
      label: 'Open Disputes',
      value: String(overview?.open_disputes_count ?? 0),
      tone: (overview?.open_disputes_count ?? 0) > 0 ? 'danger' : 'default',
      onPress: () => onNavigateSettlements('disputed')
    },
    {
      key: 'failed',
      label: 'Failed Payments',
      value: String(periodRev.failedPaymentsCount),
      tone: periodRev.failedPaymentsCount > 0 ? 'danger' : 'default',
      onPress: () => {
        setTxStatusFilter('Failed');
        setAllTxOpen(true);
      }
    }
  ];

  return (
    <View style={styles.container}>
      {/* Compact Header & Date Range Dropdown */}
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <AppText variant="heading" weight="800" color="primary">
            {tFees('fees_payments', lang)}
          </AppText>
          <AppText variant="caption" color="secondary" numberOfLines={1}>
            {tFees('fees_subtitle', lang)}
          </AppText>
        </View>
        <TouchableOpacity
          onPress={() => void handleShareReport()}
          accessibilityRole="button"
          accessibilityLabel="Export financial report"
          style={[
            styles.reportBtn,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderStrong }
          ]}
        >
          <Ionicons name="download-outline" size={16} color={theme.colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.dateRow}>
        <TouchableOpacity
          onPress={() => setDateSheetOpen(true)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Select reporting date range"
          style={[
            styles.dateDropdown,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderStrong }
          ]}
        >
          <Ionicons name="calendar-outline" size={15} color={theme.colors.accent} />
          <AppText variant="caption" weight="700" color="primary" style={styles.flexOne}>
            Period: {rangeInfo.label}
          </AppText>
          {loadingActivity ? <ActivityIndicator size="small" color={theme.colors.accent} /> : null}
          <Ionicons name="chevron-down" size={15} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {dateRange === 'custom' ? (
        <Card padding={12} style={styles.customRangeCard}>
          <View style={styles.customInputsRow}>
            <View style={styles.flexOne}>
              <Input
                label="From (YYYY-MM-DD)"
                value={customFrom}
                onChangeText={onChangeCustomFrom}
                placeholder="2026-12-01"
                autoCapitalize="none"
              />
            </View>
            <View style={styles.flexOne}>
              <Input
                label="To (YYYY-MM-DD)"
                value={customTo}
                onChangeText={onChangeCustomTo}
                placeholder="2026-12-31"
                autoCapitalize="none"
              />
            </View>
          </View>
          <Button label="Apply Range" variant="primary" size="sm" onPress={onApplyCustomRange} />
        </Card>
      ) : null}

      {/* Primary Revenue Card (Dark Brown + Gold) */}
      <View style={[styles.primaryCard, theme.shadows.md]}>
        <View style={styles.primaryTopRow}>
          <AppText variant="caption" weight="700" style={styles.primaryTitle}>
            {tFees('quickcut_fees_received', lang)}
          </AppText>
          <View style={styles.periodTag}>
            <AppText variant="micro" weight="700" style={styles.periodTagText}>
              {rangeInfo.label}
            </AppText>
          </View>
        </View>
        <AppText variant="display" weight="800" style={styles.primaryAmount}>
          {formatInr(periodRev.netFeesReceivedPaise)}
        </AppText>
        <AppText variant="micro" style={styles.primarySub}>
          Net fees received (excludes salon service revenue &amp; pending balances)
        </AppText>

        <View
          style={[
            styles.primaryBreakdown,
            layout.columns(135, 8, 3) < 3 && {
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: 10
            }
          ]}
        >
          <View style={[styles.breakdownCell, layout.columns(135, 8, 3) < 3 && { flex: 0 }]}>
            <AppText variant="micro" style={styles.breakdownLabel}>
              Online Verified
            </AppText>
            <AppText variant="caption" weight="800" style={styles.breakdownValue}>
              {formatInr(periodRev.onlineReceivedPaise)}
            </AppText>
          </View>
          <View
            style={[styles.breakdownDivider, layout.columns(135, 8, 3) < 3 && { display: 'none' }]}
          />
          <View style={[styles.breakdownCell, layout.columns(135, 8, 3) < 3 && { flex: 0 }]}>
            <AppText variant="micro" style={styles.breakdownLabel}>
              Walk-in Settled
            </AppText>
            <AppText variant="caption" weight="800" style={styles.breakdownValue}>
              {formatInr(periodRev.walkinSettlementsReceivedPaise)}
            </AppText>
          </View>
          <View
            style={[styles.breakdownDivider, layout.columns(135, 8, 3) < 3 && { display: 'none' }]}
          />
          <View style={[styles.breakdownCell, layout.columns(135, 8, 3) < 3 && { flex: 0 }]}>
            <AppText variant="micro" style={styles.breakdownLabel}>
              Refunds
            </AppText>
            <AppText variant="caption" weight="800" style={styles.breakdownValue}>
              -{formatInr(periodRev.refundsCompletedPaise)}
            </AppText>
          </View>
        </View>
      </View>

      {/* Secondary 2-Column Financial Grid (All-Time Balances & Period Failures) */}
      <View style={styles.grid}>
        {secondaryCards.map(item => {
          const valColor =
            item.tone === 'success'
              ? theme.colors.status.success.solid
              : item.tone === 'warning'
                ? theme.colors.status.warning.solid
                : item.tone === 'danger'
                  ? theme.colors.status.danger.solid
                  : theme.colors.text;
          return (
            <Card
              key={item.key}
              onPress={item.onPress}
              padding={12}
              style={[styles.gridCard, tileSize]}
            >
              <AppText variant="micro" color="secondary" weight="600" numberOfLines={1}>
                {item.label}
              </AppText>
              <AppText
                variant="subheading"
                weight="800"
                style={{ color: valColor }}
                numberOfLines={1}
              >
                {item.value}
              </AppText>
            </Card>
          );
        })}
      </View>

      {/* Payment Analytics */}
      <SectionCard
        title="Payment Analytics"
        rightAction={
          <View style={styles.granularityRow}>
            {(['daily', 'weekly', 'monthly'] as const).map(g => {
              const active = trendGranularity === g;
              return (
                <TouchableOpacity
                  key={g}
                  onPress={() => setTrendGranularity(g)}
                  style={[
                    styles.granularityChip,
                    {
                      backgroundColor: active ? theme.colors.ink : theme.colors.surfaceMuted
                    }
                  ]}
                >
                  <AppText variant="micro" weight="700" color={active ? 'onInk' : 'secondary'}>
                    {g === 'daily' ? 'D' : g === 'weekly' ? 'W' : 'M'}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        }
      >
        {dist.totalPaise === 0 ? (
          <AppText variant="caption" color="secondary" align="center" style={styles.emptyChart}>
            {tFees('no_payment_activity', lang)}
          </AppText>
        ) : (
          <>
            <ScrollView
              horizontal
              contentContainerStyle={[
                styles.trendBarsRow,
                { flexGrow: 1, height: 70 + Math.ceil(36 * layout.fontScale) }
              ]}
            >
              {trendBuckets.map((b, idx) => (
                <View
                  key={`${b.label}-${idx}`}
                  style={[
                    styles.trendBarCol,
                    { minWidth: Math.ceil(Math.max(44, b.label.length * 8) * layout.fontScale) }
                  ]}
                >
                  <View style={styles.trendTrack}>
                    <View
                      style={[
                        styles.trendFill,
                        {
                          height: `${Math.max(10, Math.round((b.totalPaise / maxBucketPaise) * 100))}%`,
                          backgroundColor: theme.colors.accent
                        }
                      ]}
                    />
                  </View>
                  <AppText variant="micro" color="muted" numberOfLines={1}>
                    {b.label}
                  </AppText>
                </View>
              ))}
            </ScrollView>

            <View style={styles.distSection}>
              <View style={styles.distLabels}>
                <AppText variant="micro" weight="700" color="primary">
                  Online {dist.onlinePct}% ({formatInr(periodRev.onlineReceivedPaise)})
                </AppText>
                <AppText variant="micro" weight="700" color="secondary">
                  Walk-in {dist.walkinPct}% ({formatInr(periodRev.walkinSettlementsReceivedPaise)})
                </AppText>
              </View>
              <View style={styles.distTrack}>
                {dist.onlinePct > 0 ? (
                  <View style={{ flex: dist.onlinePct, backgroundColor: '#2563EB' }} />
                ) : null}
                {dist.walkinPct > 0 ? (
                  <View style={{ flex: dist.walkinPct, backgroundColor: theme.colors.accent }} />
                ) : null}
              </View>
            </View>
          </>
        )}
      </SectionCard>

      {/* Recent Transactions (Latest 5) */}
      <SectionCard
        title={tFees('recent_transactions', lang)}
        rightAction={
          allTransactions.length > 0 ? (
            <TouchableOpacity onPress={() => setAllTxOpen(true)} hitSlop={8}>
              <AppText variant="caption" weight="700" color="accent">
                {tFees('view_all_transactions', lang)}
              </AppText>
            </TouchableOpacity>
          ) : undefined
        }
      >
        {allTransactions.length === 0 ? (
          <AppText variant="caption" color="secondary" align="center" style={styles.emptyChart}>
            {tFees('no_payment_activity', lang)}
          </AppText>
        ) : (
          allTransactions
            .slice(0, 5)
            .map((tx, idx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                isLast={idx === Math.min(4, allTransactions.length - 1)}
                onPress={() => setSelectedTx(tx)}
              />
            ))
        )}
      </SectionCard>

      {/* Date Range Selector Sheet */}
      <ModalSheet
        visible={dateSheetOpen}
        onClose={() => setDateSheetOpen(false)}
        title="Reporting Period"
      >
        {DATE_RANGE_OPTIONS.map((opt, idx) => {
          const active = opt.key === dateRange;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => {
                onChangeDateRange(opt.key);
                setDateSheetOpen(false);
              }}
              style={[
                styles.sheetRow,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth:
                    idx === DATE_RANGE_OPTIONS.length - 1 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <AppText
                variant="body"
                weight={active ? '800' : '600'}
                color={active ? 'accent' : 'primary'}
                style={styles.flexOne}
              >
                {opt.label}
              </AppText>
              {active ? (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ModalSheet>

      {/* All Transactions Sheet */}
      <ModalSheet
        visible={allTxOpen}
        onClose={() => setAllTxOpen(false)}
        title="Transactions"
        subtitle={`${filteredTransactions.length} records in ${rangeInfo.label}`}
      >
        <View style={styles.txModalBody}>
          <SearchBar
            value={txSearch}
            onChangeText={setTxSearch}
            placeholder="Search reference, salon, booking..."
          />
          <View style={styles.txStatusRow}>
            {(['all', 'Succeeded', 'Pending', 'Failed', 'Refunded'] as const).map(st => {
              const active = txStatusFilter === st;
              return (
                <TouchableOpacity
                  key={st}
                  onPress={() => setTxStatusFilter(st)}
                  style={[
                    styles.txStatusChip,
                    {
                      backgroundColor: active ? theme.colors.ink : theme.colors.surfaceMuted
                    }
                  ]}
                >
                  <AppText variant="micro" weight="700" color={active ? 'onInk' : 'secondary'}>
                    {st === 'all' ? 'All' : st}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
          {filteredTransactions.length === 0 ? (
            <AppText variant="caption" color="secondary" align="center" style={styles.emptyChart}>
              {tFees('no_payment_activity', lang)}
            </AppText>
          ) : (
            filteredTransactions.slice(0, 50).map((tx, idx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                isLast={idx === Math.min(49, filteredTransactions.length - 1)}
                onPress={() => {
                  setAllTxOpen(false);
                  setSelectedTx(tx);
                }}
              />
            ))
          )}
        </View>
      </ModalSheet>

      {/* Single Transaction Details Sheet */}
      <ModalSheet
        visible={!!selectedTx}
        onClose={() => setSelectedTx(null)}
        title="Transaction Details"
        subtitle={selectedTx?.reference}
      >
        {selectedTx ? (
          <View>
            <DetailRow label="Trimmly Txn ID" value={selectedTx.id} />
            {selectedTx.razorpayPaymentId ? (
              <DetailRow label="Razorpay Payment Ref" value={selectedTx.razorpayPaymentId} />
            ) : null}
            {selectedTx.bookingId ? (
              <DetailRow label="Booking ID" value={selectedTx.bookingId} />
            ) : null}
            <DetailRow label="Salon Name" value={selectedTx.salonName} />
            {selectedTx.customerRef ? (
              <DetailRow label="Customer Reference" value={selectedTx.customerRef} />
            ) : null}
            <DetailRow label="Transaction Type" value={selectedTx.type} />
            <DetailRow label="Fee Amount" value={formatInr(selectedTx.amountPaise)} />
            {selectedTx.paymentMethod ? (
              <DetailRow label="Payment Method" value={selectedTx.paymentMethod.toUpperCase()} />
            ) : null}
            <DetailRow label="Payment Status" value={selectedTx.status} />
            {selectedTx.refundStatus ? (
              <DetailRow label="Refund Status" value={selectedTx.refundStatus} />
            ) : null}
            <DetailRow
              label="Created Date"
              value={new Date(selectedTx.createdAt).toLocaleString('en-IN')}
              isLast={!selectedTx.verifiedAt}
            />
            {selectedTx.verifiedAt ? (
              <DetailRow
                label="Verified Date"
                value={new Date(selectedTx.verifiedAt).toLocaleString('en-IN')}
                isLast
              />
            ) : null}
          </View>
        ) : null}
      </ModalSheet>
    </View>
  );
}

function TransactionRow({
  tx,
  isLast,
  onPress
}: {
  tx: UnifiedTransactionItem;
  isLast: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const tone =
    tx.status === 'Succeeded' ? 'success' : tx.status === 'Pending' ? 'warning' : 'danger';
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      style={[
        styles.txRow,
        {
          borderBottomColor: theme.colors.borderSubtle,
          borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth
        }
      ]}
    >
      <View style={styles.txLeft}>
        <AppText variant="caption" weight="700" color="primary" numberOfLines={1}>
          {tx.salonName} · {tx.type}
        </AppText>
        <AppText variant="micro" color="muted" numberOfLines={1}>
          {tx.reference} ·{' '}
          {new Date(tx.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
        </AppText>
      </View>
      <View style={styles.txRight}>
        <AppText variant="caption" weight="800" color="primary" style={styles.txAmount}>
          {formatInr(tx.amountPaise)}
        </AppText>
        <StatusPill label={tx.status} tone={tone} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12
  },
  flexOne: {
    flex: 1
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  headerText: {
    flex: 1,
    gap: 2
  },
  reportBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dateRow: {
    flexDirection: 'row'
  },
  dateDropdown: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8
  },
  customRangeCard: {
    gap: 10
  },
  customInputsRow: {
    flexDirection: 'row',
    gap: 10
  },
  primaryCard: {
    backgroundColor: '#3C2415',
    borderRadius: 16,
    padding: 16,
    gap: 6
  },
  primaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  primaryTitle: {
    color: '#C8A96E'
  },
  periodTag: {
    backgroundColor: 'rgba(200,169,110,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999
  },
  periodTagText: {
    color: '#F5F0E8'
  },
  primaryAmount: {
    color: '#FAF7F2',
    marginTop: 2
  },
  primarySub: {
    color: 'rgba(250,247,242,0.72)'
  },
  primaryBreakdown: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(200,169,110,0.3)'
  },
  breakdownCell: {
    flex: 1,
    gap: 2
  },
  breakdownLabel: {
    color: 'rgba(250,247,242,0.72)'
  },
  breakdownValue: {
    color: '#FAF7F2'
  },
  breakdownDivider: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(200,169,110,0.25)',
    marginHorizontal: 8
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  gridCard: {
    gap: 4,
    borderRadius: 14
  },
  granularityRow: {
    flexDirection: 'row',
    gap: 4
  },
  granularityChip: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyChart: {
    paddingVertical: 14
  },
  trendBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 92,
    gap: 6,
    marginTop: 6
  },
  trendBarCol: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4
  },
  trendTrack: {
    width: '58%',
    flex: 1,
    justifyContent: 'flex-end'
  },
  trendFill: {
    width: '100%',
    borderRadius: 4
  },
  distSection: {
    marginTop: 12,
    gap: 6
  },
  distLabels: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  distTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: '#E5E7EB'
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10
  },
  txLeft: {
    flex: 1,
    minWidth: 0
  },
  txRight: {
    flexShrink: 0,
    paddingLeft: 8,
    paddingRight: 2,
    alignItems: 'flex-end',
    gap: 4
  },
  txAmount: {
    flexShrink: 0,
    textAlign: 'right'
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13
  },
  txModalBody: {
    gap: 10
  },
  txStatusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  txStatusChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999
  }
});
