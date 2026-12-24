import { accessLabel } from '../../../../governance';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { classifyCustomerGender, Profile, Shop } from '@quickcut/shared';
import { AppText, Card, StatusPill, useTheme } from '@quickcut/ui';
import { AdminBarberItem, AdminShopStaffItem } from '../../constants/admin';

interface AccountCardProps {
  profile: Profile;
  isCurrentAdmin: boolean;
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
  shops: Shop[];
  onPress: (profile: Profile) => void;
}

function getRoleDisplayLabel(role: Profile['role']): string {
  switch (role) {
    case 'owner':
      return 'Salon Owner';
    case 'staff':
      return 'Staff';
    case 'admin':
      return 'Administrator';
    default:
      return 'Customer';
  }
}

export function AccountCard({
  profile,
  isCurrentAdmin,
  barbers,
  shopStaff,
  shops,
  onPress
}: AccountCardProps) {
  const theme = useTheme();
  const linkedBarber = barbers.find(b => b.user_id === profile.id);
  const linkedStaff = shopStaff.find(s => s.user_id === profile.id);
  const ownerSalonsCount =
    profile.role === 'owner' ? shops.filter(s => s.owner_id === profile.id).length : 0;

  let subtitleRight: string;
  if (profile.role === 'customer') {
    subtitleRight = profile.customer_code?.trim() || `QC-${profile.id.slice(0, 6).toUpperCase()}`;
  } else if (profile.role === 'owner') {
    subtitleRight = `${ownerSalonsCount} ${ownerSalonsCount === 1 ? 'salon' : 'salons'}`;
  } else if (profile.role === 'staff') {
    const shop =
      linkedBarber?.shop || linkedStaff?.shop || shops.find(s => s.id === linkedStaff?.shop_id);
    subtitleRight =
      shop?.name ||
      linkedBarber?.referral_code ||
      profile.referral_code ||
      `STF-${profile.id.slice(0, 6).toUpperCase()}`;
  } else {
    subtitleRight = `ADM-${profile.id.slice(0, 6).toUpperCase()}`;
  }

  const genderBucket = classifyCustomerGender(profile.gender);
  const avatarBg =
    genderBucket === 'male' ? '#DBEAFE' : genderBucket === 'female' ? '#FCE7F3' : '#F3F4F6';
  const avatarColor =
    genderBucket === 'male' ? '#1D4ED8' : genderBucket === 'female' ? '#BE185D' : '#4B5563';

  const initials = (profile.full_name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() || '')
    .join('');

  const statusTone =
    profile.account_state === 'suspended'
      ? 'danger'
      : profile.account_state === 'deactivated' || profile.account_state === 'deletion_requested'
        ? 'warning'
        : 'success';

  return (
    <Card
      onPress={() => onPress(profile)}
      padding={12}
      accessibilityLabel={`Inspect ${profile.full_name || 'Account'}`}
      style={[styles.accountCard, { borderRadius: 16 }]}
    >
      <View style={styles.row}>
        <View style={[styles.avatarCircle, { backgroundColor: avatarBg }]}>
          <AppText variant="caption" weight="800" style={{ color: avatarColor }}>
            {initials || 'U'}
          </AppText>
        </View>

        <View style={styles.mainCol}>
          <View style={styles.nameRow}>
            <AppText
              variant="body"
              weight="700"
              color="primary"
              numberOfLines={1}
              style={styles.nameText}
            >
              {profile.full_name || 'Unnamed User'}
              {isCurrentAdmin ? ' (You)' : ''}
            </AppText>
            {genderBucket === 'male' || genderBucket === 'female' ? (
              <Ionicons
                name={genderBucket === 'male' ? 'male' : 'female'}
                size={14}
                color={genderBucket === 'male' ? '#2563EB' : '#DB2777'}
                accessibilityLabel={genderBucket === 'male' ? 'Male' : 'Female'}
              />
            ) : null}
          </View>
          <AppText variant="caption" color="secondary" numberOfLines={1}>
            {getRoleDisplayLabel(profile.role)} · {subtitleRight}
          </AppText>
        </View>

        <View style={styles.rightCol}>
          <StatusPill label={accessLabel(profile)} tone={statusTone} />
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  accountCard: {
    marginBottom: 8
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  mainCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  nameText: {
    flexShrink: 1
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  }
});
