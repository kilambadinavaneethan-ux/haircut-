import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FinanceCard } from './FinanceCard';
import { Barber, QueueEntryWithDetails, Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  ErrorBanner,
  LoadingState,
  SalonTypeBadge,
  Screen,
  SectionCard,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT
} from '@quickcut/ui';
import { computeDashboardStats, StatsPeriod } from '../../utils/stats';
import { HomeHeroCard } from './HomeHeroCard';
import { HomeRevenueCard } from './HomeRevenueCard';

export interface HomeScreenProps {
  ownerName: string;
  activeShop: Shop;
  activeQueueEntries: QueueEntryWithDetails[];
  completedEntries30d: QueueEntryWithDetails[];
  barbers: Barber[];
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  onToggleQueuePause: () => void;
  onOpenEditShop?: () => void;
  onOpenAddService: () => void;
  onOpenGiveStaffAccount: () => void;
  onShareReferralCode: () => void;
}

export function HomeScreen({
  ownerName,
  activeShop,
  activeQueueEntries,
  completedEntries30d,
  barbers,
  loadingData,
  refreshing,
  dataError,
  onRetry,
  onRefresh,
  onToggleQueuePause,
  onOpenEditShop,
  onOpenAddService,
  onOpenGiveStaffAccount,
  onShareReferralCode
}: HomeScreenProps) {
  const [period, setPeriod] = useState<StatsPeriod>('today');

  const stats = useMemo(
    () =>
      computeDashboardStats(activeQueueEntries, completedEntries30d, period, activeShop.timezone),
    [activeQueueEntries, completedEntries30d, period, activeShop.timezone]
  );

  const activeBarbers = useMemo(() => barbers.filter(b => b.is_active), [barbers]);

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
      edges={['left', 'right']}
    >
      {dataError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={dataError} onRetry={onRetry} />
        </View>
      ) : null}

      <View style={styles.sectionGap}>
        <HomeHeroCard
          ownerName={ownerName}
          activeShop={activeShop}
          stats={stats}
          onToggleQueuePause={onToggleQueuePause}
        />
      </View>

      {(!activeShop.salon_type || !activeShop.salon_type_confirmed) && onOpenEditShop ? (
        <View style={styles.sectionGap}>
          <SectionCard
            title="Complete your salon profile"
            subtitle="Confirm whether this salon serves Men, Women, or Unisex clients so customers can discover you."
          >
            <Button
              label="Select Salon Type & Facilities"
              variant="accent"
              icon="sparkles-outline"
              onPress={onOpenEditShop}
              fullWidth
            />
          </SectionCard>
        </View>
      ) : (
        <View style={styles.badgeStrip}>
          <SalonTypeBadge salonType={activeShop.salon_type} />
          {activeShop.pending_salon_type ? (
            <StatusPill
              label={`Type change to ${activeShop.pending_salon_type} pending approval`}
              tone="warning"
            />
          ) : null}
        </View>
      )}

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Refreshing shop telemetry..." size="small" />
        </View>
      ) : null}

      <View style={styles.sectionGap}>
        <HomeRevenueCard period={period} onChangePeriod={setPeriod} stats={stats} />
      </View>

      <View style={styles.sectionGap}>
        <SectionCard
          title="Staff on duty"
          subtitle={`${activeBarbers.length} of ${barbers.length} barbers active`}
        >
          {activeBarbers.length === 0 ? (
            <AppText variant="caption" color="muted">
              No barbers are currently marked Serving.
            </AppText>
          ) : (
            <View style={styles.dutyWrap}>
              {activeBarbers.map(barber => (
                <StatusPill key={barber.id} label={barber.name} tone="success" icon="cut-outline" />
              ))}
            </View>
          )}
        </SectionCard>
      </View>

      <View style={styles.sectionGap}>
        <SectionCard title="Quick actions">
          <View style={styles.quickStack}>
            <Button
              label="Add service"
              variant="primary"
              icon="cut-outline"
              onPress={onOpenAddService}
              fullWidth
            />
            <Button
              label="Give staff account"
              variant="accent"
              icon="person-add-outline"
              onPress={onOpenGiveStaffAccount}
              fullWidth
            />
            <Button
              label="Share referral code"
              variant="outline"
              icon="share-social-outline"
              onPress={onShareReferralCode}
              fullWidth
            />
          </View>
        </SectionCard>
      </View>

      <FinanceCard key={activeShop.id} shopId={activeShop.id} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 16
  },
  dutyWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  quickStack: {
    gap: 8
  },
  badgeStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12
  }
});
