import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Switch,
  TouchableOpacity,
  Vibration,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND, getSupabaseClient } from '@quickcut/shared';
import {
  AppText,
  SegmentedControl,
  showConfirmDialog,
  useTheme,
  trimlyAlert,
  openWebsite
} from '@quickcut/ui';
import { Wordmark } from '../../components/Brand';
import { CustomerOnboarding } from '../Auth/CustomerOnboarding';
import { useTrimlyAnimationsOptional } from '../../components/animations';
import { TrimlyButtonLoader } from '../../components/loading';
import { NavigationPreferencesSection } from '../../components/navigation';
import type { ShopViewMode } from '../../constants/customer';
import { LocalProfilePhotoService } from '../../services/localProfilePhotoService';
import type {
  CustomerSettings,
  DistanceUnit,
  NearbyRadiusOption
} from '../../services/customerSettingsService';
import {
  getNotificationPermissionStatus,
  type NotificationPermissionState,
  requestNotificationPermissions
} from '../../services/notifications';
import { type CustomerAppVersionInfo, formatRadiusOptionLabel } from '../../utils/settingsUi';
import type { GuideTopicKey } from './SettingsInfoModals';
import { SettingsRow, SettingsSection } from './SettingsPrimitives';

const VIEW_MODE_OPTIONS = [
  { key: 'map' as const, label: 'Map' },
  { key: 'list' as const, label: 'List' }
] as const;

const DISTANCE_UNIT_OPTIONS = [
  { key: 'km' as const, label: 'Kilometres' },
  { key: 'mi' as const, label: 'Miles' }
] as const;

const NEARBY_RADII: readonly NearbyRadiusOption[] = [2, 5, 10, 25];

function useSwitchTrackColors() {
  const theme = useTheme();
  return {
    false: theme.colors.borderStrong,
    true: theme.colors.ink
  };
}

interface PrivacySettingsViewProps {
  hideNameFromShop: boolean;
  hidePhoneFromShop: boolean;
  customerCode?: string;
  disabled?: boolean;
  onTogglePrivacy: (patch: { hideNameFromShop?: boolean; hidePhoneFromShop?: boolean }) => void;
}

export function PrivacySettingsView({
  hideNameFromShop,
  hidePhoneFromShop,
  customerCode,
  disabled = false,
  onTogglePrivacy
}: PrivacySettingsViewProps) {
  const theme = useTheme();
  const trackColor = useSwitchTrackColors();

  return (
    <SettingsSection>
      <SettingsRow
        icon="eye-off-outline"
        title="Hide name"
        subtitle={
          hideNameFromShop
            ? customerCode
              ? `Shops see ${customerCode}`
              : 'Hidden from salon staff'
            : 'Visible to salon staff'
        }
        trailing={
          <Switch
            value={hideNameFromShop}
            disabled={disabled}
            onValueChange={val => onTogglePrivacy({ hideNameFromShop: val })}
            accessibilityLabel="Hide name"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />

      <SettingsRow
        icon="call-outline"
        title="Hide phone number"
        subtitle={hidePhoneFromShop ? 'Hidden from salon staff' : 'Visible to salon staff'}
        isLast
        trailing={
          <Switch
            value={hidePhoneFromShop}
            disabled={disabled}
            onValueChange={val => onTogglePrivacy({ hidePhoneFromShop: val })}
            accessibilityLabel="Hide phone number"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
    </SettingsSection>
  );
}

interface NotificationsSettingsViewProps {
  settings: CustomerSettings;
  onUpdateSettings: (patch: Partial<CustomerSettings>, feedback?: string) => void;
}

export function NotificationsSettingsView({
  settings,
  onUpdateSettings
}: NotificationsSettingsViewProps) {
  const theme = useTheme();
  const trackColor = useSwitchTrackColors();
  const [notifStatus, setNotifStatus] = useState<NotificationPermissionState>('unsupported');

  const refreshNotifStatus = useCallback(async () => {
    const status = await getNotificationPermissionStatus();
    setNotifStatus(status);
  }, []);

  useEffect(() => {
    void refreshNotifStatus();
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        void refreshNotifStatus();
      }
    });
    return () => sub.remove();
  }, [refreshNotifStatus]);

  const handleToggleTurnAlerts = async (enabled: boolean) => {
    onUpdateSettings(
      { queueTurnAlerts: enabled },
      enabled ? 'Queue turn alerts turned on' : 'Queue turn alerts paused'
    );
    if (enabled) {
      await requestNotificationPermissions();
      await refreshNotifStatus();
    }
  };

  const handleToggleVibration = (enabled: boolean) => {
    onUpdateSettings(
      { hapticsEnabled: enabled },
      enabled ? 'Vibration enabled' : 'Vibration muted'
    );
    if (enabled && Platform.OS !== 'web') {
      Vibration.vibrate(20);
    }
  };

  const handleEnableDeviceAlerts = async () => {
    const granted = await requestNotificationPermissions();
    await refreshNotifStatus();
    if (!granted && Platform.OS !== 'web') {
      Linking.openSettings().catch(() => {
        trimlyAlert(
          'Notifications Disabled',
          'Open device Settings and allow notifications for Trimmly.'
        );
      });
    }
  };

  return (
    <>
      <SettingsSection>
        <SettingsRow
          icon="notifications-outline"
          title="Queue turn alerts"
          subtitle="Notify when your turn approaches"
          trailing={
            <Switch
              value={settings.queueTurnAlerts}
              onValueChange={val => {
                void handleToggleTurnAlerts(val);
              }}
              accessibilityLabel="Queue turn alerts"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="volume-high-outline"
          title="Chair-ready sound"
          trailing={
            <Switch
              value={settings.chairReadySound}
              onValueChange={val => onUpdateSettings({ chairReadySound: val })}
              accessibilityLabel="Chair-ready sound"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="phone-portrait-outline"
          title="Vibration"
          trailing={
            <Switch
              value={settings.hapticsEnabled}
              onValueChange={handleToggleVibration}
              accessibilityLabel="Vibration"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="moon-outline"
          title="Silent hours"
          subtitle="Mute alerts from 10 PM to 8 AM"
          isLast
          trailing={
            <Switch
              value={settings.silentHoursEnabled}
              onValueChange={val => onUpdateSettings({ silentHoursEnabled: val })}
              accessibilityLabel="Silent hours"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="Categories & Push Preferences">
        <SettingsRow
          icon="phone-portrait-outline"
          title="Push notifications"
          subtitle="Receive alerts when Trimmly is in background"
          trailing={
            <Switch
              value={settings.pushNotificationsEnabled !== false}
              onValueChange={val => onUpdateSettings({ pushNotificationsEnabled: val })}
              accessibilityLabel="Push notifications"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="calendar-outline"
          title="Appointment reminders"
          trailing={
            <Switch
              value={settings.notifAppointments !== false}
              onValueChange={val => onUpdateSettings({ notifAppointments: val })}
              accessibilityLabel="Appointment reminders"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="card-outline"
          title="Payment updates"
          subtitle="Verified receipts & refund status"
          trailing={
            <Switch
              value={settings.notifPayments !== false}
              onValueChange={val => onUpdateSettings({ notifPayments: val })}
              accessibilityLabel="Payment updates"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="wallet-outline"
          title="Wallet updates"
          subtitle="Recharges, deductions & refunds"
          trailing={
            <Switch
              value={settings.notifWallet !== false}
              onValueChange={val => onUpdateSettings({ notifWallet: val })}
              accessibilityLabel="Wallet updates"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="ribbon-outline"
          title="Rewards & referrals"
          trailing={
            <Switch
              value={settings.notifRewards !== false}
              onValueChange={val => onUpdateSettings({ notifRewards: val })}
              accessibilityLabel="Rewards and referrals"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="heart-outline"
          title="Favourite salon alerts"
          trailing={
            <Switch
              value={settings.notifFavourites !== false}
              onValueChange={val => onUpdateSettings({ notifFavourites: val })}
              accessibilityLabel="Favourite salon alerts"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="gift-outline"
          title="Offers & promotions"
          subtitle="Optional — off by default"
          trailing={
            <Switch
              value={Boolean(settings.notifOffers)}
              onValueChange={val => onUpdateSettings({ notifOffers: val })}
              accessibilityLabel="Offers and promotions"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="megaphone-outline"
          title="Platform announcements"
          isLast
          trailing={
            <Switch
              value={settings.notifAnnouncements !== false}
              onValueChange={val => onUpdateSettings({ notifAnnouncements: val })}
              accessibilityLabel="Platform announcements"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
      </SettingsSection>

      {notifStatus === 'denied' ? (
        <SettingsSection>
          <SettingsRow
            icon="notifications-off-outline"
            title="Device notifications are off"
            subtitle="Tap to open system settings and allow alerts"
            onPress={() => {
              void handleEnableDeviceAlerts();
            }}
            isLast
          />
        </SettingsSection>
      ) : null}

      <NavigationPreferencesSection />
    </>
  );
}

interface AppPreferencesViewProps {
  settings: CustomerSettings;
  syncingData: boolean;
  onUpdateSettings: (patch: Partial<CustomerSettings>, feedback?: string) => void;
  onSyncData: () => Promise<void> | void;
}

export function AppPreferencesView({
  settings,
  syncingData,
  onUpdateSettings,
  onSyncData
}: AppPreferencesViewProps) {
  const theme = useTheme();
  const trackColor = useSwitchTrackColors();
  const anim = useTrimlyAnimationsOptional();

  return (
    <>
      <SettingsSection>
        <SettingsRow icon="map-outline" title="Map or List view">
          <SegmentedControl<ShopViewMode>
            options={VIEW_MODE_OPTIONS}
            value={settings.defaultDiscoverView}
            onChange={next =>
              onUpdateSettings(
                { defaultDiscoverView: next },
                `Default discovery view set to ${next === 'map' ? 'Map' : 'List'}`
              )
            }
          />
        </SettingsRow>

        <SettingsRow icon="speedometer-outline" title="Kilometres or Miles">
          <SegmentedControl<DistanceUnit>
            options={DISTANCE_UNIT_OPTIONS}
            value={settings.distanceUnit}
            onChange={next =>
              onUpdateSettings(
                { distanceUnit: next },
                `Distance unit set to ${next === 'mi' ? 'Miles' : 'Kilometres'}`
              )
            }
          />
        </SettingsRow>

        <SettingsRow icon="locate-outline" title="Nearby search radius" isLast>
          <View style={styles.radiusChipsRow}>
            {NEARBY_RADII.map(radiusKm => {
              const selected = settings.nearbyRadiusKm === radiusKm;
              const chipLabel = formatRadiusOptionLabel(radiusKm, settings.distanceUnit);

              return (
                <TouchableOpacity
                  key={radiusKm}
                  onPress={() =>
                    onUpdateSettings(
                      { nearbyRadiusKm: radiusKm },
                      `Search radius set to ${chipLabel}`
                    )
                  }
                  activeOpacity={0.8}
                  accessibilityRole="radio"
                  accessibilityLabel={`Nearby search radius ${chipLabel}`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.radiusChip,
                    {
                      backgroundColor: selected ? theme.colors.ink : theme.colors.surfaceMuted,
                      borderColor: selected ? theme.colors.ink : theme.colors.border
                    }
                  ]}
                >
                  <AppText
                    variant="caption"
                    weight={selected ? '700' : '600'}
                    color={selected ? 'onInk' : 'secondary'}
                  >
                    {chipLabel}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection>
        <SettingsRow
          icon="sync-outline"
          title="Live queue auto-refresh"
          trailing={
            <Switch
              value={settings.autoRefreshLiveQueue}
              onValueChange={val => onUpdateSettings({ autoRefreshLiveQueue: val })}
              accessibilityLabel="Live queue auto-refresh"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="cloud-download-outline"
          title="Sync shops and wait times"
          disabled={syncingData}
          trailing={
            syncingData ? (
              <TrimlyButtonLoader size={18} color={theme.colors.ink} />
            ) : (
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            )
          }
          onPress={() => {
            void onSyncData();
          }}
          isLast
        />
      </SettingsSection>

      {anim ? (
        <SettingsSection>
          <SettingsRow
            icon="sparkles-outline"
            title="Premium Animations"
            subtitle="Ticket dispenser, scissors cut, coins & receipt printing"
            trailing={
              <Switch
                value={anim.preferences.premiumAnimations}
                onValueChange={val => anim.updatePreferences({ premiumAnimations: val })}
                accessibilityLabel="Premium Animations"
                trackColor={trackColor}
                thumbColor={theme.colors.surface}
              />
            }
          />
          <SettingsRow
            icon="hand-left-outline"
            title="Haptic Feedback"
            subtitle="Subtle vibration cues on key moments"
            trailing={
              <Switch
                value={anim.preferences.hapticsEnabled}
                onValueChange={val => anim.updatePreferences({ hapticsEnabled: val })}
                accessibilityLabel="Haptic Feedback"
                trackColor={trackColor}
                thumbColor={theme.colors.surface}
              />
            }
          />
          <SettingsRow
            icon="star-outline"
            title="Golden Sparkle Effects"
            subtitle="Subtle particle bursts on celebrations"
            trailing={
              <Switch
                value={anim.preferences.goldenSparkles}
                onValueChange={val => anim.updatePreferences({ goldenSparkles: val })}
                accessibilityLabel="Golden Sparkle Effects"
                trackColor={trackColor}
                thumbColor={theme.colors.surface}
              />
            }
          />
          <SettingsRow
            icon="accessibility-outline"
            title="Reduced Motion"
            subtitle={
              anim.preferences.reducedMotionOverride === 'system'
                ? `Following device (${anim.systemReducedMotion ? 'On' : 'Off'})`
                : 'Manual override active'
            }
            trailing={
              <Switch
                value={anim.effectiveReducedMotion}
                onValueChange={val =>
                  anim.updatePreferences({ reducedMotionOverride: val ? 'on' : 'off' })
                }
                accessibilityLabel="Reduced Motion"
                trackColor={trackColor}
                thumbColor={theme.colors.surface}
              />
            }
          />
          <SettingsRow
            icon="notifications-circle-outline"
            title="Live Queue Notifications"
            subtitle="Ongoing token status updates while waiting"
            isLast
            trailing={
              <Switch
                value={anim.preferences.liveQueueNotifications}
                onValueChange={val => anim.updatePreferences({ liveQueueNotifications: val })}
                accessibilityLabel="Live Queue Notifications"
                trackColor={trackColor}
                thumbColor={theme.colors.surface}
              />
            }
          />
        </SettingsSection>
      ) : null}

      <NavigationPreferencesSection />
    </>
  );
}

interface HelpSupportViewProps {
  onOpenFeedback: () => void;
  onContactTeam: () => void;
  onOpenGuide: (topic: GuideTopicKey) => void;
}

export function HelpSupportView({
  onOpenFeedback,
  onContactTeam,
  onOpenGuide
}: HelpSupportViewProps) {
  return (
    <SettingsSection>
      <SettingsRow
        icon="chatbubble-ellipses-outline"
        title="Send feedback"
        onPress={onOpenFeedback}
      />
      <SettingsRow icon="mail-outline" title="Contact Trimmly team" onPress={onContactTeam} />
      <SettingsRow
        icon="globe-outline"
        title="Online help centre"
        onPress={() => void openWebsite('help')}
      />
      <SettingsRow
        icon="open-outline"
        title="Website contact form"
        onPress={() => void openWebsite('contact')}
      />
      <SettingsRow
        icon="qr-code-outline"
        title="How check-in works"
        onPress={() => onOpenGuide('checkin')}
      />
      <SettingsRow
        icon="time-outline"
        title="How waiting time works"
        onPress={() => onOpenGuide('waittimes')}
      />
      <SettingsRow
        icon="help-circle-outline"
        title="FAQs"
        onPress={() => onOpenGuide('faqs')}
        isLast
      />
    </SettingsSection>
  );
}

interface AboutQuickCutViewProps {
  appVersion: CustomerAppVersionInfo;
  onOpenGuide: (topic: GuideTopicKey) => void;
}

export function AboutQuickCutView({ appVersion, onOpenGuide }: AboutQuickCutViewProps) {
  const [replaying, setReplaying] = useState(false);
  const closeReplay = useCallback(() => setReplaying(false), []);
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          alignItems: 'center',
          paddingVertical: 20,
          paddingHorizontal: 16,
          backgroundColor: '#3D2118',
          backgroundImage: 'linear-gradient(135deg, #684333 0%, #3D2118 70%)',
          borderRadius: 16,
          borderWidth: 1,
          borderColor: 'rgba(201, 169, 104, 0.4)',
          gap: 8
        }}
      >
        <Wordmark width={182} light />
        <AppText variant="caption" weight="600" style={{ color: '#C9A968' }}>
          {BRAND.tagline}
        </AppText>
      </View>

      <SettingsSection>
        <SettingsRow
          icon="globe-outline"
          title="Visit trimmly.in"
          onPress={() => void openWebsite('home')}
        />
        <SettingsRow
          icon="play-circle-outline"
          title="Replay Introduction"
          onPress={() => setReplaying(true)}
        />
        <SettingsRow
          icon="shield-checkmark-outline"
          title="Privacy policy"
          onPress={() => onOpenGuide('privacy')}
        />
        <SettingsRow
          icon="document-text-outline"
          title="Legal information"
          onPress={() => onOpenGuide('legal')}
        />
        <SettingsRow
          icon="information-circle-outline"
          title="App version"
          trailingText={appVersion.label}
          isLast
        />
      </SettingsSection>
      {replaying && (
        <Modal
          visible
          statusBarTranslucent
          navigationBarTranslucent
          presentationStyle="fullScreen"
          onRequestClose={closeReplay}
        >
          <CustomerOnboarding replay onFinish={closeReplay} />
        </Modal>
      )}
      <AppText variant="micro" color="muted" align="center" style={{ marginTop: 4 }}>
        © {new Date().getFullYear()} {BRAND.name}. All rights reserved.
      </AppText>
    </View>
  );
}

interface AccountManagementViewProps {
  userId?: string;
  onResetSettings: () => void;
  onSignOut: () => void | Promise<void>;
  onError: (msg: string) => void;
}

export function AccountManagementView({
  userId,
  onResetSettings,
  onSignOut,
  onError
}: AccountManagementViewProps) {
  const [deleting, setDeleting] = useState(false);

  const handleConfirmReset = () => {
    showConfirmDialog({
      title: 'Reset preferences and local data',
      message:
        'Restore notification alerts, map/list default, distance units, and search radius to default values?',
      confirmLabel: 'Reset',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onResetSettings
    });
  };

  const handleConfirmDeletion = () => {
    showConfirmDialog({
      title: 'Request account deletion?',
      message:
        'Access will stop immediately. Business records are retained. Contact support during the recovery period to restore access.',
      confirmLabel: 'Request deletion',
      cancelLabel: 'Keep account',
      destructive: true,
      onConfirm: async () => {
        setDeleting(true);
        try {
          const { data, error } = await getSupabaseClient().rpc(
            'request_my_account_deletion' as never
          );
          const result = data as { success: boolean; recovery_until: string } | null;
          if (error || !result?.success) {
            const msg = error?.message || 'Could not confirm deletion request. Contact support.';
            onError(msg);
            trimlyAlert('Deletion Failed', msg);
            return;
          }
          if (userId) {
            await LocalProfilePhotoService.purgeAccountPhotos(userId);
          }
          trimlyAlert(
            'Request recorded',
            'Recovery available until ' + new Date(result.recovery_until).toLocaleString()
          );
          await onSignOut();
        } catch (err: unknown) {
          const msg =
            err instanceof Error ? err.message : 'Unable to reach server. Please try again.';
          onError(msg);
        } finally {
          setDeleting(false);
        }
      }
    });
  };

  return (
    <SettingsSection>
      <SettingsRow
        icon="refresh-outline"
        title="Reset preferences and local data"
        onPress={handleConfirmReset}
      />
      <SettingsRow
        icon="trash-outline"
        title="Request account deletion"
        subtitle="Disable access and start recovery period"
        destructive
        disabled={deleting}
        onPress={handleConfirmDeletion}
        isLast
      />
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  radiusChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  radiusChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
