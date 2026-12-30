import { useResponsiveLayout } from '@quickcut/ui';
import React, { useMemo } from 'react';
import { Linking, ScrollView, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Appointment,
  Barber,
  calculateShopCurrentWait,
  formatShopLocalDate,
  type Language,
  QueueEntryWithDetails,
  Service,
  Shop
} from '@quickcut/shared';
import {
  AppText,
  Card,
  ErrorBanner,
  LoadingState,
  Screen,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { useFinance } from '../../../../src/utils/finance';
import { ownerT } from '../../utils/ownerI18n';
import { computeDashboardStats } from '../../utils/stats';
import { HomeHeroCard } from './HomeHeroCard';

export interface HomeScreenProps {
  ownerName: string;
  activeShop: Shop;
  activeQueueEntries: QueueEntryWithDetails[];
  completedEntries30d: QueueEntryWithDetails[];
  appointments?: Appointment[];
  barbers: Barber[];
  services: Service[];
  language?: Language;
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  onToggleQueuePause: () => void;
  onOpenReports: () => void;
  onOpenExpenses: () => void;
  onOpenSettlements: () => void;
  onOpenWallet?: () => void;
  onOpenSalaries: () => void;
  onOpenQueue: () => void;
  onOpenStaff: () => void;
  onOpenSalonSettings: () => void;
}

export function HomeScreen({
  ownerName,
  activeShop,
  activeQueueEntries,
  completedEntries30d,
  appointments = [],
  barbers,
  services,
  language = 'en',
  loadingData,
  refreshing,
  dataError,
  onRetry,
  onRefresh,
  onToggleQueuePause,
  onOpenReports,
  onOpenExpenses,
  onOpenSettlements,
  onOpenWallet,
  onOpenSalaries,
  onOpenQueue,
  onOpenStaff,
  onOpenSalonSettings
}: HomeScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(4);
  const theme = useTheme();
  const finance = useFinance(activeShop.id, url => Linking.openURL(url));
  const shopTz = activeShop.timezone || 'Asia/Kolkata';

  const stats = useMemo(
    () => computeDashboardStats(activeQueueEntries, completedEntries30d, 'today', shopTz),
    [activeQueueEntries, completedEntries30d, shopTz]
  );

  const activeBarbers = useMemo(() => barbers.filter(b => b.is_active), [barbers]);
  const todayStr = useMemo(() => formatShopLocalDate(Date.now(), shopTz), [shopTz]);

  const todayExpensesPaise = useMemo(() => {
    if (!finance.expenses) return null;
    return finance.expenses
      .filter(e => (e.expense_date || formatShopLocalDate(e.created_at, shopTz)) === todayStr)
      .reduce((sum, e) => sum + e.amount_paise, 0);
  }, [finance.expenses, shopTz, todayStr]);

  const avgWaitMinutes = useMemo(() => {
    const servicesMap: Record<string, Pick<Service, 'id' | 'avg_minutes'>> = {};
    services.forEach(s => {
      servicesMap[s.id] = { id: s.id, avg_minutes: s.avg_minutes };
    });
    const calc = calculateShopCurrentWait(
      activeQueueEntries,
      servicesMap,
      Math.max(1, activeBarbers.length),
      Date.now()
    );
    return calc.estimatedMinutes;
  }, [activeBarbers.length, activeQueueEntries, services]);

  const walkinTodayCount = useMemo(() => {
    const completedWalkins = completedEntries30d.filter(
      e => e.is_walkin && formatShopLocalDate(e.completed_at || e.created_at, shopTz) === todayStr
    ).length;
    const activeWalkins = activeQueueEntries.filter(e => e.is_walkin).length;
    return completedWalkins + activeWalkins;
  }, [activeQueueEntries, completedEntries30d, shopTz, todayStr]);

  // 7-day daily revenue bars from actual completedEntries30d
  const sevenDayBars = useMemo(() => {
    const days: { dateStr: string; label: string; revenueRupees: number }[] = [];
    const now = Date.now();
    for (let i = 6; i >= 0; i--) {
      const ts = now - i * 86_400_000;
      const dateStr = formatShopLocalDate(ts, shopTz);
      const dayLabel = new Date(ts).toLocaleDateString('en-IN', {
        weekday: 'short',
        timeZone: shopTz
      });
      days.push({ dateStr, label: dayLabel.slice(0, 2), revenueRupees: 0 });
    }
    const dayMap = new Map(days.map(d => [d.dateStr, d]));
    for (const entry of completedEntries30d) {
      const dStr = formatShopLocalDate(entry.completed_at || entry.created_at, shopTz);
      const bucket = dayMap.get(dStr);
      if (bucket) {
        const paise =
          entry.final_price_paise ?? (entry.service?.price ? entry.service.price * 100 : 0);
        bucket.revenueRupees += Math.round(paise / 100);
      }
    }
    return days;
  }, [completedEntries30d, shopTz]);

  const total7dRevenue = sevenDayBars.reduce((sum, b) => sum + b.revenueRupees, 0);
  const max7dBar = Math.max(1, ...sevenDayBars.map(b => b.revenueRupees));

  const profileIncomplete = !activeShop.salon_type || !activeShop.salon_type_confirmed;
  const pendingSettlementPaise = finance.data?.balance_paise ?? null;

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={() => {
        onRefresh();
        finance.refresh();
      }}
      bottomPadding={tabBarHeight + 28}
      edges={['left', 'right']}
    >
      {dataError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={dataError} onRetry={onRetry} />
        </View>
      ) : null}

      {/* 1. Today's Business Overview */}
      <View style={styles.sectionGap}>
        <HomeHeroCard
          ownerName={ownerName}
          activeShop={activeShop}
          stats={stats}
          language={language}
          onToggleQueuePause={onToggleQueuePause}
          onPressRevenue={onOpenReports}
          onPressServed={onOpenReports}
          onPressWaiting={onOpenQueue}
          onPressInService={onOpenQueue}
        />
      </View>

      {/* 2. Conditional Incomplete Profile Reminder */}
      {profileIncomplete ? (
        <Pressable
          onPress={onOpenSalonSettings}
          accessibilityRole="button"
          style={[
            styles.profileReminderBanner,
            styles.sectionGap,
            {
              backgroundColor: theme.colors.status.warning.bg,
              borderColor: theme.colors.status.warning.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <Ionicons name="sparkles-outline" size={18} color={theme.colors.status.warning.text} />
          <AppText variant="caption" color="warning" weight="700" style={styles.reminderText}>
            Complete your salon profile
          </AppText>
          <Ionicons name="arrow-forward" size={16} color={theme.colors.status.warning.text} />
        </Pressable>
      ) : null}

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Refreshing shop data..." size="small" />
        </View>
      ) : null}

      {/* 3. Business Management Shortcuts (2x2 Grid) */}
      <View style={styles.sectionGap}>
        <AppText variant="subheading" weight="800" style={styles.sectionTitle}>
          {ownerT('business_management', language)}
        </AppText>
        <View style={styles.shortcutGrid}>
          <Card onPress={onOpenReports} style={[styles.shortcutCard, tileSize]}>
            <View style={styles.shortcutTop}>
              <View style={[styles.shortcutIcon, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons name="bar-chart-outline" size={18} color={theme.colors.ink} />
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </View>
            <AppText variant="body" weight="700">
              {ownerT('reports', language)}
            </AppText>
            <AppText variant="caption" color="secondary">
              ₹{stats.revenueToday.toLocaleString('en-IN')} today
            </AppText>
          </Card>

          <Card onPress={onOpenExpenses} style={[styles.shortcutCard, tileSize]}>
            <View style={styles.shortcutTop}>
              <View style={[styles.shortcutIcon, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons name="receipt-outline" size={18} color={theme.colors.ink} />
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </View>
            <AppText variant="body" weight="700">
              {ownerT('expenses', language)}
            </AppText>
            <AppText variant="caption" color="secondary">
              {todayExpensesPaise == null
                ? 'View history'
                : `₹${Math.round(todayExpensesPaise / 100).toLocaleString('en-IN')} today`}
            </AppText>
          </Card>

          <Card onPress={onOpenWallet ?? onOpenSettlements} style={[styles.shortcutCard, tileSize]}>
            <View style={styles.shortcutTop}>
              <View
                style={[
                  styles.shortcutIcon,
                  { backgroundColor: '#3B2118', borderWidth: 1, borderColor: '#E4BA68' }
                ]}
              >
                <Ionicons name="wallet" size={18} color="#E4BA68" />
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </View>
            <AppText variant="body" weight="700">
              Owner Wallet
            </AppText>
            <AppText variant="caption" color="secondary">
              Withdraw & ledger
            </AppText>
          </Card>

          <Card onPress={onOpenSettlements} style={[styles.shortcutCard, tileSize]}>
            <View style={styles.shortcutTop}>
              <View style={[styles.shortcutIcon, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons name="wallet-outline" size={18} color={theme.colors.ink} />
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </View>
            <AppText variant="body" weight="700">
              {ownerT('settlements', language)}
            </AppText>
            <AppText variant="caption" color="secondary">
              {pendingSettlementPaise == null
                ? 'View balance'
                : pendingSettlementPaise > 0
                  ? `₹${Math.round(pendingSettlementPaise / 100).toLocaleString('en-IN')} pending`
                  : 'No pending'}
            </AppText>
          </Card>

          <Card onPress={onOpenSalaries} style={[styles.shortcutCard, tileSize]}>
            <View style={styles.shortcutTop}>
              <View style={[styles.shortcutIcon, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons name="cash-outline" size={18} color={theme.colors.ink} />
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            </View>
            <AppText variant="body" weight="700">
              {ownerT('salaries', language)}
            </AppText>
            <AppText variant="caption" color="secondary">
              {finance.salaries.length > 0 ? `${finance.salaries.length} records` : 'View records'}
            </AppText>
          </Card>
        </View>
      </View>

      {/* 4. Compact Live Salon Status */}
      <View style={styles.sectionGap}>
        <AppText variant="subheading" weight="800" style={styles.sectionTitle}>
          {ownerT('live_salon_status', language)}
        </AppText>
        <Card padding={0} style={styles.statusCard}>
          <Pressable
            onPress={onOpenStaff}
            style={[styles.statusRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <AppText variant="body" color="secondary" style={styles.statusLabel}>
              {ownerT('staff_on_duty', language)}
            </AppText>
            <AppText variant="body" weight="700">
              {activeBarbers.length} / {barbers.length}
            </AppText>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
          </Pressable>

          <View style={[styles.statusRow, { borderBottomColor: theme.colors.borderSubtle }]}>
            <AppText variant="body" color="secondary" style={styles.statusLabel}>
              {ownerT('average_wait', language)}
            </AppText>
            <AppText variant="body" weight="700">
              {avgWaitMinutes} min
            </AppText>
          </View>

          <Pressable
            onPress={onOpenQueue}
            style={[styles.statusRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <AppText variant="body" color="secondary" style={styles.statusLabel}>
              {ownerT('appointments_today', language)}
            </AppText>
            <AppText variant="body" weight="700">
              {appointments.length}
            </AppText>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
          </Pressable>

          <View style={styles.statusRowNoBorder}>
            <AppText variant="body" color="secondary" style={styles.statusLabel}>
              {ownerT('walkin_customers', language)}
            </AppText>
            <AppText variant="body" weight="700">
              {walkinTodayCount}
            </AppText>
          </View>
        </Card>
      </View>

      {/* 5. Compact 7-Day Revenue Overview */}
      <View style={styles.sectionGap}>
        <View style={styles.revenueHeader}>
          <AppText variant="subheading" weight="800">
            {ownerT('revenue_overview', language)}
          </AppText>
          <Pressable onPress={onOpenReports} hitSlop={8} style={styles.viewAllBtn}>
            <AppText variant="caption" weight="700" color="accent">
              {ownerT('view_all', language)}
            </AppText>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.accent} />
          </Pressable>
        </View>

        <Card>
          {total7dRevenue <= 0 ? (
            <View style={styles.emptyRevenue}>
              <Ionicons name="bar-chart-outline" size={20} color={theme.colors.textMuted} />
              <AppText variant="caption" color="secondary" weight="600">
                {ownerT('no_completed_services', language)}
              </AppText>
            </View>
          ) : (
            <View style={styles.chartWrap}>
              <ScrollView
                horizontal
                contentContainerStyle={[
                  styles.chartBarsRow,
                  { flexGrow: 1, height: 78 + Math.ceil(36 * layout.fontScale) }
                ]}
              >
                {sevenDayBars.map(bar => {
                  const pct = Math.max(8, Math.round((bar.revenueRupees / max7dBar) * 100));
                  return (
                    <View
                      key={bar.dateStr}
                      style={[
                        styles.barCol,
                        {
                          minWidth: Math.ceil(
                            Math.max(54, String(bar.revenueRupees).length * 8 + 14) *
                              layout.fontScale
                          )
                        }
                      ]}
                    >
                      <AppText variant="micro" color="secondary" numberOfLines={1}>
                        {bar.revenueRupees > 0 ? `₹${bar.revenueRupees}` : ''}
                      </AppText>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              height: `${pct}%`,
                              backgroundColor:
                                bar.revenueRupees > 0 ? theme.colors.accent : theme.colors.border
                            }
                          ]}
                        />
                      </View>
                      <AppText variant="micro" color="muted">
                        {bar.label}
                      </AppText>
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 14
  },
  sectionTitle: {
    marginBottom: 8
  },
  profileReminderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48
  },
  reminderText: {
    flex: 1
  },
  shortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  shortcutCard: {
    flexGrow: 1,
    gap: 4,
    padding: 14
  },
  shortcutTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4
  },
  shortcutIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  statusCard: {
    overflow: 'hidden'
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
    minHeight: 46,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  statusRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
    minHeight: 46
  },
  statusLabel: {
    flex: 1
  },
  revenueHeader: {
    flexWrap: 'wrap',
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  emptyRevenue: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8
  },
  chartWrap: {
    gap: 8
  },
  chartBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 110,
    gap: 6
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
    gap: 4
  },
  barTrack: {
    width: '65%',
    flex: 1,
    justifyContent: 'flex-end'
  },
  barFill: {
    width: '100%',
    borderRadius: 6
  }
});
