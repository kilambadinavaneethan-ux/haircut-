import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminSubrole,
  DEFAULT_WORKFORCE_MASTER_SETTINGS,
  type DistanceUnit,
  formatDistanceEquivalent,
  GEOFENCE_LIMITS,
  getSupabaseClient,
  metresToUnitValue,
  RADIUS_PRESETS_M,
  sanitizeLocationError,
  type SalonOverrideMode,
  unitInputToMetres,
  validateMasterWorkforceSettings,
  type WorkforceMasterSettings,
  type WorkforceSettingsHistoryItem
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FilterChips,
  IconButton,
  LoadingState,
  Screen,
  StatCard,
  StatusPill,
  useTabBarHeight,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

type ControlTab = 'settings' | 'salons' | 'history' | 'analytics';
type SalonFilter = 'all' | 'global' | 'enabled' | 'disabled';

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getRpc(): RpcCaller {
  return getSupabaseClient() as unknown as RpcCaller;
}

interface WorkforceAnalytics {
  salons_with_geofencing: number;
  checked_in_staff: number;
  gps_passed: number;
  gps_failed: number;
  qr_verifications: number;
  temp_approvals: number;
  suspicious_events: number;
  salons_missing_gps: number;
}

interface SalonOverrideRow {
  id: string;
  name: string;
  address: string;
  status: string;
  has_gps: boolean;
  override_mode: SalonOverrideMode;
  allowed_radius_m: number;
  warning_radius_m: number;
  qr_verification_enabled: boolean;
  override_updated_at: string | null;
}

interface WorkforceControlScreenProps {
  adminScope: AdminSubrole | null;
  bottomInset: number;
  onBack: () => void;
}

const FEATURE_SWITCHES: ReadonlyArray<{
  key: keyof Pick<
    WorkforceMasterSettings,
    | 'gps_verification_enabled'
    | 'qr_verification_enabled'
    | 'auto_attendance_enabled'
    | 'mock_location_detection_enabled'
    | 'temp_approval_enabled'
    | 'allow_owner_configuration'
    | 'auto_reverification_enabled'
    | 'outside_notifications_enabled'
    | 'location_audit_logs_enabled'
  >;
  title: string;
  subtitle: string;
  dependsOnMaster: boolean;
}> = [
  {
    key: 'gps_verification_enabled',
    title: 'GPS Verification',
    subtitle: 'Verify staff proximity against salon coordinates',
    dependsOnMaster: true
  },
  {
    key: 'qr_verification_enabled',
    title: 'Dynamic QR Verification',
    subtitle: 'Allow 60-second ephemeral salon QR code check-in',
    dependsOnMaster: true
  },
  {
    key: 'auto_attendance_enabled',
    title: 'Automatic Attendance',
    subtitle: 'Create attendance sessions automatically on verification',
    dependsOnMaster: true
  },
  {
    key: 'mock_location_detection_enabled',
    title: 'Mock Location Detection',
    subtitle: 'Flag simulated/mocked GPS readings as unverified',
    dependsOnMaster: true
  },
  {
    key: 'temp_approval_enabled',
    title: 'Owner Emergency Approval',
    subtitle: 'Allow owners to grant temporary operational access',
    dependsOnMaster: true
  },
  {
    key: 'allow_owner_configuration',
    title: 'Owner Location Customization',
    subtitle: 'Allow owners to tune salon radius within global limits',
    dependsOnMaster: true
  },
  {
    key: 'auto_reverification_enabled',
    title: 'Automatic Location Reverification',
    subtitle: 'Recheck staff foreground location periodically on shift',
    dependsOnMaster: true
  },
  {
    key: 'outside_notifications_enabled',
    title: 'Outside Salon Notifications',
    subtitle: 'Alert owners when checked-in staff leave the zone',
    dependsOnMaster: true
  },
  {
    key: 'location_audit_logs_enabled',
    title: 'Location Verification Audit Logs',
    subtitle: 'Log rounded distance events (settings history is always kept)',
    dependsOnMaster: true
  }
];

export function WorkforceControlScreen({
  adminScope,
  bottomInset,
  onBack
}: WorkforceControlScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(4);
  const theme = useTheme();
  const [tab, setTab] = useState<ControlTab>('settings');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canConfigure, setCanConfigure] = useState(false);
  const [canToggleMaster, setCanToggleMaster] = useState(adminScope === 'super_admin');
  const [analytics, setAnalytics] = useState<WorkforceAnalytics | null>(null);
  const [settings, setSettings] = useState<WorkforceMasterSettings | null>(null);
  const [salons, setSalons] = useState<SalonOverrideRow[]>([]);
  const [history, setHistory] = useState<WorkforceSettingsHistoryItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [savingMaster, setSavingMaster] = useState(false);
  const [savingSalonId, setSavingSalonId] = useState<string | null>(null);
  const [changeReason, setChangeReason] = useState('');

  // Salon search & filter
  const [salonQuery, setSalonQuery] = useState('');
  const [salonFilter, setSalonFilter] = useState<SalonFilter>('all');

  // Distance unit & numeric fields
  const [unit, setUnit] = useState<DistanceUnit>('m');
  const [allowedRadius, setAllowedRadius] = useState('100');
  const [warningRadius, setWarningRadius] = useState('150');
  const [ownerMinRadius, setOwnerMinRadius] = useState('50');
  const [ownerMaxRadius, setOwnerMaxRadius] = useState('500');
  const [graceMin, setGraceMin] = useState('5');
  const [maxAcc, setMaxAcc] = useState('50');
  const [recheckMin, setRecheckMin] = useState('5');
  const [tempApprovalMin, setTempApprovalMin] = useState('30');
  const [qrSec, setQrSec] = useState('60');

  const applySettingsToForm = useCallback(
    (next: WorkforceMasterSettings, activeUnit: DistanceUnit = unit) => {
      setSettings({
        ...DEFAULT_WORKFORCE_MASTER_SETTINGS,
        ...next
      });
      setAllowedRadius(metresToUnitValue(next.default_allowed_radius_m ?? 100, activeUnit));
      setWarningRadius(metresToUnitValue(next.default_warning_radius_m ?? 150, activeUnit));
      setOwnerMinRadius(metresToUnitValue(next.min_allowed_radius_m ?? 50, activeUnit));
      setOwnerMaxRadius(metresToUnitValue(next.max_allowed_radius_m ?? 500, activeUnit));
      setGraceMin(String(next.default_grace_period_minutes ?? 5));
      setMaxAcc(String(next.max_gps_accuracy_m ?? 50));
      setRecheckMin(String(next.recheck_interval_minutes ?? 5));
      setTempApprovalMin(String(next.default_temp_approval_minutes ?? 30));
      setQrSec(String(next.qr_validity_seconds ?? 60));
    },
    [unit]
  );

  const handleSwitchUnit = (nextUnit: DistanceUnit) => {
    if (nextUnit === unit) return;
    const allowedM = unitInputToMetres(allowedRadius, unit);
    const warningM = unitInputToMetres(warningRadius, unit);
    const minM = unitInputToMetres(ownerMinRadius, unit);
    const maxM = unitInputToMetres(ownerMaxRadius, unit);
    setUnit(nextUnit);
    if (Number.isFinite(allowedM)) setAllowedRadius(metresToUnitValue(allowedM, nextUnit));
    if (Number.isFinite(warningM)) setWarningRadius(metresToUnitValue(warningM, nextUnit));
    if (Number.isFinite(minM)) setOwnerMinRadius(metresToUnitValue(minM, nextUnit));
    if (Number.isFinite(maxM)) setOwnerMaxRadius(metresToUnitValue(maxM, nextUnit));
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await getRpc().rpc('admin_get_workforce_control');
      if (rpcErr) throw new Error(rpcErr.message);
      const res = data as {
        success?: boolean;
        error?: string;
        is_super_admin?: boolean;
        can_toggle_master?: boolean;
        can_configure?: boolean;
        settings?: WorkforceMasterSettings;
        analytics?: WorkforceAnalytics;
        salons?: SalonOverrideRow[];
        history?: WorkforceSettingsHistoryItem[];
      };
      if (!res?.success || !res.settings || !res.analytics) {
        throw new Error(res?.error || 'You do not have permission to view workforce controls.');
      }
      setCanConfigure(Boolean(res.can_configure));
      setCanToggleMaster(Boolean(res.can_toggle_master ?? res.is_super_admin));
      applySettingsToForm(res.settings);
      setAnalytics(res.analytics);
      setSalons(Array.isArray(res.salons) ? res.salons : []);
      setHistory(Array.isArray(res.history) ? res.history : []);
    } catch (err) {
      setError(sanitizeLocationError(err));
    } finally {
      setLoading(false);
    }
  }, [applySettingsToForm]);

  useEffect(() => {
    void load();
  }, [load]);

  // Realtime sync with refresh fallback
  useEffect(() => {
    const client = getSupabaseClient();
    const channel = client
      .channel('admin-workforce-settings-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'workforce_global_settings' },
        () => {
          void load();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'salon_geofencing_settings' },
        () => {
          void load();
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [load]);

  const executeToggleMaster = async (nextValue: boolean) => {
    if (!settings || !canToggleMaster) return;
    setSavingMaster(true);
    try {
      // Independent RPC: disabling Master Switch is NEVER blocked by unsaved draft radii
      const { data, error: rpcErr } = await getRpc().rpc('admin_set_master_location_switch', {
        p_enabled: nextValue,
        p_reason:
          changeReason.trim() || (nextValue ? 'Master switch enabled' : 'Master switch disabled')
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = data as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Unable to update master switch.');
      setSettings(prev => (prev ? { ...prev, geofencing_enabled: nextValue } : prev));
      setChangeReason('');
      await load();
    } catch (err) {
      trimlyAlert('Update Failed', sanitizeLocationError(err));
    } finally {
      setSavingMaster(false);
    }
  };

  const handleMasterSwitchPress = (nextValue: boolean) => {
    if (!canToggleMaster) {
      trimlyAlert(
        'Super Admin Only',
        'Only a Super Admin can turn the global Staff Location Restriction switch ON or OFF.'
      );
      return;
    }
    if (!nextValue) {
      trimlyAlert(
        'Disable Staff Location Restriction?',
        'Staff members will be able to perform their authorized salon operations from any location across the platform.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Disable Restriction',
            style: 'destructive',
            onPress: () => void executeToggleMaster(false)
          }
        ]
      );
    } else {
      trimlyAlert(
        'Enable Staff Location Restriction?',
        'Staff members will need to verify their workplace location before performing restricted operations.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Enable Restriction',
            onPress: () => void executeToggleMaster(true)
          }
        ]
      );
    }
  };

  const commitSaveSettings = async (candidate: WorkforceMasterSettings) => {
    setSaving(true);
    try {
      const { data, error: rpcErr } = await getRpc().rpc('admin_update_workforce_global_settings', {
        p_settings: candidate,
        p_reason: changeReason.trim() || null
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = data as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Could not update settings.');
      setChangeReason('');
      trimlyAlert('Saved', out.message || 'Location & attendance settings updated.');
      await load();
    } catch (err) {
      trimlyAlert('Save Failed', sanitizeLocationError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!settings || !canConfigure) return;

    // When Master Switch is OFF, allow saving master OFF independently without validating draft radii
    if (!settings.geofencing_enabled) {
      await executeToggleMaster(false);
      return;
    }

    const graceParsed = Number(graceMin.trim());
    const accParsed = Number(maxAcc.trim());
    const recheckParsed = Number(recheckMin.trim());
    const tempParsed = Number(tempApprovalMin.trim());
    const qrParsed = Number(qrSec.trim());

    const candidate: WorkforceMasterSettings = {
      ...settings,
      default_allowed_radius_m: unitInputToMetres(allowedRadius, unit),
      default_warning_radius_m: unitInputToMetres(warningRadius, unit),
      min_allowed_radius_m: unitInputToMetres(ownerMinRadius, unit),
      max_allowed_radius_m: unitInputToMetres(ownerMaxRadius, unit),
      default_grace_period_minutes: Number.isFinite(graceParsed) ? Math.round(graceParsed) : NaN,
      max_gps_accuracy_m: Number.isFinite(accParsed) ? Math.round(accParsed) : NaN,
      recheck_interval_minutes: Number.isFinite(recheckParsed) ? Math.round(recheckParsed) : NaN,
      default_temp_approval_minutes: Number.isFinite(tempParsed) ? Math.round(tempParsed) : 30,
      qr_validity_seconds: Number.isFinite(qrParsed) ? Math.round(qrParsed) : NaN
    };

    const validation = validateMasterWorkforceSettings(candidate);
    if (!validation.valid) {
      trimlyAlert('Invalid Configuration', validation.error || 'Please check your settings.');
      return;
    }

    if (validation.warnsLargeRadius) {
      trimlyAlert(
        `Large Radius (${formatDistanceEquivalent(candidate.default_allowed_radius_m)})`,
        'A larger radius allows staff to perform salon operations farther away from the workplace.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Confirm & Save',
            onPress: () => void commitSaveSettings(candidate)
          }
        ]
      );
      return;
    }

    await commitSaveSettings(candidate);
  };

  const handleResetDefaults = () => {
    if (!canToggleMaster) return;
    trimlyAlert(
      'Reset to Defaults?',
      'Restore all global location & attendance switches and thresholds to platform defaults (100m / 150m / 5m / 50m / 30m / 60s)?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Defaults',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setSaving(true);
              try {
                const { data, error: rpcErr } = await getRpc().rpc(
                  'admin_reset_workforce_defaults',
                  { p_reason: changeReason.trim() || 'Reset to platform defaults' }
                );
                if (rpcErr) throw new Error(rpcErr.message);
                const out = data as { success?: boolean; message?: string };
                if (!out?.success) throw new Error(out?.message || 'Reset failed.');
                setChangeReason('');
                await load();
                trimlyAlert('Defaults Restored', 'Workforce settings reset to defaults.');
              } catch (err) {
                trimlyAlert('Reset Failed', sanitizeLocationError(err));
              } finally {
                setSaving(false);
              }
            })();
          }
        }
      ]
    );
  };

  const handleSetSalonOverride = async (shopId: string, mode: SalonOverrideMode) => {
    if (!canConfigure) return;
    setSavingSalonId(shopId);
    try {
      const { data, error: rpcErr } = await getRpc().rpc('admin_set_salon_location_override', {
        p_shop_id: shopId,
        p_override_mode: mode,
        p_reason: changeReason.trim() || null
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = data as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Could not update salon setting.');
      setSalons(prev => prev.map(s => (s.id === shopId ? { ...s, override_mode: mode } : s)));
      await load();
    } catch (err) {
      trimlyAlert('Update Failed', sanitizeLocationError(err));
    } finally {
      setSavingSalonId(null);
    }
  };

  const filteredSalons = useMemo(() => {
    const q = salonQuery.trim().toLowerCase();
    return salons.filter(s => {
      if (salonFilter !== 'all' && s.override_mode !== salonFilter) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || (s.address || '').toLowerCase().includes(q);
    });
  }, [salonFilter, salonQuery, salons]);

  const masterEnabled = Boolean(settings?.geofencing_enabled);
  const switchTrack = {
    false: theme.colors.borderStrong,
    true: theme.colors.status.success.solid
  };
  const dependentDisabled = !canConfigure || !masterEnabled;

  return (
    <Screen bottomPadding={tabBarHeight + bottomInset} edges={['left', 'right']}>
      <View style={styles.headerRow}>
        <IconButton
          icon="arrow-back"
          variant="subtle"
          onPress={onBack}
          accessibilityLabel="Back to More menu"
        />
        <View style={styles.flex}>
          <AppText variant="title" weight="800" color="primary">
            Location &amp; Attendance
          </AppText>
          <AppText variant="caption" color="secondary">
            Workforce Management · Centralized master control
          </AppText>
        </View>
        <IconButton
          icon="refresh-outline"
          variant="surface"
          onPress={() => void load()}
          accessibilityLabel="Refresh settings"
        />
      </View>

      <View style={styles.tabsWrap}>
        <FilterChips
          scrollable
          options={[
            { key: 'settings', label: 'Settings' },
            { key: 'salons', label: `Salons (${salons.length})` },
            { key: 'history', label: `History (${history.length})` },
            { key: 'analytics', label: 'Analytics' }
          ]}
          value={tab}
          onChange={v => setTab(v as ControlTab)}
        />
      </View>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {loading && !settings ? (
        <LoadingState message="Loading location & attendance settings..." />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {/* Prominent Master Control Card (visible on Settings tab & summary banner on Salons) */}
          {settings && (tab === 'settings' || tab === 'salons') ? (
            <Card
              style={[
                styles.masterCard,
                {
                  backgroundColor: masterEnabled ? theme.colors.ink : theme.colors.surface,
                  borderColor: masterEnabled ? theme.colors.accent : theme.colors.border
                }
              ]}
            >
              <View style={styles.masterRow}>
                <View style={styles.flex}>
                  <View style={styles.masterBadgeRow}>
                    <StatusPill
                      label={masterEnabled ? 'ACTIVE GLOBALLY' : 'DISABLED GLOBALLY'}
                      tone={masterEnabled ? 'success' : 'neutral'}
                    />
                    {!canToggleMaster ? (
                      <StatusPill label="Super Admin Only" tone="warning" />
                    ) : null}
                  </View>
                  <AppText
                    variant="subheading"
                    weight="800"
                    style={{
                      color: masterEnabled ? theme.colors.background : theme.colors.text
                    }}
                  >
                    Enable Staff Location Restriction
                  </AppText>
                  <AppText
                    variant="caption"
                    style={{
                      color: masterEnabled ? theme.colors.accent : theme.colors.textSecondary
                    }}
                  >
                    Require staff members to be physically near their assigned salon before
                    performing salon operations.
                  </AppText>
                </View>

                <Switch
                  value={masterEnabled}
                  disabled={!canToggleMaster || savingMaster}
                  onValueChange={handleMasterSwitchPress}
                  accessibilityLabel="Enable Staff Location Restriction"
                  trackColor={switchTrack}
                  thumbColor={theme.colors.surface}
                />
              </View>

              {!masterEnabled ? (
                <View
                  style={[
                    styles.masterOffNote,
                    {
                      backgroundColor: theme.colors.accentSoft,
                      borderColor: theme.colors.accentBorder
                    }
                  ]}
                >
                  <Ionicons name="information-circle-outline" size={16} color={theme.colors.ink} />
                  <AppText variant="micro" color="ink" style={styles.flex}>
                    Master OFF overrides all individual salon settings. Staff can operate from any
                    location with manual attendance. Previous feature settings are preserved.
                  </AppText>
                </View>
              ) : null}
            </Card>
          ) : null}

          {tab === 'settings' && settings ? (
            <>
              {/* Individual Feature Switches */}
              <Card style={[styles.sectionCard, !masterEnabled && styles.dimmedCard]}>
                <View style={styles.cardHead}>
                  <AppText variant="subheading" weight="800">
                    Individual Feature Switches
                  </AppText>
                  <StatusPill
                    label={masterEnabled ? 'Active' : 'Preserved (Master OFF)'}
                    tone={masterEnabled ? 'accent' : 'neutral'}
                  />
                </View>

                {FEATURE_SWITCHES.map((item, idx) => (
                  <View
                    key={item.key}
                    style={[
                      styles.switchRow,
                      idx < FEATURE_SWITCHES.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.colors.borderSubtle,
                        paddingBottom: 10
                      }
                    ]}
                  >
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">
                        {item.title}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        {item.subtitle}
                      </AppText>
                    </View>
                    <Switch
                      value={Boolean(settings[item.key])}
                      disabled={dependentDisabled && item.dependsOnMaster}
                      onValueChange={v => setSettings({ ...settings, [item.key]: v })}
                      trackColor={switchTrack}
                      thumbColor={theme.colors.surface}
                    />
                  </View>
                ))}
              </Card>

              {/* Configurable Thresholds */}
              <Card style={[styles.sectionCard, !masterEnabled && styles.dimmedCard]}>
                <View style={styles.cardHead}>
                  <AppText variant="subheading" weight="800">
                    Configurable Settings
                  </AppText>
                  <View style={styles.unitRow}>
                    {(['m', 'km'] as const).map(u => {
                      const active = unit === u;
                      return (
                        <Pressable
                          key={u}
                          onPress={() => handleSwitchUnit(u)}
                          accessibilityRole="button"
                          style={[
                            styles.unitPill,
                            {
                              backgroundColor: active ? theme.colors.ink : theme.colors.background,
                              borderColor: active ? theme.colors.accent : theme.colors.border
                            }
                          ]}
                        >
                          <AppText
                            variant="micro"
                            weight="700"
                            style={{
                              color: active ? theme.colors.background : theme.colors.textSecondary
                            }}
                          >
                            {u === 'm' ? 'Metres (m)' : 'km'}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <AppText variant="micro" weight="700" color="secondary">
                  Quick Allowed Radius Presets
                </AppText>
                <View style={styles.presetsWrap}>
                  {RADIUS_PRESETS_M.map(preset => {
                    const currentM = unitInputToMetres(allowedRadius, unit);
                    const selected = currentM === preset.metres;
                    return (
                      <Pressable
                        key={preset.metres}
                        disabled={dependentDisabled}
                        onPress={() => {
                          setAllowedRadius(metresToUnitValue(preset.metres, unit));
                          const warnM = unitInputToMetres(warningRadius, unit);
                          if (!Number.isFinite(warnM) || warnM < preset.metres) {
                            const suggested = Math.min(
                              GEOFENCE_LIMITS.warningRadiusM.max,
                              Math.round(preset.metres * 1.5)
                            );
                            setWarningRadius(metresToUnitValue(suggested, unit));
                          }
                        }}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: selected ? theme.colors.ink : theme.colors.background,
                            borderColor: selected ? theme.colors.accent : theme.colors.border
                          }
                        ]}
                      >
                        <AppText
                          variant="micro"
                          weight="700"
                          style={{
                            color: selected ? theme.colors.background : theme.colors.textSecondary
                          }}
                        >
                          {preset.label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={[styles.twoCol, layout.stack && { flexDirection: 'column' }]}>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      Allowed Radius ({unit})
                    </AppText>
                    <TextInput
                      value={allowedRadius}
                      onChangeText={setAllowedRadius}
                      keyboardType="decimal-pad"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                    <AppText variant="micro" color="muted">
                      {formatDistanceEquivalent(unitInputToMetres(allowedRadius, unit))}
                    </AppText>
                  </View>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      Warning Radius ({unit})
                    </AppText>
                    <TextInput
                      value={warningRadius}
                      onChangeText={setWarningRadius}
                      keyboardType="decimal-pad"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                    <AppText variant="micro" color="muted">
                      {formatDistanceEquivalent(unitInputToMetres(warningRadius, unit))}
                    </AppText>
                  </View>
                </View>

                <View style={[styles.twoCol, layout.stack && { flexDirection: 'column' }]}>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      Owner Min Limit ({unit})
                    </AppText>
                    <TextInput
                      value={ownerMinRadius}
                      onChangeText={setOwnerMinRadius}
                      keyboardType="decimal-pad"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                    <AppText variant="micro" color="muted">
                      {formatDistanceEquivalent(unitInputToMetres(ownerMinRadius, unit))}
                    </AppText>
                  </View>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      Owner Max Limit ({unit})
                    </AppText>
                    <TextInput
                      value={ownerMaxRadius}
                      onChangeText={setOwnerMaxRadius}
                      keyboardType="decimal-pad"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                    <AppText variant="micro" color="muted">
                      {formatDistanceEquivalent(unitInputToMetres(ownerMaxRadius, unit))}
                    </AppText>
                  </View>
                </View>

                <View style={[styles.twoCol, layout.stack && { flexDirection: 'column' }]}>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      Grace Period (0–60 min)
                    </AppText>
                    <TextInput
                      value={graceMin}
                      onChangeText={setGraceMin}
                      keyboardType="numeric"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                  </View>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      GPS Accuracy (5–200 m)
                    </AppText>
                    <TextInput
                      value={maxAcc}
                      onChangeText={setMaxAcc}
                      keyboardType="numeric"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                  </View>
                </View>

                <View style={[styles.twoCol, layout.stack && { flexDirection: 'column' }]}>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      Reverification (1–120 min)
                    </AppText>
                    <TextInput
                      value={recheckMin}
                      onChangeText={setRecheckMin}
                      keyboardType="numeric"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                  </View>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      Temp Approval (min)
                    </AppText>
                    <TextInput
                      value={tempApprovalMin}
                      onChangeText={setTempApprovalMin}
                      keyboardType="numeric"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                  </View>
                </View>

                <View style={[styles.twoCol, layout.stack && { flexDirection: 'column' }]}>
                  <View style={layout.stack ? undefined : styles.flex}>
                    <AppText variant="caption" weight="700" color="secondary">
                      QR Expiration (15–600 sec)
                    </AppText>
                    <TextInput
                      value={qrSec}
                      onChangeText={setQrSec}
                      keyboardType="numeric"
                      editable={!dependentDisabled}
                      style={[
                        styles.input,
                        { borderColor: theme.colors.border, color: theme.colors.text }
                      ]}
                    />
                  </View>
                  <View style={layout.stack ? undefined : styles.flex} />
                </View>
              </Card>

              {/* Change Reason & Action Buttons */}
              {canConfigure ? (
                <Card style={styles.sectionCard}>
                  <AppText variant="caption" weight="700" color="secondary">
                    Change Reason (optional — recorded in audit history)
                  </AppText>
                  <TextInput
                    value={changeReason}
                    onChangeText={setChangeReason}
                    placeholder="e.g. Temporary maintenance, indoor GPS tuning..."
                    placeholderTextColor={theme.colors.textMuted}
                    style={[
                      styles.input,
                      { borderColor: theme.colors.border, color: theme.colors.text }
                    ]}
                  />
                  <View style={styles.actionRow}>
                    <Button
                      label="Save Settings"
                      variant="primary"
                      loading={saving}
                      onPress={() => void handleSave()}
                      style={styles.flex}
                    />
                    {canToggleMaster ? (
                      <Button
                        label="Reset to Defaults"
                        variant="outline"
                        disabled={saving}
                        onPress={handleResetDefaults}
                      />
                    ) : null}
                  </View>
                </Card>
              ) : null}
            </>
          ) : null}

          {tab === 'salons' ? (
            <View style={styles.stack}>
              <View
                style={[
                  styles.searchBar,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <Ionicons name="search-outline" size={18} color={theme.colors.textMuted} />
                <TextInput
                  value={salonQuery}
                  onChangeText={setSalonQuery}
                  placeholder="Search salons by name or address..."
                  placeholderTextColor={theme.colors.textMuted}
                  style={[styles.searchInput, { color: theme.colors.text }]}
                />
              </View>

              <FilterChips
                scrollable
                options={[
                  { key: 'all', label: 'All' },
                  { key: 'global', label: 'Use Global' },
                  { key: 'enabled', label: 'Enabled' },
                  { key: 'disabled', label: 'Disabled' }
                ]}
                value={salonFilter}
                onChange={v => setSalonFilter(v as SalonFilter)}
              />

              {filteredSalons.length === 0 ? (
                <EmptyState
                  icon="storefront-outline"
                  title="No Salons Found"
                  subtitle="Try a different search query or filter."
                />
              ) : (
                filteredSalons.map(salon => {
                  const busy = savingSalonId === salon.id;
                  return (
                    <Card key={salon.id} style={styles.salonCard}>
                      <View style={styles.cardHead}>
                        <View style={styles.flex}>
                          <AppText variant="body" weight="700" numberOfLines={1}>
                            {salon.name}
                          </AppText>
                          <AppText variant="micro" color="secondary" numberOfLines={1}>
                            {salon.address}
                          </AppText>
                        </View>
                        <StatusPill
                          label={
                            !masterEnabled
                              ? 'OFF (Global)'
                              : salon.override_mode === 'disabled'
                                ? 'Disabled'
                                : salon.override_mode === 'enabled'
                                  ? 'Enabled'
                                  : 'Global'
                          }
                          tone={
                            !masterEnabled || salon.override_mode === 'disabled'
                              ? 'neutral'
                              : 'success'
                          }
                        />
                      </View>

                      <View style={styles.overrideRow}>
                        {(
                          [
                            { key: 'global', label: 'Use Global' },
                            { key: 'enabled', label: 'Enable' },
                            { key: 'disabled', label: 'Disable' }
                          ] as const
                        ).map(opt => {
                          const selected = salon.override_mode === opt.key;
                          return (
                            <Pressable
                              key={opt.key}
                              disabled={!canConfigure || busy}
                              onPress={() => void handleSetSalonOverride(salon.id, opt.key)}
                              style={[
                                styles.overridePill,
                                {
                                  backgroundColor: selected
                                    ? theme.colors.ink
                                    : theme.colors.background,
                                  borderColor: selected ? theme.colors.accent : theme.colors.border
                                }
                              ]}
                            >
                              <AppText
                                variant="micro"
                                weight="700"
                                style={{
                                  color: selected
                                    ? theme.colors.background
                                    : theme.colors.textSecondary
                                }}
                              >
                                {opt.label}
                              </AppText>
                            </Pressable>
                          );
                        })}
                      </View>
                    </Card>
                  );
                })
              )}
            </View>
          ) : null}

          {tab === 'history' ? (
            <View style={styles.stack}>
              <Card muted style={styles.privacyBanner}>
                <AppText variant="caption" weight="700" color="ink">
                  Settings Change History
                </AppText>
                <AppText variant="micro" color="secondary">
                  Administrative changes are retained even when location verification logs are
                  disabled.
                </AppText>
              </Card>

              {history.length === 0 ? (
                <EmptyState
                  icon="document-text-outline"
                  title="No Changes Yet"
                  subtitle="Settings updates will be recorded here with admin details and timestamps."
                />
              ) : (
                history.map(item => (
                  <Card key={item.id} style={styles.histCard}>
                    <View style={styles.cardHead}>
                      <AppText variant="body" weight="700" style={styles.flex}>
                        {item.setting_name}
                      </AppText>
                      <StatusPill
                        label={item.scope_type === 'salon' ? 'Salon' : 'Global'}
                        tone={item.scope_type === 'salon' ? 'accent' : 'info'}
                      />
                    </View>
                    <AppText variant="caption" color="secondary">
                      {item.previous_value ?? '—'} →{' '}
                      <AppText variant="caption" weight="700">
                        {item.new_value ?? '—'}
                      </AppText>
                    </AppText>
                    {item.shop_name ? (
                      <AppText variant="micro" color="secondary">
                        Salon: {item.shop_name}
                      </AppText>
                    ) : null}
                    {item.reason ? (
                      <AppText variant="micro" color="secondary">
                        Reason: {item.reason}
                      </AppText>
                    ) : null}
                    <AppText variant="micro" color="muted">
                      {item.admin_name} ({item.admin_id ? item.admin_id.slice(0, 8) : 'system'}) ·{' '}
                      {new Date(item.created_at).toLocaleString('en-IN')}
                    </AppText>
                  </Card>
                ))
              )}
            </View>
          ) : null}

          {tab === 'analytics' ? (
            <View style={styles.stack}>
              <Card muted style={styles.privacyBanner}>
                <AppText variant="caption" weight="700" color="ink">
                  Privacy-first aggregated reporting
                </AppText>
                <AppText variant="micro" color="secondary">
                  Trimmly Admin displays aggregate verification metrics only — no live employee
                  tracking map or off-duty location history.
                </AppText>
              </Card>

              <View style={styles.grid}>
                <View style={tileSize}>
                  <StatCard
                    label="Salons Using Geofencing"
                    value={analytics?.salons_with_geofencing ?? 0}
                    tone="accent"
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Checked-in Staff"
                    value={analytics?.checked_in_staff ?? 0}
                    tone="success"
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="GPS Passed (30d)"
                    value={analytics?.gps_passed ?? 0}
                    tone="success"
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard label="GPS Failed (30d)" value={analytics?.gps_failed ?? 0} compact />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="QR Verifications (30d)"
                    value={analytics?.qr_verifications ?? 0}
                    tone="accent"
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Temp Approvals (30d)"
                    value={analytics?.temp_approvals ?? 0}
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Suspicious Events (30d)"
                    value={analytics?.suspicious_events ?? 0}
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Salons Missing GPS"
                    value={analytics?.salons_missing_gps ?? 0}
                    compact
                  />
                </View>
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10
  },
  tabsWrap: { marginBottom: 10 },
  scroll: { gap: 12, paddingBottom: 24 },
  stack: { gap: 10 },
  masterCard: { gap: 10, padding: 14, borderWidth: 1.5 },
  masterRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  masterBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  masterOffNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1
  },
  sectionCard: { gap: 10, padding: 14 },
  dimmedCard: { opacity: 0.65 },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  twoCol: { flexWrap: 'wrap', flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
    fontSize: 15
  },
  actionRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  unitRow: { flexDirection: 'row', gap: 6 },
  unitPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  presetsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  presetChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 62,
    alignItems: 'center'
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 44
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 6 },
  salonCard: { gap: 10, padding: 12 },
  overrideRow: { flexDirection: 'row', gap: 8 },
  overridePill: {
    flex: 1,
    minHeight: 36,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8
  },
  privacyBanner: { gap: 4, padding: 12 },
  histCard: { gap: 4, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flex: { flex: 1, minWidth: 0 }
});
