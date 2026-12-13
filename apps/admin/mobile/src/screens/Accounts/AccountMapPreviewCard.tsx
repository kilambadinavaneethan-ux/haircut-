import React, { useState } from 'react';
import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Avatar, Button, Card, StatusPill, useTheme } from '@quickcut/ui';
import {
  type AdminMapAccountItem,
  type AdminMapAccountState,
  formatAccountRegistrationDate,
  getRolePinVisual
} from '../../utils/accountMapUtils';

interface AccountMapPreviewCardProps {
  account: AdminMapAccountItem;
  isSelected?: boolean;
  cardWidth?: number;
  onPress: () => void;
  onViewDetails: () => void;
  style?: StyleProp<ViewStyle>;
}

function getStateBadge(state: AdminMapAccountState): {
  label: string;
  tone: 'success' | 'warning' | 'danger';
} {
  switch (state) {
    case 'suspended':
      return { label: 'SUSPENDED', tone: 'danger' };
    case 'deactivated':
      return { label: 'DEACTIVATED', tone: 'warning' };
    case 'deletion_requested':
      return { label: 'DELETION PENDING', tone: 'warning' };
    default:
      return { label: 'ACTIVE', tone: 'success' };
  }
}

function getCodeLabel(role: AdminMapAccountItem['role']): string {
  switch (role) {
    case 'customer':
      return 'Customer ID';
    case 'staff':
      return 'Staff ID';
    case 'owner':
      return 'Owner ID';
    default:
      return 'Admin ID';
  }
}

function formatUpdatedShort(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function AccountMapPreviewCard({
  account,
  isSelected = false,
  cardWidth,
  onPress,
  onViewDetails,
  style
}: AccountMapPreviewCardProps) {
  const theme = useTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const roleVisual = getRolePinVisual(account.role);
  const stateBadge = getStateBadge(account.accountState);
  const hasAvatarUri = Boolean(
    account.avatarUrl && /^https?:\/\//i.test(account.avatarUrl) && !imgFailed
  );
  const updatedStr = formatUpdatedShort(account.locationUpdatedAt);

  return (
    <Card
      onPress={onPress}
      padding={12}
      accessibilityLabel={`Inspect ${account.fullName} account`}
      style={[
        styles.card,
        cardWidth ? { width: cardWidth, marginBottom: 0 } : null,
        isSelected ? { borderColor: theme.colors.accent, borderWidth: 2 } : null,
        style
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.identityRow}>
          {hasAvatarUri ? (
            <Image
              source={{ uri: account.avatarUrl! }}
              style={[styles.avatarImg, { borderColor: roleVisual.color }]}
              onError={() => setImgFailed(true)}
            />
          ) : (
            <Avatar
              name={account.fullName}
              size="md"
              variant={account.role === 'admin' ? 'ink' : 'accent'}
            />
          )}

          <View style={styles.nameCol}>
            <AppText variant="body" weight="800" color="primary" numberOfLines={1}>
              {account.fullName}
            </AppText>
            <View style={styles.roleBadgeRow}>
              <View style={[styles.roleDot, { backgroundColor: roleVisual.color }]} />
              <AppText variant="micro" weight="700" color="secondary" numberOfLines={1}>
                {roleVisual.label} · {account.accountCode}
              </AppText>
            </View>
          </View>
        </View>

        <StatusPill label={stateBadge.label} tone={stateBadge.tone} />
      </View>

      <View style={[styles.metaBlock, { borderTopColor: theme.colors.borderSubtle }]}>
        {account.role === 'owner' ? (
          <>
            <View style={styles.metaLine}>
              <Ionicons name="storefront-outline" size={13} color={roleVisual.color} />
              <AppText
                variant="micro"
                weight="700"
                color="primary"
                numberOfLines={1}
                style={styles.metaText}
              >
                {account.shopName || 'No registered shop'}
                {account.branchIndex
                  ? ` (Branch ${account.branchIndex} of ${account.branchCount})`
                  : ''}
              </AppText>
              {account.shopStatus ? (
                <AppText variant="micro" weight="700" color="secondary">
                  {account.shopStatus.toUpperCase()}
                </AppText>
              ) : null}
            </View>
            {account.shopAddress ? (
              <View style={styles.metaLine}>
                <Ionicons name="navigate-outline" size={13} color={theme.colors.textMuted} />
                <AppText
                  variant="micro"
                  color="secondary"
                  numberOfLines={1}
                  style={styles.metaText}
                >
                  {account.shopAddress}
                </AppText>
              </View>
            ) : null}
            <View style={styles.metaLine}>
              <Ionicons
                name={account.hasLocation ? 'location-outline' : 'alert-circle-outline'}
                size={13}
                color={
                  account.hasLocation
                    ? theme.colors.status.success.solid
                    : theme.colors.status.warning.solid
                }
              />
              <AppText variant="micro" color="secondary" numberOfLines={1} style={styles.metaText}>
                {account.hasLocation
                  ? `${account.locationLabel} · Registered shop GPS`
                  : 'Shop location not configured'}
              </AppText>
            </View>
          </>
        ) : account.role === 'customer' ? (
          <>
            <View style={styles.metaLine}>
              <Ionicons name="id-card-outline" size={13} color={theme.colors.textMuted} />
              <AppText variant="micro" color="secondary" numberOfLines={1} style={styles.metaText}>
                {getCodeLabel('customer')}: {account.accountCode}
              </AppText>
            </View>
            <View style={styles.metaLine}>
              <Ionicons
                name={account.locationSharingEnabled ? 'location-outline' : 'lock-closed-outline'}
                size={13}
                color={
                  account.locationSharingEnabled
                    ? theme.colors.status.info.solid
                    : theme.colors.status.warning.solid
                }
              />
              <AppText variant="micro" color="secondary" numberOfLines={1} style={styles.metaText}>
                {account.locationSharingEnabled
                  ? `${account.locationLabel} · Exact location shared`
                  : 'Sharing off · Privacy preserved'}
              </AppText>
            </View>
            <View style={styles.metaLine}>
              <Ionicons name="calendar-outline" size={13} color={theme.colors.textMuted} />
              <AppText variant="micro" color="muted" numberOfLines={1} style={styles.metaText}>
                {updatedStr
                  ? `Location updated: ${updatedStr}`
                  : `Registered: ${formatAccountRegistrationDate(account.createdAt)}`}
              </AppText>
            </View>
          </>
        ) : (
          <>
            {account.shopName ? (
              <View style={styles.metaLine}>
                <Ionicons name="storefront-outline" size={13} color={theme.colors.textMuted} />
                <AppText
                  variant="micro"
                  weight="600"
                  color="primary"
                  numberOfLines={1}
                  style={styles.metaText}
                >
                  Shop: {account.shopName}
                </AppText>
              </View>
            ) : null}
            <View style={styles.metaLine}>
              <Ionicons
                name={account.hasLocation ? 'location-outline' : 'alert-circle-outline'}
                size={13}
                color={
                  account.hasLocation
                    ? theme.colors.status.success.solid
                    : theme.colors.status.warning.solid
                }
              />
              <AppText variant="micro" color="secondary" numberOfLines={1} style={styles.metaText}>
                {account.locationLabel}
              </AppText>
            </View>
            <View style={styles.metaLine}>
              <Ionicons name="calendar-outline" size={13} color={theme.colors.textMuted} />
              <AppText variant="micro" color="muted" numberOfLines={1} style={styles.metaText}>
                Registered: {formatAccountRegistrationDate(account.createdAt)}
              </AppText>
            </View>
          </>
        )}
      </View>

      <View style={styles.footerRow}>
        <Button
          label="View Details"
          variant="outline"
          size="sm"
          icon="eye-outline"
          onPress={onViewDetails}
          fullWidth
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  identityRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  avatarImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2
  },
  nameCol: {
    flex: 1,
    minWidth: 0
  },
  roleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2
  },
  roleDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  metaBlock: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    gap: 3
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  metaText: {
    flex: 1
  },
  footerRow: {
    marginTop: 9
  }
});
