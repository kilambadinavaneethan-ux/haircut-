import React from 'react';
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
  PlatformSettings,
  formatCommissionRule
} from '@quickcut/shared';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { SectionCard } from '../components/SectionCard';
import { StatCard } from '../components/StatCard';
import { DashboardMetrics } from '../hooks/useAdminData';
import { getFirstName, getGreeting } from '../utils/adminUtils';

export interface DashboardScreenProps {
  adminName: string;
  metrics: DashboardMetrics;
  platformSettings: PlatformSettings;
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onOpenPendingShops: () => void;
  onOpenSupportDesk: () => void;
  onOpenFees: () => void;
}

export function DashboardScreen({
  adminName,
  metrics,
  platformSettings,
  loading,
  refreshing,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onOpenPendingShops,
  onOpenSupportDesk,
  onOpenFees
}: DashboardScreenProps) {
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
          tintColor={adminTheme.accent}
          colors={[adminTheme.accent]}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {dataError ? (
        <View style={styles.errorBanner}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={adminTheme.danger}
          />
          <Text style={styles.errorBannerText}>{dataError}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.greetingBlock}>
        <Text style={styles.greetingTitle}>
          {getGreeting()}, {getFirstName(adminName)}
        </Text>
        <Text style={styles.greetingSub}>
          Platform overview • Rule: {formatCommissionRule(platformSettings)}
        </Text>
      </View>

      {loading && !refreshing ? (
        <ActivityIndicator
          size="small"
          color={adminTheme.accent}
          style={styles.loader}
        />
      ) : null}

      {/* Needs Attention Row */}
      <SectionCard title="Needs attention">
        <View style={styles.attentionRow}>
          <TouchableOpacity
            style={[
              styles.attentionTile,
              metrics.shopsPending > 0 && styles.attentionTileAmber
            ]}
            onPress={onOpenPendingShops}
            activeOpacity={0.85}
          >
            <Ionicons
              name="storefront-outline"
              size={18}
              color={
                metrics.shopsPending > 0
                  ? adminTheme.warning
                  : adminTheme.textMuted
              }
            />
            <View style={styles.attentionTextCol}>
              <Text style={styles.attentionValue}>{metrics.shopsPending}</Text>
              <Text style={styles.attentionLabel}>Pending shops</Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={adminTheme.textMuted}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.attentionTile,
              metrics.openTicketsCount > 0 && styles.attentionTileRed
            ]}
            onPress={onOpenSupportDesk}
            activeOpacity={0.85}
          >
            <Ionicons
              name="help-buoy-outline"
              size={18}
              color={
                metrics.openTicketsCount > 0
                  ? adminTheme.danger
                  : adminTheme.textMuted
              }
            />
            <View style={styles.attentionTextCol}>
              <Text style={styles.attentionValue}>
                {metrics.openTicketsCount}
              </Text>
              <Text style={styles.attentionLabel}>Open tickets</Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={adminTheme.textMuted}
            />
          </TouchableOpacity>
        </View>
      </SectionCard>

      {/* Commission This Month Card */}
      <TouchableOpacity onPress={onOpenFees} activeOpacity={0.88}>
        <View style={styles.commissionBanner}>
          <View style={styles.commissionLeft}>
            <Text style={styles.commissionEyebrow}>
              COMMISSION EARNED ({metrics.currentMonth})
            </Text>
            <Text style={styles.commissionAmount}>
              ₹{metrics.commissionThisMonth.toLocaleString()}
            </Text>
            <Text style={styles.commissionRule}>
              Active rule: {formatCommissionRule(platformSettings)}
            </Text>
          </View>
          <View style={styles.commissionCta}>
            <Text style={styles.commissionCtaText}>Manage</Text>
            <Ionicons
              name="chevron-forward"
              size={14}
              color={adminTheme.accentText}
            />
          </View>
        </View>
      </TouchableOpacity>

      {/* Platform Stat Grid */}
      <View style={styles.statsGrid}>
        <StatCard
          label="Shops"
          value={metrics.shopsTotal}
          subLabel={`${metrics.shopsApproved} ok • ${metrics.shopsPending} pend • ${metrics.shopsSuspended} susp`}
          accentColor={adminTheme.accent}
          iconName="storefront-outline"
          highlightBorder
        />
        <StatCard
          label="In queue now"
          value={metrics.inQueueNow}
          subLabel="Live waiting + in chair"
          accentColor={adminTheme.success}
          iconName="time-outline"
        />
        <StatCard
          label="Customers"
          value={metrics.customersCount}
          subLabel="Registered customer profiles"
          accentColor={adminTheme.textPrimary}
          iconName="people-outline"
        />
        <StatCard
          label="Owners & Staff"
          value={`${metrics.ownersCount} / ${metrics.staffCount}`}
          subLabel="Owners / Staff profiles"
          accentColor={adminTheme.info}
          iconName="briefcase-outline"
        />
        <StatCard
          label="New signups today"
          value={metrics.newSignupsToday}
          subLabel="Profiles created since midnight"
          accentColor={adminTheme.textPrimary}
          iconName="person-add-outline"
        />
        <StatCard
          label="Completed today"
          value={metrics.completedToday}
          subLabel={`7d: ${metrics.completed7d} • 30d: ${metrics.completed30d}`}
          accentColor={adminTheme.success}
          iconName="checkmark-done-outline"
        />
      </View>

      <SectionCard title="Services completed platform-wide">
        <View style={styles.periodRow}>
          <View style={styles.periodCell}>
            <Text style={styles.periodVal}>{metrics.completedToday}</Text>
            <Text style={styles.periodLabel}>Today</Text>
          </View>
          <View style={styles.periodDivider} />
          <View style={styles.periodCell}>
            <Text style={styles.periodVal}>{metrics.completed7d}</Text>
            <Text style={styles.periodLabel}>Last 7 days</Text>
          </View>
          <View style={styles.periodDivider} />
          <View style={styles.periodCell}>
            <Text style={styles.periodVal}>{metrics.completed30d}</Text>
            <Text style={styles.periodLabel}>Last 30 days</Text>
          </View>
        </View>
      </SectionCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: adminTheme.background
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
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder,
    marginBottom: 12
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: adminTheme.danger
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accent
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  greetingBlock: {
    marginBottom: 14
  },
  greetingTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  greetingSub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  loader: {
    marginBottom: 10
  },
  attentionRow: {
    flexDirection: 'row',
    gap: 10
  },
  attentionTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.border,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11
  },
  attentionTileAmber: {
    borderColor: adminTheme.warningBorder,
    backgroundColor: adminTheme.warningBg
  },
  attentionTileRed: {
    borderColor: adminTheme.dangerBorder,
    backgroundColor: adminTheme.dangerBg
  },
  attentionTextCol: {
    flex: 1,
    minWidth: 0
  },
  attentionValue: {
    fontSize: 18,
    fontWeight: '800',
    color: adminTheme.textPrimary,
    fontVariant: ['tabular-nums']
  },
  attentionLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: adminTheme.textSecondary
  },
  commissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    borderRadius: adminTheme.radii.lg,
    padding: 15,
    marginBottom: 14
  },
  commissionLeft: {
    flex: 1,
    minWidth: 0
  },
  commissionEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.accent,
    letterSpacing: 0.6
  },
  commissionAmount: {
    fontSize: 24,
    fontWeight: '900',
    color: adminTheme.textPrimary,
    marginTop: 3,
    fontVariant: ['tabular-nums']
  },
  commissionRule: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 3
  },
  commissionCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accent
  },
  commissionCtaText: {
    fontSize: 12,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: adminTheme.background,
    borderRadius: adminTheme.radii.md,
    borderWidth: 1,
    borderColor: adminTheme.borderSubtle,
    paddingVertical: 12
  },
  periodCell: {
    flex: 1,
    alignItems: 'center'
  },
  periodVal: {
    fontSize: 19,
    fontWeight: '800',
    color: adminTheme.accent,
    fontVariant: ['tabular-nums']
  },
  periodLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  periodDivider: {
    width: 1,
    height: 28,
    backgroundColor: adminTheme.borderSubtle
  }
});
