import React, { useEffect, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import { Profile, Shop } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  DetailRow,
  ErrorBanner,
  Screen,
  SectionCard,
  showConfirmDialog,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT
} from '@quickcut/ui';
import type { StaffNumbers } from '../../services/staffShopService';
import {
  formatRoleLabel,
  getShopOperationalStatus,
  validateAndNormalizePhone
} from '../../utils/staffFormat';
import { ProfileMetricsSection } from './ProfileMetricsSection';
import { ProfilePersonalSection } from './ProfilePersonalSection';

export interface ProfileScreenProps {
  userId: string;
  email: string;
  profile: Profile | null;
  assignedShop: Shop;
  staffRole: string;
  myBarberIsActive: boolean;
  shopStaffCreatedAt: string | null;
  isQueuePaused: boolean;
  staffReferralCode: string | null;
  referralCount: number;
  staffNumbers: StaffNumbers;
  stationError?: string | null;
  onRetryLoadShop?: () => void;
  onUpdateProfile: (updates: { full_name: string; phone: string | null }) => Promise<boolean>;
  onOpenSwitchShop: () => void;
  onSignOut: () => void;
}

export function ProfileScreen({
  userId,
  email,
  profile,
  assignedShop,
  staffRole,
  myBarberIsActive,
  shopStaffCreatedAt,
  isQueuePaused,
  staffReferralCode,
  referralCount,
  staffNumbers,
  stationError,
  onRetryLoadShop,
  onUpdateProfile,
  onOpenSwitchShop,
  onSignOut
}: ProfileScreenProps) {
  const displayName = profile?.full_name?.trim() || email.split('@')[0] || 'Barber';

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) {
      setNameInput(displayName);
      setPhoneInput(profile?.phone || '');
      setFormError(null);
    }
  }, [displayName, editing, profile?.phone]);

  const handleStartEdit = () => {
    setNameInput(displayName);
    setPhoneInput(profile?.phone || '');
    setFormError(null);
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setNameInput(displayName);
    setPhoneInput(profile?.phone || '');
    setFormError(null);
    setEditing(false);
  };

  const handleSave = async () => {
    const trimmedName = nameInput.trim();
    if (trimmedName.length < 2) {
      setFormError('Full name must be at least 2 characters.');
      return;
    }

    const phoneCheck = validateAndNormalizePhone(phoneInput);
    if (!phoneCheck.valid) {
      setFormError(phoneCheck.error || 'Invalid phone number.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const ok = await onUpdateProfile({
        full_name: trimmedName,
        phone: phoneCheck.normalized
      });
      if (ok) {
        setEditing(false);
      } else {
        setFormError('Could not update profile. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleShareStaffId = async () => {
    try {
      await Share.share({ message: userId });
    } catch {
      Alert.alert('Share Failed', 'Could not open share sheet for Staff ID.');
    }
  };

  const handleShareReferral = async () => {
    if (!staffReferralCode) return;
    try {
      await Share.share({
        message: `Join QuickCut using my referral code ${staffReferralCode} at ${assignedShop.name}!`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share sheet.');
    }
  };

  const handleLogOutPress = () => {
    showConfirmDialog({
      title: 'Log Out',
      message: 'Are you sure you want to log out of your staff station?',
      confirmLabel: 'Log Out',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onSignOut
    });
  };

  const shopStatus = getShopOperationalStatus(assignedShop, isQueuePaused);
  const shopStatusLabel =
    shopStatus === 'closed' ? 'Closed' : shopStatus === 'paused' ? 'Paused' : 'Open';

  const hoursLabel =
    assignedShop.opening_time && assignedShop.closing_time
      ? `${assignedShop.opening_time.slice(0, 5)} – ${assignedShop.closing_time.slice(0, 5)}`
      : 'Not set';

  return (
    <Screen scroll bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}>
      {stationError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={stationError} onRetry={onRetryLoadShop} />
        </View>
      ) : null}

      {/* Identity Card */}
      <Card style={[styles.identityCard, styles.sectionGap]}>
        <Avatar name={displayName} size="lg" variant="ink" />
        <AppText variant="heading" weight="800">
          {displayName}
        </AppText>
        <View style={styles.badgesRow}>
          <StatusPill label={formatRoleLabel(staffRole)} tone="accent" icon="cut-outline" />
          <StatusPill
            label={myBarberIsActive ? 'Active' : 'Inactive'}
            tone={myBarberIsActive ? 'success' : 'neutral'}
          />
        </View>
      </Card>

      <View style={styles.sectionGap}>
        <ProfilePersonalSection
          displayName={displayName}
          email={email}
          phone={profile?.phone}
          userId={userId}
          profileCreatedAt={profile?.created_at}
          shopStaffCreatedAt={shopStaffCreatedAt}
          editing={editing}
          nameInput={nameInput}
          onChangeName={setNameInput}
          phoneInput={phoneInput}
          onChangePhone={setPhoneInput}
          saving={saving}
          formError={formError}
          onStartEdit={handleStartEdit}
          onCancelEdit={handleCancelEdit}
          onSave={handleSave}
          onShareStaffId={handleShareStaffId}
        />
      </View>

      <View style={styles.sectionGap}>
        <SectionCard title="Shop details">
          <DetailRow label="Shop name" icon="storefront-outline" value={assignedShop.name} />
          <DetailRow label="Address" icon="location-outline" value={assignedShop.address} />
          <DetailRow label="Phone" icon="call-outline" value={assignedShop.phone || 'Not set'} />
          <DetailRow label="Hours" icon="time-outline" value={hoursLabel} />
          <DetailRow label="Queue status" icon="pulse-outline" value={shopStatusLabel} isLast />
        </SectionCard>
      </View>

      <View style={styles.sectionGap}>
        <ProfileMetricsSection
          staffNumbers={staffNumbers}
          referralCount={referralCount}
          staffReferralCode={staffReferralCode}
          onShareReferral={handleShareReferral}
        />
      </View>

      <View style={styles.actionsGap}>
        <Button
          label="Change shop with owner code"
          variant="outline"
          icon="key-outline"
          fullWidth
          onPress={onOpenSwitchShop}
        />
        <Button
          label="Log Out"
          variant="danger"
          icon="log-out-outline"
          fullWidth
          onPress={handleLogOutPress}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 16
  },
  identityCard: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 20
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  actionsGap: {
    gap: 10
  }
});
