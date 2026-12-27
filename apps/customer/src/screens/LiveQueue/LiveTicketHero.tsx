import React from 'react';
import { StyleSheet, View } from 'react-native';
import { getApprovedSalonLogoUrl, QueueEntryWithDetails } from '@quickcut/shared';
import { AppText, Card, SalonLogo, TrimlyLogo } from '@quickcut/ui';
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

const TICKET_PALETTE = {
  bg: '#3B2118',
  innerBg: '#241914',
  border: '#C9A66B',
  divider: 'rgba(201, 166, 107, 0.34)',
  primaryText: '#FFFFFF',
  secondaryText: '#D8C8BD',
  highlightGold: '#E4BA68',
  statusGreenBg: '#123320',
  statusGreenBorder: 'rgba(124, 224, 160, 0.38)',
  statusGreenText: '#7CE0A0',
  statusAmberBg: '#3D2808',
  statusAmberBorder: 'rgba(255, 209, 128, 0.4)',
  statusAmberText: '#FFD180',
  statusDangerBg: '#3D1515',
  statusDangerBorder: 'rgba(255, 133, 133, 0.4)',
  statusDangerText: '#FF9A9A'
} as const;

export function LiveTicketHero({ entry, peopleAhead, estimatedMinutes }: LiveTicketHeroProps) {
  const statusBanner = resolveQueueStatusBanner({
    status: entry.status,
    peopleAhead,
    checkedInAt: entry.checked_in_at
  });

  const aheadValue =
    entry.status === 'called' || entry.status === 'in_service' || entry.status === 'completed'
      ? '0'
      : peopleAhead < 0
        ? '—'
        : String(peopleAhead);

  const waitValue =
    entry.status === 'in_service'
      ? 'In Chair'
      : entry.status === 'called'
        ? 'Now'
        : entry.status === 'completed'
          ? 'Done'
          : entry.status === 'cancelled' || entry.status === 'no_show'
            ? 'Ended'
            : formatCompactWaitMetric(estimatedMinutes).replace('< 5 min', '<5 min');

  const estimatedStart =
    entry.status === 'waiting' && estimatedMinutes >= 0
      ? formatEstimatedStartTime(
          estimatedMinutes,
          Date.now(),
          entry.shop?.timezone || 'Asia/Kolkata'
        )
      : null;

  const badgeColors =
    statusBanner.tone === 'danger'
      ? {
          bg: TICKET_PALETTE.statusDangerBg,
          border: TICKET_PALETTE.statusDangerBorder,
          text: TICKET_PALETTE.statusDangerText
        }
      : statusBanner.tone === 'warning'
        ? {
            bg: TICKET_PALETTE.statusAmberBg,
            border: TICKET_PALETTE.statusAmberBorder,
            text: TICKET_PALETTE.statusAmberText
          }
        : {
            bg: TICKET_PALETTE.statusGreenBg,
            border: TICKET_PALETTE.statusGreenBorder,
            text: TICKET_PALETTE.statusGreenText
          };

  return (
    <Card style={styles.heroCard}>
      {/* Subtle Trimly Scissors Logo Watermark */}
      <View pointerEvents="none" style={styles.watermark}>
        <TrimlyLogo variant="transparent" size={118} />
      </View>

      {/* Top Row: Salon Logo + Wrapping Salon Name + Status Badge */}
      <View style={styles.headerRow}>
        <SalonLogo
          name={entry.shop?.name || 'Trimly Salon'}
          uri={getApprovedSalonLogoUrl(entry.shop)}
          size={46}
        />
        <AppText
          variant="subheading"
          weight="800"
          numberOfLines={2}
          style={styles.shopName}
        >
          {entry.shop?.name || 'Trimly Salon'}
        </AppText>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: badgeColors.bg, borderColor: badgeColors.border }
          ]}
        >
          <View style={[styles.statusDot, { backgroundColor: badgeColors.text }]} />
          <AppText variant="micro" weight="800" style={{ color: badgeColors.text }}>
            {statusBanner.label}
          </AppText>
        </View>
      </View>

      {/* Concise Live Queue Message */}
      <AppText variant="caption" weight="600" style={styles.statusMessage}>
        {statusBanner.message}
      </AppText>

      {/* Three Equally Sized Information Columns */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricCol}>
          <AppText
            variant="heading"
            weight="800"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.metricNumber}
          >
            #{entry.queue_number}
          </AppText>
          <AppText variant="micro" weight="600" style={styles.metricLabel}>
            Token
          </AppText>
        </View>

        <View style={styles.colDivider} />

        <View style={styles.metricCol}>
          <AppText
            variant="heading"
            weight="800"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.metricNumber}
          >
            {aheadValue}
          </AppText>
          <AppText variant="micro" weight="600" style={styles.metricLabel}>
            Ahead
          </AppText>
        </View>

        <View style={styles.colDivider} />

        <View style={styles.metricCol}>
          <AppText
            variant="heading"
            weight="800"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.metricNumber}
          >
            {waitValue}
          </AppText>
          <AppText variant="micro" weight="600" style={styles.metricLabel}>
            Est. Wait
          </AppText>
        </View>
      </View>

      {estimatedStart ? (
        <AppText variant="caption" weight="600" style={styles.startText}>
          Estimated service start: {estimatedStart}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: TICKET_PALETTE.bg,
    borderColor: TICKET_PALETTE.border,
    borderWidth: 1.2,
    borderRadius: 18,
    padding: 15,
    gap: 10
  },
  watermark: {
    position: 'absolute',
    right: -18,
    bottom: -22,
    opacity: 0.08
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  shopName: {
    flex: 1,
    minWidth: 0,
    color: TICKET_PALETTE.primaryText
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  statusMessage: {
    color: TICKET_PALETTE.secondaryText
  },
  metricsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TICKET_PALETTE.innerBg,
    borderColor: 'rgba(201, 166, 107, 0.28)',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 6
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 0,
    paddingHorizontal: 4
  },
  metricNumber: {
    color: TICKET_PALETTE.highlightGold,
    fontSize: 22,
    lineHeight: 26
  },
  metricLabel: {
    color: TICKET_PALETTE.secondaryText
  },
  colDivider: {
    width: 1,
    height: 36,
    backgroundColor: TICKET_PALETTE.divider
  },
  startText: {
    color: TICKET_PALETTE.secondaryText,
    textAlign: 'center'
  }
});
