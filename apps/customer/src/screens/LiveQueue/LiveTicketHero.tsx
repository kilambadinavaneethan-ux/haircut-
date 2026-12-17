import React from 'react';
import { StyleSheet, View } from 'react-native';
import { getApprovedSalonLogoUrl, QueueEntryWithDetails } from '@quickcut/shared';
import { AppText, Card, SalonLogo, StatusPill, useTheme } from '@quickcut/ui';
import {
  formatCompactWaitMetric,
  formatEstimatedStartTime,
  resolveQueueStatusBanner
} from '../../utils/queueUi';

interface LiveTicketHeroProps {
  entry: QueueEntryWithDetails;
  peopleAhead: number;
  estimatedMinutes: number;
}

export function LiveTicketHero({ entry, peopleAhead, estimatedMinutes }: LiveTicketHeroProps) {
  const theme = useTheme();
  const statusBanner = resolveQueueStatusBanner({
    status: entry.status,
    peopleAhead,
    checkedInAt: entry.checked_in_at
  });

  const aheadMetric =
    entry.status === 'called' || entry.status === 'in_service' || entry.status === 'completed'
      ? '0 Ahead'
      : peopleAhead < 0
        ? '—'
        : `${peopleAhead} Ahead`;

  const waitMetric =
    entry.status === 'in_service'
      ? 'In Chair'
      : entry.status === 'called'
        ? 'Now'
        : entry.status === 'completed'
          ? 'Done'
          : entry.status === 'cancelled' || entry.status === 'no_show'
            ? 'Ended'
            : formatCompactWaitMetric(estimatedMinutes);

  const estimatedStart =
    entry.status === 'waiting' && estimatedMinutes >= 0
      ? formatEstimatedStartTime(
          estimatedMinutes,
          Date.now(),
          entry.shop?.timezone || 'Asia/Kolkata'
        )
      : null;

  return (
    <Card
      style={[
        styles.heroCard,
        {
          backgroundColor: theme.colors.ink,
          borderColor: theme.colors.accentBorder
        }
      ]}
    >
      {/* Top Row: Salon Logo + Name + Live Status Pill */}
      <View style={styles.headerRow}>
        <SalonLogo
          name={entry.shop?.name || 'Trimly Salon'}
          uri={getApprovedSalonLogoUrl(entry.shop)}
          size={52}
        />
        <AppText
          variant="subheading"
          color="onInk"
          weight="800"
          numberOfLines={1}
          style={styles.shopName}
        >
          {entry.shop?.name || 'Trimly Salon'}
        </AppText>
        <StatusPill label={statusBanner.label} tone={statusBanner.tone} icon={statusBanner.icon} />
      </View>

      {/* Dynamic Queue Status Message */}
      <AppText variant="heading" color="accent" weight="800">
        {statusBanner.message}
      </AppText>

      {/* Three Responsive Metric Columns */}
      <View
        style={[
          styles.metricsGrid,
          {
            backgroundColor: theme.colors.onInkMuted,
            borderColor: theme.colors.accentBorder
          }
        ]}
      >
        <View style={styles.metricCol}>
          <AppText variant="body" color="onInk" weight="800" numberOfLines={1} adjustsFontSizeToFit>
            Ticket #{entry.queue_number}
          </AppText>
        </View>

        <View style={[styles.colDivider, { backgroundColor: theme.colors.accentBorder }]} />

        <View style={styles.metricCol}>
          <AppText
            variant="body"
            color="accent"
            weight="800"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {aheadMetric}
          </AppText>
        </View>

        <View style={[styles.colDivider, { backgroundColor: theme.colors.accentBorder }]} />

        <View style={styles.metricCol}>
          <AppText
            variant="body"
            color="accent"
            weight="800"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {waitMetric}
          </AppText>
        </View>
      </View>

      {estimatedStart ? (
        <AppText variant="caption" color="onInk" style={styles.startText}>
          Est. service start {estimatedStart}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  shopName: {
    flex: 1,
    minWidth: 0
  },
  metricsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    minWidth: 0,
    paddingHorizontal: 4
  },
  colDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    opacity: 0.45
  },
  startText: {
    opacity: 0.85
  }
});
