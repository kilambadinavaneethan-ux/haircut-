import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getApprovedSalonLogoUrl, type QueueEntryWithDetails } from '@quickcut/shared';
import { TrimlyLogo } from '../../components/Brand';
import { Glass, useQueueColors } from './QueueKit';
import { tones, type ticketDisplay } from './queuePresentation';

export function LiveTicketHero({
  entry,
  display,
  peopleAhead,
  animate,
  onOpenSalon,
  distance
}: {
  entry: QueueEntryWithDetails;
  display: ReturnType<typeof ticketDisplay>;
  peopleAhead: number;
  animate: boolean;
  onOpenSalon: () => void;
  distance?: string | null;
}) {
  const { width, fontScale, height } = useWindowDimensions();
  const c = useQueueColors();
  const logo = getApprovedSalonLogoUrl(entry.shop);
  const [failed, setFailed] = useState<string | null>(null);
  const title = entry.shop?.name || 'Trimmly Salon';
  const { banner, numeric, headline, tone, detail } = display;
  const accent = tones[tone][2];
  const narrow = width / fontScale < 350 || entry.queue_number > 999;
  const alpha = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!animate) {
      alpha.setValue(1);
      return;
    }
    alpha.setValue(0.45);
    const motion = Animated.timing(alpha, {
      toValue: 1,
      duration: 320,
      useNativeDriver: true,
      isInteraction: false
    });
    motion.start();
    return () => motion.stop();
  }, [headline, animate, alpha]);
  const fontSize = numeric ? (width / fontScale < 360 || headline.length > 3 ? 52 : 64) : 32;
  const labelStyle = { fontSize: 13, color: c.muted };
  const ahead = entry.status === 'waiting' && peopleAhead >= 0 ? String(peopleAhead) : '—';
  return (
    <View style={{ gap: 16 }}>
      <View
        style={{
          minHeight: Math.min(232, Math.max(152, height * 0.22)),
          gap: 4,
          justifyContent: 'center'
        }}
      >
        <Text style={styles.caption}>{numeric ? 'Estimated waiting time' : 'Queue status'}</Text>
        <Animated.View
          accessibilityLiveRegion="polite"
          style={{
            opacity: alpha,
            transform: [
              { translateY: alpha.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }
            ]
          }}
        >
          <Text
            style={{
              color: '#FFFAF2',
              fontSize,
              fontWeight: '700',
              letterSpacing: -1,
              fontVariant: ['tabular-nums']
            }}
          >
            {headline}
            {numeric && <Text style={{ fontSize: 26, color: accent, letterSpacing: 0 }}> min</Text>}
          </Text>
        </Animated.View>
        <View style={styles.row}>
          <Ionicons name={banner.icon} size={18} color={accent} />
          <Text style={[styles.caption, { flexShrink: 1 }]}>{detail}</Text>
        </View>
      </View>
      <Glass>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenSalon}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
        >
          {logo && failed !== logo ? (
            <Image
              source={{ uri: logo }}
              style={{ width: 48, height: 48, borderRadius: 16 }}
              onError={() => setFailed(logo)}
            />
          ) : (
            <TrimlyLogo size={48} backgroundColor="#3D2118" borderRadius={16} />
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 18, fontWeight: '600', color: c.ink }}>{title}</Text>
            {Boolean(entry.shop?.address || entry.shop?.city || distance) && (
              <Text style={labelStyle}>
                {[entry.shop?.city || entry.shop?.address, distance].filter(Boolean).join(' · ')}
              </Text>
            )}
          </View>
          <Ionicons name="chevron-forward" color={c.gold} size={20} />
        </Pressable>
        <View style={{ borderStyle: 'dashed', borderColor: c.line, borderTopWidth: 1 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, minWidth: 80 }}>
            <Text style={labelStyle}>Ticket no.</Text>
            <Text style={[styles.value, { color: c.gold }]}>#{entry.queue_number}</Text>
          </View>
          <View
            accessible
            accessibilityLabel={'Customers ahead: ' + ahead}
            style={{ flex: 1, minWidth: 64 }}
          >
            <Text style={labelStyle}>Ahead</Text>
            <Text style={[styles.value, { color: c.ink }]}>{ahead}</Text>
          </View>
          <View style={{ width: narrow ? '100%' : '38%', gap: 4 }}>
            <Text style={labelStyle}>Status</Text>
            <Text style={{ color: c.dark ? accent : c.ink, fontSize: 16, fontWeight: '600' }}>
              {banner.label}
            </Text>
          </View>
        </View>
      </Glass>
    </View>
  );
}
const styles = StyleSheet.create({
  caption: { fontSize: 15, color: '#FFF6EB', fontWeight: '500' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  value: { fontSize: 28, fontWeight: '600', fontVariant: ['tabular-nums'] }
});
