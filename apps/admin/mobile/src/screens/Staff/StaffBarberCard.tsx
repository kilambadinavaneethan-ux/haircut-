import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Barber, Shop } from '@quickcut/shared';
import { AppText, Button, Card, StatusPill, useTheme } from '@quickcut/ui';
import { AdminBarberItem, AdminShopStaffItem } from '../../constants/admin';

interface StaffBarberCardProps {
  barber: AdminBarberItem;
  linkedStaff?: AdminShopStaffItem;
  assignedShop?: { name: string };
  shops: Shop[];
  referralCounts: Record<string, number>;
  onToggleBarberActive: (barber: Barber) => Promise<void>;
}

export function StaffBarberCard({
  barber,
  linkedStaff,
  assignedShop,
  shops,
  referralCounts,
  onToggleBarberActive
}: StaffBarberCardProps) {
  const theme = useTheme();
  const resolvedShop = assignedShop || shops.find(s => s.id === barber.shop_id);
  const staffProfile = linkedStaff?.profile;
  const refCode =
    barber.referral_code ||
    `STF-${barber.name
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .split(' ')[0]
      .toUpperCase()}`;
  const refCount =
    (barber.user_id && referralCounts[barber.user_id]) ||
    referralCounts[barber.id] ||
    referralCounts[refCode] ||
    0;

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.cardTop}>
        <View
          style={[
            styles.avatar,
            {
              backgroundColor: theme.colors.accentSoft,
              borderColor: theme.colors.accentBorder
            }
          ]}
        >
          <Ionicons name="cut-outline" size={18} color={theme.colors.ink} />
        </View>

        <View style={styles.infoCol}>
          <View style={styles.nameRow}>
            <AppText variant="body" weight="800" color="primary" numberOfLines={1}>
              {barber.name}
            </AppText>
            <StatusPill
              label={(linkedStaff?.role || 'barber').replace('_', ' ').toUpperCase()}
              tone="accent"
            />
          </View>
          <AppText variant="caption" color="secondary" style={styles.shopText}>
            {resolvedShop?.name || 'Unassigned Shop'}
          </AppText>
        </View>

        <StatusPill
          label={barber.is_active ? 'Serving' : 'On Break'}
          tone={barber.is_active ? 'success' : 'neutral'}
        />
      </View>

      <View
        style={[
          styles.detailBox,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.borderSubtle,
            borderRadius: theme.radius.sm
          }
        ]}
      >
        <AppText variant="micro" color="muted">
          Phone: {staffProfile?.phone || 'Not set'} • User ID:{' '}
          {barber.user_id ? barber.user_id.slice(0, 8) : 'Station only'}
        </AppText>
        <AppText variant="caption" weight="700" color="ink">
          Referral: {refCode} ({refCount} referred)
        </AppText>
      </View>

      <Button
        label={barber.is_active ? 'Set On Break' : 'Set Serving'}
        variant="outline"
        size="sm"
        onPress={() => void onToggleBarberActive(barber)}
        style={styles.toggleBtn}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 10
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: {
    flex: 1,
    minWidth: 0
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6
  },
  shopText: {
    marginTop: 2
  },
  detailBox: {
    marginTop: 10,
    padding: 10,
    borderWidth: 1,
    gap: 3
  },
  toggleBtn: {
    alignSelf: 'flex-end',
    marginTop: 10
  }
});
