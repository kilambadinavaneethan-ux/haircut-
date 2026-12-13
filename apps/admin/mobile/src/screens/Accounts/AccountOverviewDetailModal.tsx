import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import {
  AppText,
  Avatar,
  Button,
  Card,
  DetailRow,
  ModalSheet,
  StatusPill,
  useTheme
} from '@quickcut/ui';
import {
  type AdminMapAccountItem,
  formatAccountRegistrationDate,
  getRolePinVisual
} from '../../utils/accountMapUtils';

interface AccountOverviewDetailModalProps {
  account: AdminMapAccountItem | null;
  onClose: () => void;
  onOpenDirectoryForAccount?: (account: AdminMapAccountItem) => void;
}

function getLocationSourceSummary(source: AdminMapAccountItem['locationSource']): string {
  switch (source) {
    case 'shop_registered':
      return 'Registered Business Shop Location';
    case 'shop_assigned':
      return 'Assigned Workplace Shop Location';
    case 'customer_shared':
      return 'Opt-in Exact GPS Location';
    default:
      return 'Not Shared / Not Configured';
  }
}

export function AccountOverviewDetailModal({
  account,
  onClose,
  onOpenDirectoryForAccount
}: AccountOverviewDetailModalProps) {
  const theme = useTheme();
  const [imgFailed, setImgFailed] = useState(false);

  if (!account) {
    return null;
  }

  const roleVisual = getRolePinVisual(account.role);
  const hasAvatarUri = Boolean(
    account.avatarUrl && /^https?:\/\//i.test(account.avatarUrl) && !imgFailed
  );
  const stateTone =
    account.accountState === 'active'
      ? 'success'
      : account.accountState === 'suspended'
        ? 'danger'
        : 'warning';

  return (
    <ModalSheet
      visible={!!account}
      onClose={onClose}
      title="Account Details"
      subtitle="Account directory overview and authorized location metadata."
      footer={
        <View style={styles.footerBtns}>
          {onOpenDirectoryForAccount ? (
            <Button
              label="Manage in List"
              variant="primary"
              icon="create-outline"
              onPress={() => {
                onClose();
                onOpenDirectoryForAccount(account);
              }}
              style={styles.flexBtn}
            />
          ) : null}
          <Button
            label="Close"
            variant="outline"
            onPress={onClose}
            style={onOpenDirectoryForAccount ? styles.flexBtn : undefined}
            fullWidth={!onOpenDirectoryForAccount}
          />
        </View>
      }
    >
      <Card muted padding={14} style={styles.heroCard}>
        <View style={styles.heroRow}>
          {hasAvatarUri ? (
            <Image
              source={{ uri: account.avatarUrl! }}
              style={[styles.avatarImg, { borderColor: roleVisual.color }]}
              onError={() => setImgFailed(true)}
            />
          ) : (
            <Avatar
              name={account.fullName}
              size="lg"
              variant={account.role === 'admin' ? 'ink' : 'accent'}
            />
          )}

          <View style={styles.heroTextCol}>
            <AppText variant="subheading" weight="800" color="primary">
              {account.fullName}
            </AppText>
            <View style={styles.pillsRow}>
              <StatusPill label={roleVisual.label.toUpperCase()} tone={roleVisual.tone} />
              <StatusPill
                label={account.accountState.replace(/_/g, ' ').toUpperCase()}
                tone={stateTone}
              />
            </View>
          </View>
        </View>
      </Card>

      <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
        <DetailRow label="Role" value={roleVisual.label} />
        <DetailRow label="Account ID" value={account.accountCode} />
        {account.shopName ? (
          <DetailRow
            label="Shop Name"
            value={
              account.branchIndex
                ? `${account.shopName} (Branch ${account.branchIndex} of ${account.branchCount})`
                : account.shopName
            }
          />
        ) : null}
        {account.shopStatus ? (
          <DetailRow label="Shop Status" value={account.shopStatus.toUpperCase()} />
        ) : null}
        {account.shopAddress ? (
          <DetailRow label="Shop Address" value={account.shopAddress} />
        ) : null}
        <DetailRow label="Area / City" value={account.locationLabel} />
        <DetailRow
          label="Location Sharing"
          value={
            account.role === 'customer'
              ? account.locationSharingEnabled
                ? 'Enabled (Exact)'
                : 'Disabled (Private)'
              : getLocationSourceSummary(account.locationSource)
          }
        />
        {account.locationUpdatedAt ? (
          <DetailRow
            label="Location Updated"
            value={new Date(account.locationUpdatedAt).toLocaleString()}
          />
        ) : null}
        <DetailRow
          label="Map Pin Status"
          value={account.hasLocation ? 'Displayed on Accounts Map' : 'Not Plotted on Map'}
        />
        <DetailRow label="Registered" value={formatAccountRegistrationDate(account.createdAt)} />
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    marginBottom: 14
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  avatarImg: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2
  },
  heroTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 6
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  detailsBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 6
  },
  footerBtns: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
