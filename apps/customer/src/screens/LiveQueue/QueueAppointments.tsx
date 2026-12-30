import React, { useState } from 'react';
import { View, ScrollView, Text, Image, StyleSheet } from 'react-native';
import { formatCurrencyINR } from '@quickcut/shared';
import { AppText, ModalSheet } from '@quickcut/ui';
import type { CustomerAppointmentItem } from '../../services/queueService';
import { formatPaymentStatusLabel } from '../../utils/historyUi';
import { TrimlyLogo } from '../../components/Brand';
import { Glass, QueueAction, useQueueColors } from './QueueKit';
import { appointmentPass, appointmentTime, queuePhotos } from './queuePresentation';

function SalonPhoto({ item }: { item: CustomerAppointmentItem }) {
  const [failed, setFailed] = useState<string>();
  const uri = queuePhotos(item.shop)[0];
  return uri && uri !== failed ? (
    <Image
      source={{ uri }}
      onError={() => setFailed(uri)}
      style={{ width: 56, height: 64, borderRadius: 16 }}
    />
  ) : (
    <TrimlyLogo size={48} backgroundColor="#3D2118" borderRadius={16} />
  );
}

type Props = {
  items: CustomerAppointmentItem[];
  featured: boolean;
  now: number;
  onQr: (id: string) => void;
  onHistory: () => void;
};
export function QueueAppointments({ items, featured, now, onQr, onHistory }: Props) {
  const [width, setWidth] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find(item => item.id === selectedId);
  const c = useQueueColors();
  const cardWidth = items.length > 1 ? Math.min(448, Math.max(1, width - 24)) : width;
  const muted = { color: c.muted, fontSize: 14, lineHeight: 21 };
  const first = appointmentTime(items[0], now);
  return (
    <View style={{ gap: 16 }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {featured && (
        <View style={{ paddingVertical: 32, gap: 4 }}>
          <Text style={styles.kicker}>NEXT APPOINTMENT</Text>
          <Text style={{ color: 'white', fontSize: 32, fontWeight: '600' }}>{first.day}</Text>
          <Text
            style={{
              color: '#FFDA91',
              fontSize: 40,
              fontWeight: '700',
              fontVariant: ['tabular-nums']
            }}
          >
            {first.time}
          </Text>
        </View>
      )}
      {width > 0 && (
        <ScrollView
          key={items[0].id}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardWidth + 16}
          decelerationRate="fast"
          contentContainerStyle={{ gap: 16 }}
        >
          {items.map((item, i) => {
            const { day, time, remaining } = appointmentTime(item, now);
            const total = item.total_service_amount_paise + (item.convenience_fee_paise ?? 0);
            const services = item.appointment_services
              ?.map(s => s.service_name_snapshot)
              .join(', ');
            return (
              <Glass key={item.id} style={{ width: cardWidth }}>
                <Text style={[styles.kicker, { color: c.gold }]}>
                  UPCOMING APPOINTMENT
                  {items.length > 1 ? '  ·  ' + (i + 1) + ' / ' + items.length : ''}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <SalonPhoto item={item} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ color: c.ink, fontSize: 18, fontWeight: '600' }}>
                      {item.shop?.name || 'Trimmly Salon'}
                    </Text>
                    <Text style={muted}>
                      {day} · {time}
                      {remaining ? ' · ' + remaining : ''}
                    </Text>
                  </View>
                </View>
                <View style={{ gap: 4, flexGrow: 1 }}>
                  <Text style={{ fontSize: 16, color: c.ink }}>
                    {services || 'Appointment'} · {item.total_duration_minutes} min
                  </Text>
                  <Text style={muted}>
                    {item.barber?.display_name || item.barber?.name || 'Any qualified stylist'}
                  </Text>
                  <Text style={[muted, { textTransform: 'capitalize' }]}>
                    {item.appointment_status.replaceAll('_', ' ')}
                  </Text>
                  <Text style={muted}>
                    {formatCurrencyINR(total, 2)}
                    {item.payment_status
                      ? ' · ' + formatPaymentStatusLabel(item.payment_status)
                      : ''}
                  </Text>
                </View>
                {appointmentPass(item, now) && (
                  <QueueAction
                    primary
                    label="Show Check-in QR"
                    icon="qr-code-outline"
                    onPress={() => onQr(item.id)}
                  />
                )}
                <QueueAction
                  label="View Appointment"
                  icon="calendar-outline"
                  onPress={() => setSelectedId(item.id)}
                />
              </Glass>
            );
          })}
        </ScrollView>
      )}
      {selected && (
        <ModalSheet
          visible
          onClose={() => setSelectedId(null)}
          title={selected.shop?.name || 'Appointment'}
          subtitle={selected.shop?.address}
        >
          <View style={{ gap: 16 }}>
            <AppText weight="700">
              {appointmentTime(selected, now).day} · {appointmentTime(selected, now).time}
            </AppText>
            <AppText>
              {selected.barber?.display_name || selected.barber?.name || 'Any qualified stylist'} ·{' '}
              {selected.total_duration_minutes} min
            </AppText>
            {selected.appointment_services?.map(service => (
              <View key={service.id} style={{ gap: 4 }}>
                <AppText weight="600">{service.service_name_snapshot}</AppText>
                <AppText color="secondary">
                  {service.duration_snapshot_minutes} min ·{' '}
                  {formatCurrencyINR(service.price_snapshot_paise, 2)}
                </AppText>
              </View>
            ))}
            {selected.convenience_fee_paise != null && (
              <AppText>
                Convenience fee · {formatCurrencyINR(selected.convenience_fee_paise, 2)}
              </AppText>
            )}
            <QueueAction
              primary
              label="View in History"
              icon="calendar-outline"
              onPress={() => {
                setSelectedId(null);
                onHistory();
              }}
            />
            <QueueAction label="Close" icon="close" onPress={() => setSelectedId(null)} />
          </View>
        </ModalSheet>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: '#FFF3DA' }
});
