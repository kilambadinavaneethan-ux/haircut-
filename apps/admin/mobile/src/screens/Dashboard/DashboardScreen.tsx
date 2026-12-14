import React from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Card,
  ErrorBanner,
  Screen,
  SectionCard,
  StatCard,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { DashboardMetrics } from '../../constants/admin';
import { getFirstName, getGreeting } from '../../utils/adminUtils';

export interface DashboardScreenProps {
  adminName: string;
  metrics: DashboardMetrics;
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
  const theme = useTheme();

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
      edges={['left', 'right']}
    >
      {dataError ? (
        <ErrorBanner message={dataError} onRetry={onRetry} style={styles.errorBanner} />
      ) : null}

      <View style={styles.greetingBlock}>
        <AppText variant="title" weight="800" color="primary">
          {getGreeting()}, {getFirstName(adminName)}
        </AppText>
        <AppText variant="caption" color="secondary" style={styles.greetingSub}>
          Platform overview
        </AppText>
      </View>

      {loading && !refreshing ? (
        <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
      ) : null}

      <SectionCard title="Needs attention" style={styles.sectionSpacing}>
        <View style={styles.attentionRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Pending shops: ${metrics.shopsPending}`}
            activeOpacity={0.85}
            onPress={onOpenPendingShops}
            style={[
              styles.attentionTile,
              {
                borderRadius: theme.radius.md,
                borderColor:
                  metrics.shopsPending > 0
                    ? theme.colors.status.warning.border
                    : theme.colors.border,
                backgroundColor:
                  metrics.shopsPending > 0
                    ? theme.colors.status.warning.bg
                    : theme.colors.surfaceMuted
              }
            ]}
          >
            <Ionicons
              name="storefront-outline"
              size={18}
              color={
                metrics.shopsPending > 0
                  ? theme.colors.status.warning.solid
                  : theme.colors.textMuted
              }
            />
            <View style={styles.attentionTextCol}>
              <AppText variant="heading" weight="800" color="primary">
                {metrics.shopsPending}
              </AppText>
              <AppText variant="micro" weight="600" color="secondary">
                Pending shops
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Open tickets: ${metrics.openTicketsCount}`}
            activeOpacity={0.85}
            onPress={onOpenSupportDesk}
            style={[
              styles.attentionTile,
              {
                borderRadius: theme.radius.md,
                borderColor:
                  metrics.openTicketsCount > 0
                    ? theme.colors.status.danger.border
                    : theme.colors.border,
                backgroundColor:
                  metrics.openTicketsCount > 0
                    ? theme.colors.status.danger.bg
                    : theme.colors.surfaceMuted
              }
            ]}
          >
            <Ionicons
              name="help-buoy-outline"
              size={18}
              color={
                metrics.openTicketsCount > 0
                  ? theme.colors.status.danger.solid
                  : theme.colors.textMuted
              }
            />
            <View style={styles.attentionTextCol}>
              <AppText variant="heading" weight="800" color="primary">
                {metrics.openTicketsCount}
              </AppText>
              <AppText variant="micro" weight="600" color="secondary">
                Open tickets
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
          </TouchableOpacity>
        </View>
      </SectionCard>

      <TouchableOpacity
        onPress={onOpenFees}
        activeOpacity={0.88}
        accessibilityRole="button"
        accessibilityLabel="Manage customer fees"
      >
        <View
          style={[
            styles.commissionBanner,
            {
              backgroundColor: theme.colors.ink,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.lg
            },
            theme.shadows.md
          ]}
        >
          <View style={styles.commissionLeft}>
            <AppText
              variant="micro"
              weight="800"
              style={{ color: theme.colors.accent, letterSpacing: 0.6 }}
            >
              CUSTOMER FEES
            </AppText>
            <AppText
              variant="title"
              weight="800"
              style={{ color: theme.colors.accent, marginTop: 4 }}
            >
              Settlements
            </AppText>
            <AppText variant="caption" style={{ color: theme.colors.onInkMuted, marginTop: 4 }}>
              Review balances and rates
            </AppText>
          </View>
          <View
            style={[
              styles.commissionCta,
              {
                backgroundColor: theme.colors.accent,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <AppText variant="caption" weight="800" color="onAccent">
              Manage
            </AppText>
            <Ionicons name="chevron-forward" size={14} color={theme.colors.onAccent} />
          </View>
        </View>
      </TouchableOpacity>

      <View style={styles.statsGrid}>
        <View style={styles.statsRow}>
          <StatCard
            label="Shops"
            value={metrics.shopsTotal}
            subLabel={`${metrics.shopsApproved} ok • ${metrics.shopsPending} pend • ${metrics.shopsSuspended} susp`}
            tone="accent"
            iconName="storefront-outline"
          />
          <StatCard
            label="In queue now"
            value={metrics.inQueueNow}
            subLabel="Live waiting + in chair"
            tone="success"
            iconName="time-outline"
          />
        </View>
        <View style={styles.statsRow}>
          <StatCard
            label="Men's / Women's"
            value={`${metrics.shopsMen} / ${metrics.shopsWomen}`}
            subLabel="Classified salons"
            tone="info"
            iconName="cut-outline"
          />
          <StatCard
            label="Unisex / Unset"
            value={`${metrics.shopsUnisex} / ${metrics.shopsUnclassified}`}
            subLabel="Unisex & pending setup"
            iconName="sparkles-outline"
          />
        </View>
        <View style={styles.statsRow}>
          <StatCard
            label="Customers"
            value={metrics.customersCount}
            subLabel="Registered customer profiles"
            iconName="people-outline"
          />
          <StatCard
            label="Owners & Staff"
            value={`${metrics.ownersCount} / ${metrics.staffCount}`}
            subLabel="Owners / Staff profiles"
            tone="info"
            iconName="briefcase-outline"
          />
        </View>
        <View style={styles.statsRow}>
          <StatCard
            label="New signups today"
            value={metrics.newSignupsToday}
            subLabel="Profiles created since midnight"
            iconName="person-add-outline"
          />
          <StatCard
            label="Completed today"
            value={metrics.completedToday}
            subLabel={`7d: ${metrics.completed7d} • 30d: ${metrics.completed30d}`}
            tone="success"
            iconName="checkmark-done-outline"
          />
        </View>
      </View>

      <SectionCard title="Services completed platform-wide">
        <Card
          muted
          padding={12}
          style={[styles.periodRow, { borderColor: theme.colors.borderSubtle }]}
        >
          <View style={styles.periodCell}>
            <AppText variant="heading" weight="800" color="ink">
              {metrics.completedToday}
            </AppText>
            <AppText variant="micro" weight="600" color="secondary" style={styles.periodLabel}>
              Today
            </AppText>
          </View>
          <View style={[styles.periodDivider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.periodCell}>
            <AppText variant="heading" weight="800" color="ink">
              {metrics.completed7d}
            </AppText>
            <AppText variant="micro" weight="600" color="secondary" style={styles.periodLabel}>
              Last 7 days
            </AppText>
          </View>
          <View style={[styles.periodDivider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.periodCell}>
            <AppText variant="heading" weight="800" color="ink">
              {metrics.completed30d}
            </AppText>
            <AppText variant="micro" weight="600" color="secondary" style={styles.periodLabel}>
              Last 30 days
            </AppText>
          </View>
        </Card>
      </SectionCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  errorBanner: {
    marginBottom: 12
  },
  greetingBlock: {
    marginBottom: 14
  },
  greetingSub: {
    marginTop: 2
  },
  loader: {
    marginBottom: 10
  },
  sectionSpacing: {
    marginBottom: 14
  },
  attentionRow: {
    flexDirection: 'row',
    gap: 10
  },
  attentionTile: {
    flex: 1,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  attentionTextCol: {
    flex: 1,
    minWidth: 0
  },
  commissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14
  },
  commissionLeft: {
    flex: 1,
    minWidth: 0
  },
  commissionCta: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8
  },
  statsGrid: {
    gap: 10,
    marginBottom: 14
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  periodCell: {
    flex: 1,
    alignItems: 'center'
  },
  periodLabel: {
    marginTop: 2
  },
  periodDivider: {
    width: 1,
    height: 28
  }
});
