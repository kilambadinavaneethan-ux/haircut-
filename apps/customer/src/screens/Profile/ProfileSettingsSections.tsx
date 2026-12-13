import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Platform,
  StyleSheet,
  Switch,
  TouchableOpacity,
  Vibration,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, SegmentedControl, showConfirmDialog, useTheme } from '@quickcut/ui';
import type { ShopViewMode } from '../../constants/customer';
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
import type { GuideTopicKey } from './SettingsInfoModals';
import { SettingsRow, SettingsSection } from './SettingsPrimitives';

interface ProfileSettingsSectionsProps {
  settings: CustomerSettings;
  hideNameFromShop: boolean;
  hidePhoneFromShop: boolean;
  customerCode?: string;
  privacyDisabled?: boolean;
  syncingData: boolean;
  appVersion?: string;
  onTogglePrivacy: (patch: { hideNameFromShop?: boolean; hidePhoneFromShop?: boolean }) => void;
  onUpdateSettings: (patch: Partial<CustomerSettings>) => void;
  onResetSettings: () => void;
  onSyncData: () => void | Promise<void>;
  onNavigateToHistory?: () => void;
  onOpenFeedback: () => void;
  onOpenGuide: (topic: GuideTopicKey) => void;
}

const VIEW_MODE_OPTIONS = [
  { key: 'map' as const, label: 'Map View' },
  { key: 'list' as const, label: 'List View' }
] as const;

const DISTANCE_UNIT_OPTIONS = [
  { key: 'km' as const, label: 'Kilometers' },
  { key: 'mi' as const, label: 'Miles' }
] as const;

const NEARBY_RADII: readonly NearbyRadiusOption[] = [2, 5, 10, 25];

function formatRadiusChip(radiusKm: NearbyRadiusOption, unit: DistanceUnit): string {
  if (unit === 'mi') {
    const miles = (radiusKm * 0.621371).toFixed(1).replace(/\.0$/, '');
    return `${miles} mi`;
  }
  return `${radiusKm} km`;
}

export function ProfileSettingsSections({
  settings,
  hideNameFromShop,
  hidePhoneFromShop,
  customerCode,
  privacyDisabled = false,
  syncingData,
  appVersion = '1.0.0',
  onTogglePrivacy,
  onUpdateSettings,
  onResetSettings,
  onSyncData,
  onNavigateToHistory,
  onOpenFeedback,
  onOpenGuide
}: ProfileSettingsSectionsProps) {
  const theme = useTheme();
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
    onUpdateSettings({ queueTurnAlerts: enabled });
    if (enabled) {
      await requestNotificationPermissions();
      await refreshNotifStatus();
    }
  };

  const handleToggleHaptics = (enabled: boolean) => {
    onUpdateSettings({ hapticsEnabled: enabled });
    if (enabled && Platform.OS !== 'web') {
      Vibration.vibrate(20);
    }
  };

  const handleTurnOnAlertsPress = async () => {
    const granted = await requestNotificationPermissions();
    await refreshNotifStatus();
    if (!granted && Platform.OS !== 'web') {
      Linking.openSettings().catch(() => {
        Alert.alert(
          'Notifications Disabled',
          'Open your device Settings app and enable notifications for QuickCut.'
        );
      });
    }
  };

  const handleConfirmReset = () => {
    showConfirmDialog({
      title: 'Reset Preferences & Local Data',
      message:
        'Restore queue alerts, map view, search radius, and distance unit preferences to their defaults?',
      confirmLabel: 'Reset',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: onResetSettings
    });
  };

  const switchTrackColors = {
    false: theme.colors.borderStrong,
    true: theme.colors.ink
  };

  return (
    <>
      {/* PRIVACY */}
      <SettingsSection title="Privacy">
        <SettingsRow
          icon="eye-off-outline"
          title="Hide name"
          subtitle={
            hideNameFromShop
              ? customerCode
                ? `On · Shops only see ${customerCode}`
                : 'On · Your name is hidden from shops'
              : 'Off · Your name is shown to shop owner & staff'
          }
          trailing={
            <Switch
              value={hideNameFromShop}
              disabled={privacyDisabled}
              onValueChange={val => onTogglePrivacy({ hideNameFromShop: val })}
              accessibilityLabel="Hide name from owner and staff"
              trackColor={switchTrackColors}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="call-outline"
          title="Hide phone"
          subtitle={
            hidePhoneFromShop
              ? 'On · Your phone number is hidden from shops'
              : 'Off · Your phone number is shown to shop owner & staff'
          }
          isLast
          trailing={
            <Switch
              value={hidePhoneFromShop}
              disabled={privacyDisabled}
              onValueChange={val => onTogglePrivacy({ hidePhoneFromShop: val })}
              accessibilityLabel="Hide phone from owner and staff"
              trackColor={switchTrackColors}
              thumbColor={theme.colors.surface}
            />
          }
        />
      </SettingsSection>

      {/* QUEUE & VISITS */}
      <SettingsSection title="Queue & Visits">
        <SettingsRow
          icon="sync-outline"
          title="Live queue auto-refresh"
          subtitle={
            settings.autoRefreshLiveQueue
              ? 'On · refreshes wait times in the foreground'
              : 'Off · pull down to refresh manually'
          }
          trailing={
            <Switch
              value={settings.autoRefreshLiveQueue}
              onValueChange={val => onUpdateSettings({ autoRefreshLiveQueue: val })}
              accessibilityLabel="Live queue auto-refresh"
              trackColor={switchTrackColors}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="qr-code-outline"
          title="Your visits"
          subtitle="View past haircuts and queue tickets"
          onPress={onNavigateToHistory}
        />

        <SettingsRow
          icon="information-circle-outline"
          title="How check-in works"
          subtitle="Show your QR pass, pay the shop directly"
          onPress={() => onOpenGuide('checkin')}
          isLast
        />
      </SettingsSection>

      {/* LOOK & FEEL */}
      <SettingsSection title="Look & Feel">
        <SettingsRow icon="map-outline" title="Explore view">
          <SegmentedControl<ShopViewMode>
            options={VIEW_MODE_OPTIONS}
            value={settings.defaultDiscoverView}
            onChange={next => onUpdateSettings({ defaultDiscoverView: next })}
          />
        </SettingsRow>

        <SettingsRow icon="speedometer-outline" title="Distance units">
          <SegmentedControl<DistanceUnit>
            options={DISTANCE_UNIT_OPTIONS}
            value={settings.distanceUnit}
            onChange={next => onUpdateSettings({ distanceUnit: next })}
          />
        </SettingsRow>

        <SettingsRow
          icon="volume-high-outline"
          title="Chair-ready sound"
          subtitle="Play chime when your turn nears"
          trailing={
            <Switch
              value={settings.chairReadySound}
              onValueChange={val => onUpdateSettings({ chairReadySound: val })}
              accessibilityLabel="Chair-ready sound"
              trackColor={switchTrackColors}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="phone-portrait-outline"
          title="Haptics"
          subtitle="Vibrate when your turn is ready"
          isLast
          trailing={
            <Switch
              value={settings.hapticsEnabled}
              onValueChange={handleToggleHaptics}
              accessibilityLabel="Haptics"
              trackColor={switchTrackColors}
              thumbColor={theme.colors.surface}
            />
          }
        />
      </SettingsSection>

      {/* ALERTS */}
      <SettingsSection title="Alerts">
        <SettingsRow
          icon="notifications-outline"
          title="Queue turn alerts"
          subtitle={settings.queueTurnAlerts ? 'Notify when 2 spots ahead' : 'Turn alerts paused'}
          trailing={
            <Switch
              value={settings.queueTurnAlerts}
              onValueChange={val => {
                void handleToggleTurnAlerts(val);
              }}
              accessibilityLabel="Queue turn alerts"
              trackColor={switchTrackColors}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow
          icon="moon-outline"
          title="Silent 10 pm – 8 am"
          subtitle="Mute queue turn alerts overnight"
          trailing={
            <Switch
              value={settings.silentHoursEnabled}
              onValueChange={val => onUpdateSettings({ silentHoursEnabled: val })}
              accessibilityLabel="Silent 10 pm to 8 am"
              trackColor={switchTrackColors}
              thumbColor={theme.colors.surface}
            />
          }
        />

        <SettingsRow icon="location-outline" title="Nearby means" isLast>
          <View style={styles.radiusChipsRow}>
            {NEARBY_RADII.map(radiusKm => {
              const selected = settings.nearbyRadiusKm === radiusKm;
              const chipLabel = formatRadiusChip(radiusKm, settings.distanceUnit);

              return (
                <TouchableOpacity
                  key={radiusKm}
                  onPress={() => onUpdateSettings({ nearbyRadiusKm: radiusKm })}
                  activeOpacity={0.8}
                  accessibilityRole="radio"
                  accessibilityLabel={`Nearby radius ${chipLabel}`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.radiusChip,
                    {
                      backgroundColor: selected ? theme.colors.ink : theme.colors.surfaceMuted,
                      borderColor: selected ? theme.colors.ink : theme.colors.border,
                      borderRadius: theme.radius.full
                    }
                  ]}
                >
                  {selected ? (
                    <Ionicons name="checkmark" size={14} color={theme.colors.onInk} />
                  ) : null}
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

      {/* OS Notification Disabled Banner */}
      {notifStatus === 'denied' ? (
        <SettingsSection>
          <View style={styles.notifWarningBox}>
            <View style={styles.notifWarningRow}>
              <Ionicons
                name="notifications-off-outline"
                size={20}
                color={theme.colors.status.warning.text}
              />
              <AppText variant="body" color="secondary" style={styles.notifWarningText}>
                Notifications are off on this phone — alerts cannot reach you.
              </AppText>
            </View>
            <TouchableOpacity
              onPress={() => {
                void handleTurnOnAlertsPress();
              }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Turn on alerts"
              style={[
                styles.turnOnAlertsBtn,
                {
                  backgroundColor: theme.colors.status.danger.solid,
                  borderRadius: theme.radius.full
                }
              ]}
            >
              <Ionicons name="notifications-outline" size={16} color={theme.colors.surface} />
              <AppText variant="body" weight="700" color="inverse">
                Turn on alerts
              </AppText>
            </TouchableOpacity>
          </View>
        </SettingsSection>
      ) : null}

      {/* ABOUT */}
      <SettingsSection title="About">
        <SettingsRow
          icon="refresh-outline"
          title="How wait times work"
          onPress={() => onOpenGuide('waittimes')}
        />
        <SettingsRow
          icon="cloud-download-outline"
          title="Sync shops & wait times"
          trailingText={syncingData ? 'Syncing...' : undefined}
          onPress={() => {
            void onSyncData();
          }}
        />
        <SettingsRow
          icon="chatbubbles-outline"
          title="Ask the QuickCut team"
          onPress={onOpenFeedback}
        />
        <SettingsRow
          icon="shield-checkmark-outline"
          title="Privacy & legal"
          onPress={() => onOpenGuide('privacy')}
          isLast
        />
      </SettingsSection>

      {/* DESTRUCTIVE / RESET */}
      <SettingsSection>
        <SettingsRow
          icon="trash-outline"
          title="Reset preferences & local data"
          destructive
          onPress={handleConfirmReset}
          isLast
        />
      </SettingsSection>

      <AppText variant="caption" color="muted" align="center" style={styles.versionFooter}>
        QuickCut {appVersion}
      </AppText>
    </>
  );
}

const styles = StyleSheet.create({
  radiusChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  radiusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1
  },
  notifWarningBox: {
    paddingVertical: 16,
    gap: 14
  },
  notifWarningRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  notifWarningText: {
    flex: 1
  },
  turnOnAlertsBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 10
  },
  versionFooter: {
    marginTop: 4,
    marginBottom: 12
  }
});
