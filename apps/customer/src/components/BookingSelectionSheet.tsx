import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { evaluateShopBookingAvailability } from '@quickcut/shared';
import { AppText, Button, ModalSheet, useTheme } from '@quickcut/ui';
import { buildCompactPreviewSummary, formatCompactDistance } from '../utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../utils/geo';

interface BookingSelectionSheetProps {
  visible: boolean;
  shop: ShopWithQueueInfo | null;
  distanceKm: number | null;
  distanceUnit?: 'km' | 'mi';
  onClose: () => void;
  onSelectMode: (shop: ShopWithQueueInfo, mode: 'live_queue' | 'appointment') => void;
}

export function BookingSelectionSheet({
  visible,
  shop,
  distanceKm,
  distanceUnit = 'km',
  onClose,
  onSelectMode
}: BookingSelectionSheetProps) {
  const theme = useTheme();
  if (!shop) return null;

  const openEval = evaluateShopBookingAvailability(shop, { queueLength: shop.queueLength });
  const summary = buildCompactPreviewSummary(shop, openEval);
  const distText = formatCompactDistance(distanceKm, distanceUnit);

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Choose Booking Method"
      subtitle={`${shop.name}${distText ? ` • ${distText}` : ''}`}
      footer={
        <Button
          label="View Full Salon Details"
          variant="ghost"
          onPress={() => onSelectMode(shop, 'live_queue')}
          fullWidth
        />
      }
    >
      <View style={styles.optionsList}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => onSelectMode(shop, 'live_queue')}
          accessibilityRole="button"
          accessibilityLabel="Join Live Queue"
          style={[
            styles.optionCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.ink,
              borderRadius: theme.radius.lg
            },
            theme.shadows.sm
          ]}
        >
          <View style={[styles.iconBox, { backgroundColor: theme.colors.ink }]}>
            <Ionicons name="people-outline" size={22} color={theme.colors.accent} />
          </View>
          <View style={styles.optionCopy}>
            <AppText variant="subheading" weight="700">
              Join Live Queue
            </AppText>
            <AppText variant="caption" color="secondary">
              {summary.isQueueUnavailable
                ? 'Live queue count unavailable right now'
                : `${summary.waitingText} • Est. wait ${summary.waitTimeText}`}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => onSelectMode(shop, 'appointment')}
          accessibilityRole="button"
          accessibilityLabel="Book Appointment"
          style={[
            styles.optionCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderStrong,
              borderRadius: theme.radius.lg
            },
            theme.shadows.sm
          ]}
        >
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: theme.colors.accentSoft,
                borderWidth: 1,
                borderColor: theme.colors.accentBorder
              }
            ]}
          >
            <Ionicons name="calendar-outline" size={22} color={theme.colors.ink} />
          </View>
          <View style={styles.optionCopy}>
            <AppText variant="subheading" weight="700">
              Book Appointment
            </AppText>
            <AppText variant="caption" color="secondary">
              Pick a convenient date, service &amp; time slot in advance
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </TouchableOpacity>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  optionsList: {
    gap: 12,
    paddingBottom: 6
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderWidth: 1.5,
    minHeight: 74
  },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  optionCopy: {
    flex: 1,
    gap: 2
  }
});
