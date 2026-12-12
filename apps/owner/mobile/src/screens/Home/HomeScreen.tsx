import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Barber,
  PlatformSettings,
  QueueEntryWithDetails,
  Shop,
  formatCommissionNoticeForApp
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  LoadingState,
  Screen,
  SectionCard,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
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
  platformSettings: PlatformSettings;
  commissionThisMonth: number;
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  onToggleQueuePause: () => void;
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
  platformSettings,
  commissionThisMonth,
  loadingData,
  refreshing,
  dataError,
  onRetry,
  onRefresh,
  onToggleQueuePause,
  onOpenAddService,
  onOpenGiveStaffAccount,
  onShareReferralCode
}: HomeScreenProps) {
  const theme = useTheme();
  const [period, setPeriod] = useState<StatsPeriod>('today');

  const stats = useMemo(
    () => computeDashboardStats(activeQueueEntries, completedEntries30d, period),
    [activeQueueEntries, completedEntries30d, period]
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

      <Card
        style={{
          backgroundColor: theme.colors.status.success.bg,
          borderColor: theme.colors.status.success.border
        }}
      >
        <View style={styles.feeRow}>
          <Ionicons
            name="shield-checkmark-outline"
            size={20}
            color={theme.colors.status.success.text}
          />
          <View style={styles.feeText}>
            <AppText variant="caption" color="success" weight="600">
              {formatCommissionNoticeForApp(platformSettings)}
            </AppText>
            <AppText variant="caption" color="secondary" weight="700">
              Commission this month: Rs{' '}
              {Number.isInteger(commissionThisMonth)
                ? commissionThisMonth
                : commissionThisMonth.toFixed(2)}
            </AppText>
          </View>
        </View>
      </Card>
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
  feeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  feeText: {
    flex: 1,
    gap: 2
  }
});
