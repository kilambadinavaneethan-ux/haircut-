import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  TextInput,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { toQR } from 'toqr';
import {
  type AttendanceReportRow,
  buildAttendanceCsv,
  formatDurationHM,
  formatTempAccessReason,
  type GeofenceSettings,
  getSupabaseClient,
  sanitizeLocationError,
  type Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FilterChips,
  LoadingState,
  ModalSheet,
  StatCard,
  StatusPill,
  lightTheme,
  useTheme
} from '@quickcut/ui';

type OwnerTab = 'live' | 'qr' | 'settings' | 'reports';
type ReportRange = 'today' | 'yesterday' | '7d' | '30d' | 'month';

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getRpc(): RpcCaller {
  return getSupabaseClient() as unknown as RpcCaller;
}

interface ApprovalRow {
  id: string;
  user_id: string;
  worker_name: string;
  worker_id: string | null;
  reason_category: string;
  details: string | null;
  approx_distance_m: number | null;
  requested_minutes: number;
  status: string;
  expires_at: string | null;
  created_at: string;
}

interface CorrectionRow {
  id: string;
  attendance_session_id: string;
  worker_name: string;
  requested_check_in_at: string | null;
  requested_check_out_at: string | null;
  reason: string;
  status: string;
  created_at: string;
}

interface DashboardPayload {
  settings: GeofenceSettings;
  limits: {
    min_radius_m: number;
    max_radius_m: number;
    max_temp_approval_minutes: number;
    allow_owner_configuration: boolean;
  };
  live: {
    total_staff: number;
    checked_in: number;
    available: number;
    on_break: number;
    outside_salon: number;
    pending_approvals: number;
    checked_out_today: number;
  };
  approvals: ApprovalRow[];
  corrections: CorrectionRow[];
  history: AttendanceReportRow[];
}

function buildQRBitmapDataUri(value: string): string | null {
  try {
    if (!value) return null;
    const qr = toQR(value);
    const matrixSize = Math.round(Math.sqrt(qr.length));
    const border = 4;
    const totalSize = matrixSize + border * 2;
    const rowBytes = Math.ceil(totalSize / 32) * 4;
    const imageSize = rowBytes * totalSize;
    const fileSize = 54 + 8 + imageSize;

    const buf = new Uint8Array(fileSize);
    const view = new DataView(buf.buffer);
    buf[0] = 0x42;
    buf[1] = 0x4d;
    view.setUint32(2, fileSize, true);
    view.setUint32(10, 62, true);
    view.setUint32(14, 40, true);
    view.setInt32(18, totalSize, true);
    view.setInt32(22, -totalSize, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 1, true);
    view.setUint32(30, 0, true);
    view.setUint32(34, imageSize, true);
    view.setInt32(38, 2835, true);
    view.setInt32(42, 2835, true);
    view.setUint32(46, 2, true);
    view.setUint32(50, 2, true);
    buf[58] = 255;
    buf[59] = 255;
    buf[60] = 255;

    for (let y = 0; y < totalSize; y++) {
      const rowOffset = 62 + y * rowBytes;
      for (let x = 0; x < totalSize; x++) {
        const qx = x - border;
        const qy = y - border;
        const isBlack =
          qx >= 0 && qx < matrixSize && qy >= 0 && qy < matrixSize
            ? qr[qy * matrixSize + qx] === 1
            : false;
        if (!isBlack) {
          buf[rowOffset + (x >> 3)] |= 1 << (7 - (x & 7));
        }
      }
    }

    let b64 = '';
    if (typeof btoa === 'function') {
      let binary = '';
      for (let i = 0; i < buf.byteLength; i++) binary += String.fromCharCode(buf[i]);
      b64 = btoa(binary);
    } else {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
      for (let i = 0; i < buf.byteLength; i += 3) {
        const a = buf[i];
        const b = i + 1 < buf.byteLength ? buf[i + 1] : 0;
        const c = i + 2 < buf.byteLength ? buf[i + 2] : 0;
        b64 +=
          chars[a >> 2] +
          chars[((a & 3) << 4) | (b >> 4)] +
          (i + 1 < buf.byteLength ? chars[((b & 15) << 2) | (c >> 6)] : '=') +
          (i + 2 < buf.byteLength ? chars[c & 63] : '=');
      }
    }
    return `data:image/bmp;base64,${b64}`;
  } catch {
    return null;
  }
}

function getDateBounds(range: ReportRange): { from: string; to: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const to = fmt(now);
  if (range === 'today') return { from: to, to };
  if (range === 'yesterday') {
    const y = new Date(now.getTime() - 86400000);
    const ys = fmt(y);
    return { from: ys, to: ys };
  }
  if (range === '7d') {
    return { from: fmt(new Date(now.getTime() - 6 * 86400000)), to };
  }
  if (range === '30d') {
    return { from: fmt(new Date(now.getTime() - 29 * 86400000)), to };
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { from: fmt(start), to };
}

export interface LocationAttendanceModalProps {
  visible: boolean;
  activeShop: Shop;
  onClose: () => void;
}

export function LocationAttendanceModal({
  visible,
  activeShop,
  onClose
}: LocationAttendanceModalProps) {
  const theme = useTheme();
  const [tab, setTab] = useState<OwnerTab>('live');
  const [range, setRange] = useState<ReportRange>('7d');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardPayload | null>(null);

  // QR state
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrFullScreen, setQrFullScreen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  // Settings form state
  const [enabled, setEnabled] = useState(true);
  const [allowedRadius, setAllowedRadius] = useState('100');
  const [warningRadius, setWarningRadius] = useState('150');
  const [graceMinutes, setGraceMinutes] = useState('5');
  const [maxAccuracy, setMaxAccuracy] = useState('50');
  const [qrEnabled, setQrEnabled] = useState(true);
  const [qrFallback, setQrFallback] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (selectedRange: ReportRange = range) => {
      setLoading(true);
      setError(null);
      try {
        const bounds = getDateBounds(selectedRange);
        const { data: res, error: rpcErr } = await getRpc().rpc('owner_get_workforce_dashboard', {
          p_shop_id: activeShop.id,
          p_date_from: bounds.from,
          p_date_to: bounds.to
        });
        if (rpcErr) throw new Error(rpcErr.message);
        const payload = res as DashboardPayload & { success?: boolean; error?: string };
        if (!payload || payload.success === false) {
          throw new Error(payload?.error || 'Could not load attendance data.');
        }
        setData(payload);
        setEnabled(Boolean(payload.settings.enabled));
        setAllowedRadius(String(payload.settings.allowed_radius_m ?? 100));
        setWarningRadius(String(payload.settings.warning_radius_m ?? 150));
        setGraceMinutes(String(payload.settings.grace_period_minutes ?? 5));
        setMaxAccuracy(String(payload.settings.max_gps_accuracy_m ?? 50));
        setQrEnabled(Boolean(payload.settings.qr_verification_enabled));
        setQrFallback(Boolean(payload.settings.qr_fallback_enabled));
      } catch (err) {
        setError(sanitizeLocationError(err));
      } finally {
        setLoading(false);
      }
    },
    [activeShop.id, range]
  );

  useEffect(() => {
    if (visible) {
      void loadDashboard(range);
    }
  }, [loadDashboard, range, visible]);

  useEffect(() => {
    if (!visible || tab !== 'qr') return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [tab, visible]);

  const generateQr = useCallback(async () => {
    setQrBusy(true);
    setError(null);
    try {
      const { data: res, error: rpcErr } = await getRpc().rpc('owner_generate_attendance_qr', {
        p_shop_id: activeShop.id
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const payload = res as {
        success?: boolean;
        token?: string;
        expires_at?: string;
        message?: string;
      };
      if (!payload?.success || !payload.token) {
        throw new Error(payload?.message || 'Unable to generate QR code.');
      }
      setQrToken(payload.token);
      setQrExpiresAt(payload.expires_at ? Date.parse(payload.expires_at) : Date.now() + 60000);
      setNowMs(Date.now());
    } catch (err) {
      setError(sanitizeLocationError(err));
    } finally {
      setQrBusy(false);
    }
  }, [activeShop.id]);

  useEffect(() => {
    if (visible && tab === 'qr' && !qrToken && !qrBusy) {
      void generateQr();
    }
  }, [generateQr, qrBusy, qrToken, tab, visible]);

  const qrSecondsLeft = qrExpiresAt ? Math.max(0, Math.ceil((qrExpiresAt - nowMs) / 1000)) : 0;
  const qrDataUri = useMemo(
    () => (qrToken && qrSecondsLeft > 0 ? buildQRBitmapDataUri(qrToken) : null),
    [qrSecondsLeft, qrToken]
  );

  const handleDecideApproval = async (
    requestId: string,
    decision: 'approved' | 'rejected' | 'revoked',
    minutes?: number
  ) => {
    setActionBusyId(requestId);
    try {
      const { data: res, error: rpcErr } = await getRpc().rpc('owner_decide_temp_access', {
        p_request_id: requestId,
        p_decision: decision,
        p_approved_minutes: minutes ?? 30
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = res as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Action failed.');
      await loadDashboard(range);
    } catch (err) {
      Alert.alert('Unable to Update', sanitizeLocationError(err));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDecideCorrection = async (
    correctionId: string,
    decision: 'approved' | 'rejected'
  ) => {
    setActionBusyId(correctionId);
    try {
      const { data: res, error: rpcErr } = await getRpc().rpc(
        'owner_decide_attendance_correction',
        { p_correction_id: correctionId, p_decision: decision }
      );
      if (rpcErr) throw new Error(rpcErr.message);
      const out = res as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Action failed.');
      await loadDashboard(range);
    } catch (err) {
      Alert.alert('Unable to Update', sanitizeLocationError(err));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveSettings = async () => {
    const allowed = Math.round(Number(allowedRadius));
    const warn = Math.round(Number(warningRadius));
    const grace = Math.round(Number(graceMinutes));
    const acc = Math.round(Number(maxAccuracy));
    const minR = data?.limits.min_radius_m ?? 50;
    const maxR = data?.limits.max_radius_m ?? 500;

    if (!Number.isFinite(allowed) || allowed < minR || allowed > maxR) {
      Alert.alert('Invalid Radius', `Allowed radius must be between ${minR} and ${maxR} metres.`);
      return;
    }
    if (!Number.isFinite(warn) || warn < allowed) {
      Alert.alert(
        'Invalid Warning Radius',
        'Warning radius must be greater than or equal to the allowed radius.'
      );
      return;
    }

    setSavingSettings(true);
    try {
      const { data: res, error: rpcErr } = await getRpc().rpc('owner_update_geofencing_settings', {
        p_shop_id: activeShop.id,
        p_enabled: enabled,
        p_allowed_radius_m: allowed,
        p_warning_radius_m: warn,
        p_grace_period_minutes: Number.isFinite(grace) ? grace : 5,
        p_max_gps_accuracy_m: Number.isFinite(acc) ? acc : 50,
        p_qr_verification_enabled: qrEnabled,
        p_qr_fallback_enabled: qrFallback
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = res as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Save failed.');
      Alert.alert('Saved', out.message || 'Location settings updated.');
      await loadDashboard(range);
    } catch (err) {
      Alert.alert('Save Failed', sanitizeLocationError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleShareCsv = async () => {
    const rows = data?.history ?? [];
    if (rows.length === 0) {
      Alert.alert('No Records', 'There are no attendance records in this date range to export.');
      return;
    }
    const csv = buildAttendanceCsv(rows);
    await Share.share({
      title: `${activeShop.name} Attendance (${range})`,
      message: csv
    }).catch(() => undefined);
  };

  const live = data?.live;
  const settingsLocked = data ? !data.limits.allow_owner_configuration : false;

  return (
    <>
      <ModalSheet
        visible={visible}
        onClose={onClose}
        title="Location & Attendance"
        subtitle={activeShop.name}
      >
        <View style={styles.root}>
          <FilterChips
            scrollable
            options={[
              { key: 'live', label: `Live${live?.pending_approvals ? ` (${live.pending_approvals})` : ''}` },
              { key: 'qr', label: 'QR Code' },
              { key: 'settings', label: 'Settings' },
              { key: 'reports', label: 'Reports' }
            ]}
            value={tab}
            onChange={v => setTab(v as OwnerTab)}
          />

          {error ? <ErrorBanner message={error} onRetry={() => void loadDashboard(range)} /> : null}

          {loading && !data ? (
            <LoadingState message="Loading attendance..." size="small" />
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scroll}
            >
              {tab === 'live' ? (
                <View style={styles.stack}>
                  <View style={styles.grid}>
                    <View style={styles.gridCell}>
                      <StatCard label="Total Staff" value={live?.total_staff ?? 0} compact />
                    </View>
                    <View style={styles.gridCell}>
                      <StatCard label="Checked In" value={live?.checked_in ?? 0} tone="success" compact />
                    </View>
                    <View style={styles.gridCell}>
                      <StatCard label="Available" value={live?.available ?? 0} tone="accent" compact />
                    </View>
                    <View style={styles.gridCell}>
                      <StatCard label="On Break" value={live?.on_break ?? 0} compact />
                    </View>
                    <View style={styles.gridCell}>
                      <StatCard label="Outside" value={live?.outside_salon ?? 0} compact />
                    </View>
                    <View style={styles.gridCell}>
                      <StatCard label="Checked Out Today" value={live?.checked_out_today ?? 0} compact />
                    </View>
                  </View>

                  <AppText variant="caption" weight="800" color="secondary">
                    TEMPORARY ACCESS REQUESTS ({data?.approvals.length ?? 0})
                  </AppText>
                  {(data?.approvals ?? []).length === 0 ? (
                    <EmptyState
                      icon="shield-checkmark-outline"
                      title="No Pending Requests"
                      subtitle="Emergency access requests from staff will appear here."
                    />
                  ) : (
                    (data?.approvals ?? []).map(req => (
                      <Card key={req.id} style={styles.itemCard}>
                        <View style={styles.itemHead}>
                          <View style={styles.flex}>
                            <AppText variant="body" weight="700">
                              {req.worker_name}
                            </AppText>
                            <AppText variant="micro" color="secondary">
                              {req.worker_id || 'Staff'} · {formatTempAccessReason(req.reason_category)}
                              {req.approx_distance_m != null ? ` · ~${req.approx_distance_m} m` : ''}
                            </AppText>
                          </View>
                          <StatusPill
                            label={req.status.toUpperCase()}
                            tone={req.status === 'approved' ? 'success' : 'warning'}
                          />
                        </View>
                        {req.details ? (
                          <AppText variant="caption" color="secondary">
                            {req.details}
                          </AppText>
                        ) : null}
                        {req.status === 'pending' ? (
                          <View style={styles.btnWrap}>
                            <Button
                              label="Approve 15m"
                              size="sm"
                              variant="primary"
                              loading={actionBusyId === req.id}
                              onPress={() => void handleDecideApproval(req.id, 'approved', 15)}
                            />
                            <Button
                              label="30m"
                              size="sm"
                              variant="outline"
                              onPress={() => void handleDecideApproval(req.id, 'approved', 30)}
                            />
                            <Button
                              label="1h"
                              size="sm"
                              variant="outline"
                              onPress={() => void handleDecideApproval(req.id, 'approved', 60)}
                            />
                            <Button
                              label="Reject"
                              size="sm"
                              variant="danger"
                              onPress={() => void handleDecideApproval(req.id, 'rejected')}
                            />
                          </View>
                        ) : req.status === 'approved' ? (
                          <View style={styles.btnWrap}>
                            <Button
                              label="Revoke Access"
                              size="sm"
                              variant="danger"
                              loading={actionBusyId === req.id}
                              onPress={() => void handleDecideApproval(req.id, 'revoked')}
                            />
                          </View>
                        ) : null}
                      </Card>
                    ))
                  )}

                  {(data?.corrections ?? []).length > 0 ? (
                    <>
                      <AppText variant="caption" weight="800" color="secondary">
                        CORRECTION REQUESTS ({data?.corrections.length ?? 0})
                      </AppText>
                      {(data?.corrections ?? []).map(cr => (
                        <Card key={cr.id} style={styles.itemCard}>
                          <AppText variant="body" weight="700">
                            {cr.worker_name}
                          </AppText>
                          <AppText variant="caption" color="secondary">
                            {cr.reason}
                          </AppText>
                          <View style={styles.btnWrap}>
                            <Button
                              label="Approve"
                              size="sm"
                              variant="primary"
                              loading={actionBusyId === cr.id}
                              onPress={() => void handleDecideCorrection(cr.id, 'approved')}
                            />
                            <Button
                              label="Reject"
                              size="sm"
                              variant="outline"
                              onPress={() => void handleDecideCorrection(cr.id, 'rejected')}
                            />
                          </View>
                        </Card>
                      ))}
                    </>
                  ) : null}
                </View>
              ) : null}

              {tab === 'qr' ? (
                <Card style={styles.qrCard}>
                  <AppText variant="body" weight="800" align="center">
                    Live Salon Attendance QR
                  </AppText>
                  <AppText variant="caption" color="secondary" align="center">
                    Valid for 60 seconds. Staff scan this code from their Workplace Verification card.
                  </AppText>

                  <View
                    style={[
                      styles.qrFrame,
                      {
                        borderColor: theme.colors.accent,
                        backgroundColor: lightTheme.colors.surface
                      }
                    ]}
                  >
                    {qrDataUri ? (
                      <Image
                        source={{ uri: qrDataUri }}
                        style={{ width: 200, height: 200 }}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={styles.qrExpired}>
                        <Ionicons name="qr-code-outline" size={44} color={theme.colors.textMuted} />
                        <AppText variant="caption" color="secondary">
                          {qrBusy ? 'Generating...' : 'QR expired — tap Regenerate'}
                        </AppText>
                      </View>
                    )}
                  </View>

                  <StatusPill
                    label={qrSecondsLeft > 0 ? `Expires in ${qrSecondsLeft}s` : 'Expired'}
                    tone={qrSecondsLeft > 15 ? 'success' : qrSecondsLeft > 0 ? 'warning' : 'danger'}
                  />

                  <View style={styles.btnWrap}>
                    <Button
                      label="Regenerate QR"
                      variant="primary"
                      icon="refresh-outline"
                      loading={qrBusy}
                      onPress={() => void generateQr()}
                    />
                    <Button
                      label="Full Screen"
                      variant="outline"
                      icon="expand-outline"
                      disabled={!qrDataUri}
                      onPress={() => setQrFullScreen(true)}
                    />
                  </View>
                </Card>
              ) : null}

              {tab === 'settings' ? (
                <Card style={styles.itemCard}>
                  {settingsLocked ? (
                    <AppText variant="caption" color="warning">
                      Location settings are currently locked by platform administrators.
                    </AppText>
                  ) : null}
                  <View style={styles.switchRow}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">GPS Location Restriction</AppText>
                      <AppText variant="micro" color="secondary">
                        Require staff to verify near {activeShop.name}
                      </AppText>
                    </View>
                    <Switch value={enabled} onValueChange={setEnabled} disabled={settingsLocked} />
                  </View>

                  <View style={styles.twoCol}>
                    <View style={styles.flex}>
                      <AppText variant="caption" weight="700" color="secondary">
                        Allowed Radius (m)
                      </AppText>
                      <TextInput
                        value={allowedRadius}
                        onChangeText={setAllowedRadius}
                        keyboardType="numeric"
                        editable={!settingsLocked}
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
                        editable={!settingsLocked}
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
                        value={graceMinutes}
                        onChangeText={setGraceMinutes}
                        keyboardType="numeric"
                        editable={!settingsLocked}
                        style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                      />
                    </View>
                    <View style={styles.flex}>
                      <AppText variant="caption" weight="700" color="secondary">
                        Max GPS Accuracy (m)
                      </AppText>
                      <TextInput
                        value={maxAccuracy}
                        onChangeText={setMaxAccuracy}
                        keyboardType="numeric"
                        editable={!settingsLocked}
                        style={[styles.input, { borderColor: theme.colors.border, color: theme.colors.text }]}
                      />
                    </View>
                  </View>

                  <View style={styles.switchRow}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">Dynamic Salon QR</AppText>
                      <AppText variant="micro" color="secondary">
                        Allow supplementary 60-second QR verification
                      </AppText>
                    </View>
                    <Switch value={qrEnabled} onValueChange={setQrEnabled} disabled={settingsLocked} />
                  </View>

                  <View style={styles.switchRow}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">QR Fallback Mode</AppText>
                      <AppText variant="micro" color="secondary">
                        Allow QR when indoor GPS signal is weak
                      </AppText>
                    </View>
                    <Switch value={qrFallback} onValueChange={setQrFallback} disabled={settingsLocked} />
                  </View>

                  <Button
                    label="Save Settings"
                    variant="primary"
                    loading={savingSettings}
                    disabled={settingsLocked}
                    onPress={() => void handleSaveSettings()}
                  />
                </Card>
              ) : null}

              {tab === 'reports' ? (
                <View style={styles.stack}>
                  <View style={styles.reportHeader}>
                    <FilterChips
                      scrollable
                      options={[
                        { key: 'today', label: 'Today' },
                        { key: 'yesterday', label: 'Yesterday' },
                        { key: '7d', label: '7 Days' },
                        { key: '30d', label: '30 Days' },
                        { key: 'month', label: 'This Month' }
                      ]}
                      value={range}
                      onChange={v => setRange(v as ReportRange)}
                    />
                    <Button
                      label="Export CSV"
                      variant="outline"
                      size="sm"
                      icon="share-outline"
                      onPress={() => void handleShareCsv()}
                    />
                  </View>

                  {(data?.history ?? []).length === 0 ? (
                    <EmptyState
                      icon="calendar-outline"
                      title="No Attendance Records"
                      subtitle="No shifts were recorded in the selected date range."
                    />
                  ) : (
                    (data?.history ?? []).map(row => (
                      <Card key={row.id} style={styles.itemCard}>
                        <View style={styles.itemHead}>
                          <View style={styles.flex}>
                            <AppText variant="body" weight="700">
                              {row.worker_name}
                            </AppText>
                            <AppText variant="micro" color="secondary">
                              {row.attendance_date} · {row.verification_method.toUpperCase()} · Work{' '}
                              {formatDurationHM(row.total_work_minutes)}
                              {row.total_break_minutes > 0
                                ? ` · Break ${formatDurationHM(row.total_break_minutes)}`
                                : ''}
                            </AppText>
                          </View>
                          <StatusPill
                            label={row.status.replace(/_/g, ' ')}
                            tone={row.check_out_at ? 'neutral' : 'success'}
                          />
                        </View>
                      </Card>
                    ))
                  )}
                </View>
              ) : null}
            </ScrollView>
          )}
        </View>
      </ModalSheet>

      {/* Full-screen dynamic QR presentation */}
      <Modal
        visible={qrFullScreen}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setQrFullScreen(false)}
      >
        <View style={[styles.fullScreen, { backgroundColor: theme.colors.ink }]}>
          <AppText variant="heading" weight="800" style={{ color: theme.colors.background }}>
            {activeShop.name}
          </AppText>
          <AppText variant="caption" style={{ color: theme.colors.accent }}>
            Staff Attendance QR · Expires in {qrSecondsLeft}s
          </AppText>
          <View style={[styles.fullQrBox, { backgroundColor: lightTheme.colors.surface }]}>
            {qrDataUri ? (
              <Image
                source={{ uri: qrDataUri }}
                style={{ width: 260, height: 260 }}
                resizeMode="contain"
              />
            ) : (
              <AppText variant="body" color="secondary">
                Expired — regenerate QR
              </AppText>
            )}
          </View>
          <View style={styles.btnWrap}>
            <Button label="Regenerate" variant="accent" onPress={() => void generateQr()} />
            <Button label="Close" variant="outline" onPress={() => setQrFullScreen(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12, maxHeight: 540 },
  scroll: { gap: 10, paddingBottom: 20 },
  stack: { gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridCell: { width: '48%' },
  itemCard: { gap: 8, padding: 12 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  qrCard: { alignItems: 'center', gap: 12, padding: 16 },
  qrFrame: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  qrExpired: {
    width: 200,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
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
  reportHeader: { gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  fullScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24
  },
  fullQrBox: {
    padding: 18,
    borderRadius: 20,
    minWidth: 280,
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
