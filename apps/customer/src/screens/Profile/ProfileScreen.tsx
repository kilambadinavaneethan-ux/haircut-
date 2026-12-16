import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  BackHandler,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CustomerGender, Profile } from '@quickcut/shared';
import {
  AppText,
  Avatar,
  ErrorBanner,
  showConfirmDialog,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import {
  type CustomerSettings,
  DEFAULT_CUSTOMER_SETTINGS
} from '../../services/customerSettingsService';
import { updateUserPrivacySettings, updateUserProfile } from '../../services/profileService';
import {
  getCustomerAppVersionInfo,
  resolveSettingsBackAction,
  SETTINGS_ROUTE_TITLES,
  type SettingsRouteKey
} from '../../utils/settingsUi';
import { EditProfileModal } from './EditProfileModal';
import {
  AboutQuickCutView,
  AccountManagementView,
  AppPreferencesView,
  HelpSupportView,
  NotificationsSettingsView,
  PrivacySettingsView
} from './ProfileSettingsSections';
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
  onBack?: () => void;
  onSignOut: () => void | Promise<void>;
}

type FeedbackNotice = {
  kind: 'success' | 'error';
  message: string;
};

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
  onBack,
  onSignOut
}: ProfileScreenProps) {
  const theme = useTheme();
  const { display, change } = usePreferences();
  const appVersion = useMemo(() => getCustomerAppVersionInfo(), []);

  const [route, setRoute] = useState<SettingsRouteKey>('main');
  const [notice, setNotice] = useState<FeedbackNotice | null>(null);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [feedbackModalMode, setFeedbackModalMode] = useState<'feedback' | 'contact' | null>(null);
  const [guideTopic, setGuideTopic] = useState<GuideTopicKey | null>(null);

  const [fullNameInput, setFullNameInput] = useState(profile?.full_name || '');
  const [phoneInput, setPhoneInput] = useState(profile?.phone || '');
  const [genderInput, setGenderInput] = useState<CustomerGender | null>(profile?.gender ?? null);
  const [genderError, setGenderError] = useState<string | undefined>(undefined);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [syncingData, setSyncingData] = useState(false);

  const showNotice = (kind: FeedbackNotice['kind'], message: string) => {
    setNotice({ kind, message });
  };

  useEffect(() => {
    if (!notice || notice.kind === 'error') return;
    const timer = setTimeout(() => {
      setNotice(current => (current?.message === notice.message ? null : current));
    }, 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  // Android hardware back: step back from subpages to Main Settings first
  useEffect(() => {
    if (route === 'main') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const next = resolveSettingsBackAction(route);
      if (next.action === 'navigate_subpage') {
        setRoute(next.nextRoute);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [route]);

  const handleHeaderBack = () => {
    setNotice(null);
    const next = resolveSettingsBackAction(route);
    if (next.action === 'navigate_subpage') {
      setRoute(next.nextRoute);
      return;
    }
    onBack?.();
  };

  const handleOpenEdit = () => {
    setFullNameInput(profile?.full_name || '');
    setPhoneInput(profile?.phone || '');
    setGenderInput(profile?.gender ?? null);
    setGenderError(undefined);
    setEditModalVisible(true);
  };

  const handleSaveProfile = async () => {
    if (!profile?.id) return;
    if (!fullNameInput.trim()) {
      Alert.alert('Invalid Name', 'Please enter your full name.');
      return;
    }
    if (genderInput !== 'male' && genderInput !== 'female') {
      setGenderError('Please select your gender.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateUserProfile(profile.id, {
        fullName: fullNameInput,
        phone: phoneInput,
        gender: genderInput
      });
      onProfileUpdated?.(updated);
      setEditModalVisible(false);
      showNotice('success', 'Profile details saved.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : err &&
              typeof err === 'object' &&
              'message' in err &&
              typeof (err as { message?: unknown }).message === 'string'
            ? (err as { message: string }).message
            : 'Could not save profile.';
      Alert.alert('Update Failed', msg);
      showNotice('error', msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCopyCustomerId = async () => {
    const code = profile?.customer_code;
    if (!code) return;
    try {
      await Clipboard.setStringAsync(code);
      showNotice('success', `Customer ID ${code} copied.`);
    } catch {
      Alert.alert('Customer ID', code);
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
      showNotice('success', 'Privacy setting updated.');
    } catch (err: unknown) {
      onProfileUpdated?.(prevProfile);
      const msg = err instanceof Error ? err.message : 'Could not update privacy setting.';
      showNotice('error', msg);
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleSettingsPatch = (patch: Partial<CustomerSettings>, feedback?: string) => {
    onUpdateSettings?.(patch);
    if (feedback) {
      showNotice('success', feedback);
    }
  };

  const handleSyncDataPress = async () => {
    if (!onSyncData || syncingData) return;
    setSyncingData(true);
    try {
      await onSyncData();
      showNotice('success', 'Shops and wait times synced.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to sync right now.';
      showNotice('error', msg);
    } finally {
      setSyncingData(false);
    }
  };

  const handleResetConfirmed = () => {
    onResetSettings?.();
    showNotice('success', 'Preferences restored to defaults.');
  };

  const handleSignOutPress = () => {
    showConfirmDialog({
      title: 'Sign Out',
      message: 'Are you sure you want to sign out of QuickCut?',
      confirmLabel: 'Sign Out',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onSignOut
    });
  };

  const displayName = profile?.full_name || 'Customer';
  const accountEmail = email || 'customer@quickcut.com';
  const customerCode = profile?.customer_code || '';
  const isDark = display.mode === 'dark';

  const switchTrackColors = {
    false: theme.colors.borderStrong,
    true: theme.colors.ink
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Single Compact Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.colors.background,
            borderBottomColor: theme.colors.borderSubtle
          }
        ]}
      >
        <TouchableOpacity
          onPress={handleHeaderBack}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={route === 'main' ? 'Back to Home' : 'Back to Settings'}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <AppText variant="subheading" weight="700" color="primary" numberOfLines={1}>
          {SETTINGS_ROUTE_TITLES[route]}
        </AppText>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {notice ? (
          notice.kind === 'error' ? (
            <View style={styles.noticeWrap}>
              <ErrorBanner message={notice.message} />
            </View>
          ) : (
            <View
              style={[
                styles.successBanner,
                {
                  backgroundColor: theme.colors.status.success.bg,
                  borderColor: theme.colors.status.success.border
                }
              ]}
            >
              <Ionicons
                name="checkmark-circle-outline"
                size={16}
                color={theme.colors.status.success.text}
              />
              <AppText variant="caption" weight="600" color="success" style={styles.flex1}>
                {notice.message}
              </AppText>
            </View>
          )
        ) : null}

        {profileError && route === 'main' ? (
          <View style={styles.noticeWrap}>
            <ErrorBanner message={profileError} onRetry={onRetryProfile} />
          </View>
        ) : null}

        {route === 'main' &&
        profile &&
        profile.gender !== 'male' &&
        profile.gender !== 'female' ? (
          <View
            style={[
              styles.successBanner,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.accentBorder
              }
            ]}
          >
            <Ionicons name="person-circle-outline" size={18} color={theme.colors.ink} />
            <AppText variant="caption" weight="600" color="primary" style={styles.flex1}>
              Please update your gender in Personal Details.
            </AppText>
            <TouchableOpacity onPress={handleOpenEdit} activeOpacity={0.75}>
              <AppText variant="caption" weight="700" color="accent">
                Update
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {route === 'main' ? (
          <>
            {/* 1. Compact Profile Card */}
            <View
              style={[
                styles.profileCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border
                }
              ]}
            >
              <TouchableOpacity
                onPress={handleOpenEdit}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Edit profile"
                style={styles.profileMainTap}
              >
                <Avatar name={displayName} size="md" variant="ink" />

                <View style={styles.profileMeta}>
                  <AppText variant="body" weight="700" color="primary" numberOfLines={1}>
                    {displayName}
                  </AppText>

                  <View style={styles.idRow}>
                    <AppText variant="caption" color="secondary" numberOfLines={1}>
                      {customerCode ? `ID: ${customerCode}` : accountEmail}
                    </AppText>

                    {customerCode ? (
                      <TouchableOpacity
                        onPress={() => {
                          void handleCopyCustomerId();
                        }}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`Copy Customer ID ${customerCode}`}
                        style={styles.copyIconBtn}
                      >
                        <Ionicons
                          name="copy-outline"
                          size={15}
                          color={theme.colors.textSecondary}
                        />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>

                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* 2–8. Main Settings Navigation Group */}
            <SettingsSection>
              <SettingsRow
                icon="lock-closed-outline"
                title="Privacy"
                onPress={() => {
                  setNotice(null);
                  setRoute('privacy');
                }}
              />
              <SettingsRow
                icon="notifications-outline"
                title="Notifications"
                onPress={() => {
                  setNotice(null);
                  setRoute('notifications');
                }}
              />
              <SettingsRow
                icon="options-outline"
                title="App Preferences"
                onPress={() => {
                  setNotice(null);
                  setRoute('preferences');
                }}
              />
              <SettingsRow
                icon="moon-outline"
                title="Dark Mode"
                trailing={
                  <Switch
                    value={isDark}
                    onValueChange={val => {
                      change({ mode: val ? 'dark' : 'light' });
                      showNotice('success', val ? 'Dark Mode enabled.' : 'Light Mode enabled.');
                    }}
                    accessibilityLabel="Dark Mode"
                    trackColor={switchTrackColors}
                    thumbColor={theme.colors.surface}
                  />
                }
              />
              <SettingsRow
                icon="help-circle-outline"
                title="Help & Support"
                onPress={() => {
                  setNotice(null);
                  setRoute('support');
                }}
              />
              <SettingsRow
                icon="information-circle-outline"
                title="About QuickCut"
                onPress={() => {
                  setNotice(null);
                  setRoute('about');
                }}
              />
              <SettingsRow
                icon="shield-outline"
                title="Account Management"
                onPress={() => {
                  setNotice(null);
                  setRoute('account');
                }}
                isLast
              />
            </SettingsSection>

            {/* 9. Sign Out */}
            <SettingsSection style={styles.signOutSection}>
              <SettingsRow
                icon="log-out-outline"
                title="Sign Out"
                destructive
                onPress={handleSignOutPress}
                isLast
              />
            </SettingsSection>

            {/* App Version Footer */}
            <AppText variant="caption" color="muted" align="center" style={styles.versionFooter}>
              QuickCut v{appVersion.version}
            </AppText>
          </>
        ) : null}

        {route === 'privacy' ? (
          <PrivacySettingsView
            hideNameFromShop={Boolean(profile?.hide_name_from_shop)}
            hidePhoneFromShop={Boolean(profile?.hide_phone_from_shop)}
            customerCode={customerCode || undefined}
            disabled={!profile?.id || savingPrivacy}
            onTogglePrivacy={patch => {
              void handleTogglePrivacy(patch);
            }}
          />
        ) : null}

        {route === 'notifications' ? (
          <NotificationsSettingsView settings={settings} onUpdateSettings={handleSettingsPatch} />
        ) : null}

        {route === 'preferences' ? (
          <AppPreferencesView
            settings={settings}
            syncingData={syncingData}
            onUpdateSettings={handleSettingsPatch}
            onSyncData={handleSyncDataPress}
          />
        ) : null}

        {route === 'support' ? (
          <HelpSupportView
            onOpenFeedback={() => setFeedbackModalMode('feedback')}
            onContactTeam={() => setFeedbackModalMode('contact')}
            onOpenGuide={setGuideTopic}
          />
        ) : null}

        {route === 'about' ? (
          <AboutQuickCutView appVersion={appVersion} onOpenGuide={setGuideTopic} />
        ) : null}

        {route === 'account' ? (
          <AccountManagementView
            onResetSettings={handleResetConfirmed}
            onSignOut={onSignOut}
            onError={msg => showNotice('error', msg)}
          />
        ) : null}
      </ScrollView>

      <EditProfileModal
        visible={editModalVisible}
        fullName={fullNameInput}
        onChangeFullName={setFullNameInput}
        phone={phoneInput}
        onChangePhone={setPhoneInput}
        gender={genderInput}
        onChangeGender={next => {
          setGenderInput(next);
          setGenderError(undefined);
        }}
        genderError={genderError}
        saving={savingProfile}
        onClose={() => setEditModalVisible(false)}
        onSave={handleSaveProfile}
      />

      <FeedbackModal
        visible={feedbackModalMode !== null}
        mode={feedbackModalMode ?? 'feedback'}
        userEmail={accountEmail}
        onClose={() => setFeedbackModalMode(null)}
        onSuccessMessage={msg => showNotice('success', msg)}
      />

      <SettingsGuideModal topic={guideTopic} onClose={() => setGuideTopic(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  backButton: {
    width: 40,
    height: 40,
    marginLeft: -8,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24
  },
  noticeWrap: {
    marginBottom: 12
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12
  },
  flex1: {
    flex: 1
  },
  profileCard: {
    borderWidth: 1,
    borderRadius: 14,
    marginBottom: 14
  },
  profileMainTap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 72
  },
  profileMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  copyIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  signOutSection: {
    marginBottom: 10
  },
  versionFooter: {
    marginTop: 4
  }
});
