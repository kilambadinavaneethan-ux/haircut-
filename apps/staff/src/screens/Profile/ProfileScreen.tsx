import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Share, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language, type MyProfessionalProfileState, Profile, Shop } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  WebsiteLink,
  Card,
  DetailRow,
  ErrorBanner,
  Screen,
  SectionCard,
  showConfirmDialog,
  StatusPill,
  useTabBarHeight,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { MyAttendanceSheet } from '../../components/MyAttendanceSheet';
import { StaffJoiningRequestsSheet } from '../../components/StaffJoiningRequestsSheet';
import { StaffPrivacySettingsSheet } from '../../components/StaffPrivacySettingsSheet';
import { fetchMyProfessionalProfile } from '../../services/staffProfessionalService';
import { fetchStaffBreakHistory } from '../../services/staffQueueService';
import type { StaffNumbers } from '../../services/staffShopService';
import {
  formatRoleLabel,
  formatShortDate,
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
  myBarberName?: string | null;
  myBarberIsActive: boolean;
  hasActiveInChair?: boolean;
  shopStaffCreatedAt: string | null;
  isQueuePaused: boolean;
  staffReferralCode: string | null;
  referralCount: number;
  staffNumbers: StaffNumbers;
  autoRefreshQueue: boolean;
  notificationsEnabled: boolean;
  language: Language;
  stationError?: string | null;
  onRetryLoadShop?: () => void;
  onUpdateProfile: (updates: { full_name: string; phone: string | null }) => Promise<boolean>;
  onToggleAutoRefresh: (enabled: boolean) => void;
  onToggleNotifications: (enabled: boolean) => void;
  onChangeLanguage: (lang: Language) => void;
  onOpenSwitchShop: () => void;
  onLeaveShop: () => void | Promise<void>;
  onSignOut: () => void;
}

function getSalonTypeLabel(salonType: string | null | undefined): string {
  switch (salonType) {
    case 'mens':
      return "Men's Salon";
    case 'womens':
      return "Women's Salon";
    case 'unisex':
      return 'Unisex Salon';
    default:
      return 'Salon';
  }
}

export function ProfileScreen({
  userId,
  email,
  profile,
  assignedShop,
  staffRole,
  myBarberName,
  myBarberIsActive,
  hasActiveInChair = false,
  shopStaffCreatedAt,
  isQueuePaused,
  staffReferralCode,
  referralCount,
  staffNumbers,
  autoRefreshQueue,
  notificationsEnabled,
  language,
  stationError,
  onRetryLoadShop,
  onUpdateProfile,
  onToggleAutoRefresh,
  onToggleNotifications,
  onChangeLanguage,
  onOpenSwitchShop,
  onLeaveShop,
  onSignOut
}: ProfileScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const { display, change } = usePreferences();
  const displayName = profile?.full_name?.trim() || email.split('@')[0] || 'Barber';

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [breaks, setBreaks] = useState<
    { id: string; kind: string; started_at: string; ended_at: string | null }[]
  >([]);
  const [profProfile, setProfProfile] = useState<MyProfessionalProfileState | null>(null);
  const [joiningSheetOpen, setJoiningSheetOpen] = useState(false);
  const [privacySheetOpen, setPrivacySheetOpen] = useState(false);
  const [attendanceSheetOpen, setAttendanceSheetOpen] = useState(false);

  const loadProfessionalProfile = useCallback(async () => {
    const res = await fetchMyProfessionalProfile();
    if (res.success && res.profile) {
      setProfProfile(res.profile);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void fetchStaffBreakHistory(userId, assignedShop.id).then(rows => {
      if (alive) setBreaks(rows);
    });
    void loadProfessionalProfile();
    return () => {
      alive = false;
    };
  }, [userId, assignedShop.id, loadProfessionalProfile]);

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

  const handleCopyWorkerId = async () => {
    const code = profProfile?.professional_code;
    if (!code) return;
    trimlyAlert('Trimmly Worker ID', code, [
      { text: 'Share / Copy', onPress: () => void Share.share({ message: code }) },
      { text: 'Close', style: 'cancel' }
    ]);
  };

  const handleShareStaffId = async () => {
    const code = profProfile?.professional_code;
    if (!code) return;
    try {
      await Share.share({
        message: `My Trimmly Worker ID: ${code} (${displayName})`
      });
    } catch {
      trimlyAlert('Share Failed', 'Could not open share sheet for Worker ID.');
    }
  };

  const handleShareReferral = async () => {
    if (!staffReferralCode) return;
    try {
      await Share.share({
        message: `Join Trimmly using my referral code ${staffReferralCode} at ${assignedShop.name}!`
      });
    } catch {
      trimlyAlert('Share Failed', 'Could not open share sheet.');
    }
  };

  const handleLeaveShopPress = () => {
    if (hasActiveInChair) {
      trimlyAlert(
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

  const specializationLabel = formatRoleLabel(staffRole);
  const assignedChairLabel = myBarberName ? myBarberName : 'Not assigned';

  return (
    <Screen scroll bottomPadding={tabBarHeight + 24} edges={['left', 'right']}>
      {stationError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={stationError} onRetry={onRetryLoadShop} />
        </View>
      ) : null}

      {/* Staff Header Card */}
      <Card style={[styles.identityCard, styles.sectionGap]}>
        <Avatar name={displayName} size="lg" variant="ink" />
        <AppText variant="heading" weight="800">
          {displayName}
        </AppText>
        <View style={styles.badgesRow}>
          <StatusPill label={specializationLabel} tone="accent" icon="cut-outline" />
          <StatusPill
            label={myBarberIsActive ? 'Active' : 'Inactive'}
            tone={myBarberIsActive ? 'success' : 'neutral'}
          />
        </View>
      </Card>

      {/* 1. PERSONAL INFORMATION */}
      <View style={styles.sectionGap}>
        <ProfilePersonalSection
          displayName={displayName}
          email={email}
          phone={profile?.phone}
          workerId={profProfile?.professional_code ?? null}
          specialization={specializationLabel}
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
          onCopyWorkerId={() => void handleCopyWorkerId()}
          onShareStaffId={() => void handleShareStaffId()}
        />
      </View>

      {/* 2. SALON INFORMATION */}
      <View style={styles.sectionGap}>
        <SectionCard title="Salon Information">
          <DetailRow label="Salon name" icon="storefront-outline" value={assignedShop.name} />
          <DetailRow
            label="Salon type"
            icon="people-outline"
            value={`${getSalonTypeLabel(assignedShop.salon_type)} · ${shopStatusLabel}`}
          />
          <DetailRow label="Salon address" icon="location-outline" value={assignedShop.address} />
          <DetailRow label="Assigned chair" icon="person-outline" value={assignedChairLabel} />
          <DetailRow label="Working hours" icon="time-outline" value={hoursLabel} />
          <DetailRow
            label="Joining date"
            icon="calendar-outline"
            value={formatShortDate(shopStaffCreatedAt)}
            isLast
          />
          <View style={styles.directionsWrap}>
            <Button
              label="Directions"
              variant="outline"
              size="sm"
              icon="navigate-outline"
              onPress={handleOpenWorkplaceDirections}
            />
          </View>
        </SectionCard>
      </View>

      {/* 3. MY PERFORMANCE */}
      <View style={styles.sectionGap}>
        <ProfileMetricsSection
          staffNumbers={staffNumbers}
          referralCount={referralCount}
          staffReferralCode={staffReferralCode}
          breaks={breaks}
          myBarberIsActive={myBarberIsActive}
          onShareReferral={handleShareReferral}
        />
      </View>

      {/* 4. SETTINGS */}
      <View style={styles.sectionGap}>
        <SectionCard title="Settings">
          {/* My Attendance */}
          <Pressable
            onPress={() => setAttendanceSheetOpen(true)}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="time-outline" size={20} color={theme.colors.accent} />
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600">
                My Attendance
              </AppText>
              <AppText variant="caption" color="secondary">
                Shift history, holidays, overtime &amp; corrections
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          {/* Joining Requests */}
          <Pressable
            onPress={() => setJoiningSheetOpen(true)}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="mail-outline" size={20} color={theme.colors.accent} />
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600">
                Joining Requests
              </AppText>
              <AppText variant="caption" color="secondary">
                Salon invitations &amp; profile access requests
              </AppText>
            </View>
            {(profProfile?.pending_joining_requests ?? 0) +
              (profProfile?.pending_access_requests ?? 0) >
            0 ? (
              <StatusPill
                label={String(
                  (profProfile?.pending_joining_requests ?? 0) +
                    (profProfile?.pending_access_requests ?? 0)
                )}
                tone="warning"
              />
            ) : null}
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          {/* Privacy Settings */}
          <Pressable
            onPress={() => setPrivacySheetOpen(true)}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={theme.colors.textSecondary}
            />
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600">
                Privacy Settings
              </AppText>
              <AppText variant="caption" color="secondary">
                {profProfile?.is_discoverable
                  ? 'Discoverable by Worker ID'
                  : 'Profile hidden from Worker ID search'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          {/* Language */}
          <Pressable
            onPress={() => onChangeLanguage(language === 'en' ? 'ta' : 'en')}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="language-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600">
                Language
              </AppText>
              <AppText variant="caption" color="secondary">
                {language === 'ta' ? 'தமிழ் (Tamil)' : 'English'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          {/* Notifications */}
          <View style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}>
            <Ionicons name="notifications-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600">
                Notifications
              </AppText>
              <AppText variant="caption" color="secondary">
                {notificationsEnabled ? 'Queue & appointment alerts on' : 'Muted'}
              </AppText>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={onToggleNotifications}
              accessibilityLabel="Notifications"
              trackColor={{
                false: theme.colors.borderStrong,
                true: theme.colors.ink
              }}
              thumbColor={theme.colors.surface}
            />
          </View>

          {/* Auto refresh */}
          <View style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}>
            <Ionicons name="sync-outline" size={20} color={theme.colors.textSecondary} />
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600">
                Auto refresh
              </AppText>
              <AppText variant="caption" color="secondary">
                {autoRefreshQueue ? 'On · every 15s + Realtime' : 'Off · manual refresh'}
              </AppText>
            </View>
            <Switch
              value={autoRefreshQueue}
              onValueChange={onToggleAutoRefresh}
              accessibilityLabel="Auto refresh queue"
              trackColor={{
                false: theme.colors.borderStrong,
                true: theme.colors.ink
              }}
              thumbColor={theme.colors.surface}
            />
          </View>

          {/* Appearance */}
          <Pressable
            onPress={() => change({ mode: display.mode === 'light' ? 'dark' : 'light' })}
            style={styles.listRowNoBorder}
          >
            <Ionicons
              name={display.mode === 'light' ? 'moon-outline' : 'sunny-outline'}
              size={20}
              color={theme.colors.textSecondary}
            />
            <View style={styles.settingTextCol}>
              <AppText variant="body" weight="600">
                Appearance
              </AppText>
              <AppText variant="caption" color="secondary">
                {display.mode === 'dark' ? 'Dark mode' : 'Light mode'}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </SectionCard>
      </View>

      {/* 5. ACCOUNT */}
      <View style={styles.sectionGap}>
        <SectionCard title="Account">
          <WebsiteLink page="help" label="Trimmly help centre" />
          <Pressable
            onPress={onOpenSwitchShop}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="key-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.accountLabel}>
              Join Another Shop
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={handleLeaveShopPress}
            style={[styles.listRow, { borderBottomColor: theme.colors.borderSubtle }]}
          >
            <Ionicons name="exit-outline" size={20} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.accountLabel}>
              Leave Shop
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          <Pressable onPress={handleLogOutPress} style={styles.listRowNoBorder}>
            <Ionicons name="log-out-outline" size={20} color={theme.colors.status.danger.solid} />
            <AppText variant="body" weight="600" color="danger" style={styles.accountLabel}>
              Logout
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.status.danger.solid} />
          </Pressable>
        </SectionCard>
      </View>

      <StaffJoiningRequestsSheet
        visible={joiningSheetOpen}
        currentShopName={assignedShop.name}
        hasActiveInChair={hasActiveInChair}
        onClose={() => setJoiningSheetOpen(false)}
        onChanged={joinedNewShop => {
          void loadProfessionalProfile();
          if (joinedNewShop) {
            onRetryLoadShop?.();
          }
        }}
      />

      <StaffPrivacySettingsSheet
        visible={privacySheetOpen}
        profile={profProfile}
        onClose={() => setPrivacySheetOpen(false)}
        onUpdated={next => setProfProfile(next)}
      />

      <MyAttendanceSheet
        visible={attendanceSheetOpen}
        onClose={() => setAttendanceSheetOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 14
  },
  identityCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  directionsWrap: {
    marginTop: 8,
    alignSelf: 'flex-start'
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  listRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 48
  },
  settingTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  accountLabel: {
    flex: 1
  }
});
