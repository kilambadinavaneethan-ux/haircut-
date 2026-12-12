import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Profile, Shop, UserRole } from '@quickcut/shared';
import { AppText, Avatar, Button, Card, StatusPill } from '@quickcut/ui';
import { AdminBarberItem, AdminShopStaffItem } from '../../constants/admin';

interface AccountCardProps {
  profile: Profile;
  isCurrentAdmin: boolean;
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
  shops: Shop[];
  referralCounts: Record<string, number>;
  deletingAccountId?: string | null;
  onEditRole: (profile: Profile) => void;
  onDeleteAccount: (profile: Profile) => void;
}

function getRoleTone(role: UserRole): 'accent' | 'info' | 'warning' | 'success' {
  switch (role) {
    case 'admin':
      return 'accent';
    case 'owner':
      return 'info';
    case 'staff':
      return 'warning';
    default:
      return 'success';
  }
}

export function AccountCard({
  profile,
  isCurrentAdmin,
  barbers,
  shopStaff,
  shops,
  referralCounts,
  deletingAccountId,
  onEditRole,
  onDeleteAccount
}: AccountCardProps) {
  const isDeleting = deletingAccountId === profile.id;
  const linkedBarber = barbers.find(b => b.user_id === profile.id);
  const linkedStaff = shopStaff.find(s => s.user_id === profile.id);
  const shop =
    linkedBarber?.shop || linkedStaff?.shop || shops.find(s => s.id === linkedStaff?.shop_id);
  const staffCode =
    linkedBarber?.referral_code ||
    profile.referral_code ||
    `STF-${(profile.full_name || 'STAFF').split(' ')[0].toUpperCase()}`;
  const refCount = referralCounts[profile.id] || referralCounts[staffCode] || 0;

  return (
    <Card padding={13} style={styles.accountCard}>
      <View style={styles.cardTop}>
        <Avatar
          name={profile.full_name || 'User'}
          size="md"
          variant={profile.role === 'admin' ? 'ink' : 'accent'}
        />

        <View style={styles.cardInfo}>
          <AppText variant="body" weight="800" color="primary" numberOfLines={1}>
            {profile.full_name || 'Unnamed User'}{' '}
            {isCurrentAdmin ? (
              <AppText variant="caption" weight="800" color="ink">
                (You)
              </AppText>
            ) : null}
          </AppText>
          <AppText variant="micro" color="muted" style={styles.meta}>
            {profile.phone || 'No phone'} • ID: {profile.id.slice(0, 8)}
          </AppText>
          {profile.role === 'staff' ? (
            <AppText variant="micro" weight="700" color="ink" style={styles.extra}>
              {shop ? `${shop.name} • ` : ''}Code: {staffCode} ({refCount} referred)
            </AppText>
          ) : null}
          {profile.role === 'customer' && profile.referred_by_code ? (
            <AppText variant="micro" weight="600" color="info" style={styles.extra}>
              Referred by: {profile.referred_by_code}
            </AppText>
          ) : null}
        </View>

        <View style={styles.rightCol}>
          <StatusPill label={profile.role.toUpperCase()} tone={getRoleTone(profile.role)} />
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Button
          label="Edit Role"
          variant="outline"
          size="sm"
          disabled={isDeleting}
          onPress={() => onEditRole(profile)}
          style={styles.actionBtn}
        />
        {!isCurrentAdmin ? (
          <Button
            label="Delete"
            variant="danger"
            size="sm"
            icon="trash-outline"
            loading={isDeleting}
            disabled={isDeleting}
            onPress={() => onDeleteAccount(profile)}
            style={styles.actionBtn}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  accountCard: {
    marginBottom: 10,
    gap: 10
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  cardInfo: {
    flex: 1,
    minWidth: 0
  },
  meta: {
    marginTop: 2
  },
  extra: {
    marginTop: 3
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  actionBtn: {
    flex: 1
  }
});
