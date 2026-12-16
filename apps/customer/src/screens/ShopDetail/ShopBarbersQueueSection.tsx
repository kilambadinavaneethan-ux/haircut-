import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Barber,
  formatEstimatedWaitDisplay,
  getEnabledFacilities,
  type SalonFacilities,
  type StaffService
} from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Card,
  DetailRow,
  EmptyState,
  StatCard,
  StatusPill,
  useTheme
} from '@quickcut/ui';
import { formatTime12h, type ShopWithQueueInfo } from '../../utils/geo';
import { FavouriteHeartButton } from '../Favourites/FavouriteHeartButton';

interface ShopBarbersQueueSectionProps {
  queueLength: number | null;
  estimatedWaitMinutes: number;
  barbers: Barber[];
}

export function ShopStylistsSection({
  barbers,
  qualifiedStylists,
  selectedServiceIds,
  favouriteStylistIds = [],
  onToggleFavouriteStylist
}: {
  barbers: Barber[];
  qualifiedStylists: Barber[];
  staffServices?: StaffService[];
  selectedServiceIds: string[];
  favouriteStylistIds?: readonly string[];
  onToggleFavouriteStylist?: (stylist: Barber) => void;
}) {
  if (barbers.length === 0) {
    return (
      <EmptyState
        icon="people-outline"
        title="No Active Stylists"
        subtitle="Walk-in or live assignments are handled at the front desk."
      />
    );
  }

  const qualifiedSet = new Set(qualifiedStylists.map(b => b.id));

  return (
    <View style={styles.sectionGap}>
      <AppText variant="subheading" weight="700">
        Salon Stylists
      </AppText>
      {barbers.map(stylist => {
        const isQualified = selectedServiceIds.length === 0 || qualifiedSet.has(stylist.id);
        return (
          <Card key={stylist.id} style={styles.stylistCard}>
            <View style={styles.barberRow}>
              <Avatar name={stylist.display_name || stylist.name} size="md" variant="ink" />
              <View style={styles.barberMeta}>
                <AppText variant="body" weight="700">
                  {stylist.display_name || stylist.name}
                </AppText>
                {stylist.specialization ? (
                  <AppText variant="caption" color="secondary">
                    {stylist.specialization}
                  </AppText>
                ) : null}
                <View style={styles.metaBadgesRow}>
                  {stylist.years_experience != null ? (
                    <AppText variant="micro" color="muted">
                      {stylist.years_experience}+ yrs exp
                    </AppText>
                  ) : null}
                  {stylist.gender === 'female' || stylist.gender === 'male' ? (
                    <StatusPill
                      label={stylist.gender === 'female' ? 'Female Stylist' : 'Male Stylist'}
                      tone="neutral"
                    />
                  ) : null}
                </View>
              </View>
              <StatusPill
                label={isQualified ? 'Qualified' : 'Other Services'}
                tone={isQualified ? 'success' : 'neutral'}
              />
              {onToggleFavouriteStylist ? (
                <FavouriteHeartButton
                  isFavourite={favouriteStylistIds.includes(stylist.id)}
                  onPress={() => onToggleFavouriteStylist(stylist)}
                  size={17}
                />
              ) : null}
            </View>
          </Card>
        );
      })}
    </View>
  );
}

export function ShopBarbersQueueSection({
  queueLength,
  estimatedWaitMinutes,
  barbers
}: ShopBarbersQueueSectionProps) {
  return (
    <View style={styles.sectionGap}>
      <AppText variant="subheading" weight="700">
        Queue & Stylist Status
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
            Active Stylists On Duty
          </AppText>
          <Card muted style={styles.barbersCard}>
            {barbers.map(stylist => (
              <View key={stylist.id} style={styles.barberRow}>
                <Avatar name={stylist.display_name || stylist.name} size="sm" variant="ink" />
                <View style={styles.barberMeta}>
                  <AppText variant="body" weight="600">
                    {stylist.display_name || stylist.name}
                  </AppText>
                  {stylist.specialization ? (
                    <AppText variant="micro" color="muted">
                      {stylist.specialization}
                    </AppText>
                  ) : null}
                </View>
                <StatusPill label="On Duty" tone="success" />
              </View>
            ))}
          </Card>
        </View>
      ) : null}
    </View>
  );
}

export function ShopInfoSection({
  shop,
  facilities
}: {
  shop: ShopWithQueueInfo;
  facilities?: SalonFacilities | null;
}) {
  const theme = useTheme();
  const enabledFacilities = getEnabledFacilities(facilities);

  return (
    <View style={styles.sectionGap}>
      <AppText variant="subheading" weight="700">
        About This Salon
      </AppText>

      {shop.salon_description ? (
        <Card muted>
          <AppText variant="caption" color="secondary" style={styles.policyBody}>
            {shop.salon_description}
          </AppText>
        </Card>
      ) : null}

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

      {enabledFacilities.length > 0 ? (
        <Card>
          <AppText variant="body" weight="700" style={styles.policyTitle}>
            Enabled Facilities
          </AppText>
          <View style={styles.facilitiesWrap}>
            {enabledFacilities.map(f => (
              <View
                key={f.key}
                style={[
                  styles.facilityPill,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.border
                  }
                ]}
              >
                <Ionicons name={f.icon as never} size={13} color={theme.colors.ink} />
                <AppText variant="micro" weight="700">
                  {f.label}
                </AppText>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Card muted>
        <AppText variant="body" weight="700" style={styles.policyTitle}>
          Trimly Booking & Queue Policy
        </AppText>
        <AppText variant="caption" color="secondary" style={styles.policyBody}>
          • Arrive at least 5 minutes before your estimated turn or appointment slot.{'\n'}• Present
          your QR code pass upon arrival to check in.{'\n'}• One Trimly convenience fee applies
          per booking even with multiple services.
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
  stylistCard: {
    padding: 12
  },
  barbersCard: {
    gap: 10
  },
  barberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  barberMeta: {
    flex: 1,
    gap: 2
  },
  metaBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2
  },
  facilitiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6
  },
  facilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  policyTitle: {
    marginBottom: 4
  },
  policyBody: {
    lineHeight: 20
  }
});
