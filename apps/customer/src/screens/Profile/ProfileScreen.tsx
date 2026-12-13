import { DisplaySettings } from '@quickcut/ui';
import React, { useState } from 'react';
import { Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getSupabaseClient, Profile } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  ErrorBanner,
  Screen,
  showConfirmDialog,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import {
  type CustomerSettings,
  DEFAULT_CUSTOMER_SETTINGS
} from '../../services/customerSettingsService';
import { updateUserPrivacySettings, updateUserProfile } from '../../services/profileService';
import { EditProfileModal } from './EditProfileModal';
import { ProfileSettingsSections } from './ProfileSettingsSections';
import { FeedbackModal, type GuideTopicKey, SettingsGuideModal } from './SettingsInfoModals';
import { SettingsRow, SettingsSection } from './SettingsPrimitives';

interface ProfileScreenProps {
  profile: Profile | null;
  email?: string;
  profileError?: string | null;
  settings?: CustomerSettings;
  onRetryProfile?: () => void;
  onProfileUpdated?: (updatedProfile: Profile) => void;
  onUpdateSettings?: (patch: Partial<CustomerSettings>) => void;
  onResetSettings?: () => void;
  onSyncData?: () => Promise<void> | void;
  onNavigateToHistory?: () => void;
  onBack?: () => void;
  onSignOut: () => void | Promise<void>;
}

export function ProfileScreen({
  profile,
  email,
  profileError,
  settings = DEFAULT_CUSTOMER_SETTINGS,
  onRetryProfile,
  onProfileUpdated,
  onUpdateSettings,
  onResetSettings,
  onSyncData,
  onNavigateToHistory,
  onBack,
  onSignOut
}: ProfileScreenProps) {
  const theme = useTheme();
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [feedbackModalVisible, setFeedbackModalVisible] = useState(false);
  const [guideTopic, setGuideTopic] = useState<GuideTopicKey | null>(null);
  const [fullNameInput, setFullNameInput] = useState(profile?.full_name || '');
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [syncingData, setSyncingData] = useState(false);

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

  const handleSyncDataPress = async () => {
    if (!onSyncData) return;
    setSyncingData(true);
    try {
      await onSyncData();
      Alert.alert('Refresh finished', 'Check Explore and Live Queue for sync status.');
    } finally {
      setSyncingData(false);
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
  const accountEmail = email || 'customer@quickcut.com';
  const customerCode = profile?.customer_code || '';

  const handleCopyCustomerId = async () => {
    if (!customerCode) return;
    try {
      await Clipboard.setStringAsync(customerCode);
      Alert.alert(
        'Customer ID Copied',
        `Your Customer ID (${customerCode}) is copied. Share it with the barber or owner for walk-in check-in.`
      );
    } catch {
      Alert.alert('Customer ID', `Your Customer ID is ${customerCode}`);
    }
  };

  const handleTogglePrivacy = async (patch: {
    hideNameFromShop?: boolean;
    hidePhoneFromShop?: boolean;
  }) => {
    if (!profile?.id || savingPrivacy) return;

    const prevProfile = profile;
    const optimisticProfile: Profile = {
      ...profile,
      hide_name_from_shop:
        typeof patch.hideNameFromShop === 'boolean'
          ? patch.hideNameFromShop
          : Boolean(profile.hide_name_from_shop),
      hide_phone_from_shop:
        typeof patch.hidePhoneFromShop === 'boolean'
          ? patch.hidePhoneFromShop
          : Boolean(profile.hide_phone_from_shop)
    };
    onProfileUpdated?.(optimisticProfile);
    setSavingPrivacy(true);

    try {
      const updated = await updateUserPrivacySettings(profile.id, patch);
      onProfileUpdated?.(updated);
    } catch (err: unknown) {
      onProfileUpdated?.(prevProfile);
      const msg = err instanceof Error ? err.message : 'Could not update privacy setting';
      Alert.alert('Privacy Update Failed', msg);
    } finally {
      setSavingPrivacy(false);
    }
  };

  return (
    <Screen
      scroll
      paddingTop={12}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 28}
      edges={['left', 'right']}
    >
      {/* Top Settings Header */}
      <View style={styles.headerRow}>
        {onBack ? (
          <TouchableOpacity
            onPress={onBack}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Back to Barbershops"
            style={[
              styles.backCircleBtn,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border
              }
            ]}
          >
            <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          </TouchableOpacity>
        ) : null}
        <AppText variant="title" weight="800" color="primary">
          Settings
        </AppText>
      </View>

      {/* Hero Feedback Banner */}
      <View
        style={[
          styles.ideaBanner,
          {
            backgroundColor: theme.colors.ink,
            borderColor: theme.colors.accentBorder,
            borderRadius: theme.radius.xl
          },
          theme.shadows.md
        ]}
      >
        <View style={styles.ideaBannerLeft}>
          <AppText variant="heading" weight="800" color="onInk">
            Got an idea?
          </AppText>
          <AppText variant="caption" color="onInk" style={styles.ideaSubtitle}>
            We read every message.
          </AppText>
          <TouchableOpacity
            onPress={() => setFeedbackModalVisible(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Tell us your feedback"
            style={[
              styles.tellUsBtn,
              {
                backgroundColor: theme.colors.surface,
                borderRadius: theme.radius.full
              }
            ]}
          >
            <AppText variant="caption" weight="700" color="ink">
              Tell us
            </AppText>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.ink} />
          </TouchableOpacity>
        </View>

        <View style={styles.ideaArtWrap} pointerEvents="none">
          <View
            style={[
              styles.ideaBubbleBack,
              { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accentBorder }
            ]}
          >
            <Ionicons name="chatbubble" size={18} color={theme.colors.accent} />
          </View>
          <View style={[styles.ideaBubbleFront, { backgroundColor: theme.colors.accent }]}>
            <Ionicons name="chatbubble-ellipses" size={24} color={theme.colors.onAccent} />
          </View>
        </View>
      </View>

      {profileError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={profileError} onRetry={onRetryProfile} />
        </View>
      ) : null}

      {/* ACCOUNT */}
      <SettingsSection title="Account">
        <View
          style={[
            styles.accountRow,
            {
              borderBottomColor: theme.colors.borderSubtle
            }
          ]}
        >
          <TouchableOpacity
            onPress={handleOpenEdit}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Edit account profile"
            style={styles.accountIdentityBtn}
          >
            <Avatar name={displayName} size="sm" variant="ink" />
            <View style={styles.accountTextCol}>
              <AppText variant="body" weight="700" color="primary" numberOfLines={1}>
                {displayName}
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {accountEmail}
              </AppText>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleSignOutPress}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            style={[
              styles.signOutPill,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                borderRadius: theme.radius.full
              }
            ]}
          >
            <AppText variant="caption" weight="700" color="primary">
              Sign out
            </AppText>
          </TouchableOpacity>
        </View>

        <SettingsRow
          icon="id-card-outline"
          title={customerCode ? `Customer ID · ${customerCode}` : 'Customer ID'}
          subtitle={
            customerCode
              ? 'Share this ID at the shop for walk-in check-in'
              : 'Run database sync to assign your Customer ID'
          }
          trailing={
            customerCode ? (
              <TouchableOpacity
                onPress={() => {
                  void handleCopyCustomerId();
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Copy Customer ID ${customerCode}`}
                style={[
                  styles.copyIdPill,
                  {
                    backgroundColor: theme.colors.accentSoft,
                    borderColor: theme.colors.accentBorder,
                    borderRadius: theme.radius.full
                  }
                ]}
              >
                <Ionicons name="copy-outline" size={13} color={theme.colors.ink} />
                <AppText variant="caption" weight="700" color="ink">
                  Copy
                </AppText>
              </TouchableOpacity>
            ) : null
          }
        />

        <SettingsRow
          icon="create-outline"
          title="Edit profile details"
          subtitle={profile?.phone ? `${displayName} · ${profile.phone}` : 'Update name & phone'}
          onPress={handleOpenEdit}
          isLast
        />
      </SettingsSection>

      <ProfileSettingsSections
        settings={settings}
        hideNameFromShop={Boolean(profile?.hide_name_from_shop)}
        hidePhoneFromShop={Boolean(profile?.hide_phone_from_shop)}
        customerCode={customerCode || undefined}
        privacyDisabled={!profile?.id || savingPrivacy}
        syncingData={syncingData}
        onTogglePrivacy={patch => {
          void handleTogglePrivacy(patch);
        }}
        onUpdateSettings={patch => onUpdateSettings?.(patch)}
        onResetSettings={() => onResetSettings?.()}
        onSyncData={handleSyncDataPress}
        onNavigateToHistory={onNavigateToHistory}
        onOpenFeedback={() => setFeedbackModalVisible(true)}
        onOpenGuide={setGuideTopic}
      />

      <SettingsSection title="Account recovery">
        <SettingsRow
          title="Request account deletion"
          subtitle="Disable access and start the recovery period"
          icon="trash-outline"
          onPress={() =>
            showConfirmDialog({
              title: 'Request deletion?',
              message:
                'Access will stop immediately. Business records are retained. Contact support during the recovery period to restore access.',
              confirmLabel: 'Request deletion',
              cancelLabel: 'Keep account',
              destructive: true,
              onConfirm: async () => {
                const { data, error } = await getSupabaseClient().rpc(
                  'request_my_account_deletion' as never
                );
                const result = data as { success: boolean; recovery_until: string } | null;
                if (error || !result?.success) {
                  Alert.alert(
                    'Deletion Failed',
                    'Could not confirm deletion request. Contact support.'
                  );
                  return;
                }
                Alert.alert(
                  'Request recorded',
                  'Recovery available until ' + new Date(result.recovery_until).toLocaleString()
                );
                await onSignOut();
              }
            })
          }
        />
      </SettingsSection>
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

      <FeedbackModal
        visible={feedbackModalVisible}
        userEmail={accountEmail}
        onClose={() => setFeedbackModalVisible(false)}
      />

      <SettingsGuideModal topic={guideTopic} onClose={() => setGuideTopic(null)} />
      <DisplaySettings />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16
  },
  backCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ideaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    borderWidth: 1,
    marginBottom: 20,
    gap: 12
  },
  ideaBannerLeft: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 4
  },
  ideaSubtitle: {
    opacity: 0.82,
    marginBottom: 10
  },
  tellUsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 16,
    paddingVertical: 8
  },
  ideaArtWrap: {
    width: 84,
    height: 68,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  ideaBubbleBack: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ideaBubbleFront: {
    position: 'absolute',
    bottom: 4,
    left: 6,
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sectionGap: {
    marginBottom: 16
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  accountIdentityBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  accountTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  signOutPill: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  copyIdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1
  }
});
