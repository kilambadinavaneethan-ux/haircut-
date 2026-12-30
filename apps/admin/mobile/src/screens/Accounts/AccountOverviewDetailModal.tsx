import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import {
  type AdminSubrole,
  classifyCustomerGender,
  type CustomerWallet,
  getAdminWalletCapabilities,
  type Profile,
  type Shop
} from '@quickcut/shared';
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
import { type AdminBarberItem, type AdminShopStaffItem } from '../../constants/admin';
import {
  type CustomerAccountDetailStats,
  fetchCustomerAccountDetails
} from '../../services/adminAccountsService';
import { fetchCustomerWalletForAccountModal } from '../../services/adminWalletService';
import {
  type AdminMapAccountItem,
  formatAccountRegistrationDate,
  formatRelativeTimeShort,
  getRolePinVisual
} from '../../utils/accountMapUtils';

interface AccountOverviewDetailModalProps {
  account: AdminMapAccountItem | null;
  profile?: Profile | null;
  currentAdminId?: string;
  currentAdminScope?: AdminSubrole | string | null;
  shops?: Shop[];
  barbers?: AdminBarberItem[];
  shopStaff?: AdminShopStaffItem[];
  referralCounts?: Record<string, number>;
  onClose: () => void;
  onViewOnMap?: (account: AdminMapAccountItem) => void;
  onEditRole?: (profile: Profile) => void;
  onManageAccess?: (profile: Profile) => void;
  onViewWalletDetails?: () => void;
}

function getLocationAvailabilityLabel(account: AdminMapAccountItem): string {
  if (account.role === 'customer') {
    return account.locationSharingEnabled
      ? 'Approximate location shared'
      : 'Location sharing disabled';
  }
  if (account.locationSource === 'shop_registered') return 'Salon location';
  if (account.locationSource === 'shop_assigned') return 'Assigned salon location';
  return 'Location unavailable';
}

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export function AccountOverviewDetailModal({
  account,
  profile,
  currentAdminId,
  currentAdminScope,
  shops = [],
  barbers = [],
  shopStaff = [],
  referralCounts = {},
  onClose,
  onViewOnMap,
  onEditRole,
  onManageAccess,
  onViewWalletDetails
}: AccountOverviewDetailModalProps) {
  const theme = useTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const [customerStats, setCustomerStats] = useState<CustomerAccountDetailStats | null>(null);
  const [loadingCustomerStats, setLoadingCustomerStats] = useState(false);
  const [customerWallet, setCustomerWallet] = useState<CustomerWallet | null>(null);
  const [loadingWallet, setLoadingWallet] = useState(false);

  const walletCaps = getAdminWalletCapabilities(currentAdminScope);
  const canSeeWalletStatus = walletCaps.canViewDirectory || walletCaps.canViewWalletStatusOnly;
  const canSeeWalletBalances = walletCaps.canViewDirectory;

  useEffect(() => {
    setImgFailed(false);
    if (!account || account.role !== 'customer') {
      setCustomerStats(null);
      setCustomerWallet(null);
      return;
    }
    let alive = true;
    setLoadingCustomerStats(true);
    void fetchCustomerAccountDetails(account.id)
      .then(res => {
        if (alive) setCustomerStats(res);
      })
      .catch(() => {
        if (alive) setCustomerStats(null);
      })
      .finally(() => {
        if (alive) setLoadingCustomerStats(false);
      });

    if (canSeeWalletStatus) {
      setLoadingWallet(true);
      void fetchCustomerWalletForAccountModal(account.id)
        .then(w => {
          if (alive) setCustomerWallet(w);
        })
        .catch(() => {
          if (alive) setCustomerWallet(null);
        })
        .finally(() => {
          if (alive) setLoadingWallet(false);
        });
    } else {
      setCustomerWallet(null);
    }

    return () => {
      alive = false;
    };
  }, [account, canSeeWalletStatus]);

  if (!account) {
    return (
      <ModalSheet visible={false} onClose={onClose} title="Account Details">
        <View />
      </ModalSheet>
    );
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

  const genderBucket = classifyCustomerGender(profile?.gender ?? account.gender);
  const genderLabel =
    genderBucket === 'male' ? 'Male' : genderBucket === 'female' ? 'Female' : 'Unspecified';
  const phoneDisplay = profile?.phone || account.phone || 'Not provided';
  const isCurrentAdmin = currentAdminId === account.id;

  // Owner real stats
  const ownerShops = account.role === 'owner' ? shops.filter(s => s.owner_id === account.id) : [];
  const ownerShopIds = new Set(ownerShops.map(s => s.id));
  const ownerStaffCount =
    account.role === 'owner' ? barbers.filter(b => ownerShopIds.has(b.shop_id)).length : 0;

  // Staff real stats
  const linkedBarber =
    account.role === 'staff' ? barbers.find(b => b.user_id === account.id) : undefined;
  const linkedStaff =
    account.role === 'staff' ? shopStaff.find(s => s.user_id === account.id) : undefined;
  const staffShop =
    linkedBarber?.shop ||
    linkedStaff?.shop ||
    (linkedStaff?.shop_id ? shops.find(s => s.id === linkedStaff.shop_id) : undefined);
  const staffCode = linkedBarber?.referral_code || profile?.referral_code || account.accountCode;
  const staffReferrals = referralCounts[account.id] || referralCounts[staffCode] || 0;

  const updatedRel = formatRelativeTimeShort(account.locationUpdatedAt);

  return (
    <ModalSheet
      visible={!!account}
      onClose={onClose}
      title="Account Details"
      subtitle={`${roleVisual.label} · ${account.accountCode}`}
      footer={
        <View style={styles.footerBtns}>
          {profile && onEditRole ? (
            <Button
              label="Edit Role"
              variant="outline"
              onPress={() => {
                onClose();
                onEditRole(profile);
              }}
              style={styles.flexBtn}
            />
          ) : null}
          {profile && onManageAccess && !isCurrentAdmin ? (
            <Button
              label="Manage Access"
              variant="primary"
              icon="lock-closed-outline"
              onPress={() => {
                onClose();
                onManageAccess(profile);
              }}
              style={styles.flexBtn}
            />
          ) : (
            <Button label="Close" variant="outline" onPress={onClose} style={styles.flexBtn} />
          )}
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
              {isCurrentAdmin ? ' (You)' : ''}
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

      {/* PERSONAL INFORMATION */}
      <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
        PERSONAL INFORMATION
      </AppText>
      <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
        <DetailRow label="Full Name" value={account.fullName} />
        <DetailRow label="Trimmly ID" value={account.accountCode} />
        <DetailRow label="Account Type" value={roleVisual.label} />
        {account.role === 'customer' || profile?.gender ? (
          <DetailRow label="Gender" value={genderLabel} />
        ) : null}
        <DetailRow label="Phone" value={phoneDisplay} />
        <DetailRow
          label="Account Status"
          value={account.accountState.replace(/_/g, ' ').toUpperCase()}
        />
        <DetailRow
          label="Registered"
          value={formatAccountRegistrationDate(account.createdAt)}
          isLast
        />
      </View>

      {/* LOCATION INFORMATION */}
      <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
        LOCATION INFORMATION
      </AppText>
      <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
        <DetailRow label="Area / Address" value={account.shopAddress || account.locationLabel} />
        <DetailRow label="Location Status" value={getLocationAvailabilityLabel(account)} />
        {account.role === 'customer' && account.hasLocation ? (
          <DetailRow label="Accuracy" value="Approximate neighborhood (~1.1 km)" />
        ) : null}
        {updatedRel ? <DetailRow label="Last Updated" value={updatedRel} /> : null}
        <DetailRow
          label="Map Status"
          value={account.hasLocation ? 'Displayed on Accounts Map' : 'Location unavailable'}
          isLast
        />
      </View>

      {account.hasLocation && onViewOnMap ? (
        <Button
          label="View on Map"
          variant="outline"
          size="sm"
          icon="map-outline"
          onPress={() => {
            onClose();
            onViewOnMap(account);
          }}
          style={styles.mapBtn}
        />
      ) : null}

      {/* ROLE-SPECIFIC INFORMATION */}
      {account.role === 'customer' ? (
        <>
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
            CUSTOMER INFORMATION
          </AppText>
          {loadingCustomerStats ? (
            <ActivityIndicator size="small" color={theme.colors.accent} style={styles.loader} />
          ) : customerStats ? (
            <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
              <DetailRow label="Total Bookings" value={String(customerStats.totalBookings)} />
              <DetailRow
                label="Completed Services"
                value={String(customerStats.completedBookings)}
              />
              <DetailRow
                label="Cancelled Bookings"
                value={String(customerStats.cancelledBookings)}
              />
              <DetailRow label="No-Shows" value={String(customerStats.noShowBookings)} />
              <DetailRow
                label="Current Queue Status"
                value={
                  customerStats.activeBookings > 0
                    ? `${customerStats.activeBookings} active`
                    : 'Not in queue'
                }
              />
              <DetailRow
                label="Convenience Fees Paid"
                value={formatInr(customerStats.totalFeesPaise)}
                isLast
              />
            </View>
          ) : null}

          {canSeeWalletStatus ? (
            <>
              <AppText
                variant="caption"
                weight="700"
                color="secondary"
                style={styles.sectionHeader}
              >
                TRIMMLY WALLET
              </AppText>
              {loadingWallet ? (
                <ActivityIndicator size="small" color={theme.colors.accent} style={styles.loader} />
              ) : (
                <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
                  {canSeeWalletBalances ? (
                    <>
                      <DetailRow
                        label="Available Cash"
                        value={formatInr(customerWallet?.cash_paise ?? 0)}
                      />
                      <DetailRow
                        label="Available Credits"
                        value={formatInr(customerWallet?.credits_paise ?? 0)}
                      />
                      <DetailRow
                        label="Total Balance"
                        value={formatInr(
                          (customerWallet?.cash_paise ?? 0) + (customerWallet?.credits_paise ?? 0)
                        )}
                      />
                    </>
                  ) : null}
                  <DetailRow
                    label="Wallet Status"
                    value={(customerWallet?.status ?? 'not_created').toUpperCase()}
                    isLast={!canSeeWalletBalances || !onViewWalletDetails}
                  />
                  {canSeeWalletBalances && onViewWalletDetails ? (
                    <View style={{ padding: 10 }}>
                      <Button
                        label="View Wallet Details"
                        variant="outline"
                        size="sm"
                        icon="wallet-outline"
                        onPress={() => {
                          onClose();
                          onViewWalletDetails();
                        }}
                      />
                    </View>
                  ) : null}
                </View>
              )}
            </>
          ) : null}
        </>
      ) : null}

      {account.role === 'owner' ? (
        <>
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
            OWNER INFORMATION
          </AppText>
          <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
            <DetailRow label="Registered Salons" value={String(ownerShops.length)} />
            <DetailRow
              label="Approved Salons"
              value={String(ownerShops.filter(s => s.status === 'approved').length)}
            />
            <DetailRow
              label="Pending Salons"
              value={String(ownerShops.filter(s => s.status === 'pending').length)}
            />
            <DetailRow
              label="Suspended Salons"
              value={String(ownerShops.filter(s => s.status === 'suspended').length)}
            />
            <DetailRow label="Staff Count" value={String(ownerStaffCount)} isLast />
          </View>
        </>
      ) : null}

      {account.role === 'staff' ? (
        <>
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
            STAFF INFORMATION
          </AppText>
          <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
            <DetailRow
              label="Assigned Salon"
              value={staffShop?.name || account.shopName || 'Unassigned'}
            />
            <DetailRow label="Staff Code" value={staffCode} />
            <DetailRow
              label="Availability"
              value={
                linkedBarber ? (linkedBarber.is_active ? 'Available / Serving' : 'On Break') : '—'
              }
            />
            <DetailRow label="Referred Customers" value={String(staffReferrals)} isLast />
          </View>
        </>
      ) : null}

      {account.role === 'admin' ? (
        <>
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionHeader}>
            ADMIN INFORMATION
          </AppText>
          <View style={[styles.detailsBox, { borderColor: theme.colors.borderSubtle }]}>
            <DetailRow
              label="Admin Scope"
              value={(profile?.admin_scope || 'super_admin').replace(/_/g, ' ').toUpperCase()}
            />
            <DetailRow
              label="Account Status"
              value={account.accountState.replace(/_/g, ' ').toUpperCase()}
              isLast
            />
          </View>
        </>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    marginBottom: 10
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  avatarImg: {
    width: 56,
    height: 56,
    borderRadius: 28,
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
  sectionHeader: {
    marginTop: 12,
    marginBottom: 4
  },
  detailsBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginBottom: 4
  },
  mapBtn: {
    marginTop: 8
  },
  loader: {
    marginVertical: 12
  },
  footerBtns: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1,
    minHeight: 48
  }
});
