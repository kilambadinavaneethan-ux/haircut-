import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  AppText,
  Card,
  SectionCard,
  SegmentedControl,
  useResponsiveLayout,
  useTheme
} from '@quickcut/ui';
import { DashboardStats, StatsPeriod } from '../../utils/stats';

interface HomeRevenueCardProps {
  period: StatsPeriod;
  onChangePeriod: (p: StatsPeriod) => void;
  stats: DashboardStats;
}

const PERIOD_OPTIONS = [
  { key: 'today' as const, label: 'Today' },
  { key: '7d' as const, label: '7d' },
  { key: '30d' as const, label: '30d' },
  { key: 'annual' as const, label: '1Y' }
];

export function HomeRevenueCard({ period, onChangePeriod, stats }: HomeRevenueCardProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const fontScale = Math.max(1, layout.fontScale);
  const maxDayRevenue = useMemo(() => Math.max(...stats.bars.map(b => b.revenue), 1), [stats.bars]);

  return (
    <SectionCard title="Revenue & Performance">
      <View style={styles.container}>
        <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={onChangePeriod} />

        <View style={styles.periodMetricsRow}>
          <Card muted padding={theme.spacing.sm} style={styles.metricBox}>
            <AppText variant="micro" color="muted" weight="700">
              Revenue
            </AppText>
            <AppText variant="subheading" color="accent" weight="800">
              ₹{stats.periodRevenue.toLocaleString()}
            </AppText>
          </Card>

          <Card muted padding={theme.spacing.sm} style={styles.metricBox}>
            <AppText variant="micro" color="muted" weight="700">
              Completed
            </AppText>
            <AppText variant="subheading" weight="800">
              {stats.periodCompletedCount}
            </AppText>
          </Card>

          <Card muted padding={theme.spacing.sm} style={styles.metricBox}>
            <AppText variant="micro" color="muted" weight="700">
              Avg / customer
            </AppText>
            <AppText variant="subheading" weight="800">
              {stats.averagePerCustomer == null
                ? '—'
                : '₹' + stats.averagePerCustomer.toLocaleString()}
            </AppText>
          </Card>
        </View>

        <AppText variant="caption" weight="700" color="secondary">
          Service revenue · ₹{stats.collected} collected
        </AppText>

        {stats.unknown > 0 && (
          <AppText variant="caption" color="warning">
            {stats.unknown} unknown prices excluded. Reconcile these visits.
          </AppText>
        )}
        <AppText variant="caption">
          Average wait {stats.avgWaitTime ?? '—'} min · Service {stats.avgServiceTime ?? '—'} min
        </AppText>
        <AppText variant="caption">
          {stats.walkinCount} walk-in · {stats.onlineCount} online · {stats.cancelledCount}{' '}
          cancelled · {stats.noShowCount} absent
        </AppText>
        <ScrollView
          horizontal
          contentContainerStyle={[styles.chartRow, { height: 84 + Math.ceil(36 * fontScale) }]}
        >
          {stats.bars.map(bar => {
            const heightPct =
              bar.revenue > 0 ? Math.max(10, Math.round((bar.revenue / maxDayRevenue) * 100)) : 4;
            return (
              <View
                key={bar.key}
                style={[styles.chartCol, { minWidth: Math.ceil(54 * fontScale) }]}
              >
                <AppText variant="micro" color="muted" numberOfLines={1}>
                  {bar.revenue > 0 ? `₹${bar.revenue}` : ''}
                </AppText>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${heightPct}%`,
                        backgroundColor:
                          bar.revenue === 0
                            ? theme.colors.surfaceMuted
                            : bar.isToday
                              ? theme.colors.accent
                              : theme.colors.accentBorder
                      }
                    ]}
                  />
                </View>
                <AppText
                  variant="micro"
                  color={bar.isToday ? 'accent' : 'secondary'}
                  weight={bar.isToday ? '800' : '600'}
                >
                  {bar.label}
                </AppText>
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.topServicesWrap}>
          <AppText variant="caption" weight="700" color="secondary">
            Top services
          </AppText>
          {stats.topServices.length === 0 ? (
            <AppText variant="caption" color="muted">
              No completed services in this period yet.
            </AppText>
          ) : (
            stats.topServices.map((svc, idx) => (
              <View
                key={svc.id}
                style={[
                  styles.topSvcRow,
                  {
                    borderBottomColor: theme.colors.borderSubtle,
                    borderBottomWidth: idx === stats.topServices.length - 1 ? 0 : 1
                  }
                ]}
              >
                <View style={styles.topSvcLeft}>
                  <View style={[styles.rankBadge, { backgroundColor: theme.colors.ink }]}>
                    <AppText variant="micro" color="accent" weight="800">
                      {idx + 1}
                    </AppText>
                  </View>
                  <AppText variant="body" weight="600" numberOfLines={1} style={styles.svcName}>
                    {svc.name}
                  </AppText>
                </View>
                <AppText variant="caption" color="secondary" weight="600">
                  {svc.count} cuts • ₹{svc.revenue.toLocaleString()}
                </AppText>
              </View>
            ))
          )}
        </View>
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14
  },
  periodMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  metricBox: {
    flex: 1,
    minWidth: 88,
    gap: 2
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 120
  },
  chartCol: {
    minWidth: 54,
    alignItems: 'center',
    gap: 4,
    height: '100%',
    justifyContent: 'flex-end'
  },
  barTrack: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center'
  },
  barFill: {
    width: '72%',
    borderRadius: 6
  },
  topServicesWrap: {
    gap: 8
  },
  topSvcRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    gap: 8
  },
  topSvcLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0
  },
  rankBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  svcName: {
    flex: 1
  }
});
