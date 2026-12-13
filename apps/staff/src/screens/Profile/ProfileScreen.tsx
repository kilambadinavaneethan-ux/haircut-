import { DisplaySettings } from '@quickcut/ui';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Share, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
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
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { fetchStaffBreakHistory } from '../../services/staffQueueService';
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
  hasActiveInChair?: boolean;
  shopStaffCreatedAt: string | null;
  isQueuePaused: boolean;
  staffReferralCode: string | null;
  referralCount: number;
  staffNumbers: StaffNumbers;
  autoRefreshQueue: boolean;
  stationError?: string | null;
  onRetryLoadShop?: () => void;
  onUpdateProfile: (updates: { full_name: string; phone: string | null }) => Promise<boolean>;
  onToggleAutoRefresh: (enabled: boolean) => void;
  onOpenSwitchShop: () => void;
  onLeaveShop: () => void | Promise<void>;
  onSignOut: () => void;
}

export function ProfileScreen({
  userId,
  email,
  profile,
  assignedShop,
  staffRole,
  myBarberIsActive,
  hasActiveInChair = false,
  shopStaffCreatedAt,
  isQueuePaused,
  staffReferralCode,
  referralCount,
  staffNumbers,
  autoRefreshQueue,
  stationError,
  onRetryLoadShop,
  onUpdateProfile,
  onToggleAutoRefresh,
  onOpenSwitchShop,
  onLeaveShop,
  onSignOut
}: ProfileScreenProps) {
  const theme = useTheme();
  const displayName = profile?.full_name?.trim() || email.split('@')[0] || 'Barber';

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [breaks, setBreaks] = useState<
    { id: string; kind: string; started_at: string; ended_at: string | null }[]
  >([]);

  useEffect(() => {
    let alive = true;
    void fetchStaffBreakHistory(userId, assignedShop.id).then(rows => {
      if (alive) setBreaks(rows);
    });
    return () => {
      alive = false;
    };
  }, [userId, assignedShop.id]);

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

  const handleLeaveShopPress = () => {
    if (hasActiveInChair) {
      Alert.alert(
        'Finish Active Service',
        'You cannot leave the shop while actively serving a customer in your chair.'
      );
      return;
    }
    showConfirmDialog({
      title: 'Leave Owner Shop',
      message: `Leave ${assignedShop.name}? Your staff account will stay active so you can join another shop anytime.`,
      confirmLabel: 'Leave Shop',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onLeaveShop
    });
  };

  const handleOpenWorkplaceDirections = () => {
    if (assignedShop.latitude != null && assignedShop.longitude != null) {
      const lat = assignedShop.latitude;
      const lng = assignedShop.longitude;
      const label = encodeURIComponent(assignedShop.name);
      const url =
        Platform.select({
          ios: `maps:0,0?q=${label}@${lat},${lng}`,
          android: `geo:0,0?q=${lat},${lng}(${label})`
        }) || `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
      void Linking.openURL(url).catch(() => undefined);
      return;
    }
    void Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${assignedShop.name} ${assignedShop.address}`)}`
    ).catch(() => undefined);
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
    <Screen scroll bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32} edges={['left', 'right']}>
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
          <Button
            label="Directions"
            variant="outline"
            size="sm"
            icon="navigate-outline"
            onPress={handleOpenWorkplaceDirections}
          />
        </SectionCard>
      </View>

      <View style={styles.sectionGap}>
        <SectionCard title="Break & shift history">
          {breaks.length === 0 ? (
            <AppText variant="caption" color="muted">
              No recent breaks or shift ends recorded.
            </AppText>
          ) : (
            breaks.slice(0, 5).map(b => (
              <AppText key={b.id} variant="caption" color="secondary">
                {b.kind === 'shift_end' ? 'Shift end' : 'Break'} ·{' '}
                {new Date(b.started_at).toLocaleString()}
                {b.ended_at ? ` → ${new Date(b.ended_at).toLocaleTimeString()}` : ' (Active)'}
              </AppText>
            ))
          )}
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

      <View style={styles.sectionGap}>
        <SectionCard title="Settings">
          <View style={styles.settingRow}>
            <View style={styles.settingIconWrap}>
              <Ionicons name="sync-outline" size={20} color={theme.colors.textSecondary} />
            </View>
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600" color="primary">
                Live queue auto-refresh
              </AppText>
              <AppText variant="caption" color="secondary">
                {autoRefreshQueue
                  ? 'On · updates queue & wait times every 15s (Realtime primary)'
                  : 'Off · pull down or tap refresh manually'}
              </AppText>
            </View>
            <Switch
              value={autoRefreshQueue}
              onValueChange={onToggleAutoRefresh}
              accessibilityLabel="Live queue auto-refresh every 15 seconds"
              trackColor={{
                false: theme.colors.borderStrong,
                true: theme.colors.ink
              }}
              thumbColor={theme.colors.surface}
            />
          </View>
        </SectionCard>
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
          label="Leave owner shop"
          variant="outline"
          icon="exit-outline"
          fullWidth
          onPress={handleLeaveShopPress}
        />
        <Button
          label="Log Out"
          variant="danger"
          icon="log-out-outline"
          fullWidth
          onPress={handleLogOutPress}
        />
      </View>
      <DisplaySettings />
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
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4
  },
  settingIconWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  settingTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  actionsGap: {
    gap: 10
  }
});
