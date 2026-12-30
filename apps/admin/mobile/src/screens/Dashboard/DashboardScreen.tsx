import { useResponsiveLayout } from '@quickcut/ui';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type AdminSubrole, type SalonType, UserRole } from '@quickcut/shared';
import {
  AppText,
  Card,
  ErrorBanner,
  ModalSheet,
  Screen,
  SectionCard,
  StatusPill,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { AdminRoleBadge } from '../../components/AdminRoleBadge';
import { DashboardMetrics } from '../../constants/admin';
import { getRolePinVisual } from '../../utils/accountMapUtils';
import { getFirstName, getGreeting } from '../../utils/adminUtils';

export interface DashboardScreenProps {
  adminName: string;
  adminScope?: AdminSubrole | null;
  metrics: DashboardMetrics;
  isLive: boolean;
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onOpenPendingShops: () => void;
  onOpenShopsByType: (salonType: SalonType | 'unclassified' | 'all') => void;
  onOpenAccountsByRole: (role: 'all' | UserRole) => void;
  onOpenAccountsByGender?: (gender: 'male' | 'female' | 'unspecified') => void;
  onOpenSupportDesk: () => void;
  onOpenFees: () => void;
  onOpenCustomerAnalytics: () => void;
  onOpenSystemHealth?: () => void;
  pendingLogoApprovalsCount?: number;
}

function formatRupeesFromPaise(paise: number): string {
  const r = Math.round(paise / 100);
  return `₹${r.toLocaleString('en-IN')}`;
}

export function DashboardScreen({
  adminName,
  adminScope = 'super_admin',
  metrics,
  isLive,
  loading,
  refreshing,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onOpenPendingShops,
  onOpenShopsByType,
  onOpenAccountsByRole,
  onOpenAccountsByGender,
  onOpenSupportDesk,
  onOpenFees,
  onOpenCustomerAnalytics,
  onOpenSystemHealth,
  pendingLogoApprovalsCount = 0
}: DashboardScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const { stack, columns, fontScale, contentWidth } = useResponsiveLayout();
  const isNarrow = stack || columns(118, 8, 4) < 4;
  const tileStyle = [styles.metricTile, isNarrow && styles.halfTile, stack && styles.fullTile];
  const verticalDonut = stack || contentWidth < 400 * fontScale;

  const [analyticsOpen, setAnalyticsOpen] = useState(false);

  const categoryColors = {
    men: theme.colors.status.info.solid,
    women: getRolePinVisual('staff').color,
    unisex: theme.colors.accent,
    unclassified: theme.colors.textMuted
  };

  const greetingName = getFirstName(adminName);
  const needsAttentionCount =
    metrics.shopsPending +
    metrics.openTicketsCount +
    metrics.openDisputesCount +
    pendingLogoApprovalsCount;

  const totalCategoryCount = Math.max(
    1,
    metrics.shopsMen + metrics.shopsWomen + metrics.shopsUnisex + metrics.shopsUnclassified
  );

  const totalPlatformFeesPaise = metrics.onlineFeesPaise + metrics.walkinFeesPaise;
  const max7dDay = useMemo(
    () => Math.max(1, ...metrics.dailyCompleted7d.map(d => d.count)),
    [metrics.dailyCompleted7d]
  );

  const lastSyncedStr = useMemo(() => {
    if (!metrics.lastSyncedAt) return null;
    return new Date(metrics.lastSyncedAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }, [metrics.lastSyncedAt]);

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={tabBarHeight + Math.max(bottomInset, 12) + 20}
      edges={['left', 'right']}
    >
      {dataError ? (
        <ErrorBanner message={dataError} onRetry={onRetry} style={styles.sectionGap} />
      ) : null}

      {/* 1. Compact Greeting, Role Badge & Sync Status */}
      <View style={styles.greetingRow}>
        <View style={styles.flexOne}>
          <AppText variant="title" weight="800" color="primary" numberOfLines={1}>
            {getGreeting()}, {greetingName}
          </AppText>
          <View style={{ marginTop: 4 }}>
            <AdminRoleBadge scope={adminScope} compact />
          </View>
        </View>
        <View style={styles.syncCol}>
          <StatusPill label={isLive ? 'Live' : 'Sync'} tone={isLive ? 'success' : 'neutral'} />
          {lastSyncedStr ? (
            <AppText variant="micro" color="muted">
              {lastSyncedStr}
            </AppText>
          ) : null}
        </View>
      </View>

      {onOpenSystemHealth && (!adminScope || adminScope === 'super_admin') ? (
        <Pressable
          onPress={onOpenSystemHealth}
          accessibilityRole="button"
          accessibilityLabel="Open System Health and Diagnostics"
          style={[
            styles.healthPillRow,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <Ionicons
            name="pulse-outline"
            size={16}
            color={isLive ? theme.colors.status.success.solid : theme.colors.textMuted}
          />
          <AppText variant="caption" weight="700" color="primary" style={styles.flexOne}>
            System Health &amp; Diagnostics
          </AppText>
          <StatusPill label={isLive ? 'Check' : 'Unknown'} tone={isLive ? 'success' : 'neutral'} />
          <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
        </Pressable>
      ) : null}

      {adminScope && adminScope !== 'super_admin' ? (
        <View style={styles.sectionGap}>
          <SectionCard
            title={
              adminScope === 'operations_admin'
                ? 'Operations Overview'
                : adminScope === 'finance_admin'
                  ? 'Financial Overview'
                  : adminScope === 'support_admin'
                    ? 'Support Overview'
                    : adminScope === 'account_admin'
                      ? 'Account Directory Overview'
                      : 'Analytics Overview'
            }
          >
            {adminScope === 'operations_admin' ? (
              <View style={styles.fourColGrid}>
                <Pressable onPress={() => onOpenShopsByType('all')} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.shopsApproved}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Active Salons
                  </AppText>
                </Pressable>
                <Pressable onPress={onOpenPendingShops} style={tileStyle}>
                  <AppText variant="heading" weight="800" color="warning">
                    {metrics.shopsPending}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Pending
                  </AppText>
                </Pressable>
                <View style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.waitingNow}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Waiting
                  </AppText>
                </View>
                <View style={tileStyle}>
                  <AppText variant="heading" weight="800" color="success">
                    {metrics.completedToday}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Done Today
                  </AppText>
                </View>
              </View>
            ) : adminScope === 'finance_admin' ? (
              <View style={styles.fourColGrid}>
                <Pressable onPress={onOpenFees} style={tileStyle}>
                  <AppText variant="subheading" weight="800">
                    {formatRupeesFromPaise(metrics.onlineFeesPaise)}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Online Fees
                  </AppText>
                </Pressable>
                <Pressable onPress={onOpenFees} style={tileStyle}>
                  <AppText variant="subheading" weight="800" color="warning">
                    {formatRupeesFromPaise(metrics.pendingSettlementPaise)}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Pending
                  </AppText>
                </Pressable>
                <Pressable onPress={onOpenFees} style={tileStyle}>
                  <AppText variant="subheading" weight="800" color="success">
                    {formatRupeesFromPaise(metrics.settledPaise)}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Settled
                  </AppText>
                </Pressable>
                <Pressable onPress={onOpenFees} style={tileStyle}>
                  <AppText variant="subheading" weight="800" color="danger">
                    {metrics.openDisputesCount}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Disputes
                  </AppText>
                </Pressable>
              </View>
            ) : adminScope === 'support_admin' ? (
              <View style={styles.fourColGrid}>
                <Pressable onPress={onOpenSupportDesk} style={tileStyle}>
                  <AppText variant="heading" weight="800" color="danger">
                    {metrics.openTicketsCount}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Open Tickets
                  </AppText>
                </Pressable>
                <Pressable onPress={onOpenSupportDesk} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.openDisputesCount}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Disputes
                  </AppText>
                </Pressable>
              </View>
            ) : adminScope === 'account_admin' ? (
              <View style={styles.fourColGrid}>
                <Pressable onPress={() => onOpenAccountsByRole('customer')} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.customersCount}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Customers
                  </AppText>
                </Pressable>
                <Pressable onPress={() => onOpenAccountsByRole('owner')} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.ownersCount}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Owners
                  </AppText>
                </Pressable>
                <Pressable onPress={() => onOpenAccountsByRole('staff')} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.staffCount}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Staff
                  </AppText>
                </Pressable>
                <View style={tileStyle}>
                  <AppText variant="heading" weight="800" color="success">
                    {metrics.newSignupsToday}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    New Today
                  </AppText>
                </View>
              </View>
            ) : (
              <View style={styles.fourColGrid}>
                <Pressable onPress={onOpenCustomerAnalytics} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.customersCount}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Customers
                  </AppText>
                </Pressable>
                <Pressable onPress={onOpenCustomerAnalytics} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.shopsTotal}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Salons
                  </AppText>
                </Pressable>
                <Pressable onPress={onOpenCustomerAnalytics} style={tileStyle}>
                  <AppText variant="heading" weight="800">
                    {metrics.completed30d}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    30d Services
                  </AppText>
                </Pressable>
              </View>
            )}
          </SectionCard>
        </View>
      ) : null}

      {loading && !refreshing ? (
        <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
      ) : null}

      {/* 2. Needs Attention */}
      <View style={styles.sectionGap}>
        {needsAttentionCount === 0 ? (
          <Card
            padding={12}
            style={[
              styles.caughtUpCard,
              {
                backgroundColor: theme.colors.status.success.bg,
                borderColor: theme.colors.status.success.border
              }
            ]}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={18}
              color={theme.colors.status.success.solid}
            />
            <AppText variant="caption" color="success" weight="700">
              All caught up — no pending approvals or open tickets.
            </AppText>
          </Card>
        ) : (
          <View style={styles.attentionCol}>
            <View style={styles.attentionRow}>
              <Pressable
                onPress={onOpenPendingShops}
                accessibilityRole="button"
                accessibilityLabel={`Pending Salons: ${metrics.shopsPending}`}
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
                        : theme.colors.surface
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
                <AppText variant="caption" weight="700" style={styles.flexOne}>
                  Pending Salons: {metrics.shopsPending}
                </AppText>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
              </Pressable>

              <Pressable
                onPress={onOpenSupportDesk}
                accessibilityRole="button"
                accessibilityLabel={`Open Tickets: ${metrics.openTicketsCount}`}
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
                        : theme.colors.surface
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
                <AppText variant="caption" weight="700" style={styles.flexOne}>
                  Open Tickets: {metrics.openTicketsCount}
                </AppText>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
              </Pressable>
            </View>

            {pendingLogoApprovalsCount > 0 ? (
              <Pressable
                onPress={onOpenPendingShops}
                style={[
                  styles.disputeBanner,
                  {
                    backgroundColor: theme.colors.status.warning.bg,
                    borderColor: theme.colors.status.warning.border,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <Ionicons
                  name="images-outline"
                  size={16}
                  color={theme.colors.status.warning.solid}
                />
                <AppText variant="caption" color="warning" weight="700" style={styles.flexOne}>
                  Pending Logo Approvals: {pendingLogoApprovalsCount}
                </AppText>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

            {metrics.openDisputesCount > 0 ? (
              <Pressable
                onPress={onOpenFees}
                style={[
                  styles.disputeBanner,
                  {
                    backgroundColor: theme.colors.status.warning.bg,
                    borderColor: theme.colors.status.warning.border,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <Ionicons name="flag-outline" size={16} color={theme.colors.status.warning.solid} />
                <AppText variant="caption" color="warning" weight="700" style={styles.flexOne}>
                  {metrics.openDisputesCount} open settlement dispute
                  {metrics.openDisputesCount > 1 ? 's' : ''}
                </AppText>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color={theme.colors.status.warning.solid}
                />
              </Pressable>
            ) : null}
          </View>
        )}
      </View>

      {/* 3. Platform Overview */}
      <View style={styles.sectionGap}>
        <SectionCard title="Platform Overview">
          <View style={[styles.fourColGrid, isNarrow && styles.twoByTwoGrid]}>
            <Pressable onPress={() => onOpenShopsByType('all')} style={tileStyle}>
              <Ionicons name="storefront-outline" size={18} color={theme.colors.accent} />
              <AppText variant="heading" weight="800">
                {metrics.shopsTotal}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Salons
              </AppText>
            </Pressable>

            <Pressable onPress={() => onOpenAccountsByRole('customer')} style={tileStyle}>
              <Ionicons name="people-outline" size={18} color={theme.colors.status.info.solid} />
              <AppText variant="heading" weight="800">
                {metrics.customersCount}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Customers
              </AppText>
            </Pressable>

            <Pressable onPress={() => onOpenAccountsByRole('owner')} style={tileStyle}>
              <Ionicons name="briefcase-outline" size={18} color={theme.colors.ink} />
              <AppText variant="heading" weight="800">
                {metrics.ownersCount}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Owners
              </AppText>
            </Pressable>

            <Pressable onPress={() => onOpenAccountsByRole('staff')} style={tileStyle}>
              <Ionicons name="cut-outline" size={18} color={theme.colors.status.success.solid} />
              <AppText variant="heading" weight="800">
                {metrics.staffCount}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Staff
              </AppText>
            </Pressable>
          </View>
        </SectionCard>
      </View>

      {/* 4. Salon Categories */}
      <View style={styles.sectionGap}>
        <SectionCard title="Salon Categories">
          <View style={styles.fourColGrid}>
            <Pressable onPress={() => onOpenShopsByType('men')} style={tileStyle}>
              <View style={[styles.catDot, { backgroundColor: categoryColors.men }]} />
              <AppText variant="heading" weight="800">
                {metrics.shopsMen}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Men
              </AppText>
            </Pressable>

            <Pressable onPress={() => onOpenShopsByType('women')} style={tileStyle}>
              <View style={[styles.catDot, { backgroundColor: categoryColors.women }]} />
              <AppText variant="heading" weight="800">
                {metrics.shopsWomen}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Women
              </AppText>
            </Pressable>

            <Pressable onPress={() => onOpenShopsByType('unisex')} style={tileStyle}>
              <View style={[styles.catDot, { backgroundColor: categoryColors.unisex }]} />
              <AppText variant="heading" weight="800">
                {metrics.shopsUnisex}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Unisex
              </AppText>
            </Pressable>

            <Pressable onPress={() => onOpenShopsByType('unclassified')} style={tileStyle}>
              <View style={[styles.catDot, { backgroundColor: categoryColors.unclassified }]} />
              <AppText variant="heading" weight="800">
                {metrics.shopsUnclassified}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600" numberOfLines={1}>
                Unclassified
              </AppText>
            </Pressable>
          </View>

          {metrics.shopsTotal > 0 ? (
            <View style={styles.distBarTrack}>
              {metrics.shopsMen > 0 ? (
                <View
                  style={{
                    flex: metrics.shopsMen / totalCategoryCount,
                    backgroundColor: categoryColors.men
                  }}
                />
              ) : null}
              {metrics.shopsWomen > 0 ? (
                <View
                  style={{
                    flex: metrics.shopsWomen / totalCategoryCount,
                    backgroundColor: categoryColors.women
                  }}
                />
              ) : null}
              {metrics.shopsUnisex > 0 ? (
                <View
                  style={{
                    flex: metrics.shopsUnisex / totalCategoryCount,
                    backgroundColor: categoryColors.unisex
                  }}
                />
              ) : null}
              {metrics.shopsUnclassified > 0 ? (
                <View
                  style={{
                    flex: metrics.shopsUnclassified / totalCategoryCount,
                    backgroundColor: categoryColors.unclassified
                  }}
                />
              ) : null}
            </View>
          ) : null}
        </SectionCard>
      </View>

      {/* 4b. Customer Demographics */}
      <View style={styles.sectionGap}>
        <SectionCard
          title="Customer Demographics"
          rightAction={
            <Pressable onPress={onOpenCustomerAnalytics} hitSlop={8} style={styles.analyticsLink}>
              <AppText variant="caption" weight="700" color="accent">
                View Analytics
              </AppText>
              <Ionicons name="chevron-forward" size={14} color={theme.colors.accent} />
            </Pressable>
          }
        >
          {metrics.customerDemographics.total === 0 ? (
            <AppText
              variant="caption"
              color="secondary"
              align="center"
              style={{ paddingVertical: 8 }}
            >
              No customer registrations yet.
            </AppText>
          ) : (
            <>
              <View style={[styles.donutRow, verticalDonut && { flexDirection: 'column' }]}>
                <DemographicsDonut
                  total={metrics.customerDemographics.total}
                  male={metrics.customerDemographics.male}
                  female={metrics.customerDemographics.female}
                  unspecified={metrics.customerDemographics.unspecified}
                  centerBg={theme.colors.surface}
                />

                <View style={[styles.donutStatsCol, verticalDonut && { flex: 0, width: '100%' }]}>
                  <Pressable
                    onPress={() => onOpenAccountsByGender?.('male')}
                    accessibilityRole="button"
                    accessibilityLabel={`Filter Male customers: ${metrics.customerDemographics.male}`}
                    style={[styles.genderStatRow, { borderBottomColor: theme.colors.borderSubtle }]}
                  >
                    <View style={[styles.catDot, { backgroundColor: '#2563EB' }]} />
                    <AppText variant="caption" weight="700" color="primary" style={styles.flexOne}>
                      Male
                    </AppText>
                    <AppText variant="caption" weight="800" color="primary">
                      {metrics.customerDemographics.male} ({metrics.customerDemographics.malePct}%)
                    </AppText>
                    <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
                  </Pressable>

                  <Pressable
                    onPress={() => onOpenAccountsByGender?.('female')}
                    accessibilityRole="button"
                    accessibilityLabel={`Filter Female customers: ${metrics.customerDemographics.female}`}
                    style={[styles.genderStatRow, { borderBottomColor: theme.colors.borderSubtle }]}
                  >
                    <View style={[styles.catDot, { backgroundColor: '#DB2777' }]} />
                    <AppText variant="caption" weight="700" color="primary" style={styles.flexOne}>
                      Female
                    </AppText>
                    <AppText variant="caption" weight="800" color="primary">
                      {metrics.customerDemographics.female} (
                      {metrics.customerDemographics.femalePct}%)
                    </AppText>
                    <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
                  </Pressable>

                  <Pressable
                    onPress={() => onOpenAccountsByGender?.('unspecified')}
                    accessibilityRole="button"
                    accessibilityLabel={`Filter Unspecified customers: ${metrics.customerDemographics.unspecified}`}
                    style={styles.genderStatRow}
                  >
                    <View style={[styles.catDot, { backgroundColor: '#6B7280' }]} />
                    <AppText variant="caption" weight="700" color="primary" style={styles.flexOne}>
                      Unspecified
                    </AppText>
                    <AppText variant="caption" weight="800" color="primary">
                      {metrics.customerDemographics.unspecified} (
                      {metrics.customerDemographics.unspecifiedPct}%)
                    </AppText>
                    <Ionicons name="chevron-forward" size={14} color={theme.colors.textMuted} />
                  </Pressable>
                </View>
              </View>
            </>
          )}
        </SectionCard>
      </View>

      {/* 5. Live Activity */}
      <View style={styles.sectionGap}>
        <SectionCard
          title="Live Activity"
          rightAction={
            <View style={styles.liveDotWrap}>
              <View
                style={[
                  styles.liveDot,
                  {
                    backgroundColor: isLive
                      ? theme.colors.status.success.solid
                      : theme.colors.textMuted
                  }
                ]}
              />
              <AppText variant="micro" weight="700" color={isLive ? 'success' : 'muted'}>
                {isLive ? 'Live' : 'Synced'}
              </AppText>
            </View>
          }
        >
          <View style={styles.fourColGrid}>
            <View style={tileStyle}>
              <AppText variant="heading" weight="800">
                {metrics.waitingNow}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Waiting
              </AppText>
            </View>
            <View style={tileStyle}>
              <AppText variant="heading" weight="800">
                {metrics.inServiceNow}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                In Service
              </AppText>
            </View>
            <View style={tileStyle}>
              <AppText variant="heading" weight="800" color="success">
                {metrics.completedToday}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600">
                Completed
              </AppText>
            </View>
            <View style={tileStyle}>
              <AppText variant="heading" weight="800">
                {metrics.newSignupsToday}
              </AppText>
              <AppText variant="micro" color="secondary" weight="600" numberOfLines={1}>
                New Signups
              </AppText>
            </View>
          </View>
        </SectionCard>
      </View>

      {/* 6. Financial Overview */}
      <View style={styles.sectionGap}>
        <Card
          padding={14}
          style={[
            styles.financeCard,
            {
              backgroundColor: theme.colors.ink,
              borderColor: theme.colors.accentBorder
            }
          ]}
        >
          <View style={styles.financeHeader}>
            <AppText variant="subheading" color="onInk" weight="800">
              Financial Overview
            </AppText>
            {!metrics.feesEnabled ? (
              <StatusPill label="Convenience fees disabled" tone="warning" />
            ) : null}
          </View>

          {!metrics.feesAvailable ? (
            <AppText variant="caption" color="onInk" style={styles.financeUnavailable}>
              Financial summary temporarily unavailable. Pull to refresh or open Fees.
            </AppText>
          ) : (
            <>
              <View style={styles.financeTopRow}>
                <AppText variant="caption" color="onInk" style={styles.onInkMuted}>
                  Total Platform Fees
                </AppText>
                <AppText variant="title" color="accent" weight="800">
                  {formatRupeesFromPaise(totalPlatformFeesPaise)}
                </AppText>
              </View>

              <View
                style={[
                  styles.financeSplit,
                  stack && { flexDirection: 'column', gap: 8 },
                  { borderColor: theme.colors.accentBorder }
                ]}
              >
                <View style={[styles.financeSplitCol, stack && { flex: 0 }]}>
                  <AppText variant="micro" color="onInk" style={styles.onInkMuted}>
                    Online
                  </AppText>
                  <AppText variant="subheading" color="onInk" weight="800">
                    {formatRupeesFromPaise(metrics.onlineFeesPaise)}
                  </AppText>
                </View>
                <View
                  style={[
                    styles.splitDivider,
                    stack && { display: 'none' },
                    { backgroundColor: theme.colors.accentBorder }
                  ]}
                />
                <View style={[styles.financeSplitCol, stack && { flex: 0 }]}>
                  <AppText variant="micro" color="onInk" style={styles.onInkMuted}>
                    Walk-in
                  </AppText>
                  <AppText variant="subheading" color="onInk" weight="800">
                    {formatRupeesFromPaise(metrics.walkinFeesPaise)}
                  </AppText>
                </View>
              </View>

              <View style={styles.financeBottomMeta}>
                <AppText variant="caption" color="onInk" style={styles.onInkMuted}>
                  Pending Settlement: {formatRupeesFromPaise(metrics.pendingSettlementPaise)}
                </AppText>
                <AppText variant="caption" color="onInk" style={styles.onInkMuted}>
                  Settled: {formatRupeesFromPaise(metrics.settledPaise)}
                </AppText>
              </View>
            </>
          )}

          <Pressable
            onPress={onOpenFees}
            accessibilityRole="button"
            style={[styles.viewFinanceBtn, { borderTopColor: theme.colors.accentBorder }]}
          >
            <AppText variant="caption" color="accent" weight="800">
              View Finance
            </AppText>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.accent} />
          </Pressable>
        </Card>
      </View>

      {/* 8. Performance Overview */}
      <View style={styles.sectionGap}>
        <SectionCard
          title="Performance Overview"
          rightAction={
            <Pressable
              onPress={() => setAnalyticsOpen(true)}
              hitSlop={8}
              style={styles.analyticsLink}
            >
              <AppText variant="caption" weight="700" color="accent">
                View Analytics
              </AppText>
              <Ionicons name="arrow-forward" size={14} color={theme.colors.accent} />
            </Pressable>
          }
        >
          <View
            style={[
              styles.periodRow,
              stack && { flexDirection: 'column', gap: 8 },
              { borderBottomColor: theme.colors.borderSubtle }
            ]}
          >
            <View style={[styles.periodCell, stack && { flex: 0 }]}>
              <AppText variant="heading" weight="800" color="ink">
                {metrics.completedToday}
              </AppText>
              <AppText variant="micro" weight="600" color="secondary">
                Today
              </AppText>
            </View>
            <View
              style={[
                styles.periodDivider,
                stack && { display: 'none' },
                { backgroundColor: theme.colors.border }
              ]}
            />
            <View style={[styles.periodCell, stack && { flex: 0 }]}>
              <AppText variant="heading" weight="800" color="ink">
                {metrics.completed7d}
              </AppText>
              <AppText variant="micro" weight="600" color="secondary">
                Last 7 days
              </AppText>
            </View>
            <View
              style={[
                styles.periodDivider,
                stack && { display: 'none' },
                { backgroundColor: theme.colors.border }
              ]}
            />
            <View style={[styles.periodCell, stack && { flex: 0 }]}>
              <AppText variant="heading" weight="800" color="ink">
                {metrics.completed30d}
              </AppText>
              <AppText variant="micro" weight="600" color="secondary">
                Last 30 days
              </AppText>
            </View>
          </View>

          {metrics.completed7d === 0 ? (
            <AppText variant="caption" color="muted" style={styles.emptyChartText}>
              No completed bookings in the last 7 days.
            </AppText>
          ) : (
            <ScrollView
              horizontal
              contentContainerStyle={[
                styles.miniBarsRow,
                { flexGrow: 1, height: 62 + Math.ceil(36 * fontScale) }
              ]}
            >
              {metrics.dailyCompleted7d.map((day, idx) => {
                const pct = Math.max(10, Math.round((day.count / max7dDay) * 100));
                return (
                  <View
                    key={`${day.label}-${idx}`}
                    style={[styles.miniBarCol, { minWidth: Math.ceil(42 * fontScale) }]}
                  >
                    <AppText variant="micro" color="secondary">
                      {day.count > 0 ? day.count : ''}
                    </AppText>
                    <View style={styles.miniBarTrack}>
                      <View
                        style={[
                          styles.miniBarFill,
                          {
                            height: `${pct}%`,
                            backgroundColor:
                              day.count > 0 ? theme.colors.accent : theme.colors.border
                          }
                        ]}
                      />
                    </View>
                    <AppText variant="micro" color="muted">
                      {day.label}
                    </AppText>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </SectionCard>
      </View>

      {/* Analytics Detail Sheet */}
      <ModalSheet
        visible={analyticsOpen}
        onClose={() => setAnalyticsOpen(false)}
        title="Platform Analytics"
        subtitle="Real-time Trimmly overview"
      >
        <View style={styles.analyticsList}>
          <View style={styles.analyticsRow}>
            <AppText variant="caption" color="secondary">
              Total Salons
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.shopsTotal}
            </AppText>
          </View>
          <View style={styles.analyticsRow}>
            <AppText variant="caption" color="secondary">
              Approved / Pending / Suspended
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.shopsApproved} / {metrics.shopsPending} / {metrics.shopsSuspended}
            </AppText>
          </View>
          <View style={styles.analyticsRow}>
            <AppText variant="caption" color="secondary">
              Men / Women / Unisex / Unclassified
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.shopsMen} / {metrics.shopsWomen} / {metrics.shopsUnisex} /{' '}
              {metrics.shopsUnclassified}
            </AppText>
          </View>
          <View style={styles.analyticsRow}>
            <AppText variant="caption" color="secondary">
              Completed (Today / 7d / 30d)
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.completedToday} / {metrics.completed7d} / {metrics.completed30d}
            </AppText>
          </View>
          <View style={styles.analyticsRow}>
            <AppText variant="caption" color="secondary">
              New Signups Today
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.newSignupsToday}
            </AppText>
          </View>
          <View style={styles.analyticsRow}>
            <AppText variant="caption" color="secondary">
              Platform Convenience Fees
            </AppText>
            <AppText variant="body" weight="700">
              {metrics.feesAvailable
                ? formatRupeesFromPaise(totalPlatformFeesPaise)
                : 'Unavailable'}
            </AppText>
          </View>
        </View>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 12
  },
  flexOne: {
    flex: 1
  },
  greetingRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12
  },
  syncCol: {
    alignItems: 'flex-end',
    gap: 2
  },
  loader: {
    marginBottom: 10
  },
  caughtUpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  attentionCol: {
    gap: 8
  },
  attentionRow: { flexWrap: 'wrap', flexDirection: 'row', gap: 8 },
  attentionTile: {
    flexGrow: 1,
    flexBasis: 155,
    flexShrink: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10
  },
  disputeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  fourColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  twoByTwoGrid: {
    gap: 10
  },
  metricTile: {
    flex: 1,
    minWidth: '21%',
    alignItems: 'center',
    paddingVertical: 6,
    gap: 2
  },
  fullTile: { minWidth: '100%' },
  halfTile: {
    minWidth: '46%'
  },
  catDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginBottom: 2
  },
  distBarTrack: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 10
  },
  liveDotWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  financeCard: {
    gap: 10
  },
  financeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6
  },
  financeUnavailable: {
    opacity: 0.85
  },
  financeTopRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8
  },
  onInkMuted: {
    opacity: 0.82
  },
  financeSplit: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8
  },
  financeSplitCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2
  },
  splitDivider: {
    width: 1,
    height: 28,
    opacity: 0.5
  },
  financeBottomMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8
  },
  viewFinanceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8
  },
  analyticsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  periodCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2
  },
  periodDivider: {
    width: 1,
    height: 26
  },
  emptyChartText: {
    textAlign: 'center',
    marginTop: 10
  },
  miniBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 86,
    marginTop: 10,
    gap: 6
  },
  miniBarCol: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3
  },
  miniBarTrack: {
    width: '60%',
    flex: 1,
    justifyContent: 'flex-end'
  },
  miniBarFill: {
    width: '100%',
    borderRadius: 4
  },
  analyticsList: {
    gap: 10
  },
  analyticsRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 4
  },
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14
  },
  donutStatsCol: {
    flex: 1,
    gap: 4
  },
  genderStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  healthPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12
  }
});

function DonutArc({
  size,
  color,
  startDeg,
  sweepDeg
}: {
  size: number;
  color: string;
  startDeg: number;
  sweepDeg: number;
}) {
  if (sweepDeg <= 0) return null;
  const half = size / 2;
  const firstHalf = Math.min(180, sweepDeg);
  const secondHalf = Math.max(0, sweepDeg - 180);

  return (
    <>
      <View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          transform: [{ rotate: `${startDeg}deg` }]
        }}
      >
        <View
          style={{
            width: half,
            height: size,
            overflow: 'hidden',
            position: 'absolute',
            left: half
          }}
        >
          <View
            style={{
              width: size,
              height: size,
              borderRadius: half,
              backgroundColor: color,
              position: 'absolute',
              left: -half,
              transform: [{ rotate: `${firstHalf - 180}deg` }]
            }}
          />
        </View>
      </View>
      {secondHalf > 0 ? (
        <View
          style={{
            position: 'absolute',
            width: size,
            height: size,
            transform: [{ rotate: `${startDeg + 180}deg` }]
          }}
        >
          <View
            style={{
              width: half,
              height: size,
              overflow: 'hidden',
              position: 'absolute',
              left: half
            }}
          >
            <View
              style={{
                width: size,
                height: size,
                borderRadius: half,
                backgroundColor: color,
                position: 'absolute',
                left: -half,
                transform: [{ rotate: `${secondHalf - 180}deg` }]
              }}
            />
          </View>
        </View>
      ) : null}
    </>
  );
}

function DemographicsDonut({
  total,
  male,
  female,
  unspecified,
  centerBg
}: {
  total: number;
  male: number;
  female: number;
  unspecified: number;
  centerBg: string;
}) {
  const { fontScale, contentWidth } = useResponsiveLayout();
  const innerSize = Math.max(
    50,
    Math.min(contentWidth - 72, Math.round(62 * Math.max(1, fontScale)))
  );
  const size = innerSize + 34;
  const safeTotal = Math.max(1, total);
  const maleDeg = (male / safeTotal) * 360;
  const femaleDeg = (female / safeTotal) * 360;
  const unspecDeg = Math.max(0, 360 - maleDeg - femaleDeg);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#E5E7EB',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden'
      }}
      accessibilityLabel={`Customer demographics donut: ${total} total, ${male} male, ${female} female, ${unspecified} unspecified`}
    >
      <DonutArc size={size} color="#2563EB" startDeg={0} sweepDeg={maleDeg} />
      <DonutArc size={size} color="#DB2777" startDeg={maleDeg} sweepDeg={femaleDeg} />
      <DonutArc size={size} color="#6B7280" startDeg={maleDeg + femaleDeg} sweepDeg={unspecDeg} />
      <View
        style={{
          width: innerSize,
          height: innerSize,
          borderRadius: innerSize / 2,
          backgroundColor: centerBg,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <AppText
          variant="subheading"
          weight="800"
          color="primary"
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {total}
        </AppText>
        <AppText variant="micro" color="muted">
          Total
        </AppText>
      </View>
    </View>
  );
}
