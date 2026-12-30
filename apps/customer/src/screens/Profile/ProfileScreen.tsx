import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Share,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TrimlyLoader } from '../../components/loading';
import {
  CustomerGender,
  type CustomerWallet,
  formatCurrencyINR,
  getAvailableWalletBalancePaise,
  Profile,
  translate,
  type WalletSettings
} from '@quickcut/shared';
import {
  AppText,
  ErrorBanner,
  showConfirmDialog,
  useTabBarHeight,
  usePreferences,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { TrimlyLogo } from '../../components/Brand';
import { CustomerAvatar } from '../../components/CustomerAvatar';
import { CollapsibleScreenHeader, useSmartNavigation } from '../../components/navigation';
import { useLocalProfilePhoto } from '../../hooks/useLocalProfilePhoto';
import {
  type CustomerSettings,
  DEFAULT_CUSTOMER_SETTINGS
} from '../../services/customerSettingsService';
import { updateUserPrivacySettings, updateUserProfile } from '../../services/profileService';
import {
  getCustomerAppVersionInfo,
  getSettingsRouteTitle,
  resolveSettingsBackAction,
  type SettingsRouteKey
} from '../../utils/settingsUi';
import { EditProfileModal } from './EditProfileModal';
import { ProfilePhotoActionSheet } from './ProfilePhotoActionSheet';
import {
  AboutQuickCutView,
  AccountManagementView,
  AppPreferencesView,
  HelpSupportView,
  NotificationsSettingsView,
  PrivacySettingsView
} from './ProfileSettingsSections';
import { PrivacyLegalView } from './PrivacyLegalView';
import { FeedbackModal, type GuideTopicKey, SettingsGuideModal } from './SettingsInfoModals';
import { SettingsRow, SettingsSection } from './SettingsPrimitives';
import { ThemeSelectorCard } from './ThemeSelectorCard';

interface ProfileScreenProps {
  active: boolean;
  profile: Profile | null;
  email?: string;
  googleAvatarUrl?: string | null;
  profileError?: string | null;
  wallet?: CustomerWallet | null;
  walletSettings?: WalletSettings;
  loadingWallet?: boolean;
  walletError?: string | null;
  upcomingAppointmentsCount?: number;
  availableGiftCardsCount?: number;
  totalFavouritesCount?: number;
  settings?: CustomerSettings;
  onRetryProfile?: () => void;
  onRetryWallet?: () => void;
  onOpenWallet?: () => void;
  onOpenGiftCards?: () => void;
  onOpenFavourites?: () => void;
  onNavigateToHome?: () => void;
  onNavigateToLiveQueue?: () => void;
  onNavigateToHistory?: () => void;
  onProfileUpdated?: (updatedProfile: Profile) => void;
  onUpdateSettings?: (patch: Partial<CustomerSettings>) => void;
  onResetSettings?: () => void;
  onSyncData?: () => Promise<void> | void;
  initialRoute?: SettingsRouteKey;
  initialRouteNonce?: number;
  onBack?: () => void;
  onSignOut: () => void | Promise<void>;
}

type FeedbackNotice = {
  kind: 'success' | 'error';
  message: string;
};

export function ProfileScreen({
  active,
  profile,
  email,
  googleAvatarUrl,
  profileError,
  wallet = null,
  walletSettings,
  loadingWallet = false,
  walletError = null,
  upcomingAppointmentsCount = 0,
  availableGiftCardsCount = 0,
  totalFavouritesCount = 0,
  settings = DEFAULT_CUSTOMER_SETTINGS,
  onRetryProfile,
  onRetryWallet,
  onOpenWallet,
  onOpenGiftCards,
  onOpenFavourites,
  onNavigateToHome,
  onNavigateToLiveQueue,
  onNavigateToHistory,
  onProfileUpdated,
  onUpdateSettings,
  onResetSettings,
  onSyncData,
  initialRoute,
  initialRouteNonce,
  onBack,
  onSignOut
}: ProfileScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { display, change } = usePreferences();
  const smartNav = useSmartNavigation();
  const scrollY = useRef(new Animated.Value(0)).current;
  const appVersion = useMemo(() => getCustomerAppVersionInfo(), []);

  const [route, setRoute] = useState<SettingsRouteKey>(initialRoute ?? 'main');
  const [walletHidden, setWalletHidden] = useState(true);
  useEffect(() => {
    setWalletHidden(true);
  }, [active, route, profile?.id]);

  useEffect(() => {
    if (initialRoute) {
      setRoute(initialRoute);
    }
  }, [initialRoute, initialRouteNonce]);
  const [notice, setNotice] = useState<FeedbackNotice | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [photoSheetVisible, setPhotoSheetVisible] = useState(false);
  const [feedbackModalMode, setFeedbackModalMode] = useState<'feedback' | 'contact' | null>(null);
  const {
    photoUri,
    photoSource,
    hasCustomPhoto,
    hasGooglePhoto,
    updatingPhoto,
    pickAndSavePhoto,
    removePhoto,
    restoreGooglePhoto,
    clearOnMissingOrCorrupt
  } = useLocalProfilePhoto(profile?.id, googleAvatarUrl);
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
      trimlyAlert('Invalid Name', 'Please enter your full name.');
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
      trimlyAlert('Update Failed', msg);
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
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
      showNotice('success', `Customer ID ${code} copied.`);
    } catch {
      trimlyAlert('Customer ID', code);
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
      message: 'Are you sure you want to sign out of Trimmly?',
      confirmLabel: 'Sign Out',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onSignOut
    });
  };

  const displayName = profile?.full_name || 'Customer';
  const accountEmail = email || '';
  const customerCode = profile?.customer_code || '';
  const availableWalletPaise = getAvailableWalletBalancePaise(wallet);
  const cashPaise = wallet?.cash_paise ?? 0;
  const creditsPaise = wallet?.credits_paise ?? 0;
  const isWalletRestricted = wallet?.status === 'frozen' || wallet?.status === 'suspended';
  const giftCardsPurchaseEnabled =
    Boolean(walletSettings?.gift_cards_enabled) && walletSettings?.operating_mode !== 'free';
  const referralRewardsEnabled = Boolean(walletSettings?.referral_rewards_enabled);
  const language = display.language;

  const handleReferAndEarn = async () => {
    try {
      await Share.share({
        message: `Join me on Trimmly — Your style. Your time. Discover nearby salons and book live queues easily!`
      });
    } catch {
      // User dismissed share
    }
  };

  const switchTrackColors = {
    false: theme.colors.borderStrong,
    true: theme.colors.ink
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Collapsing Screen Title Header */}
      <CollapsibleScreenHeader
        title={getSettingsRouteTitle(route, language)}
        scrollY={scrollY}
        enabled={smartNav.preferences.collapsingTitles && smartNav.preferences.animatedNavigation}
        leftAction={
          route !== 'main' || Boolean(onBack) ? (
            <TouchableOpacity
              onPress={handleHeaderBack}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={
                route !== 'main'
                  ? language === 'ta'
                    ? 'சுயவிவரத்திற்குத் திரும்பு'
                    : 'Back to Profile'
                  : language === 'ta'
                    ? 'பின்னால் செல்'
                    : 'Go back'
              }
              style={styles.backButton}
            >
              <Ionicons
                name="arrow-back"
                size={22}
                color={theme.mode === 'dark' ? theme.colors.accent : theme.colors.text}
              />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <Animated.ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: tabBarHeight + Math.max(insets.bottom, 16) + 24 }
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
            smartNav.reportScrollY(e.nativeEvent.contentOffset.y, 'profile');
          }
        })}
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

        {route === 'main' && profile && profile.gender !== 'male' && profile.gender !== 'female' ? (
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
            {/* Customer identity */}
            <View style={[styles.identityHeader, { backgroundColor: theme.colors.surface }]}>
              <View style={styles.profileMeta}>
                <AppText variant="title" weight="700" color="primary">
                  {displayName}
                </AppText>
                <View style={styles.idRow}>
                  <AppText variant="caption" color="secondary">
                    {customerCode
                      ? `${language === 'ta' ? 'வாடிக்கையாளர் எண்' : 'Customer ID'} · ${customerCode}`
                      : accountEmail ||
                        (language === 'ta' ? 'தனிப்பட்ட சுயவிவரம்' : 'Personal profile')}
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
                        name={copiedId ? 'checkmark-outline' : 'copy-outline'}
                        size={14}
                        color={
                          copiedId ? theme.colors.status.success.text : theme.colors.textSecondary
                        }
                      />
                    </TouchableOpacity>
                  ) : null}
                  {copiedId ? (
                    <View
                      style={[
                        styles.copiedPill,
                        { backgroundColor: theme.colors.status.success.bg }
                      ]}
                    >
                      <AppText variant="micro" weight="700" color="success">
                        {language === 'ta' ? 'நகலெடுக்கப்பட்டது' : 'Copied'}
                      </AppText>
                    </View>
                  ) : null}
                </View>
              </View>

              <TouchableOpacity
                onPress={() => setPhotoSheetVisible(true)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={language === 'ta' ? 'படத்தை மாற்று' : 'Change profile photo'}
                style={styles.avatarTapWrap}
              >
                <CustomerAvatar
                  name={displayName}
                  photoUri={photoUri}
                  size="lg"
                  showCameraBadge
                  onImageError={clearOnMissingOrCorrupt}
                />
              </TouchableOpacity>
            </View>

            {/* 2. Premium Trimmly Wallet Card */}
            <TouchableOpacity
              style={styles.walletCard}
              onPress={onOpenWallet}
              activeOpacity={0.9}
              accessibilityRole="button"
              accessibilityLabel="Open Trimmly Wallet"
            >
              <TrimlyLogo
                variant="watermark"
                size={116}
                opacity={0.14}
                style={styles.walletWatermark}
              />
              <View style={styles.walletTopRow}>
                <View style={styles.walletTitleRow}>
                  <TrimlyLogo variant="transparent" size={22} accessibilityLabel="Trimmly Wallet" />
                  <AppText variant="subheading" weight="800" style={{ color: '#FFFFFF' }}>
                    {translate('wallet.title', language)}
                  </AppText>
                  {isWalletRestricted ? (
                    <View style={styles.walletRestrictedBadge}>
                      <AppText variant="micro" weight="800" style={{ color: '#FEE2E2' }}>
                        Restricted
                      </AppText>
                    </View>
                  ) : walletSettings?.operating_mode === 'sandbox' ? (
                    <View style={styles.walletTestBadge}>
                      <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
                        Test Mode
                      </AppText>
                    </View>
                  ) : null}
                </View>
                <View style={styles.viewWalletPill}>
                  <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
                    {language === 'ta' ? 'பணப்பை →' : 'View Wallet →'}
                  </AppText>
                </View>
              </View>

              {loadingWallet && !wallet ? (
                <View style={styles.walletLoadingRow}>
                  <TrimlyLoader
                    type="inline"
                    context="wallet"
                    size={22}
                    showMessage={false}
                    colorOverride="#E7BB68"
                    darkModeOverride
                  />
                  <AppText variant="caption" style={{ color: '#DCCCB8' }}>
                    Loading wallet balance...
                  </AppText>
                </View>
              ) : walletError && !wallet ? (
                <View style={styles.walletErrorRow}>
                  <AppText variant="caption" style={{ color: '#FDE68A', flex: 1 }}>
                    Unable to load wallet balance
                  </AppText>
                  <TouchableOpacity
                    onPress={onRetryWallet}
                    style={styles.walletRetryBtn}
                    activeOpacity={0.8}
                  >
                    <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
                      Retry
                    </AppText>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.walletBalanceBlock}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <AppText
                      variant="display"
                      weight="800"
                      style={{ color: '#FFFFFF', flexShrink: 1 }}
                    >
                      {walletHidden ? '₹•••••' : formatCurrencyINR(availableWalletPaise, 2)}
                    </AppText>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={
                        walletHidden ? 'Show wallet balance' : 'Hide wallet balance'
                      }
                      hitSlop={10}
                      onPress={event => {
                        event.stopPropagation();
                        setWalletHidden(value => !value);
                      }}
                    >
                      <Ionicons
                        name={walletHidden ? 'eye-outline' : 'eye-off-outline'}
                        size={20}
                        color="#E7BB68"
                      />
                    </TouchableOpacity>
                  </View>
                  <AppText variant="caption" style={{ color: '#E7BB68' }}>
                    {translate('wallet.available_balance', language)}
                  </AppText>
                  <AppText variant="caption" weight="600" style={styles.walletSplitLine}>
                    {walletHidden
                      ? 'Cash •••• | Credits ••••'
                      : `Cash ${formatCurrencyINR(cashPaise, 2)} | Credits ${formatCurrencyINR(creditsPaise, 2)}`}
                    {!walletHidden && wallet?.frozen_paise
                      ? `  |  Reserved ${formatCurrencyINR(wallet.frozen_paise, 2)}`
                      : ''}
                  </AppText>
                  {isWalletRestricted ? (
                    <View style={styles.walletRestrictionBanner}>
                      <Ionicons name="lock-closed-outline" size={13} color="#FDE68A" />
                      <AppText variant="micro" weight="600" style={{ color: '#FDE68A', flex: 1 }}>
                        Your wallet is temporarily restricted. Please contact Trimmly Support.
                      </AppText>
                    </View>
                  ) : null}
                </View>
              )}
            </TouchableOpacity>

            <View style={styles.shortcuts}>
              {(
                [
                  [
                    'heart-outline',
                    language === 'ta' ? 'பிடித்தவை' : 'Favourites',
                    totalFavouritesCount,
                    onOpenFavourites ?? onNavigateToHome
                  ],
                  [
                    'calendar-outline',
                    language === 'ta' ? 'வரவிருப்பவை' : 'Upcoming',
                    upcomingAppointmentsCount,
                    onNavigateToLiveQueue
                  ]
                ] as const
              ).map(([icon, label, count, open]) =>
                open && count > 0 ? (
                  <TouchableOpacity
                    key={icon}
                    accessibilityRole="button"
                    onPress={open}
                    activeOpacity={0.76}
                    style={[
                      styles.shortcut,
                      {
                        backgroundColor:
                          theme.mode === 'dark'
                            ? theme.colors.surface
                            : icon === 'heart-outline'
                              ? '#FBE7DD'
                              : '#EEE8F7'
                      }
                    ]}
                  >
                    <Ionicons name={icon} size={20} color={theme.colors.text} />
                    <AppText variant="caption" weight="600" style={{ flex: 1 }}>
                      {label}
                    </AppText>
                    <AppText variant="subheading" weight="700">
                      {count}
                    </AppText>
                  </TouchableOpacity>
                ) : null
              )}
            </View>
            {/* GROUP 1 — MY ACTIVITY */}
            <SettingsSection title={language === 'ta' ? 'எனது செயல்பாடுகள்' : 'My Activity'}>
              <SettingsRow
                icon="person-outline"
                title={language === 'ta' ? 'எனது சுயவிவரம்' : 'My Profile'}
                onPress={handleOpenEdit}
              />
              <SettingsRow
                icon="heart-outline"
                title={language === 'ta' ? 'பிடித்தவை' : 'Favourites'}
                badge={totalFavouritesCount > 0 ? String(totalFavouritesCount) : undefined}
                onPress={() => (onOpenFavourites ? onOpenFavourites() : onNavigateToHome?.())}
              />
              <SettingsRow
                icon="calendar-outline"
                title={language === 'ta' ? 'எனது முன்பதிவுகள்' : 'My Appointments'}
                badge={
                  upcomingAppointmentsCount > 0
                    ? language === 'ta'
                      ? `வரவிருப்பவை ${upcomingAppointmentsCount}`
                      : `${upcomingAppointmentsCount} Upcoming`
                    : undefined
                }
                onPress={() => onNavigateToLiveQueue?.()}
              />
              <SettingsRow
                icon="receipt-outline"
                title={translate('wallet.payment_history', language)}
                onPress={() => onNavigateToHistory?.()}
                isLast
              />
            </SettingsSection>

            {/* GROUP 2 — REWARDS & BENEFITS */}
            <SettingsSection title={language === 'ta' ? 'பரிசுகள் & சலுகைகள்' : 'Rewards & Benefits'}>
              <SettingsRow
                icon="gift-outline"
                title={language === 'ta' ? 'பரிசு அட்டைகள்' : 'Gift Cards'}
                subtitle={
                  !giftCardsPurchaseEnabled
                    ? language === 'ta'
                      ? 'பார்க்க & பயன்படுத்த'
                      : 'View & redeem'
                    : undefined
                }
                badge={
                  availableGiftCardsCount > 0 ? `${availableGiftCardsCount} Available` : undefined
                }
                onPress={() => onOpenGiftCards?.()}
              />
              <SettingsRow
                icon="share-social-outline"
                title={translate('wallet.refer_earn', language)}
                subtitle={
                  referralRewardsEnabled
                    ? undefined
                    : language === 'ta'
                      ? 'டிரிம்லியைப் பகிரவும்'
                      : 'Share Trimmly with friends'
                }
                onPress={() => void handleReferAndEarn()}
                isLast
              />
            </SettingsSection>

            {/* GROUP 3 — PREFERENCES */}
            <SettingsSection title={language === 'ta' ? 'விருப்பங்கள்' : 'Preferences'}>
              <SettingsRow
                icon="options-outline"
                title={language === 'ta' ? 'அமைப்புகள்' : 'Settings'}
                onPress={() => {
                  setNotice(null);
                  setRoute('preferences');
                }}
              />
              <SettingsRow
                icon="notifications-outline"
                title={language === 'ta' ? 'அறிவிப்புகள்' : 'Notifications'}
                onPress={() => {
                  setNotice(null);
                  setRoute('notifications');
                }}
              />
              <SettingsRow
                icon="lock-closed-outline"
                title={language === 'ta' ? 'தனியுரிமை & பாதுகாப்பு' : 'Privacy & Security'}
                onPress={() => {
                  setNotice(null);
                  setRoute('privacy');
                }}
              />
              <SettingsRow
                icon="document-lock-outline"
                title={language === 'ta' ? 'தனியுரிமை & சட்டம்' : 'Privacy & Legal'}
                onPress={() => {
                  setNotice(null);
                  setRoute('legal');
                }}
              />
              <ThemeSelectorCard
                value={display.themePreference}
                resolvedMode={display.mode}
                language={language}
                onSelect={(nextPref, origin) => {
                  // Do not push an inline banner at top of ScrollView during theme switch (prevents vertical jump!)
                  change({ themePreference: nextPref }, { origin });
                }}
              />
            </SettingsSection>

            {/* GROUP 4 — HELP & SUPPORT */}
            <SettingsSection title={language === 'ta' ? 'உதவி & ஆதரவு' : 'Help & Support'}>
              <SettingsRow
                icon="help-circle-outline"
                title={language === 'ta' ? 'உதவி & ஆதரவு' : 'Help & Support'}
                onPress={() => {
                  setNotice(null);
                  setRoute('support');
                }}
              />
              <SettingsRow
                icon="shield-checkmark-outline"
                title={language === 'ta' ? 'விதிமுறைகள் & நிபந்தனைகள்' : 'Terms & Conditions'}
                onPress={() => setGuideTopic('legal')}
              />
              <SettingsRow
                icon="document-text-outline"
                title={language === 'ta' ? 'தனியுரிமைக் கொள்கை' : 'Privacy Policy'}
                onPress={() => setGuideTopic('legal')}
              />
              <SettingsRow
                icon="information-circle-outline"
                title={language === 'ta' ? 'டிரிம்லி பற்றி' : 'About Trimmly'}
                onPress={() => {
                  setNotice(null);
                  setRoute('about');
                }}
                isLast
              />
            </SettingsSection>

            {/* GROUP 5 — ACCOUNT */}
            <SettingsSection
              title={language === 'ta' ? 'கணக்கு' : 'Account'}
              style={styles.signOutSection}
            >
              <SettingsRow
                icon="log-out-outline"
                title={language === 'ta' ? 'வெளியேறு' : 'Logout'}
                onPress={handleSignOutPress}
              />
              <SettingsRow
                icon="trash-outline"
                title={language === 'ta' ? 'கணக்கை நீக்கு' : 'Delete Account'}
                destructive
                onPress={() => {
                  setNotice(null);
                  setRoute('account');
                }}
                isLast
              />
            </SettingsSection>

            {/* App Version Footer */}
            <AppText variant="caption" color="muted" align="center" style={styles.versionFooter}>
              Trimmly v{appVersion.version}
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

        {route === 'legal' ? (
          <PrivacyLegalView
            userId={profile?.id}
            language={language}
            onOpenDeleteAccount={() => {
              setNotice(null);
              setRoute('account');
            }}
            onOpenAbout={() => {
              setNotice(null);
              setRoute('about');
            }}
            onNotice={showNotice}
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
            userId={profile?.id}
            onResetSettings={handleResetConfirmed}
            onSignOut={onSignOut}
            onError={msg => showNotice('error', msg)}
          />
        ) : null}
      </Animated.ScrollView>

      <EditProfileModal
        visible={editModalVisible}
        fullName={fullNameInput}
        photoUri={photoUri}
        onPressPhoto={() => setPhotoSheetVisible(true)}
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

      <ProfilePhotoActionSheet
        visible={photoSheetVisible}
        photoUri={photoUri}
        photoSource={photoSource}
        hasCustomPhoto={hasCustomPhoto}
        hasGooglePhoto={hasGooglePhoto}
        busy={updatingPhoto}
        onClose={() => setPhotoSheetVisible(false)}
        onTakePhoto={() => {
          void pickAndSavePhoto('camera')
            .then(res => {
              if (res.status === 'saved') {
                showNotice('success', translate('profile_photo.updated', language));
              } else if (res.status === 'permission_denied') {
                showNotice('error', 'Camera permission is required to take a profile photo.');
              }
            })
            .catch(err => {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Unable to save profile photo.'
              );
            });
        }}
        onChooseGallery={() => {
          void pickAndSavePhoto('gallery')
            .then(res => {
              if (res.status === 'saved') {
                showNotice('success', translate('profile_photo.updated', language));
              } else if (res.status === 'permission_denied') {
                showNotice(
                  'error',
                  'Photo library permission is required to choose a profile photo.'
                );
              }
            })
            .catch(err => {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Unable to save profile photo.'
              );
            });
        }}
        onUseGooglePhoto={() => {
          void restoreGooglePhoto()
            .then(() => {
              showNotice('success', translate('profile_photo.updated', language));
            })
            .catch(err => {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Unable to restore Google profile photo.'
              );
            });
        }}
        onRemovePhoto={() => {
          void removePhoto()
            .then(() => {
              showNotice('success', 'Custom profile photo removed.');
            })
            .catch(err => {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Unable to remove profile photo.'
              );
            });
        }}
      />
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
    width: 48,
    height: 48,
    marginLeft: -8,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 760,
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
  idRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 6 },
  copyIconBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  copiedPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999
  },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  shortcut: {
    flexGrow: 1,
    flexBasis: 152,
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    alignItems: 'center',
    minHeight: 52,
    borderRadius: 16
  },
  identityHeader: {
    padding: 16,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14
  },
  avatarTapWrap: {
    position: 'relative'
  },
  avatarPhoto: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: '#E7BB68'
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E7BB68',
    borderWidth: 2,
    borderColor: '#FAF8F3',
    alignItems: 'center',
    justifyContent: 'center'
  },
  walletCard: {
    backgroundColor: '#3D2118',
    backgroundImage: 'linear-gradient(120deg, #684333 0%, #3D2118 58%, #28130F 100%)',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    gap: 12,
    overflow: 'hidden',
    shadowColor: '#211C18',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4
  },
  walletWatermark: {
    position: 'absolute',
    right: -14,
    bottom: -14
  },
  walletTopRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  walletTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexGrow: 1,
    flexBasis: 185,
    flexWrap: 'wrap'
  },
  walletRestrictedBadge: {
    backgroundColor: 'rgba(220, 38, 38, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(252, 165, 165, 0.5)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2
  },
  walletTestBadge: {
    backgroundColor: '#FDE68A',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2
  },
  viewWalletPill: {
    backgroundColor: '#E7BB68',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  walletBalanceBlock: {
    gap: 3
  },
  walletSplitLine: {
    color: '#E7DAC6',
    marginTop: 4
  },
  walletRestrictionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  walletLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8
  },
  walletErrorRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6
  },
  walletRetryBtn: {
    backgroundColor: '#E7BB68',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  signOutSection: {
    marginBottom: 10
  },
  versionFooter: {
    marginTop: 4
  }
});
