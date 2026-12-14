import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  formatCurrencyINR,
  formatDurationLabel,
  formatEstimatedWaitDisplay,
  formatShopTime12h,
  QueueEntryWithDetails
} from '@quickcut/shared';
import { AppText, Card, useTheme } from '@quickcut/ui';

interface LiveTicketHeroProps {
  entry: QueueEntryWithDetails;
  peopleAhead: number;
  estimatedMinutes: number;
}

export function LiveTicketHero({ entry, peopleAhead, estimatedMinutes }: LiveTicketHeroProps) {
  const theme = useTheme();
  const waitPercentage = Math.max(
    10,
    Math.min(100, (1 - peopleAhead / Math.max(peopleAhead + 1, 5)) * 100)
  );

  return (
    <Card
      style={[
        styles.heroCard,
        {
          backgroundColor: theme.colors.ink,
          borderColor: theme.colors.accentBorder
        },
        theme.shadows.lg
      ]}
    >
      {/* Ticket Header */}
      <View style={styles.ticketHeader}>
        <AppText variant="micro" color="onInk" weight="700" style={styles.ticketLabel}>
          TICKET NUMBER
        </AppText>
        <View
          style={[
            styles.ticketBadge,
            {
              backgroundColor: theme.colors.accent,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <AppText variant="heading" color="onAccent" weight="800">
            #{entry.queue_number}
          </AppText>
        </View>
      </View>

      {/* Shop & Service Info */}
      <View style={styles.shopSection}>
        <AppText variant="heading" color="onInk" weight="800">
          {entry.shop?.name || 'QuickCut Salon'}
        </AppText>
        {entry.shop?.opening_time && entry.shop?.closing_time ? (
          <AppText variant="caption" color="onInk" style={styles.shopHoursText}>
            Hours: {formatShopTime12h(entry.shop.opening_time)} – Closes{' '}
            {formatShopTime12h(entry.shop.closing_time)}
          </AppText>
        ) : null}
        <View style={styles.serviceRow}>
          <AppText variant="body" color="onInk" style={styles.serviceName}>
            {entry.services_list && entry.services_list.length > 1
              ? `${entry.services_list.length} Services (${entry.services_list.map(s => s.service_name_snapshot).join(', ')})`
              : entry.service?.name || 'Salon Service'}
          </AppText>
          {entry.final_price_paise != null ? (
            <AppText variant="subheading" color="accent" weight="800">
              {formatCurrencyINR(entry.final_price_paise)}
            </AppText>
          ) : null}
        </View>
        {entry.total_duration_minutes ? (
          <AppText variant="micro" color="onInk" style={styles.shopHoursText}>
            Est. Duration: {formatDurationLabel(entry.total_duration_minutes)}
          </AppText>
        ) : null}
        {entry.services_list && entry.services_list.length > 1 ? (
          <View style={styles.multiServiceList}>
            {entry.services_list.map(line => (
              <AppText key={line.id} variant="micro" color="onInk">
                {line.sequence_number}. {line.service_name_snapshot} •{' '}
                {line.service_status.replace('_', ' ').toUpperCase()}
              </AppText>
            ))}
          </View>
        ) : null}
      </View>

      <View style={[styles.divider, { borderColor: theme.colors.accentBorder }]} />

      <AppText variant="caption" color="onInk">
        {entry.barber?.name ?? 'Any qualified stylist'}
        {entry.fee_paise != null
          ? entry.fee_paise === 0
            ? ' · Convenience fee FREE'
            : ' · Convenience fee ₹' +
              entry.fee_paise / 100 +
              (entry.is_walkin ? ' at salon' : entry.fee_collected ? ' paid' : ' pending')
          : ''}
      </AppText>
      {entry.status === 'called' ? (
        <AppText color="accent" weight="800">
          Your turn! Please proceed to your stylist station.
        </AppText>
      ) : entry.status === 'skipped' ? (
        <AppText color="onInk" weight="700">
          Ticket temporarily skipped — please speak with shop staff.
        </AppText>
      ) : entry.status === 'in_service' ? (
        <AppText color="onInk">In service</AppText>
      ) : peopleAhead < 0 ? (
        <AppText color="onInk">Waiting for queue update</AppText>
      ) : (
        <View style={styles.progressContainer}>
          <View
            style={[
              styles.positionCircle,
              {
                backgroundColor: theme.colors.accentSoft,
                borderColor: theme.colors.accent
              }
            ]}
          >
            <AppText variant="title" color="accent" weight="800">
              {peopleAhead}
            </AppText>
            <AppText variant="micro" color="onInk" weight="600">
              ahead
            </AppText>
          </View>

          <View style={styles.progressInfo}>
            <AppText variant="caption" color="onInk">
              Estimated Wait Time
            </AppText>
            <AppText variant="subheading" color="accent" weight="800">
              {formatEstimatedWaitDisplay(estimatedMinutes)}
            </AppText>
            {estimatedMinutes >= 0 ? (
              <AppText variant="micro" color="onInk">
                Est. start{' '}
                {new Date(Date.now() + estimatedMinutes * 60000).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </AppText>
            ) : null}
            <View style={[styles.progressTrack, { backgroundColor: theme.colors.onInkMuted }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${waitPercentage}%`,
                    backgroundColor: theme.colors.accent
                  }
                ]}
              />
            </View>
            <AppText variant="caption" color="onInk">
              {estimatedMinutes < 0
                ? 'Waiting for an available barber'
                : peopleAhead === 0
                  ? "You're next in line! Head inside."
                  : `${peopleAhead} customers ahead of you`}
            </AppText>
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    padding: 18,
    gap: 14
  },
  ticketHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  ticketLabel: {
    letterSpacing: 1
  },
  ticketBadge: {
    paddingHorizontal: 14,
    paddingVertical: 6
  },
  shopSection: {
    gap: 4
  },
  shopHoursText: {
    opacity: 0.78
  },
  multiServiceList: {
    marginTop: 6,
    gap: 2,
    opacity: 0.9
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  serviceName: {
    flex: 1,
    opacity: 0.9
  },
  divider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed'
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16
  },
  positionCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  progressInfo: {
    flex: 1,
    gap: 5
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden'
  },
  progressFill: {
    height: '100%',
    borderRadius: 999
  }
});
