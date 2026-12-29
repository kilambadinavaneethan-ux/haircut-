import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatShopLocalDateTime,
  getApprovedSalonCoverUrl,
  getApprovedSalonLogoUrl,
  type Language,
  type QueueEntryWithDetails
} from '@quickcut/shared';
import { AppText, SalonLogo, useResponsiveLayout, useTheme } from '@quickcut/ui';
import { SalonImage } from '../Editorial';
import type { ShopWithQueueInfo } from '../../utils/geo';

interface ActiveQueueHomeCardProps {
  activeQueueEntry: QueueEntryWithDetails | null;
  upcomingAppointment?: {
    id: string;
    shop_id?: string;
    appointment_start: string;
    shop?: {
      name?: string | null;
      timezone?: string | null;
      logo_url?: string | null;
      logo_path?: string | null;
      logo_status?: string | null;
      cover_photo_url?: string | null;
      cover_photo_path?: string | null;
      cover_photo_status?: string | null;
    } | null;
  } | null;
  shops?: readonly ShopWithQueueInfo[];
  language?: Language;
  onPressViewQueue: () => void;
  onPressAppointment?: () => void;
}

export function ActiveQueueHomeCard({
  activeQueueEntry,
  upcomingAppointment,
  shops,
  language = 'en',
  onPressViewQueue,
  onPressAppointment = onPressViewQueue
}: ActiveQueueHomeCardProps) {
  const { gutter, fontScale, contentWidth } = useResponsiveLayout();
  const theme = useTheme();
  const ta = language === 'ta';
  // A new ticket always takes precedence over the previously selected appointment.
  const [alternate, setAlternate] = useState<string>();
  const pair =
    activeQueueEntry && upcomingAppointment
      ? activeQueueEntry.id + '/' + upcomingAppointment.id
      : undefined;
  const queue = pair && pair === alternate ? null : activeQueueEntry;
  if (!queue && !upcomingAppointment) return null;
  const booking = queue ?? upcomingAppointment;
  const salon = shops?.find(s => s.id === booking?.shop_id) ?? booking?.shop;
  const name = salon?.name ?? booking?.shop?.name;
  const cover = getApprovedSalonCoverUrl(salon);
  const logo = getApprovedSalonLogoUrl(salon);
  const status = queue
    ? queue.status === 'in_service'
      ? ta
        ? 'சேவையில்'
        : 'In service'
      : queue.status === 'called'
        ? ta
          ? 'உங்கள் முறை'
          : 'Your turn'
        : ta
          ? 'நேரடி வரிசை'
          : 'Live queue'
    : ta
      ? 'வரவிருக்கும் முன்பதிவு'
      : 'Upcoming appointment';
  const ahead = queue?.people_ahead;
  const wait = queue?.estimated_minutes_ahead;
  const showWait = queue?.status === 'waiting';
  const detail = queue
    ? [
        (ta ? 'டோக்கன் #' : 'Ticket #') + queue.queue_number,
        showWait && typeof ahead === 'number' && Number.isFinite(ahead) && ahead >= 0
          ? ta
            ? 'முன் ' + ahead + ' பேர்'
            : ahead + ' ahead'
          : null,
        showWait && typeof wait === 'number' && Number.isFinite(wait) && wait >= 0
          ? '~' + Math.ceil(wait) + (ta ? ' நிமி' : ' min')
          : null
      ]
        .filter(Boolean)
        .join(' · ')
    : upcomingAppointment
      ? formatShopLocalDateTime(
          upcomingAppointment.appointment_start,
          language,
          upcomingAppointment.shop?.timezone || 'Asia/Kolkata'
        )
      : '';
  const view = queue
    ? ta
      ? 'வரிசையைப் பார்'
      : 'View queue'
    : ta
      ? 'முன்பதிவைப் பார்'
      : 'View appointment';
  const next = queue ? (ta ? 'முன்பதிவு' : 'Appointment') : ta ? 'வரிசை' : 'Queue';
  const inline = contentWidth >= 320 * fontScale;
  return (
    <View
      style={[
        styles.card,
        theme.shadows.sm,
        { backgroundColor: theme.colors.elevatedSurface, marginHorizontal: gutter }
      ]}
    >
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={[status, name, detail, view].filter(Boolean).join(', ')}
        style={styles.main}
        activeOpacity={0.8}
        onPress={queue ? onPressViewQueue : onPressAppointment}
      >
        {cover ? (
          <SalonImage label={name ?? status} uri={cover} style={styles.photo} />
        ) : (
          <SalonLogo name={name} uri={logo} size={44} />
        )}
        <View style={styles.info}>
          <View style={styles.line}>
            <Ionicons
              name={queue ? 'ticket-outline' : 'calendar-outline'}
              size={14}
              color={theme.colors.ink}
            />
            <AppText
              variant="micro"
              weight="700"
              style={{ color: theme.colors.ink, flexShrink: 1 }}
            >
              {status}
            </AppText>
          </View>
          {name ? (
            <AppText variant="body" weight="700" numberOfLines={2}>
              {name}
            </AppText>
          ) : null}
          <AppText variant="caption" color="secondary">
            {detail}
          </AppText>
        </View>
        <View style={[styles.action, { backgroundColor: theme.colors.accentSoft }]}>
          {inline ? (
            <AppText variant="caption" weight="700" color="ink">
              {ta ? 'பார்' : 'View'}
            </AppText>
          ) : null}
          <Ionicons name="arrow-forward" size={17} color={theme.colors.ink} />
        </View>
      </TouchableOpacity>
      {pair ? (
        <TouchableOpacity
          style={[styles.switcher, { borderTopColor: theme.colors.border }]}
          accessibilityRole="button"
          onPress={() => setAlternate(queue ? pair : undefined)}
        >
          <Ionicons name="swap-horizontal" size={18} color={theme.colors.ink} />
          <AppText variant="caption" weight="600" style={{ flexShrink: 1 }} color="ink">
            {ta ? next + ' பார்க்க' : 'Switch to ' + next.toLowerCase()}
          </AppText>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  card: { borderRadius: 18, paddingHorizontal: 12 },
  main: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10, minHeight: 68 },
  photo: { height: 48, width: 48, borderRadius: 14 },
  info: { flex: 1, gap: 2, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  action: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 9, gap: 4 },
  switcher: {
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8
  }
});
