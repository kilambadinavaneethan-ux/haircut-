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
              <AppText variant="micro" weight="800" style={{ color: '#E4BA68' }}>
                {customerHomeT('your_live_queue', language).toUpperCase()}
              </AppText>
            </View>
            <View style={styles.statusPill}>
              <AppText variant="micro" weight="800" style={{ color: '#21130D' }}>
                {statusLabel}
              </AppText>
            </View>
          </View>

          <View style={styles.bodyRow}>
            <View style={styles.infoCol}>
              <AppText variant="subheading" weight="800" numberOfLines={2} style={styles.shopTitle}>
                {activeQueueEntry.shop?.name || 'Trimly Salon'}
              </AppText>
              <AppText variant="caption" style={styles.metaText}>
                Token #{activeQueueEntry.queue_number}
                {activeQueueEntry.service?.name ? ` • ${activeQueueEntry.service.name}` : ''}
              </AppText>
            </View>

            <View style={styles.ctaBtn}>
              <AppText variant="caption" weight="800" style={styles.ctaText}>
                {customerHomeT('view_my_queue', language)}
              </AppText>
              <Ionicons name="qr-code-outline" size={14} color="#21130D" />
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
              <Ionicons name="calendar" size={13} color="#E4BA68" />
              <AppText variant="micro" weight="800" style={{ color: '#E4BA68' }}>
                {language === 'ta' ? 'வரவிருக்கும் முன்பதிவு' : 'UPCOMING APPOINTMENT'}
              </AppText>
            </View>
          </View>
          <View style={styles.bodyRow}>
            <View style={styles.infoCol}>
              <AppText variant="subheading" weight="800" numberOfLines={2} style={styles.shopTitle}>
                {upcomingAppointment.shop?.name || 'Trimly Salon'}
              </AppText>
              <AppText variant="caption" style={styles.metaText}>
                {formatShopLocalDateTime(upcomingAppointment.appointment_start, language)}
              </AppText>
            </View>
            <View style={styles.ctaBtn}>
              <AppText variant="caption" weight="800" style={styles.ctaText}>
                {customerHomeT('view_appointment', language)}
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
    backgroundColor: '#3B2118',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C9A66B',
    padding: 14,
    gap: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  liveTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E4BA68'
  },
  statusPill: {
    backgroundColor: '#E4BA68',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap'
  },
  infoCol: {
    flex: 1,
    minWidth: 150,
    gap: 2
  },
  shopTitle: {
    color: TRIMLY_COLORS.white
  },
  metaText: {
    color: '#D8C8BD'
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E4BA68',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexShrink: 0
  },
  ctaText: {
    color: '#21130D'
  }
});
