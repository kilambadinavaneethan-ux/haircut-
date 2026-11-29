import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Barber,
  PlatformSettings,
  QueueEntryWithDetails,
  Shop,
  formatCommissionNoticeForApp
} from '@quickcut/shared';
import { ownerTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { SectionCard } from '../components/SectionCard';
import { StatCard } from '../components/StatCard';
import {
  StatsPeriod,
  computeDashboardStats,
  getFirstName
} from '../utils/stats';

export interface HomeScreenProps {
  ownerName: string;
  activeShop: Shop;
  activeQueueEntries: QueueEntryWithDetails[];
  completedEntries30d: QueueEntryWithDetails[];
  barbers: Barber[];
  platformSettings: PlatformSettings;
  commissionThisMonth: number;
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onToggleQueuePause: () => void;
  onOpenAddService: () => void;
  onOpenGiveStaffAccount: () => void;
  onShareReferralCode: () => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeScreen({
  ownerName,
  activeShop,
  activeQueueEntries,
  completedEntries30d,
  barbers,
  platformSettings,
  commissionThisMonth,
  loadingData,
  refreshing,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onToggleQueuePause,
  onOpenAddService,
  onOpenGiveStaffAccount,
  onShareReferralCode
}: HomeScreenProps) {
  const [period, setPeriod] = useState<StatsPeriod>('today');

  const stats = useMemo(
    () =>
      computeDashboardStats(activeQueueEntries, completedEntries30d, period),
    [activeQueueEntries, completedEntries30d, period]
  );

  const maxDayRevenue = useMemo(
    () => Math.max(...stats.sevenDayBars.map((b) => b.revenue), 1),
    [stats.sevenDayBars]
  );

  const activeBarbers = useMemo(
    () => barbers.filter((b) => b.is_active),
    [barbers]
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={ownerTheme.accent}
          colors={[ownerTheme.accent]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Non-blocking Data Error Banner */}
      {dataError ? (
        <View style={styles.errorBanner}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={ownerTheme.danger}
          />
          <Text style={styles.errorBannerText}>{dataError}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Greeting + Pause/Resume Button */}
      <View style={styles.headerRow}>
        <View style={styles.greetingCol}>
          <Text style={styles.greetingText} numberOfLines={1}>
            {getTimeGreeting()}, {getFirstName(ownerName)}
          </Text>
          <Text style={styles.subGreeting}>
            {activeShop.is_queue_paused
              ? 'Queue is currently paused'
              : 'Live queue is accepting customers'}
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.pauseBtn,
            activeShop.is_queue_paused
              ? styles.resumeBtn
              : styles.pauseBtnActive
          ]}
          onPress={onToggleQueuePause}
          activeOpacity={0.85}
        >
          <Ionicons
            name={activeShop.is_queue_paused ? 'play' : 'pause'}
            size={15}
            color={
              activeShop.is_queue_paused
                ? ownerTheme.accentText
                : ownerTheme.warning
            }
          />
          <Text
            style={[
              styles.pauseBtnText,
              activeShop.is_queue_paused
                ? styles.resumeBtnText
                : styles.pauseBtnTextActive
            ]}
          >
            {activeShop.is_queue_paused ? 'Resume Queue' : 'Pause Queue'}
          </Text>
        </TouchableOpacity>
      </View>

      {loadingData && !refreshing ? (
        <ActivityIndicator
          size="small"
          color={ownerTheme.accent}
          style={styles.loader}
        />
      ) : null}

      {/* 4 Today / Live Stat Cards */}
      <View style={styles.statsGrid}>
        <StatCard
          label="Revenue today"
          value={`₹${stats.revenueToday.toLocaleString()}`}
          subLabel="Since local midnight"
          accentColor={ownerTheme.accent}
          iconName="cash-outline"
          highlightBorder
        />
        <StatCard
          label="Served today"
          value={stats.servedToday}
          subLabel="Completed cuts"
          accentColor={ownerTheme.success}
          iconName="checkmark-done-outline"
        />
        <StatCard
          label="Waiting now"
          value={stats.waitingNow}
          subLabel="In waiting line"
          accentColor={ownerTheme.textPrimary}
          iconName="people-outline"
        />
        <StatCard
          label="In chair now"
          value={stats.inChairNow}
          subLabel="Being served"
          accentColor={
            stats.inChairNow > 0 ? ownerTheme.success : ownerTheme.textMuted
          }
          iconName="cut-outline"
        />
      </View>

      {/* Segmented Period Breakdown + 7-day View Bar Chart + Top 3 Services */}
      <SectionCard
        title="Revenue & Performance"
        rightSlot={
          <View style={styles.periodSegmented}>
            {(
              [
                { key: 'today', label: 'Today' },
                { key: '7d', label: '7 days' },
                { key: '30d', label: '30 days' }
              ] as const
            ).map((opt) => {
              const selected = period === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.periodBtn,
                    selected && styles.periodBtnActive
                  ]}
                  onPress={() => setPeriod(opt.key)}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.periodBtnText,
                      selected && styles.periodBtnTextActive
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        }
      >
        <View style={styles.periodMetricsRow}>
          <View style={styles.periodMetricBox}>
            <Text style={styles.periodMetricLabel}>Revenue</Text>
            <Text style={styles.periodMetricValGold}>
              ₹{stats.periodRevenue.toLocaleString()}
            </Text>
          </View>
          <View style={styles.periodMetricBox}>
            <Text style={styles.periodMetricLabel}>Completed</Text>
            <Text style={styles.periodMetricVal}>
              {stats.periodCompletedCount}
            </Text>
          </View>
          <View style={styles.periodMetricBox}>
            <Text style={styles.periodMetricLabel}>Avg / customer</Text>
            <Text style={styles.periodMetricVal}>
              ₹{stats.averagePerCustomer.toLocaleString()}
            </Text>
          </View>
        </View>

        {/* Simple 7-day Revenue Bar Chart built from Views */}
        <Text style={styles.chartTitle}>Last 7 Days Revenue</Text>
        <View style={styles.chartRow}>
          {stats.sevenDayBars.map((bar) => {
            const heightPct =
              bar.revenue > 0
                ? Math.max(10, Math.round((bar.revenue / maxDayRevenue) * 100))
                : 4;
            return (
              <View key={bar.key} style={styles.chartCol}>
                <Text style={styles.barValueLabel} numberOfLines={1}>
                  {bar.revenue > 0 ? `₹${bar.revenue}` : ''}
                </Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${heightPct}%`,
                        backgroundColor:
                          bar.revenue === 0
                            ? ownerTheme.surface2
                            : bar.isToday
                            ? ownerTheme.accent
                            : 'rgba(200, 169, 110, 0.55)'
                      }
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.barDayLabel,
                    bar.isToday && styles.barDayLabelToday
                  ]}
                >
                  {bar.label}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Top 3 Services by Completed Count */}
        <View style={styles.topServicesWrap}>
          <Text style={styles.topServicesHeading}>Top 3 services</Text>
          {stats.topServices.length === 0 ? (
            <Text style={styles.emptySubText}>
              No completed services in this period yet.
            </Text>
          ) : (
            stats.topServices.map((svc, idx) => (
              <View
                key={svc.id}
                style={[
                  styles.topSvcRow,
                  idx === stats.topServices.length - 1 && styles.rowLast
                ]}
              >
                <View style={styles.topSvcLeft}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>{idx + 1}</Text>
                  </View>
                  <Text style={styles.topSvcName} numberOfLines={1}>
                    {svc.name}
                  </Text>
                </View>
                <Text style={styles.topSvcMeta}>
                  {svc.count} cuts • ₹{svc.revenue.toLocaleString()}
                </Text>
              </View>
            ))
          )}
        </View>
      </SectionCard>

      {/* Staff On Duty */}
      <SectionCard
        title="Staff on duty"
        subtitle={`${activeBarbers.length} of ${barbers.length} barbers active`}
      >
        {activeBarbers.length === 0 ? (
          <Text style={styles.emptySubText}>
            No barbers are currently marked Serving.
          </Text>
        ) : (
          <View style={styles.dutyWrap}>
            {activeBarbers.map((barber) => (
              <View key={barber.id} style={styles.dutyChip}>
                <View style={styles.greenDot} />
                <Text style={styles.dutyName}>{barber.name}</Text>
              </View>
            ))}
          </View>
        )}
      </SectionCard>

      {/* Quick Actions */}
      <SectionCard title="Quick actions">
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.quickBtn}
            onPress={onOpenAddService}
            activeOpacity={0.85}
          >
            <Ionicons
              name="cut-outline"
              size={18}
              color={ownerTheme.accent}
            />
            <Text style={styles.quickBtnText}>Add service</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickBtn}
            onPress={onOpenGiveStaffAccount}
            activeOpacity={0.85}
          >
            <Ionicons
              name="person-add-outline"
              size={18}
              color={ownerTheme.accent}
            />
            <Text style={styles.quickBtnText}>Give staff account</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickBtn}
            onPress={onShareReferralCode}
            activeOpacity={0.85}
          >
            <Ionicons
              name="share-social-outline"
              size={18}
              color={ownerTheme.accent}
            />
            <Text style={styles.quickBtnText}>Share referral code</Text>
          </TouchableOpacity>
        </View>
      </SectionCard>

      {/* Platform Commission / Fee Card */}
      <View style={styles.zeroFeeCard}>
        <Ionicons
          name="shield-checkmark-outline"
          size={20}
          color={ownerTheme.success}
        />
        <View style={{ flex: 1 }}>
          <Text style={styles.zeroFeeText}>
            {formatCommissionNoticeForApp(platformSettings)}
          </Text>
          <Text
            style={{
              fontSize: 12,
              fontWeight: '700',
              color: ownerTheme.textSecondary,
              marginTop: 2
            }}
          >
            Commission this month: Rs{' '}
            {Number.isInteger(commissionThisMonth)
              ? commissionThisMonth
              : commissionThisMonth.toFixed(2)}
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ownerTheme.background
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 14
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder,
    marginBottom: 12
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.danger
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accent
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16
  },
  greetingCol: {
    flex: 1,
    minWidth: 0
  },
  greetingText: {
    fontSize: 21,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  subGreeting: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 2
  },
  pauseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: ownerTheme.radii.md,
    borderWidth: 1
  },
  pauseBtnActive: {
    backgroundColor: ownerTheme.warningBg,
    borderColor: ownerTheme.warningBorder
  },
  resumeBtn: {
    backgroundColor: ownerTheme.accent,
    borderColor: ownerTheme.accent
  },
  pauseBtnText: {
    fontSize: 12,
    fontWeight: '800'
  },
  pauseBtnTextActive: {
    color: ownerTheme.warning
  },
  resumeBtnText: {
    color: ownerTheme.accentText
  },
  loader: {
    marginBottom: 10
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14
  },
  periodSegmented: {
    flexDirection: 'row',
    backgroundColor: ownerTheme.background,
    borderRadius: ownerTheme.radii.sm,
    padding: 3,
    borderWidth: 1,
    borderColor: ownerTheme.border
  },
  periodBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.sm
  },
  periodBtnActive: {
    backgroundColor: ownerTheme.accent
  },
  periodBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  periodBtnTextActive: {
    color: ownerTheme.accentText,
    fontWeight: '800'
  },
  periodMetricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14
  },
  periodMetricBox: {
    flex: 1,
    backgroundColor: ownerTheme.background,
    borderRadius: ownerTheme.radii.md,
    borderWidth: 1,
    borderColor: ownerTheme.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 9
  },
  periodMetricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: ownerTheme.textMuted
  },
  periodMetricValGold: {
    fontSize: 16,
    fontWeight: '800',
    color: ownerTheme.accent,
    marginTop: 3,
    fontVariant: ['tabular-nums']
  },
  periodMetricVal: {
    fontSize: 16,
    fontWeight: '800',
    color: ownerTheme.textPrimary,
    marginTop: 3,
    fontVariant: ['tabular-nums']
  },
  chartTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.textSecondary,
    marginBottom: 8
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 118,
    paddingTop: 6,
    paddingBottom: 4
  },
  chartCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end'
  },
  barValueLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: ownerTheme.textMuted,
    marginBottom: 4,
    height: 12
  },
  barTrack: {
    width: '68%',
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: ownerTheme.background,
    borderRadius: 6,
    overflow: 'hidden'
  },
  barFill: {
    width: '100%',
    borderRadius: 6
  },
  barDayLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: ownerTheme.textMuted,
    marginTop: 5
  },
  barDayLabelToday: {
    color: ownerTheme.accent,
    fontWeight: '800'
  },
  topServicesWrap: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: ownerTheme.borderSubtle,
    paddingTop: 12
  },
  topServicesHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: ownerTheme.textSecondary,
    marginBottom: 6
  },
  topSvcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: ownerTheme.borderSubtle
  },
  rowLast: {
    borderBottomWidth: 0
  },
  topSvcLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0
  },
  rankBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  rankText: {
    fontSize: 10,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  topSvcName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: ownerTheme.textPrimary
  },
  topSvcMeta: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  emptySubText: {
    fontSize: 12,
    color: ownerTheme.textMuted
  },
  dutyWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  dutyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: ownerTheme.radii.pill,
    backgroundColor: ownerTheme.successBg,
    borderWidth: 1,
    borderColor: ownerTheme.successBorder
  },
  greenDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: ownerTheme.success
  },
  dutyName: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.success
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8
  },
  quickBtn: {
    flex: 1,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.md,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  quickBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.textPrimary,
    textAlign: 'center'
  },
  zeroFeeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: ownerTheme.successBg,
    borderWidth: 1,
    borderColor: ownerTheme.successBorder,
    borderRadius: ownerTheme.radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  zeroFeeText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.success
  }
});
