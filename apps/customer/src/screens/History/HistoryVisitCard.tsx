import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, SalonLogo, StatusPill, useTheme, usePreferences } from '@quickcut/ui';
import {
  formatHistoryDateTime,
  formatRecordCurrency,
  getHistoryStatusPresentation,
  type UnifiedBookingRecord
} from '../../utils/historyUi';
import { SalonImage } from '../../components/Editorial';
import { Review } from './Review';

interface HistoryVisitCardProps {
  record: UnifiedBookingRecord;
  onPress: (record: UnifiedBookingRecord) => void;
  onRatePress?: (record: UnifiedBookingRecord) => void;
}

export const HistoryVisitCard = React.memo(function HistoryVisitCard({
  record,
  onPress,
  onRatePress
}: HistoryVisitCardProps) {
  const theme = useTheme();
  const ta = usePreferences().display.language === 'ta';
  const statusBadge = getHistoryStatusPresentation(record.displayStatus);
  const priceText = formatRecordCurrency(record.totalAmountPaise);
  const dateText = formatHistoryDateTime(record.timestampIso, record.shopTimezone);
  const isUpcoming = record.tab === 'upcoming';

  const dateLine =
    isUpcoming && record.durationMinutes ? `${dateText} · ${record.durationMinutes} min` : dateText;

  return (
    <TouchableOpacity
      activeOpacity={0.78}
      onPress={() => onPress(record)}
      accessibilityRole="button"
      accessibilityLabel={`${record.shopName}, ${record.serviceName}, ${statusBadge.label}, ${dateText}`}
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border
        }
      ]}
    >
      {/* Row 1: Salon Logo + name + Status pill + Chevron */}
      <View style={styles.topRow}>
        {record.shopCoverUrl ? (
          <SalonImage
            uri={record.shopCoverUrl}
            label={record.shopName}
            style={{ width: 64, height: 64, borderRadius: 16 }}
          />
        ) : (
          <SalonLogo name={record.shopName} uri={record.shopLogoUrl ?? null} size={52} />
        )}
        <View style={styles.shopName}>
          <AppText variant="body" weight="700">
            {record.shopName}
          </AppText>

          {record.barberName ? (
            <View style={styles.byline}>
              {record.stylistPhoto ? (
                <SalonImage
                  uri={record.stylistPhoto}
                  label={record.barberName}
                  style={{ width: 24, height: 24, borderRadius: 12 }}
                />
              ) : (
                <Ionicons name="cut-outline" size={15} color={theme.colors.textSecondary} />
              )}
              <AppText variant="caption" color="secondary" style={{ flexShrink: 1 }}>
                {record.barberName}
              </AppText>
            </View>
          ) : null}
        </View>
        <View style={styles.topRight}>
          <StatusPill label={statusBadge.label} tone={statusBadge.tone} icon={statusBadge.icon} />
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
        </View>
      </View>

      {/* Row 2: Service name + Price */}
      <View style={styles.middleRow}>
        <AppText
          variant="body"
          weight="600"

          style={styles.serviceName}
        >
          {record.serviceName}
        </AppText>

        {priceText ? (
          <AppText variant="body" weight="700" color="ink" style={styles.priceText}>
            {priceText}
          </AppText>
        ) : null}
      </View>

      {/* Row 3: Date/time (+ duration on upcoming) + Rating / View Details */}
      {record.paymentStatusText ? (
        <AppText variant="caption" color="secondary">
          {ta ? 'கட்டணம்' : 'Payment'} · {record.paymentStatusText}
        </AppText>
      ) : null}
      <View style={[styles.bottomRow, { borderTopColor: theme.colors.border }]}>
        <AppText variant="micro" color="muted" style={styles.dateText}>
          {dateLine}
        </AppText>

        {isUpcoming ? (
          <AppText variant="micro" weight="700" color="ink">
            {ta ? 'விவரங்கள்' : 'View Details'}
          </AppText>
        ) : record.canRate && onRatePress ? (
          <Review review={record.review} onPress={() => onRatePress(record)} />
        ) : null}
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 10
  },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  topRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  shopName: {
    flexGrow: 1,
    flexBasis: 138,
    minWidth: 0
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1
  },
  middleRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  serviceName: {
    flexGrow: 1,
    flexBasis: 138,
    minWidth: 0
  },
  priceText: {
    flexShrink: 0
  },
  bottomRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2
  },
  dateText: {
    flexGrow: 1,
    flexBasis: 138,
    minWidth: 0
  }
});
