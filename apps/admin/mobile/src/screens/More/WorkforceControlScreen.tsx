import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { type AdminSubrole, getSupabaseClient, sanitizeLocationError } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  IconButton,
  LoadingState,
  Screen,
  StatCard,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getRpc(): RpcCaller {
  return getSupabaseClient() as unknown as RpcCaller;
}

interface WorkforceGlobalSettings {
  geofencing_enabled: boolean;
  default_allowed_radius_m: number;
  default_warning_radius_m: number;
  default_grace_period_minutes: number;
  max_gps_accuracy_m: number;
  qr_verification_enabled: boolean;
  qr_validity_seconds: number;
  temp_approval_enabled: boolean;
  max_temp_approval_minutes: number;
  allow_owner_configuration: boolean;
  suspicious_alerts_enabled: boolean;
  location_retention_days: number;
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

interface WorkforceControlScreenProps {
  adminScope: AdminSubrole | null;
  bottomInset: number;
  onBack: () => void;
}

export function WorkforceControlScreen({
  bottomInset,
  onBack
}: WorkforceControlScreenProps) {
  const theme = useTheme();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canConfigure, setCanConfigure] = useState(false);
  const [analytics, setAnalytics] = useState<WorkforceAnalytics | null>(null);
  const [settings, setSettings] = useState<WorkforceGlobalSettings | null>(null);
  const [saving, setSaving] = useState(false);

  // Editable text fields
  const [allowedRadius, setAllowedRadius] = useState('100');
  const [warningRadius, setWarningRadius] = useState('150');
  const [graceMin, setGraceMin] = useState('5');
  const [maxAcc, setMaxAcc] = useState('50');
  const [qrSec, setQrSec] = useState('60');
  const [maxTempMin, setMaxTempMin] = useState('120');
  const [retentionDays, setRetentionDays] = useState('30');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await getRpc().rpc('admin_get_workforce_control');
      if (rpcErr) throw new Error(rpcErr.message);
      const res = data as {
        success?: boolean;
        error?: string;
        can_configure?: boolean;
        settings?: WorkforceGlobalSettings;
        analytics?: WorkforceAnalytics;
      };
      if (!res?.success || !res.settings || !res.analytics) {
        throw new Error(res?.error || 'You do not have permission to view workforce controls.');
      }
      setCanConfigure(Boolean(res.can_configure));
      setSettings(res.settings);
      setAnalytics(res.analytics);
      setAllowedRadius(String(res.settings.default_allowed_radius_m ?? 100));
      setWarningRadius(String(res.settings.default_warning_radius_m ?? 150));
      setGraceMin(String(res.settings.default_grace_period_minutes ?? 5));
      setMaxAcc(String(res.settings.max_gps_accuracy_m ?? 50));
      setQrSec(String(res.settings.qr_validity_seconds ?? 60));
      setMaxTempMin(String(res.settings.max_temp_approval_minutes ?? 120));
      setRetentionDays(String(res.settings.location_retention_days ?? 30));
    } catch (err) {
      setError(sanitizeLocationError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    if (!settings || !canConfigure) return;
    const allowed = Math.round(Number(allowedRadius));
    const warn = Math.round(Number(warningRadius));
    if (!Number.isFinite(allowed) || allowed < 50 || allowed > 500) {
      Alert.alert('Invalid Radius', 'Default allowed radius must be between 50 and 500 metres.');
      return;
    }
    if (!Number.isFinite(warn) || warn < allowed) {
      Alert.alert(
        'Invalid Warning Radius',
        'Default warning radius must be greater than or equal to allowed radius.'
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...settings,
        default_allowed_radius_m: allowed,
        default_warning_radius_m: warn,
        default_grace_period_minutes: Math.round(Number(graceMin)) || 5,
        max_gps_accuracy_m: Math.round(Number(maxAcc)) || 50,
        qr_validity_seconds: Math.round(Number(qrSec)) || 60,
        max_temp_approval_minutes: Math.round(Number(maxTempMin)) || 120,
        location_retention_days: Math.round(Number(retentionDays)) || 30
      };
      const { data, error: rpcErr } = await getRpc().rpc('admin_update_workforce_global_settings', {
        p_settings: payload
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = data as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Could not update settings.');
      Alert.alert('Saved', out.message || 'Platform workforce settings updated.');
      await load();
    } catch (err) {
      Alert.alert('Save Failed', sanitizeLocationError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
      edges={['left', 'right']}
    >
      <View style={styles.headerRow}>
        <IconButton
          icon="arrow-back"
          variant="subtle"
          onPress={onBack}
          accessibilityLabel="Back to More menu"
        />
        <View style={styles.flex}>
          <AppText variant="title" weight="800" color="primary">
            Workforce Control
          </AppText>
          <AppText variant="caption" color="secondary">
            Aggregated geofencing metrics &amp; privacy-first platform defaults
          </AppText>
        </View>
      </View>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {loading && !analytics ? (
        <LoadingState message="Loading workforce analytics..." />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* Privacy note: aggregated stats only, no platform-wide tracking map */}
          <Card muted style={styles.privacyBanner}>
            <AppText variant="caption" weight="700" color="ink">
              Privacy-first aggregated reporting
            </AppText>
            <AppText variant="micro" color="secondary">
              Trimly Admin displays aggregate verification metrics only — no live employee tracking
              map or off-duty location history.
            </AppText>
          </Card>

          <View style={styles.grid}>
            <View style={styles.cell}>
              <StatCard
                label="Salons Using Geofencing"
                value={analytics?.salons_with_geofencing ?? 0}
                tone="accent"
                compact
              />
            </View>
            <View style={styles.cell}>
              <StatCard
                label="Checked-in Staff"
                value={analytics?.checked_in_staff ?? 0}
                tone="success"
                compact
              />
            </View>
            <View style={styles.cell}>
              <StatCard
                label="GPS Passed (30d)"
                value={analytics?.gps_passed ?? 0}
                tone="success"
                compact
              />
            </View>
            <View style={styles.cell}>
              <StatCard
                label="GPS Failed (30d)"
                value={analytics?.gps_failed ?? 0}
                compact
              />
            </View>
            <View style={styles.cell}>
              <StatCard
                label="QR Verifications (30d)"
                value={analytics?.qr_verifications ?? 0}
                tone="accent"
                compact
              />
            </View>
            <View style={styles.cell}>
              <StatCard
                label="Temp Approvals (30d)"
                value={analytics?.temp_approvals ?? 0}
                compact
              />
            </View>
            <View style={styles.cell}>
              <StatCard
                label="Suspicious Events (30d)"
                value={analytics?.suspicious_events ?? 0}
                compact
              />
            </View>
            <View style={styles.cell}>
              <StatCard
                label="Salons Missing GPS"
                value={analytics?.salons_missing_gps ?? 0}
                compact
              />
            </View>
          </View>

          {settings ? (
            <Card style={styles.settingsCard}>
              <View style={styles.cardHead}>
                <AppText variant="subheading" weight="800">
                  Global Verification Rules
                </AppText>
                <StatusPill
                  label={canConfigure ? 'Editable' : 'Read-only'}
                  tone={canConfigure ? 'accent' : 'neutral'}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <AppText variant="body" weight="700">Platform Geofencing</AppText>
                  <AppText variant="micro" color="secondary">Master toggle for all salons</AppText>
                </View>
                <Switch
                  value={settings.geofencing_enabled}
                  disabled={!canConfigure}
                  onValueChange={v => setSettings({ ...settings, geofencing_enabled: v })}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <AppText variant="body" weight="700">Dynamic QR Verification</AppText>
                  <AppText variant="micro" color="secondary">Allow 60-second salon QR check-ins</AppText>
                </View>
                <Switch
                  value={settings.qr_verification_enabled}
                  disabled={!canConfigure}
                  onValueChange={v => setSettings({ ...settings, qr_verification_enabled: v })}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <AppText variant="body" weight="700">Temporary Owner Approvals</AppText>
                  <AppText variant="micro" color="secondary">Emergency exception requests</AppText>
                </View>
                <Switch
                  value={settings.temp_approval_enabled}
                  disabled={!canConfigure}
                  onValueChange={v => setSettings({ ...settings, temp_approval_enabled: v })}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <AppText variant="body" weight="700">Allow Owner Configuration</AppText>
                  <AppText variant="micro" color="secondary">Owners tune radius within limits</AppText>
                </View>
                <Switch
                  value={settings.allow_owner_configuration}
                  disabled={!canConfigure}
                  onValueChange={v => setSettings({ ...settings, allow_owner_configuration: v })}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <AppText variant="body" weight="700">Suspicious Activity Alerts</AppText>
                  <AppText variant="micro" color="secondary">Flag stale/mock/replay signals</AppText>
                </View>
                <Switch
                  value={settings.suspicious_alerts_enabled}
                  disabled={!canConfigure}
                  onValueChange={v => setSettings({ ...settings, suspicious_alerts_enabled: v })}
                />
              </View>

              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="700" color="secondary">
                    Default Radius (50–500 m)
                  </AppText>
                  <TextInput
                    value={allowedRadius}
                    onChangeText={setAllowedRadius}
                    keyboardType="numeric"
                    editable={canConfigure}
                    style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                  />
                </View>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="700" color="secondary">
                    Warning Radius (m)
                  </AppText>
                  <TextInput
                    value={warningRadius}
                    onChangeText={setWarningRadius}
                    keyboardType="numeric"
                    editable={canConfigure}
                    style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                  />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="700" color="secondary">
                    Grace Period (min)
                  </AppText>
                  <TextInput
                    value={graceMin}
                    onChangeText={setGraceMin}
                    keyboardType="numeric"
                    editable={canConfigure}
                    style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                  />
                </View>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="700" color="secondary">
                    Max GPS Accuracy (m)
                  </AppText>
                  <TextInput
                    value={maxAcc}
                    onChangeText={setMaxAcc}
                    keyboardType="numeric"
                    editable={canConfigure}
                    style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                  />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="700" color="secondary">
                    QR Validity (sec)
                  </AppText>
                  <TextInput
                    value={qrSec}
                    onChangeText={setQrSec}
                    keyboardType="numeric"
                    editable={canConfigure}
                    style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                  />
                </View>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="700" color="secondary">
                    Max Temp Access (min)
                  </AppText>
                  <TextInput
                    value={maxTempMin}
                    onChangeText={setMaxTempMin}
                    keyboardType="numeric"
                    editable={canConfigure}
                    style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                  />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="700" color="secondary">
                    Location Retention (days)
                  </AppText>
                  <TextInput
                    value={retentionDays}
                    onChangeText={setRetentionDays}
                    keyboardType="numeric"
                    editable={canConfigure}
                    style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                  />
                </View>
              </View>

              {canConfigure ? (
                <Button
                  label="Save Global Settings"
                  variant="primary"
                  loading={saving}
                  onPress={() => void handleSave()}
                />
              ) : null}
            </Card>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  scroll: { gap: 12, paddingBottom: 24 },
  privacyBanner: { gap: 4, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '48%' },
  settingsCard: { gap: 10, padding: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  twoCol: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
    fontSize: 15
  },
  flex: { flex: 1, minWidth: 0 }
});
