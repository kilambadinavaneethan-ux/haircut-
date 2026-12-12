import { Review } from './Review';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueueEntryWithDetails } from '@quickcut/shared';
import { AppText, Card, StatusPill, useTheme } from '@quickcut/ui';

interface HistoryVisitCardProps {
  entry: QueueEntryWithDetails;
}

function getStatusBadgeProps(status: string) {
  switch (status) {
    case 'completed':
      return {
        label: 'Completed',
        tone: 'success' as const,
        icon: 'checkmark-done' as const
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        tone: 'neutral' as const,
        icon: 'close-circle-outline' as const
      };
    case 'no_show':
      return {
        label: 'No Show',
        tone: 'warning' as const,
        icon: 'alert-circle-outline' as const
      };
    default:
      return {
        label: status,
        tone: 'neutral' as const,
        icon: 'ellipse-outline' as const
      };
  }
}

export function HistoryVisitCard({ entry }: HistoryVisitCardProps) {
  const theme = useTheme();
  const entryDate = new Date(entry.created_at);
  const formattedDate = entryDate.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const formattedTime = entryDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  });

  const badge = getStatusBadgeProps(entry.status);

  return (
    <Card style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.shopInfo}>
          <AppText variant="subheading" weight="700" numberOfLines={1}>
            {entry.shop?.name || 'QuickCut Barbershop'}
          </AppText>
          <AppText variant="caption" color="muted">
            Ticket #{entry.queue_number}
          </AppText>
        </View>
        <StatusPill label={badge.label} tone={badge.tone} icon={badge.icon} />
      </View>

      <View
        style={[
          styles.serviceRow,
          {
            borderTopColor: theme.colors.borderSubtle,
            borderBottomColor: theme.colors.borderSubtle
          }
        ]}
      >
        <View style={styles.serviceLeft}>
          <Ionicons name="cut-outline" size={14} color={theme.colors.accent} />
          <AppText variant="body" weight="600" numberOfLines={2} style={styles.serviceName}>
            {entry.service?.name || 'Standard Cut'}
          </AppText>
        </View>
        {entry.final_price_paise != null ? (
          <AppText variant="body" color="accent" weight="800" style={styles.servicePrice}>
            ₹{entry.final_price_paise / 100}
          </AppText>
        ) : null}
      </View>

      <View style={styles.footerRow}>
        <View style={styles.metaItem}>
          <Ionicons name="time-outline" size={13} color={theme.colors.textMuted} />
          <AppText variant="caption" color="secondary">
            {formattedDate} • {formattedTime}
          </AppText>
        </View>
        {entry.checked_in_at ? (
          <StatusPill label="QR Verified" tone="accent" icon="qr-code-outline" />
        ) : null}
      </View>
      {entry.status === 'completed' ? <Review entry={entry} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10
  },
  shopInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    gap: 12
  },
  serviceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0
  },
  serviceName: {
    flex: 1,
    flexShrink: 1
  },
  servicePrice: {
    flexShrink: 0
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0
  }
});
