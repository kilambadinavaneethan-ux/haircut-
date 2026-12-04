import React, { useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { Profile } from '@quickcut/shared';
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
import { updateUserProfile } from '../../services/profileService';
import { EditProfileModal } from './EditProfileModal';

interface ProfileScreenProps {
  profile: Profile | null;
  email?: string;
  profileError?: string | null;
  onRetryProfile?: () => void;
  onProfileUpdated?: (updatedProfile: Profile) => void;
  onBack?: () => void;
  onSignOut: () => void | Promise<void>;
}

export function ProfileScreen({
  profile,
  email,
  profileError,
  onRetryProfile,
  onProfileUpdated,
  onBack,
  onSignOut
}: ProfileScreenProps) {
  const theme = useTheme();
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [fullNameInput, setFullNameInput] = useState(profile?.full_name || '');
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);

  const handleOpenEdit = () => {
    setFullNameInput(profile?.full_name || '');
    setPhoneInput(profile?.phone || '');
    setEditModalVisible(true);
  };

  const handleSaveProfile = async () => {
    if (!profile?.id) return;
    setSaving(true);
    try {
      const updated = await updateUserProfile(profile.id, {
        fullName: fullNameInput,
        phone: phoneInput
      });
      onProfileUpdated?.(updated);
      setEditModalVisible(false);
      Alert.alert('Profile Updated', 'Your profile details have been successfully saved.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save profile';
      Alert.alert('Error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOutPress = () => {
    showConfirmDialog({
      title: 'Sign Out',
      message: 'Are you sure you want to log out of QuickCut?',
      confirmLabel: 'Sign Out',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onSignOut
    });
  };

  const displayName = profile?.full_name || 'Customer';

  return (
    <Screen scroll bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}>
      <View style={styles.headerArea}>
        {onBack ? (
          <View style={styles.backRow}>
            <Button
              label="Back to Barbershops"
              variant="ghost"
              size="sm"
              icon="arrow-back"
              onPress={onBack}
            />
          </View>
        ) : null}
        <AppText variant="title" weight="800">
          Customer Profile
        </AppText>
        <AppText variant="caption" color="secondary">
          Manage your account preferences and queue settings
        </AppText>
      </View>

      {profileError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={profileError} onRetry={onRetryProfile} />
        </View>
      ) : null}

      {/* Main Profile Card */}
      <Card style={[styles.profileCard, styles.sectionGap]}>
        <Avatar name={displayName} size="lg" variant="ink" />
        <AppText variant="heading" weight="800">
          {displayName}
        </AppText>
        <AppText variant="caption" color="secondary">
          {email || 'customer@quickcut.com'}
        </AppText>
        <StatusPill label="Verified Customer" tone="accent" icon="shield-checkmark-outline" />

        <View style={styles.detailsList}>
          <DetailRow
            icon="person-outline"
            label="Full Name"
            value={profile?.full_name || 'Not provided'}
            onPress={handleOpenEdit}
          />
          <DetailRow
            icon="call-outline"
            label="Phone Number"
            value={profile?.phone || 'Not provided'}
            onPress={handleOpenEdit}
          />
          <DetailRow
            icon="key-outline"
            label="Customer ID"
            value={profile?.id ? `${profile.id.slice(0, 18)}...` : 'Unknown'}
            selectable
            isLast
          />
        </View>
      </Card>

      {/* Preferences */}
      <View style={styles.sectionGap}>
        <SectionCard title="Preferences">
          <View style={[styles.prefRow, { borderBottomColor: theme.colors.borderSubtle }]}>
            <View style={styles.prefText}>
              <AppText variant="body" weight="600">
                Queue Alerts
              </AppText>
              <AppText variant="caption" color="secondary">
                Notify when 2 spots away from chair
              </AppText>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={setNotificationsEnabled}
              trackColor={{
                false: theme.colors.borderStrong,
                true: theme.colors.accent
              }}
              thumbColor={theme.colors.surface}
            />
          </View>

          <View style={[styles.prefRow, { borderBottomColor: theme.colors.borderSubtle }]}>
            <View style={styles.prefText}>
              <AppText variant="body" weight="600">
                Color Theme
              </AppText>
              <AppText variant="caption" color="secondary">
                White-Mixed Espresso & Gold
              </AppText>
            </View>
            <StatusPill label="Light" tone="accent" icon="sunny-outline" />
          </View>

          <DetailRow icon="globe-outline" label="App Language" value="English (India)" isLast />
        </SectionCard>
      </View>

      {/* About QuickCut */}
      <View style={styles.sectionGap}>
        <SectionCard title="About QuickCut">
          <DetailRow icon="information-circle-outline" label="Platform Version" value="2.4.0" />
          <DetailRow
            icon="help-buoy-outline"
            label="Help & Concierge Support"
            value="support@quickcut.com"
            onPress={() =>
              Alert.alert(
                'Help & Support',
                'Reach our 24/7 concierge support at support@quickcut.com'
              )
            }
          />
          <DetailRow
            icon="lock-closed-outline"
            label="Privacy Policy & Terms"
            value="Protected telemetry"
            isLast
            onPress={() =>
              Alert.alert(
                'Privacy Policy',
                'QuickCut safeguards all queue telemetry and does not sell customer personal contact records.'
              )
            }
          />
        </SectionCard>
      </View>

      <Button
        label="Sign Out of QuickCut"
        variant="danger"
        icon="log-out-outline"
        fullWidth
        onPress={handleSignOutPress}
      />

      <EditProfileModal
        visible={editModalVisible}
        fullName={fullNameInput}
        onChangeFullName={setFullNameInput}
        phone={phoneInput}
        onChangePhone={setPhoneInput}
        saving={saving}
        onClose={() => setEditModalVisible(false)}
        onSave={handleSaveProfile}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerArea: {
    gap: 4,
    marginBottom: 18
  },
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 4
  },
  sectionGap: {
    marginBottom: 16
  },
  profileCard: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 22
  },
  detailsList: {
    width: '100%',
    marginTop: 8
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 12
  },
  prefText: {
    flex: 1,
    gap: 2
  }
});
