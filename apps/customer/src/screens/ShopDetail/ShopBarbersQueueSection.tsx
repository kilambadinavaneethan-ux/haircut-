import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Barber, formatEstimatedWaitDisplay } from '@quickcut/shared';
import { AppText, Avatar, Card, DetailRow, StatCard, StatusPill } from '@quickcut/ui';
import { formatTime12h, type ShopWithQueueInfo } from '../../utils/geo';

interface ShopBarbersQueueSectionProps {
  queueLength: number | null;
  estimatedWaitMinutes: number;
  barbers: Barber[];
}

export function ShopBarbersQueueSection({
  queueLength,
  estimatedWaitMinutes,
  barbers
}: ShopBarbersQueueSectionProps) {
  return (
    <View style={styles.sectionGap}>
      <AppText variant="subheading" weight="700">
        Queue & Barber Status
      </AppText>

      <View style={styles.statsRow}>
        <View style={styles.statFlex}>
          <StatCard
            label="Waiting"
            value={queueLength ?? '—'}
            subLabel="Customers ahead"
            iconName="people-outline"
            tone="accent"
          />
        </View>
        <View style={styles.statFlex}>
          <StatCard
            label="Est. Wait"
            value={
              queueLength == null
                ? 'Wait unknown'
                : formatEstimatedWaitDisplay(estimatedWaitMinutes)
            }
            iconName="time-outline"
          />
        </View>
      </View>

      {barbers.length > 0 ? (
        <View style={styles.sectionGap}>
          <AppText variant="body" weight="700">
            Active Barbers On Duty
          </AppText>
          <Card muted style={styles.barbersCard}>
            {barbers.map(barber => (
              <View key={barber.id} style={styles.barberRow}>
                <Avatar name={barber.name} size="sm" variant="ink" />
                <AppText variant="body" weight="600" style={styles.barberName}>
                  {barber.name}
                </AppText>
                <StatusPill label="On Duty" tone="success" />
              </View>
            ))}
          </Card>
        </View>
      ) : null}
    </View>
  );
}

export function ShopInfoSection({ shop }: { shop: ShopWithQueueInfo }) {
  return (
    <View style={styles.sectionGap}>
      <AppText variant="subheading" weight="700">
        About This Barbershop
      </AppText>

      <Card>
        <DetailRow
          icon="sunny-outline"
          label="Opening Time"
          value={formatTime12h(shop.opening_time)}
        />
        <DetailRow
          icon="moon-outline"
          label="Closing Time"
          value={formatTime12h(shop.closing_time)}
        />
        <DetailRow
          icon="location-outline"
          label="Full Address"
          value={shop.address}
          isLast={!shop.phone}
        />
        {shop.phone ? (
          <DetailRow
            icon="call-outline"
            label="Phone Number"
            value={shop.phone}
            onPress={() => Linking.openURL(`tel:${shop.phone}`)}
            isLast
          />
        ) : null}
      </Card>

      <Card muted>
        <AppText variant="body" weight="700" style={styles.policyTitle}>
          QuickCut Queue Policy
        </AppText>
        <AppText variant="caption" color="secondary" style={styles.policyBody}>
          • Arrive at least 5 minutes before your estimated time.{'\n'}• Present your QR code ticket
          upon arrival to check in.{'\n'}• 1 active ticket allowed per customer account.
        </AppText>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    gap: 10
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10
  },
  statFlex: {
    flex: 1
  },
  barbersCard: {
    gap: 10
  },
  barberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  barberName: {
    flex: 1
  },
  policyTitle: {
    marginBottom: 4
  },
  policyBody: {
    lineHeight: 20
  }
});
