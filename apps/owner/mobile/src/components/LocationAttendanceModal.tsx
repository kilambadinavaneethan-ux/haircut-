import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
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
  formatDistanceShort,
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
  TrimlyLogo,
  lightTheme,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';

type OwnerTab = 'live' | 'qr' | 'settings' | 'reports';
type ReportRange = 'today' | 'yesterday' | '7d' | '30d' | 'month';
type QrStatus = 'idle' | 'generating' | 'active' | 'expired' | 'failed' | 'disabled';

const QR_REQUEST_TIMEOUT_MS = 12_000;
const QR_DISABLED_MESSAGE = 'QR attendance verification has been disabled by the administrator.';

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
    global_master_enabled?: boolean;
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
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(3);
  const qrSide = Math.max(64, Math.min(240, layout.contentWidth - 88));
  const largeQrSide = Math.min(
    400,
    layout.usableWidth - 84,
    Math.max(180, layout.usableHeight - 265)
  );
  const theme = useTheme();
  const [tab, setTab] = useState<OwnerTab>('live');
  const [range, setRange] = useState<ReportRange>('7d');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardPayload | null>(null);

  // QR state machine (explicit states — zero infinite loops)
  const [qrState, setQrState] = useState<QrStatus>('idle');
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [qrValiditySec, setQrValiditySec] = useState<number>(60);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrFullScreen, setQrFullScreen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const qrInFlightRef = useRef(false);
  const qrRequestIdRef = useRef(0);
  const qrAutoRefreshFiredRef = useRef(false);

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

  // Realtime sync with Super Admin master switch & salon overrides
  useEffect(() => {
    if (!visible) return;
    const client = getSupabaseClient();
    const channel = client
      .channel(`owner-workforce-sync-${activeShop.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'workforce_global_settings' },
        () => {
          void loadDashboard(range);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'salon_geofencing_settings',
          filter: `shop_id=eq.${activeShop.id}`
        },
        () => {
          void loadDashboard(range);
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [activeShop.id, loadDashboard, range, visible]);

  const generateQr = useCallback(
    async (options?: { force?: boolean }) => {
      if (qrInFlightRef.current && !options?.force) return;
      const reqId = ++qrRequestIdRef.current;
      qrInFlightRef.current = true;
      qrAutoRefreshFiredRef.current = false;
      setQrState('generating');
      setQrError(null);
      // Invalidate previous QR immediately so an expired/stale QR is never shown as active
      setQrToken(null);
      setQrExpiresAt(null);

      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      try {
        const rpcPromise = getRpc().rpc('owner_generate_attendance_qr', {
          p_shop_id: activeShop.id
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            reject(new Error('QR request timed out. Please check your internet connection.'));
          }, QR_REQUEST_TIMEOUT_MS);
        });

        const { data: res, error: rpcErr } = await Promise.race([rpcPromise, timeoutPromise]);
        if (timeoutHandle) clearTimeout(timeoutHandle);
        if (reqId !== qrRequestIdRef.current) return;

        if (rpcErr) {
          throw new Error(rpcErr.message || 'Unable to reach QR service.');
        }
        const payload = res as {
          success?: boolean;
          error?: string;
          token?: string;
          expires_at?: string;
          validity_seconds?: number;
          message?: string;
        } | null;

        if (!payload || payload.success !== true) {
          const code = payload?.error || 'UNKNOWN';
          if (code === 'DISABLED' || code === 'MASTER_OFF') {
            setQrState('disabled');
            setQrError(payload?.message || QR_DISABLED_MESSAGE);
            return;
          }
          console.warn('[Trimmly Attendance QR] generate failed:', {
            shopId: activeShop.id,
            code
          });
          setQrState('failed');
          setQrError(payload?.message || 'Unable to generate QR code.');
          return;
        }

        if (!payload.token) {
          setQrState('failed');
          setQrError('Unable to generate QR code.');
          return;
        }

        const validity = Math.max(15, Math.min(600, Number(payload.validity_seconds) || 60));
        const parsedExp = payload.expires_at ? Date.parse(payload.expires_at) : NaN;
        const expMs = Number.isFinite(parsedExp) ? parsedExp : Date.now() + validity * 1000;

        setQrValiditySec(validity);
        setQrToken(payload.token);
        setQrExpiresAt(expMs);
        setNowMs(Date.now());
        setQrState('active');
      } catch (err) {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        if (reqId !== qrRequestIdRef.current) return;
        const sanitized = sanitizeLocationError(err);
        console.warn('[Trimmly Attendance QR] exception:', {
          shopId: activeShop.id,
          reason: sanitized
        });
        setQrState('failed');
        setQrError(sanitized || 'Unable to generate QR code.');
      } finally {
        if (reqId === qrRequestIdRef.current) {
          qrInFlightRef.current = false;
        }
      }
    },
    [activeShop.id]
  );

  // Reset QR state whenever modal closes or selected salon changes
  useEffect(() => {
    if (!visible) {
      qrRequestIdRef.current += 1;
      qrInFlightRef.current = false;
      qrAutoRefreshFiredRef.current = false;
      setQrState('idle');
      setQrToken(null);
      setQrExpiresAt(null);
      setQrError(null);
      setQrFullScreen(false);
    }
  }, [visible, activeShop.id]);

  // Trigger initial QR generation ONCE when opening QR tab (never depends on qrBusy/qrState!)
  useEffect(() => {
    if (!visible || tab !== 'qr') return;
    void generateQr();
    return () => {
      qrRequestIdRef.current += 1;
      qrInFlightRef.current = false;
    };
  }, [activeShop.id, generateQr, tab, visible]);

  // Countdown tick while on QR tab or full-screen modal
  useEffect(() => {
    if (!visible || (tab !== 'qr' && !qrFullScreen)) return;
    if (qrState !== 'active' && qrState !== 'expired') return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [qrFullScreen, qrState, tab, visible]);

  const qrSecondsLeft =
    qrState === 'active' && qrExpiresAt ? Math.max(0, Math.ceil((qrExpiresAt - nowMs) / 1000)) : 0;

  // Auto-refresh ONCE when an active QR reaches expiration
  useEffect(() => {
    if (!visible || (tab !== 'qr' && !qrFullScreen)) return;
    if (
      qrState === 'active' &&
      qrExpiresAt &&
      nowMs >= qrExpiresAt &&
      !qrAutoRefreshFiredRef.current
    ) {
      qrAutoRefreshFiredRef.current = true;
      setQrState('expired');
      setQrToken(null);
      void generateQr();
    }
  }, [generateQr, nowMs, qrExpiresAt, qrFullScreen, qrState, tab, visible]);

  // Refresh expired QR when returning from background
  useEffect(() => {
    if (!visible || (tab !== 'qr' && !qrFullScreen)) return;
    const sub = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'active') {
        const now = Date.now();
        setNowMs(now);
        if (qrState === 'active' && qrExpiresAt && now >= qrExpiresAt) {
          void generateQr();
        }
      }
    });
    return () => sub.remove();
  }, [generateQr, qrExpiresAt, qrFullScreen, qrState, tab, visible]);

  // Stop QR immediately if Admin disables Master Switch or QR Verification via Realtime
  useEffect(() => {
    const eff = (
      data as
        | (DashboardPayload & {
            effective?: { global_master_enabled?: boolean; qr_verification_enabled?: boolean };
          })
        | null
    )?.effective;
    if (!eff) return;
    if (eff.global_master_enabled === false || eff.qr_verification_enabled === false) {
      qrRequestIdRef.current += 1;
      qrInFlightRef.current = false;
      setQrToken(null);
      setQrExpiresAt(null);
      setQrState('disabled');
      setQrError(QR_DISABLED_MESSAGE);
    }
  }, [data]);

  // Memoize BMP strictly on qrToken (never recompute every 1-second tick!)
  const qrDataUri = useMemo(() => (qrToken ? buildQRBitmapDataUri(qrToken) : null), [qrToken]);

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
      trimlyAlert('Unable to Update', sanitizeLocationError(err));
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
      trimlyAlert('Unable to Update', sanitizeLocationError(err));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveSettings = async () => {
    const allowed = Math.round(Number(allowedRadius));
    const warn = Math.round(Number(warningRadius));
    const grace = Math.round(Number(graceMinutes));
    const acc = Math.round(Number(maxAccuracy));
    const minR = data?.limits.min_radius_m ?? 10;
    const maxR = data?.limits.max_radius_m ?? 500;

    if (!Number.isFinite(allowed) || allowed < minR || allowed > maxR) {
      trimlyAlert(
        'Invalid Radius',
        `Allowed radius must be between ${formatDistanceShort(minR)} and ${formatDistanceShort(maxR)}.`
      );
      return;
    }
    if (!Number.isFinite(warn) || warn < 10 || warn > 15000) {
      trimlyAlert('Invalid Warning Radius', 'Warning radius must be between 10 m and 15 km.');
      return;
    }
    if (warn < allowed) {
      trimlyAlert(
        'Invalid Warning Radius',
        'Warning radius must be greater than or equal to the allowed radius.'
      );
      return;
    }
    if (!Number.isFinite(grace) || grace < 0 || grace > 60) {
      trimlyAlert('Invalid Grace Period', 'Grace period must be between 0 and 60 minutes.');
      return;
    }
    if (!Number.isFinite(acc) || acc < 5 || acc > 200) {
      trimlyAlert(
        'Invalid GPS Accuracy',
        'GPS accuracy threshold must be between 5 and 200 metres.'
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
        p_grace_period_minutes: grace,
        p_max_gps_accuracy_m: acc,
        p_qr_verification_enabled: qrEnabled,
        p_qr_fallback_enabled: qrFallback
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = res as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Save failed.');
      trimlyAlert('Saved', out.message || 'Location settings updated.');
      await loadDashboard(range);
    } catch (err) {
      trimlyAlert('Save Failed', sanitizeLocationError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleShareCsv = async () => {
    const rows = data?.history ?? [];
    if (rows.length === 0) {
      trimlyAlert('No Records', 'There are no attendance records in this date range to export.');
      return;
    }
    const csv = buildAttendanceCsv(rows);
    await Share.share({
      title: `${activeShop.name} Attendance (${range})`,
      message: csv
    }).catch(() => undefined);
  };

  const live = data?.live;
  const globalMasterOff = data?.limits.global_master_enabled === false;
  const settingsLocked = data ? !data.limits.allow_owner_configuration || globalMasterOff : false;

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
              {
                key: 'live',
                label: `Live${live?.pending_approvals ? ` (${live.pending_approvals})` : ''}`
              },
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
            <View style={styles.scroll}>
              {tab === 'live' ? (
                <View style={styles.stack}>
                  <View style={styles.grid}>
                    <View style={tileSize}>
                      <StatCard label="Total Staff" value={live?.total_staff ?? 0} compact />
                    </View>
                    <View style={tileSize}>
                      <StatCard
                        label="Checked In"
                        value={live?.checked_in ?? 0}
                        tone="success"
                        compact
                      />
                    </View>
                    <View style={tileSize}>
                      <StatCard
                        label="Available"
                        value={live?.available ?? 0}
                        tone="accent"
                        compact
                      />
                    </View>
                    <View style={tileSize}>
                      <StatCard label="On Break" value={live?.on_break ?? 0} compact />
                    </View>
                    <View style={tileSize}>
                      <StatCard label="Outside" value={live?.outside_salon ?? 0} compact />
                    </View>
                    <View style={tileSize}>
                      <StatCard
                        label="Checked Out Today"
                        value={live?.checked_out_today ?? 0}
                        compact
                      />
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
                              {req.worker_id || 'Staff'} ·{' '}
                              {formatTempAccessReason(req.reason_category)}
                              {req.approx_distance_m != null
                                ? ` · ~${req.approx_distance_m} m`
                                : ''}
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
                  <View style={styles.qrHeader}>
                    <AppText variant="body" weight="800" align="center">
                      {activeShop.name}
                    </AppText>
                    <AppText variant="caption" color="secondary" align="center">
                      Live Attendance QR · Valid for {qrValiditySec}s
                    </AppText>
                  </View>

                  <View
                    style={[
                      styles.qrFrame,
                      {
                        borderColor:
                          qrState === 'active'
                            ? theme.colors.status.success.solid
                            : theme.colors.accent,
                        backgroundColor: lightTheme.colors.surface
                      }
                    ]}
                  >
                    {qrState === 'active' && qrDataUri ? (
                      <Image
                        source={{ uri: qrDataUri }}
                        style={{ width: qrSide, height: qrSide }}
                        resizeMode="contain"
                        fadeDuration={0}
                      />
                    ) : qrState === 'generating' || qrState === 'expired' || qrState === 'idle' ? (
                      <View style={[styles.qrPlaceholder, { width: qrSide, minHeight: qrSide }]}>
                        <ActivityIndicator size="large" color={theme.colors.accent} />
                        <AppText variant="caption" weight="700" color="secondary" align="center">
                          {qrState === 'expired'
                            ? 'Refreshing expired QR code...'
                            : 'Generating QR code...'}
                        </AppText>
                      </View>
                    ) : qrState === 'disabled' ? (
                      <View style={[styles.qrPlaceholder, { width: qrSide, minHeight: qrSide }]}>
                        <Ionicons name="ban-outline" size={40} color={theme.colors.textMuted} />
                        <AppText variant="caption" color="secondary" align="center">
                          {QR_DISABLED_MESSAGE}
                        </AppText>
                      </View>
                    ) : (
                      <View style={[styles.qrPlaceholder, { width: qrSide, minHeight: qrSide }]}>
                        <Ionicons
                          name="alert-circle-outline"
                          size={40}
                          color={theme.colors.status.danger.solid}
                        />
                        <AppText variant="caption" weight="700" color="danger" align="center">
                          Unable to generate QR code.
                        </AppText>
                        {qrError ? (
                          <AppText variant="micro" color="secondary" align="center">
                            {qrError}
                          </AppText>
                        ) : null}
                      </View>
                    )}
                  </View>

                  {/* Explicit state badges — never shows Expired while Generating */}
                  {qrState === 'active' ? (
                    <View style={styles.qrBadgeRow}>
                      <StatusPill label="Active" tone="success" />
                      <StatusPill
                        label={`Expires in ${qrSecondsLeft}s`}
                        tone={qrSecondsLeft > 15 ? 'accent' : 'warning'}
                      />
                    </View>
                  ) : qrState === 'generating' || qrState === 'idle' ? (
                    <StatusPill label="Generating..." tone="accent" />
                  ) : qrState === 'expired' ? (
                    <StatusPill label="Refreshing..." tone="warning" />
                  ) : qrState === 'disabled' ? (
                    <StatusPill label="Disabled" tone="neutral" />
                  ) : (
                    <StatusPill label="Unavailable" tone="danger" />
                  )}

                  <View style={styles.btnWrap}>
                    {qrState === 'failed' ? (
                      <Button
                        label="Retry"
                        variant="primary"
                        icon="refresh-outline"
                        onPress={() => void generateQr({ force: true })}
                      />
                    ) : qrState !== 'disabled' ? (
                      <Button
                        label="Regenerate QR"
                        variant="primary"
                        icon="refresh-outline"
                        loading={qrState === 'generating'}
                        disabled={qrState === 'generating'}
                        onPress={() => void generateQr({ force: true })}
                      />
                    ) : null}
                    <Button
                      label="Full Screen"
                      variant="outline"
                      icon="expand-outline"
                      disabled={qrState !== 'active' || !qrDataUri}
                      onPress={() => setQrFullScreen(true)}
                    />
                  </View>
                </Card>
              ) : null}

              {tab === 'settings' ? (
                <Card style={styles.itemCard}>
                  {globalMasterOff ? (
                    <AppText variant="caption" weight="700" color="warning">
                      Staff location restriction is currently turned OFF globally by Trimmly Super
                      Admin. Owners cannot override this global setting.
                    </AppText>
                  ) : settingsLocked ? (
                    <AppText variant="caption" color="warning">
                      Location settings are currently locked by platform administrators.
                    </AppText>
                  ) : null}
                  <View style={styles.switchRow}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">
                        GPS Location Restriction
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        Require staff to verify near {activeShop.name}
                      </AppText>
                    </View>
                    <Switch value={enabled} onValueChange={setEnabled} disabled={settingsLocked} />
                  </View>

                  <View style={[styles.twoCol, layout.stack && { flexDirection: 'column' }]}>
                    <View style={layout.stack ? undefined : styles.flex}>
                      <AppText variant="caption" weight="700" color="secondary">
                        Allowed Radius (m)
                      </AppText>
                      <TextInput
                        value={allowedRadius}
                        onChangeText={setAllowedRadius}
                        keyboardType="numeric"
                        editable={!settingsLocked}
                        style={[
                          styles.input,
                          { borderColor: theme.colors.border, color: theme.colors.text }
                        ]}
                      />
                    </View>
                    <View style={layout.stack ? undefined : styles.flex}>
                      <AppText variant="caption" weight="700" color="secondary">
                        Warning Radius (m)
                      </AppText>
                      <TextInput
                        value={warningRadius}
                        onChangeText={setWarningRadius}
                        keyboardType="numeric"
                        editable={!settingsLocked}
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
                        Grace Period (min)
                      </AppText>
                      <TextInput
                        value={graceMinutes}
                        onChangeText={setGraceMinutes}
                        keyboardType="numeric"
                        editable={!settingsLocked}
                        style={[
                          styles.input,
                          { borderColor: theme.colors.border, color: theme.colors.text }
                        ]}
                      />
                    </View>
                    <View style={layout.stack ? undefined : styles.flex}>
                      <AppText variant="caption" weight="700" color="secondary">
                        Max GPS Accuracy (m)
                      </AppText>
                      <TextInput
                        value={maxAccuracy}
                        onChangeText={setMaxAccuracy}
                        keyboardType="numeric"
                        editable={!settingsLocked}
                        style={[
                          styles.input,
                          { borderColor: theme.colors.border, color: theme.colors.text }
                        ]}
                      />
                    </View>
                  </View>

                  <View style={styles.switchRow}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">
                        Dynamic Salon QR
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        Allow supplementary 60-second QR verification
                      </AppText>
                    </View>
                    <Switch
                      value={qrEnabled}
                      onValueChange={setQrEnabled}
                      disabled={settingsLocked}
                    />
                  </View>

                  <View style={styles.switchRow}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">
                        QR Fallback Mode
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        Allow QR when indoor GPS signal is weak
                      </AppText>
                    </View>
                    <Switch
                      value={qrFallback}
                      onValueChange={setQrFallback}
                      disabled={settingsLocked}
                    />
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
            </View>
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
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: theme.mode === 'dark' ? theme.colors.background : theme.colors.ink
          }}
        >
          <ScrollView contentContainerStyle={styles.fullScreen}>
            <TrimlyLogo variant="transparent" size={56} accessibilityLabel="Trimmly" />
            <AppText
              variant="heading"
              weight="800"
              style={{
                color: theme.mode === 'dark' ? theme.colors.text : theme.colors.onInk,
                textAlign: 'center'
              }}
            >
              {activeShop.name}
            </AppText>
            <AppText variant="caption" style={{ color: theme.colors.accent }}>
              {qrState === 'active'
                ? `Active · Expires in ${qrSecondsLeft}s`
                : qrState === 'disabled'
                  ? QR_DISABLED_MESSAGE
                  : qrState === 'failed'
                    ? 'Unable to generate QR code.'
                    : 'Generating fresh QR code...'}
            </AppText>
            <View style={[styles.fullQrBox, { backgroundColor: lightTheme.colors.surface }]}>
              {qrState === 'active' && qrDataUri ? (
                <Image
                  source={{ uri: qrDataUri }}
                  style={{ width: largeQrSide, height: largeQrSide }}
                  resizeMode="contain"
                  fadeDuration={0}
                />
              ) : qrState === 'generating' || qrState === 'expired' ? (
                <ActivityIndicator size="large" color={theme.colors.accent} />
              ) : qrState === 'disabled' ? (
                <AppText variant="caption" color="secondary" align="center">
                  {QR_DISABLED_MESSAGE}
                </AppText>
              ) : (
                <AppText variant="caption" color="danger" align="center">
                  {qrError || 'Unable to generate QR code.'}
                </AppText>
              )}
            </View>
            <View style={styles.btnWrap}>
              {qrState !== 'disabled' ? (
                <Button
                  label={qrState === 'failed' ? 'Retry' : 'Regenerate'}
                  variant="accent"
                  disabled={qrState === 'generating'}
                  onPress={() => void generateQr({ force: true })}
                />
              ) : null}
              <Button label="Close" variant="outline" onPress={() => setQrFullScreen(false)} />
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  scroll: { gap: 10, paddingBottom: 20 },
  stack: { gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  itemCard: { gap: 8, padding: 12 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  qrCard: { alignItems: 'center', gap: 12, padding: 16 },
  qrHeader: { alignItems: 'center', gap: 2 },
  qrBadgeRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 8 },
  qrFrame: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  qrPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 10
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
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24
  },
  fullQrBox: {
    padding: 18,
    borderRadius: 20,
    minHeight: 160,
    maxWidth: '100%',
    alignItems: 'center',
    justifyContent: 'center'
  }
});
