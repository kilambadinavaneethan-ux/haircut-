import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatShopLocalDateTime, type Language, type QueueEntryWithDetails } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import { customerHomeT, TRIMLY_COLORS } from '../../constants/homeRedesign';

interface ActiveQueueHomeCardProps {
  activeQueueEntry: QueueEntryWithDetails | null;
  upcomingAppointment?: {
    id: string;
    appointment_start: string;
    shop?: { name?: string | null } | null;
  } | null;
  language?: Language;
  onPressViewQueue: () => void;
}

export function ActiveQueueHomeCard({
  activeQueueEntry,
  upcomingAppointment,
  language = 'en',
  onPressViewQueue
}: ActiveQueueHomeCardProps) {
  if (!activeQueueEntry && !upcomingAppointment) return null;

  if (activeQueueEntry) {
    const isInService = activeQueueEntry.status === 'in_service';
    const isCalled = activeQueueEntry.status === 'called';
    const statusLabel = isInService
      ? language === 'ta'
        ? 'சேவையில்'
        : 'In Service'
      : isCalled
        ? language === 'ta'
          ? 'உங்களை அழைக்கிறார்கள்'
          : 'Your Turn Now'
        : language === 'ta'
          ? 'நேரடி வரிசை'
          : 'Live Queue';

    return (
      <View style={styles.wrapper}>
        <TouchableOpacity style={styles.card} onPress={onPressViewQueue} activeOpacity={0.88}>
          <View style={styles.topRow}>
            <View style={styles.liveTag}>
              <View style={styles.liveDot} />
              <AppText variant="micro" weight="800" style={{ color: TRIMLY_COLORS.gold }}>
                {customerHomeT('your_live_queue', language).toUpperCase()}
              </AppText>
            </View>
            <View style={styles.statusPill}>
              <AppText variant="micro" weight="800" style={{ color: TRIMLY_COLORS.darkBrown }}>
                {statusLabel}
              </AppText>
            </View>
          </View>

          <View style={styles.bodyRow}>
            <View style={styles.infoCol}>
              <AppText variant="subheading" weight="800" numberOfLines={1} style={{ color: TRIMLY_COLORS.white }}>
                {activeQueueEntry.shop?.name || 'Trimly Salon'}
              </AppText>
              <AppText variant="caption" style={{ color: '#E7DAC6' }}>
                Token #{activeQueueEntry.queue_number}
                {activeQueueEntry.service?.name ? ` • ${activeQueueEntry.service.name}` : ''}
              </AppText>
            </View>

            <View style={styles.ctaBtn}>
              <AppText variant="caption" weight="800" style={{ color: TRIMLY_COLORS.darkBrown }}>
                {customerHomeT('view_my_queue', language)}
              </AppText>
              <Ionicons name="qr-code-outline" size={14} color={TRIMLY_COLORS.darkBrown} />
            </View>
          </View>
        </TouchableOpacity>
      </View>
    );
  }

  if (upcomingAppointment) {
    return (
      <View style={styles.wrapper}>
        <TouchableOpacity style={styles.card} onPress={onPressViewQueue} activeOpacity={0.88}>
          <View style={styles.topRow}>
            <View style={styles.liveTag}>
              <Ionicons name="calendar" size={13} color={TRIMLY_COLORS.gold} />
              <AppText variant="micro" weight="800" style={{ color: TRIMLY_COLORS.gold }}>
                {language === 'ta' ? 'வரவிருக்கும் முன்பதிவு' : 'UPCOMING APPOINTMENT'}
              </AppText>
            </View>
          </View>
          <View style={styles.bodyRow}>
            <View style={styles.infoCol}>
              <AppText variant="subheading" weight="800" numberOfLines={1} style={{ color: TRIMLY_COLORS.white }}>
                {upcomingAppointment.shop?.name || 'Trimly Salon'}
              </AppText>
              <AppText variant="caption" style={{ color: '#E7DAC6' }}>
                {formatShopLocalDateTime(upcomingAppointment.appointment_start, language)}
              </AppText>
            </View>
            <View style={styles.ctaBtn}>
              <AppText variant="caption" weight="800" style={{ color: TRIMLY_COLORS.darkBrown }}>
                {customerHomeT('view_my_queue', language)}
              </AppText>
            </View>
          </View>
        </TouchableOpacity>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 16
  },
  card: {
    backgroundColor: TRIMLY_COLORS.darkBrown,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder,
    padding: 14,
    gap: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  liveTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: TRIMLY_COLORS.gold
  },
  statusPill: {
    backgroundColor: TRIMLY_COLORS.gold,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  infoCol: {
    flex: 1,
    gap: 2
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: TRIMLY_COLORS.gold,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8
  }
});
