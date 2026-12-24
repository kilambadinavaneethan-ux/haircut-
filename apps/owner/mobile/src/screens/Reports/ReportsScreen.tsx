import React, { useMemo, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Appointment,
  type Barber,
  buildCsvWithBom,
  calculateProfitAndLoss,
  formatShopLocalDate,
  QueueEntryWithDetails,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  FilterChips,
  Screen,
  SectionCard,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { useFinance } from '../../../../src/utils/finance';
import { calculateReport, type StatsPeriod } from '../../../../src/utils/report';
import { SalonPerformanceModal } from './SalonPerformanceModal';

interface ReportsScreenProps {
  activeShop: Shop;
  activeQueueEntries: QueueEntryWithDetails[];
  completedEntries30d: QueueEntryWithDetails[];
  appointments: Appointment[];
  barbers: Barber[];
  onBack: () => void;
}

export function ReportsScreen({
  activeShop,
  activeQueueEntries,
  completedEntries30d,
  appointments,
  barbers,
  onBack
}: ReportsScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [period, setPeriod] = useState<StatsPeriod>('today');
  const [perfModalOpen, setPerfModalOpen] = useState(false);
  const finance = useFinance(activeShop.id, url => Linking.openURL(url));
  const shopTz = activeShop.timezone || 'Asia/Kolkata';

  const report = useMemo(
    () => calculateReport(completedEntries30d, period, shopTz),
    [completedEntries30d, period, shopTz]
  );

  const periodCutoffMs = useMemo(() => {
    const now = Date.now();
    if (period === 'today') {
      const todayStr = formatShopLocalDate(now, shopTz);
      return { todayStr, days: 1 };
    }
    if (period === '7d') return { todayStr: null, days: 7 };
    return { todayStr: null, days: 30 };
  }, [period, shopTz]);

  const periodCompleted = useMemo(() => {
    const now = Date.now();
    return completedEntries30d.filter(entry => {
      const ts = new Date(entry.completed_at || entry.created_at).getTime();
      if (Number.isNaN(ts)) return false;
      if (periodCutoffMs.todayStr) {
        return formatShopLocalDate(ts, shopTz) === periodCutoffMs.todayStr;
      }
      return now - ts <= periodCutoffMs.days * 86_400_000;
    });
  }, [completedEntries30d, periodCutoffMs, shopTz]);

  const metrics = useMemo(() => {
    const revenueRupees = report.revenueToday;
    const servedCount = periodCompleted.length;
    const avgRevenue = servedCount > 0 ? Math.round(revenueRupees / servedCount) : 0;
    const walkinCount = periodCompleted.filter(e => e.is_walkin).length;
    const onlineCount = servedCount - walkinCount;

    const cancelledCount = activeQueueEntries.filter(e => e.status === 'cancelled').length;
    const noShowCount = activeQueueEntries.filter(e => e.status === 'no_show').length;

    let waitSum = 0;
    let waitN = 0;
    let durSum = 0;
    let durN = 0;

    const serviceCounts = new Map<string, { name: string; count: number; revenueRupees: number }>();
    const barberCounts = new Map<string, { name: string; count: number; revenueRupees: number }>();

    for (const e of periodCompleted) {
      const joined = Date.parse(e.created_at);
      const began = Date.parse(e.service_started_at || e.called_at || '');
      const ended = Date.parse(e.completed_at || '');
      if (Number.isFinite(joined) && Number.isFinite(began) && began >= joined) {
        const w = Math.round((began - joined) / 60000);
        if (w <= 240) {
          waitSum += w;
          waitN++;
        }
      }
      if (Number.isFinite(began) && Number.isFinite(ended) && ended >= began) {
        const d = Math.round((ended - began) / 60000);
        if (d > 0 && d <= 240) {
          durSum += d;
          durN++;
        }
      } else if (e.total_duration_minutes || e.service?.avg_minutes) {
        durSum += e.total_duration_minutes ?? e.service?.avg_minutes ?? 0;
        durN++;
      }

      const paise = e.final_price_paise ?? (e.service?.price ? e.service.price * 100 : 0);
      const rev = Math.round(paise / 100);
      const svcName =
        e.services_list && e.services_list.length > 0
          ? e.services_list.map(s => s.service_name_snapshot).join(' + ')
          : e.service?.name || 'Service';
      const prevSvc = serviceCounts.get(svcName) ?? { name: svcName, count: 0, revenueRupees: 0 };
      prevSvc.count += 1;
      prevSvc.revenueRupees += rev;
      serviceCounts.set(svcName, prevSvc);

      if (e.barber_id) {
        const bName = e.barber?.name || barbers.find(b => b.id === e.barber_id)?.name || 'Stylist';
        const prevB = barberCounts.get(e.barber_id) ?? { name: bName, count: 0, revenueRupees: 0 };
        prevB.count += 1;
        prevB.revenueRupees += rev;
        barberCounts.set(e.barber_id, prevB);
      }
    }

    return {
      revenueRupees,
      servedCount,
      avgRevenue,
      walkinCount,
      onlineCount,
      cancelledCount,
      noShowCount,
      avgWaitMin: waitN > 0 ? Math.round(waitSum / waitN) : 0,
      avgDurMin: durN > 0 ? Math.round(durSum / durN) : 0,
      topServices: Array.from(serviceCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
      staffPerf: Array.from(barberCounts.values()).sort((a, b) => b.count - a.count)
    };
  }, [activeQueueEntries, barbers, periodCompleted, report.revenueToday]);

  const expensesPaise = useMemo(() => {
    if (!finance.expenses) return 0;
    const now = Date.now();
    return finance.expenses
      .filter(e => {
        const dStr = e.expense_date || formatShopLocalDate(e.created_at, shopTz);
        if (periodCutoffMs.todayStr) return dStr === periodCutoffMs.todayStr;
        const ts = Date.parse(e.created_at);
        return Number.isFinite(ts) && now - ts <= periodCutoffMs.days * 86_400_000;
      })
      .reduce((sum, e) => sum + e.amount_paise, 0);
  }, [finance.expenses, periodCutoffMs, shopTz]);

  const pnl = useMemo(
    () => calculateProfitAndLoss(metrics.revenueRupees * 100, expensesPaise),
    [expensesPaise, metrics.revenueRupees]
  );

  const handleShareReport = async () => {
    try {
      const text = [
        `${activeShop.name} — Business Report (${period.toUpperCase()})`,
        `Service Revenue: ₹${metrics.revenueRupees.toLocaleString('en-IN')}`,
        `Completed Services: ${metrics.servedCount}`,
        `Avg Revenue / Customer: ₹${metrics.avgRevenue}`,
        `Online: ${metrics.onlineCount} | Walk-in: ${metrics.walkinCount}`,
        `Expenses: ₹${Math.round(expensesPaise / 100).toLocaleString('en-IN')}`,
        `Net Profit: ₹${Math.round(pnl.netProfitPaise / 100).toLocaleString('en-IN')}`
      ].join('\n');
      await Share.share({ message: text });
    } catch {
      trimlyAlert('Share Failed', 'Could not share report.');
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = buildCsvWithBom(
        ['Ticket', 'Date', 'Channel', 'Service', 'Revenue (INR)'],
        periodCompleted.map(e => [
          `#${e.queue_number}`,
          formatShopLocalDate(e.completed_at || e.created_at, shopTz),
          e.is_walkin ? 'Walk-in' : 'Online',
          e.service?.name || 'Service',
          ((e.final_price_paise ?? (e.service?.price ? e.service.price * 100 : 0)) / 100).toFixed(2)
        ])
      );
      await Share.share({ message: csv });
    } catch {
      trimlyAlert('Export Failed', 'Could not export CSV.');
    }
  };

  return (
    <Screen
      scroll
      refreshing={finance.busy}
      onRefresh={finance.refresh}
      bottomPadding={tabBarHeight + 28}
      edges={['left', 'right']}
    >
      {/* Back Header */}
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          Reports & Analytics
        </AppText>
      </View>

      <View style={styles.sectionGap}>
        <Button
          label="Salon Performance & Reviews"
          variant="primary"
          icon="analytics-outline"
          onPress={() => setPerfModalOpen(true)}
        />
      </View>

      <View style={styles.sectionGap}>
        <FilterChips
          options={[
            { key: 'today', label: 'Today' },
            { key: '7d', label: '7 Days' },
            { key: '30d', label: '30 Days' }
          ]}
          value={period}
          onChange={v => setPeriod(v as StatsPeriod)}
        />
      </View>

      {/* Revenue & P&L Summary */}
      <View style={styles.sectionGap}>
        <SectionCard
          title="Financial Summary"
          subtitle="100% of service revenue (excludes convenience fees)"
        >
          <View style={styles.metricRow}>
            <AppText variant="body" color="secondary">
              Service revenue
            </AppText>
            <AppText variant="subheading" weight="800">
              ₹{metrics.revenueRupees.toLocaleString('en-IN')}
            </AppText>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="body" color="secondary">
              Recorded expenses
            </AppText>
            <AppText variant="body" weight="700" color="danger">
              ₹{Math.round(expensesPaise / 100).toLocaleString('en-IN')}
            </AppText>
          </View>
          <View
            style={[styles.metricRow, styles.totalRow, { borderTopColor: theme.colors.border }]}
          >
            <AppText variant="body" weight="800">
              Net (Revenue − Expenses)
            </AppText>
            <AppText
              variant="subheading"
              weight="800"
              color={pnl.netProfitPaise >= 0 ? 'success' : 'danger'}
            >
              ₹{Math.round(pnl.netProfitPaise / 100).toLocaleString('en-IN')}
            </AppText>
          </View>
        </SectionCard>
      </View>

      {/* Customer & Operations */}
      <View style={styles.sectionGap}>
        <SectionCard title="Service & Customer Breakdown">
          <View style={styles.metricRow}>
            <AppText variant="caption" color="secondary">
              Completed services
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.servedCount}
            </AppText>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="caption" color="secondary">
              Avg revenue per customer
            </AppText>
            <AppText variant="body" weight="700">
              ₹{metrics.avgRevenue}
            </AppText>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="caption" color="secondary">
              Online / Walk-in customers
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.onlineCount} / {metrics.walkinCount}
            </AppText>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="caption" color="secondary">
              Cancelled / Absent (active)
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.cancelledCount} / {metrics.noShowCount}
            </AppText>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="caption" color="secondary">
              Avg wait / Avg service duration
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.avgWaitMin}m / {metrics.avgDurMin}m
            </AppText>
          </View>
          <View style={styles.metricRow}>
            <AppText variant="caption" color="secondary">
              Upcoming appointments
            </AppText>
            <AppText variant="body" weight="700">
              {appointments.length}
            </AppText>
          </View>
        </SectionCard>
      </View>

      {/* Popular Services */}
      <View style={styles.sectionGap}>
        <SectionCard title="Popular Services">
          {metrics.topServices.length === 0 ? (
            <AppText variant="caption" color="muted">
              No completed services in this period.
            </AppText>
          ) : (
            metrics.topServices.map(svc => (
              <View key={svc.name} style={styles.metricRow}>
                <AppText variant="caption" weight="600" style={styles.flexLabel} numberOfLines={1}>
                  {svc.name} ({svc.count})
                </AppText>
                <AppText variant="caption" weight="700">
                  ₹{svc.revenueRupees.toLocaleString('en-IN')}
                </AppText>
              </View>
            ))
          )}
        </SectionCard>
      </View>

      {/* Staff Performance */}
      <View style={styles.sectionGap}>
        <SectionCard title="Staff Performance">
          {metrics.staffPerf.length === 0 ? (
            <AppText variant="caption" color="muted">
              No staff service records in this period.
            </AppText>
          ) : (
            metrics.staffPerf.map(st => (
              <View key={st.name} style={styles.metricRow}>
                <AppText variant="caption" weight="600" style={styles.flexLabel}>
                  {st.name} ({st.count} cuts)
                </AppText>
                <AppText variant="caption" weight="700">
                  ₹{st.revenueRupees.toLocaleString('en-IN')}
                </AppText>
              </View>
            ))
          )}
        </SectionCard>
      </View>

      {/* Export Actions */}
      <Card style={styles.exportRow}>
        <Button
          label="Share Report"
          variant="primary"
          icon="share-social-outline"
          onPress={() => void handleShareReport()}
          style={styles.flexBtn}
        />
        <Button
          label="Export CSV"
          variant="outline"
          icon="download-outline"
          onPress={() => void handleExportCsv()}
          style={styles.flexBtn}
        />
      </Card>
      <SalonPerformanceModal
        visible={perfModalOpen}
        shopId={activeShop.id}
        shopName={activeShop.name}
        onClose={() => setPerfModalOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8
  },
  headerTitle: {
    flex: 1
  },
  sectionGap: {
    marginBottom: 14
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 8
  },
  totalRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    paddingTop: 10
  },
  flexLabel: {
    flex: 1
  },
  exportRow: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
