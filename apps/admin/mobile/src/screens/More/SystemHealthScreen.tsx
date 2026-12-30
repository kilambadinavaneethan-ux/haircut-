import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Switch, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminSubrole,
  APP_MONITORED_MODULES,
  buildDiagnosticReportText,
  DEFAULT_SYSTEM_HEALTH_SETTINGS,
  ESTIMATED_MONTHLY_USAGE,
  getSupabaseClient,
  type MonitoredAppName,
  sanitizeLocationError,
  type SystemHealthSettings,
  type SystemHealthStatus
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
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

type HealthTab =
  | 'overview'
  | 'applications'
  | 'services'
  | 'errors'
  | 'incidents'
  | 'performance'
  | 'reports'
  | 'settings';

type PerfRange = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'year';

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getRpc(): RpcCaller {
  return getSupabaseClient() as unknown as RpcCaller;
}

interface ServiceRow {
  service_key: string;
  display_name: string;
  category: string;
  app_scope: string;
  weight_pct: number;
  is_essential: boolean;
  status: SystemHealthStatus;
  last_checked_at: string | null;
  last_response_ms: number | null;
  consecutive_failures: number;
  last_error_summary: string | null;
}

interface ErrorGroupRow {
  id: string;
  app_name: string;
  module_name: string;
  screen_name: string | null;
  operation_name: string | null;
  sanitized_message: string;
  sanitized_code: string | null;
  latest_stack: string | null;
  severity: string;
  status: string;
  occurrence_count: number;
  affected_sessions: number;
  first_seen_at: string;
  last_seen_at: string;
}

interface IncidentRow {
  id: string;
  title: string;
  app_name: string;
  module_name: string;
  service_key: string | null;
  severity: string;
  status: string;
  detected_at: string;
  resolved_at: string | null;
  downtime_seconds: number | null;
  summary: string | null;
  recommended_action: string | null;
}

interface AlertRow {
  id: string;
  title: string;
  message: string;
  severity: string;
  app_name: string;
  module_name: string;
  created_at: string;
}

interface MaintenanceRow {
  module_key: string;
  display_name: string;
  is_enabled: boolean;
  affected_apps: string[];
  message: string | null;
}

interface AggregateRow {
  metric_date: string;
  total_checks: number;
  successful_checks: number;
  uptime_pct: number | null;
  total_errors: number;
}

interface HealthAuditRow {
  id: string;
  admin_name: string;
  action: string;
  setting_name: string | null;
  previous_value: string | null;
  new_value: string | null;
  reason: string | null;
  created_at: string;
}

interface HeartbeatRow {
  scheduler_name: string;
  last_completed_at: string | null;
  last_status: string;
  last_duration_ms: number | null;
}

interface DashboardBundle {
  success: boolean;
  is_super_admin: boolean;
  can_configure: boolean;
  can_manage_incidents: boolean;
  can_manage_maintenance: boolean;
  settings: SystemHealthSettings;
  latest_check: {
    overall_status: SystemHealthStatus;
    health_score: number | null;
    coverage_pct: number;
    checked_services: number;
    healthy_services: number;
    duration_ms: number;
    created_at: string;
  } | null;
  services: ServiceRow[];
  error_groups: ErrorGroupRow[];
  incidents: IncidentRow[];
  alerts: AlertRow[];
  heartbeats: HeartbeatRow[];
  maintenance: MaintenanceRow[];
  daily_aggregates: AggregateRow[];
  perf_summary: {
    sample_count: number;
    avg_ms: number | null;
    median_ms: number | null;
    p95_ms: number | null;
    max_ms: number | null;
    error_rate_pct: number | null;
  };
  audit_logs: HealthAuditRow[];
  kpi: {
    errors_today: number;
    critical_errors: number;
    active_incidents: number;
    resolved_incidents: number;
    measured_uptime_pct: number | null;
  };
}

function getStatusTone(
  status: SystemHealthStatus
): 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'accent' {
  switch (status) {
    case 'healthy':
      return 'success';
    case 'degraded':
      return 'accent';
    case 'warning':
      return 'warning';
    case 'critical':
      return 'danger';
    case 'maintenance':
      return 'info';
    default:
      return 'neutral';
  }
}

function getSeverityTone(sev: string): 'danger' | 'warning' | 'accent' | 'neutral' {
  if (sev === 'critical') return 'danger';
  if (sev === 'high') return 'warning';
  if (sev === 'medium') return 'accent';
  return 'neutral';
}

function getRangeBounds(range: PerfRange): { from: string; to: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const to = fmt(now);
  if (range === 'today') return { from: to, to };
  if (range === 'yesterday') {
    const y = fmt(new Date(now.getTime() - 86400000));
    return { from: y, to: y };
  }
  if (range === '7d') return { from: fmt(new Date(now.getTime() - 6 * 86400000)), to };
  if (range === '30d') return { from: fmt(new Date(now.getTime() - 29 * 86400000)), to };
  if (range === '90d') return { from: fmt(new Date(now.getTime() - 89 * 86400000)), to };
  return { from: fmt(new Date(now.getFullYear(), 0, 1)), to };
}

const SETTING_SWITCHES: ReadonlyArray<{
  key: keyof SystemHealthSettings;
  label: string;
}> = [
  { key: 'auto_health_checks_enabled', label: 'Automatic Health Checks' },
  { key: 'customer_monitoring_enabled', label: 'Customer App Monitoring' },
  { key: 'owner_monitoring_enabled', label: 'Owner App Monitoring' },
  { key: 'staff_monitoring_enabled', label: 'Staff App Monitoring' },
  { key: 'admin_monitoring_enabled', label: 'Admin App Monitoring' },
  { key: 'database_monitoring_enabled', label: 'Database Monitoring' },
  { key: 'auth_monitoring_enabled', label: 'Authentication Monitoring' },
  { key: 'queue_monitoring_enabled', label: 'Queue Monitoring' },
  { key: 'booking_monitoring_enabled', label: 'Booking Monitoring' },
  { key: 'wallet_monitoring_enabled', label: 'Wallet Monitoring' },
  { key: 'payment_monitoring_enabled', label: 'Payment Monitoring' },
  { key: 'storage_monitoring_enabled', label: 'Storage Monitoring' },
  { key: 'attendance_monitoring_enabled', label: 'Attendance Monitoring' },
  { key: 'performance_monitoring_enabled', label: 'Performance Monitoring' },
  { key: 'error_collection_enabled', label: 'Error Collection' },
  { key: 'realtime_updates_enabled', label: 'Realtime Dashboard Updates' },
  { key: 'critical_alerts_enabled', label: 'Critical Error Alerts' },
  { key: 'recovery_notifications_enabled', label: 'Recovery Notifications' },
  { key: 'auto_incidents_enabled', label: 'Automatic Incident Creation' },
  { key: 'auto_cleanup_enabled', label: 'Automatic Log Cleanup' }
];

const INTERVAL_OPTIONS = [1, 5, 10, 15, 30, 60] as const;

export interface SystemHealthScreenProps {
  adminScope: AdminSubrole | null;
  bottomInset: number;
  onBack: () => void;
}

export function SystemHealthScreen({ bottomInset, onBack }: SystemHealthScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(3);
  const theme = useTheme();
  const [tab, setTab] = useState<HealthTab>('overview');
  const [range, setRange] = useState<PerfRange>('7d');
  const [loading, setLoading] = useState(true);
  const [runningCheck, setRunningCheck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [draft, setDraft] = useState<SystemHealthSettings>(DEFAULT_SYSTEM_HEALTH_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [changeReason, setChangeReason] = useState('');
  const [expandedErrorId, setExpandedErrorId] = useState<string | null>(null);
  const [webhookHealth, setWebhookHealth] = useState<{
    health_status: 'GREEN' | 'YELLOW' | 'RED' | 'GREY';
    total_events: number;
    processed_events: number;
    failed_events: number;
    open_disputes: number;
    last_received_at: string | null;
  } | null>(null);

  const load = useCallback(
    async (selectedRange: PerfRange = range) => {
      setLoading(true);
      setError(null);
      try {
        const bounds = getRangeBounds(selectedRange);
        const { data, error: rpcErr } = await getRpc().rpc('admin_get_system_health_dashboard', {
          p_date_from: bounds.from,
          p_date_to: bounds.to
        });
        if (rpcErr) throw new Error(rpcErr.message);
        const res = data as DashboardBundle | null;
        if (!res || res.success !== true) {
          throw new Error('Unable to load system health dashboard.');
        }
        setBundle(res);
        setDraft({ ...DEFAULT_SYSTEM_HEALTH_SETTINGS, ...res.settings });
        setLastSyncedAt(new Date().toISOString());
        void getRpc()
          .rpc('get_admin_webhook_overview', { p_days: 7 })
          .then(whRes => {
            if (!whRes.error && whRes.data) {
              setWebhookHealth(
                whRes.data as {
                  health_status: 'GREEN' | 'YELLOW' | 'RED' | 'GREY';
                  total_events: number;
                  processed_events: number;
                  failed_events: number;
                  open_disputes: number;
                  last_received_at: string | null;
                }
              );
            }
          })
          .catch(() => {});
      } catch (err) {
        setError(sanitizeLocationError(err) || 'Unable to connect to Trimmly servers.');
      } finally {
        setLoading(false);
      }
    },
    [range]
  );

  useEffect(() => {
    void load(range);
  }, [load, range]);

  // Realtime subscription with safe refresh fallback
  useEffect(() => {
    const client = getSupabaseClient();
    const channel = client
      .channel('admin-system-health-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_service_status' },
        () => {
          void load(range);
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'system_incidents' }, () => {
        void load(range);
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_monitoring_alerts' },
        () => {
          void load(range);
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [load, range]);

  const handleRunFullCheck = async () => {
    setRunningCheck(true);
    try {
      const { data, error: rpcErr } = await getRpc().rpc('run_internal_health_check', {
        p_trigger_type: 'manual'
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const res = data as {
        success?: boolean;
        overall_status?: string;
        health_score?: number | null;
      };
      if (!res?.success) throw new Error('Health check failed.');
      await load(range);
      trimlyAlert(
        'Health Check Complete',
        `Status: ${(res.overall_status || 'unknown').toUpperCase()}${res.health_score != null ? ` · Score ${res.health_score}%` : ''}`
      );
    } catch (err) {
      trimlyAlert('Health Check Failed', sanitizeLocationError(err));
    } finally {
      setRunningCheck(false);
    }
  };

  const handleIncidentStatus = async (incidentId: string, status: string) => {
    try {
      const { error: rpcErr } = await getRpc().rpc('admin_update_incident_status', {
        p_incident_id: incidentId,
        p_status: status
      });
      if (rpcErr) throw new Error(rpcErr.message);
      await load(range);
    } catch (err) {
      trimlyAlert('Update Failed', sanitizeLocationError(err));
    }
  };

  const handleErrorStatus = async (groupId: string, status: string) => {
    try {
      const { error: rpcErr } = await getRpc().rpc('admin_update_error_group_status', {
        p_group_id: groupId,
        p_status: status
      });
      if (rpcErr) throw new Error(rpcErr.message);
      await load(range);
    } catch (err) {
      trimlyAlert('Update Failed', sanitizeLocationError(err));
    }
  };

  const handleAckAlert = async (alertId: string) => {
    try {
      await getRpc().rpc('admin_acknowledge_health_alert', { p_alert_id: alertId });
      await load(range);
    } catch {
      trimlyAlert('Failed', 'Could not acknowledge alert.');
    }
  };

  const handleToggleMaintenance = (mod: MaintenanceRow, nextVal: boolean) => {
    trimlyAlert(
      nextVal ? `Enable ${mod.display_name}?` : `Disable ${mod.display_name}?`,
      nextVal
        ? `Affected apps (${mod.affected_apps.join(', ')}) will see a maintenance notice.`
        : 'Normal service will resume for this module.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: nextVal ? 'Enable' : 'Disable',
          style: nextVal ? 'destructive' : 'default',
          onPress: () => {
            void (async () => {
              const { error: rpcErr } = await getRpc().rpc('admin_set_module_maintenance', {
                p_module_key: mod.module_key,
                p_enabled: nextVal,
                p_message: mod.message
              });
              if (rpcErr) trimlyAlert('Failed', sanitizeLocationError(rpcErr));
              else await load(range);
            })();
          }
        }
      ]
    );
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const { data, error: rpcErr } = await getRpc().rpc('admin_update_system_health_settings', {
        p_settings: draft,
        p_reason: changeReason.trim() || null
      });
      if (rpcErr) throw new Error(rpcErr.message);
      const out = data as { success?: boolean; message?: string };
      if (!out?.success) throw new Error(out?.message || 'Save failed.');
      setChangeReason('');
      trimlyAlert('Saved', 'System monitoring settings updated.');
      await load(range);
    } catch (err) {
      trimlyAlert('Save Failed', sanitizeLocationError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetDefaults = () => {
    trimlyAlert(
      'Reset Monitoring Settings?',
      'Restore all monitoring toggles and thresholds to defaults?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => setDraft(DEFAULT_SYSTEM_HEALTH_SETTINGS)
        }
      ]
    );
  };

  const handleShareDiagnosticReport = async () => {
    const overallStatus = bundle?.latest_check?.overall_status ?? 'unknown';
    const text = buildDiagnosticReportText({
      overallStatus,
      healthScore: bundle?.latest_check?.health_score ?? null,
      uptimePct: bundle?.kpi.measured_uptime_pct ?? null,
      avgResponseMs: bundle?.perf_summary.avg_ms ?? null,
      errorsToday: bundle?.kpi.errors_today ?? 0,
      criticalErrors: bundle?.kpi.critical_errors ?? 0,
      activeIncidents: bundle?.kpi.active_incidents ?? 0,
      lastCheckedAt: bundle?.latest_check?.created_at ?? null,
      failingServices: (bundle?.services ?? []).filter(s => s.status !== 'healthy'),
      topErrors: bundle?.error_groups ?? []
    });
    await Share.share({ title: 'Trimmly Diagnostic Report', message: text }).catch(() => undefined);
  };

  const overallStatus: SystemHealthStatus = bundle?.latest_check?.overall_status ?? 'unknown';
  const nextCheckLabel = useMemo(() => {
    const last = bundle?.latest_check?.created_at;
    const interval = bundle?.settings.check_interval_minutes ?? 5;
    if (!last) return 'Not scheduled yet';
    return new Date(Date.parse(last) + interval * 60000).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }, [bundle?.latest_check?.created_at, bundle?.settings.check_interval_minutes]);

  const apps: MonitoredAppName[] = ['customer', 'owner', 'staff', 'admin'];
  const maxCheckCount = Math.max(1, ...(bundle?.daily_aggregates ?? []).map(a => a.total_checks));

  return (
    <Screen bottomPadding={tabBarHeight + bottomInset} edges={['left', 'right']}>
      <View style={styles.headerRow}>
        <IconButton icon="arrow-back" variant="subtle" onPress={onBack} accessibilityLabel="Back" />
        <View style={styles.flex}>
          <AppText variant="title" weight="800" color="primary">
            System Health
          </AppText>
          <AppText variant="caption" color="secondary">
            Internal monitoring &amp; diagnostics · Zero external SaaS
          </AppText>
        </View>
        <IconButton
          icon="refresh-outline"
          variant="surface"
          onPress={() => void load(range)}
          accessibilityLabel="Refresh system health"
        />
      </View>

      <View style={styles.tabsWrap}>
        <FilterChips
          scrollable
          options={[
            { key: 'overview', label: 'Overview' },
            { key: 'applications', label: 'Applications' },
            { key: 'services', label: 'Services' },
            { key: 'errors', label: `Error Logs (${bundle?.error_groups.length ?? 0})` },
            { key: 'incidents', label: `Incidents (${bundle?.kpi.active_incidents ?? 0})` },
            { key: 'performance', label: 'Performance' },
            { key: 'reports', label: 'Reports' },
            { key: 'settings', label: 'Settings' }
          ]}
          value={tab}
          onChange={v => setTab(v as HealthTab)}
        />
      </View>

      {/* Server Unreachable Banner */}
      {error ? (
        <Card style={[styles.unreachableCard, { borderColor: theme.colors.status.danger.border }]}>
          <AppText variant="body" weight="800" color="danger">
            Unable to connect to Trimmly servers.
          </AppText>
          <AppText variant="caption" color="secondary">
            {error}
            {lastSyncedAt
              ? ` · Last cached: ${new Date(lastSyncedAt).toLocaleTimeString('en-IN')}`
              : ''}
          </AppText>
          <Button label="Retry" variant="primary" size="sm" onPress={() => void load(range)} />
        </Card>
      ) : null}

      {loading && !bundle ? (
        <LoadingState message="Loading diagnostics..." />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {tab === 'overview' ? (
            <View style={styles.stack}>
              {/* Overall Health Hero Card */}
              <Card
                style={[
                  styles.heroCard,
                  { backgroundColor: theme.colors.ink, borderColor: theme.colors.accent }
                ]}
              >
                <View style={styles.cardHead}>
                  <StatusPill
                    label={overallStatus.toUpperCase()}
                    tone={getStatusTone(overallStatus)}
                  />
                  <AppText variant="micro" style={{ color: theme.colors.accent }}>
                    Coverage: {bundle?.latest_check?.coverage_pct ?? 0}%
                  </AppText>
                </View>
                <AppText variant="heading" weight="800" style={{ color: theme.colors.background }}>
                  {bundle?.latest_check?.health_score != null
                    ? `${bundle.latest_check.health_score}% System Health`
                    : 'Insufficient Data'}
                </AppText>
                <AppText variant="micro" style={{ color: theme.colors.accent }}>
                  Last check:{' '}
                  {bundle?.latest_check?.created_at
                    ? new Date(bundle.latest_check.created_at).toLocaleString('en-IN')
                    : 'Never'}{' '}
                  · Next: {nextCheckLabel}
                </AppText>

                <View style={styles.btnWrap}>
                  <Button
                    label="Run Full Health Check"
                    variant="accent"
                    size="sm"
                    icon="pulse-outline"
                    loading={runningCheck}
                    onPress={() => void handleRunFullCheck()}
                  />
                  <Button
                    label="View Critical Issues"
                    variant="outline"
                    size="sm"
                    onPress={() => setTab('incidents')}
                  />
                </View>
              </Card>

              {webhookHealth ? (
                <Card style={styles.itemCard}>
                  <View style={styles.cardHead}>
                    <AppText variant="body" weight="800" style={styles.flex}>
                      Razorpay Webhook Pipeline (7d)
                    </AppText>
                    <StatusPill
                      label={
                        webhookHealth.health_status === 'GREEN'
                          ? 'HEALTHY'
                          : webhookHealth.health_status === 'YELLOW'
                            ? 'DELAYED'
                            : webhookHealth.health_status === 'RED'
                              ? 'ACTION REQ'
                              : 'NO TRAFFIC'
                      }
                      tone={
                        webhookHealth.health_status === 'GREEN'
                          ? 'success'
                          : webhookHealth.health_status === 'YELLOW'
                            ? 'warning'
                            : webhookHealth.health_status === 'RED'
                              ? 'danger'
                              : 'neutral'
                      }
                    />
                  </View>
                  <AppText variant="caption" color="secondary">
                    {webhookHealth.processed_events}/{webhookHealth.total_events} processed ·{' '}
                    {webhookHealth.failed_events} failed · {webhookHealth.open_disputes} open
                    dispute(s)
                    {webhookHealth.last_received_at
                      ? ` · Last: ${new Date(webhookHealth.last_received_at).toLocaleString('en-IN')}`
                      : ' · Quiet period (not an outage)'}
                  </AppText>
                </Card>
              ) : null}

              {/* Active Alerts */}
              {(bundle?.alerts ?? []).map(a => (
                <Card
                  key={a.id}
                  style={[styles.itemCard, { borderColor: theme.colors.status.danger.border }]}
                >
                  <View style={styles.cardHead}>
                    <AppText variant="body" weight="800" color="danger" style={styles.flex}>
                      {a.title}
                    </AppText>
                    <StatusPill
                      label={a.severity.toUpperCase()}
                      tone={getSeverityTone(a.severity)}
                    />
                  </View>
                  <AppText variant="caption" color="secondary">
                    {a.message}
                  </AppText>
                  <Button
                    label="Acknowledge"
                    variant="outline"
                    size="sm"
                    onPress={() => void handleAckAlert(a.id)}
                  />
                </Card>
              ))}

              <View style={styles.grid}>
                <View style={tileSize}>
                  <StatCard
                    label="Measured Uptime"
                    value={
                      bundle?.kpi.measured_uptime_pct != null
                        ? `${bundle.kpi.measured_uptime_pct}%`
                        : '—'
                    }
                    tone="success"
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Avg Response"
                    value={
                      bundle?.perf_summary.avg_ms != null ? `${bundle.perf_summary.avg_ms} ms` : '—'
                    }
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard label="Errors Today" value={bundle?.kpi.errors_today ?? 0} compact />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Critical Errors"
                    value={bundle?.kpi.critical_errors ?? 0}
                    tone={(bundle?.kpi.critical_errors ?? 0) > 0 ? 'accent' : undefined}
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Active Incidents"
                    value={bundle?.kpi.active_incidents ?? 0}
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Resolved Incidents"
                    value={bundle?.kpi.resolved_incidents ?? 0}
                    tone="success"
                    compact
                  />
                </View>
              </View>

              {/* Scheduler Heartbeat */}
              <Card style={styles.itemCard}>
                <AppText variant="caption" weight="800" color="secondary">
                  SCHEDULER HEARTBEATS
                </AppText>
                {(bundle?.heartbeats ?? []).map(h => (
                  <View key={h.scheduler_name} style={styles.rowBetween}>
                    <AppText variant="caption" weight="700">
                      {h.scheduler_name}
                    </AppText>
                    <StatusPill
                      label={h.last_status}
                      tone={h.last_status === 'healthy' ? 'success' : 'neutral'}
                    />
                  </View>
                ))}
              </Card>
            </View>
          ) : null}

          {tab === 'applications' ? (
            <View style={styles.stack}>
              {apps.map(app => {
                const appErrors = (bundle?.error_groups ?? []).filter(
                  e => e.app_name === app && e.status === 'unresolved'
                );
                const crit = appErrors.some(e => e.severity === 'critical');
                const status: SystemHealthStatus = crit
                  ? 'critical'
                  : appErrors.length > 0
                    ? 'warning'
                    : 'unknown';
                return (
                  <Card key={app} style={styles.itemCard}>
                    <View style={styles.cardHead}>
                      <AppText variant="subheading" weight="800" style={styles.flex}>
                        {app.toUpperCase()} APP
                      </AppText>
                      <StatusPill
                        label={status === 'unknown' ? 'No Errors' : status}
                        tone={getStatusTone(status)}
                      />
                    </View>
                    <AppText variant="caption" color="secondary">
                      Unresolved issues: {appErrors.length} · Monitored modules:{' '}
                      {APP_MONITORED_MODULES[app].length}
                    </AppText>
                    <AppText variant="micro" color="muted">
                      {APP_MONITORED_MODULES[app].join(' · ')}
                    </AppText>
                  </Card>
                );
              })}
            </View>
          ) : null}

          {tab === 'services' ? (
            <View style={styles.stack}>
              {(bundle?.services ?? []).map(svc => (
                <Card key={svc.service_key} style={styles.itemCard}>
                  <View style={styles.cardHead}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">
                        {svc.display_name}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        Weight {svc.weight_pct}% ·{' '}
                        {svc.last_response_ms != null ? `${svc.last_response_ms} ms` : 'No timing'}{' '}
                        ·{' '}
                        {svc.last_checked_at
                          ? new Date(svc.last_checked_at).toLocaleTimeString('en-IN')
                          : 'Never checked'}
                      </AppText>
                    </View>
                    <StatusPill label={svc.status.toUpperCase()} tone={getStatusTone(svc.status)} />
                  </View>
                  {svc.last_error_summary ? (
                    <AppText variant="caption" color="danger">
                      {svc.last_error_summary}
                    </AppText>
                  ) : null}
                </Card>
              ))}
            </View>
          ) : null}

          {tab === 'errors' ? (
            <View style={styles.stack}>
              {(bundle?.error_groups ?? []).length === 0 ? (
                <EmptyState
                  icon="checkmark-circle-outline"
                  title="No Grouped Errors"
                  subtitle="Captured errors across all four apps will be deduplicated and listed here."
                />
              ) : (
                (bundle?.error_groups ?? []).map(eg => {
                  const expanded = expandedErrorId === eg.id;
                  return (
                    <Card key={eg.id} style={styles.itemCard}>
                      <Pressable onPress={() => setExpandedErrorId(expanded ? null : eg.id)}>
                        <View style={styles.cardHead}>
                          <AppText variant="body" weight="700" style={styles.flex}>
                            {eg.app_name.toUpperCase()} · {eg.module_name}
                          </AppText>
                          <StatusPill
                            label={eg.severity.toUpperCase()}
                            tone={getSeverityTone(eg.severity)}
                          />
                        </View>
                        <AppText variant="caption" color="secondary">
                          {eg.sanitized_message}
                        </AppText>
                        <AppText variant="micro" color="muted">
                          {eg.occurrence_count}x · {eg.affected_sessions} session(s) · {eg.status}
                        </AppText>
                      </Pressable>
                      {expanded ? (
                        <View style={styles.expandBox}>
                          {eg.sanitized_code ? (
                            <AppText variant="micro" color="secondary">
                              Code: {eg.sanitized_code}
                            </AppText>
                          ) : null}
                          {eg.latest_stack ? (
                            <AppText variant="micro" color="muted" numberOfLines={6}>
                              {eg.latest_stack}
                            </AppText>
                          ) : null}
                          {bundle?.can_manage_incidents ? (
                            <View style={styles.btnWrap}>
                              <Button
                                label="Acknowledge"
                                size="sm"
                                variant="outline"
                                onPress={() => void handleErrorStatus(eg.id, 'acknowledged')}
                              />
                              <Button
                                label="Resolve"
                                size="sm"
                                variant="primary"
                                onPress={() => void handleErrorStatus(eg.id, 'resolved')}
                              />
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                    </Card>
                  );
                })
              )}
            </View>
          ) : null}

          {tab === 'incidents' ? (
            <View style={styles.stack}>
              {(bundle?.incidents ?? []).length === 0 ? (
                <EmptyState
                  icon="shield-checkmark-outline"
                  title="No Incidents"
                  subtitle="Critical and recurring failures create tracked incidents automatically."
                />
              ) : (
                (bundle?.incidents ?? []).map(inc => (
                  <Card key={inc.id} style={styles.itemCard}>
                    <View style={styles.cardHead}>
                      <AppText variant="body" weight="700" style={styles.flex}>
                        {inc.title}
                      </AppText>
                      <StatusPill
                        label={inc.status.replace(/_/g, ' ').toUpperCase()}
                        tone={inc.status === 'resolved' ? 'success' : 'danger'}
                      />
                    </View>
                    <AppText variant="caption" color="secondary">
                      {inc.summary || 'Investigating issue.'}
                    </AppText>
                    {inc.recommended_action ? (
                      <AppText variant="micro" color="muted">
                        Action: {inc.recommended_action}
                      </AppText>
                    ) : null}
                    {bundle?.can_manage_incidents ? (
                      <View style={styles.btnWrap}>
                        {inc.status !== 'acknowledged' && inc.status !== 'resolved' ? (
                          <Button
                            label="Acknowledge"
                            size="sm"
                            variant="outline"
                            onPress={() => void handleIncidentStatus(inc.id, 'acknowledged')}
                          />
                        ) : null}
                        {inc.status !== 'resolved' ? (
                          <Button
                            label="Mark Resolved"
                            size="sm"
                            variant="primary"
                            onPress={() => void handleIncidentStatus(inc.id, 'resolved')}
                          />
                        ) : (
                          <Button
                            label="Reopen"
                            size="sm"
                            variant="outline"
                            onPress={() => void handleIncidentStatus(inc.id, 'reopened')}
                          />
                        )}
                      </View>
                    ) : null}
                  </Card>
                ))
              )}
            </View>
          ) : null}

          {tab === 'performance' ? (
            <View style={styles.stack}>
              <FilterChips
                scrollable
                options={[
                  { key: 'today', label: 'Today' },
                  { key: 'yesterday', label: 'Yesterday' },
                  { key: '7d', label: '7d' },
                  { key: '30d', label: '30d' },
                  { key: '90d', label: '90d' },
                  { key: 'year', label: 'Year' }
                ]}
                value={range}
                onChange={v => setRange(v as PerfRange)}
              />
              <View style={styles.grid}>
                <View style={tileSize}>
                  <StatCard
                    label="Average"
                    value={
                      bundle?.perf_summary.avg_ms != null ? `${bundle.perf_summary.avg_ms} ms` : '—'
                    }
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Median"
                    value={
                      bundle?.perf_summary.median_ms != null
                        ? `${bundle.perf_summary.median_ms} ms`
                        : '—'
                    }
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="P95"
                    value={
                      bundle?.perf_summary.p95_ms != null ? `${bundle.perf_summary.p95_ms} ms` : '—'
                    }
                    compact
                  />
                </View>
                <View style={tileSize}>
                  <StatCard
                    label="Max"
                    value={
                      bundle?.perf_summary.max_ms != null ? `${bundle.perf_summary.max_ms} ms` : '—'
                    }
                    compact
                  />
                </View>
              </View>
              <Card style={styles.itemCard}>
                <AppText variant="caption" weight="800" color="secondary">
                  DAILY HEALTH CHECK TREND
                </AppText>
                {(bundle?.daily_aggregates ?? []).length === 0 ? (
                  <AppText variant="caption" color="secondary">
                    Insufficient data for selected range.
                  </AppText>
                ) : (
                  (bundle?.daily_aggregates ?? []).map(row => (
                    <View key={row.metric_date} style={styles.barRow}>
                      <AppText variant="micro" color="secondary" style={{ width: 78 }}>
                        {row.metric_date}
                      </AppText>
                      <View
                        style={[styles.barTrack, { backgroundColor: theme.colors.borderSubtle }]}
                      >
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${Math.max(4, Math.round((row.total_checks / maxCheckCount) * 100))}%`,
                              backgroundColor:
                                (row.uptime_pct ?? 0) >= 95
                                  ? theme.colors.status.success.solid
                                  : theme.colors.accent
                            }
                          ]}
                        />
                      </View>
                      <AppText
                        variant="micro"
                        weight="700"
                        style={{ width: 46, textAlign: 'right' }}
                      >
                        {row.uptime_pct != null ? `${Math.round(row.uptime_pct)}%` : '—'}
                      </AppText>
                    </View>
                  ))
                )}
              </Card>
            </View>
          ) : null}

          {tab === 'reports' ? (
            <View style={styles.stack}>
              <Card style={styles.itemCard}>
                <AppText variant="subheading" weight="800">
                  Diagnostic Report Export
                </AppText>
                <AppText variant="caption" color="secondary">
                  Generates a sanitized summary (no passwords, tokens, phones, emails, or GPS) ready
                  to paste into Antigravity.
                </AppText>
                <Button
                  label="Copy Diagnostic Report"
                  variant="primary"
                  icon="share-outline"
                  onPress={() => void handleShareDiagnosticReport()}
                />
              </Card>
              <Card style={styles.itemCard}>
                <AppText variant="subheading" weight="800">
                  Estimated Monthly Usage
                </AppText>
                <AppText variant="caption" color="secondary">
                  Database Storage: {ESTIMATED_MONTHLY_USAGE.dbStorageMb}
                </AppText>
                <AppText variant="caption" color="secondary">
                  Edge Function Calls: {ESTIMATED_MONTHLY_USAGE.edgeInvocations}
                </AppText>
                <AppText variant="caption" color="secondary">
                  Bandwidth: {ESTIMATED_MONTHLY_USAGE.bandwidthMb}
                </AppText>
              </Card>
            </View>
          ) : null}

          {tab === 'settings' ? (
            <View style={styles.stack}>
              <Card
                style={[
                  styles.heroCard,
                  {
                    backgroundColor: draft.monitoring_enabled
                      ? theme.colors.ink
                      : theme.colors.surface,
                    borderColor: draft.monitoring_enabled
                      ? theme.colors.accent
                      : theme.colors.border
                  }
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <AppText
                      variant="subheading"
                      weight="800"
                      style={{
                        color: draft.monitoring_enabled
                          ? theme.colors.background
                          : theme.colors.text
                      }}
                    >
                      Enable System Monitoring
                    </AppText>
                    <AppText
                      variant="caption"
                      style={{
                        color: draft.monitoring_enabled
                          ? theme.colors.accent
                          : theme.colors.textSecondary
                      }}
                    >
                      Master switch for scheduled checks &amp; optional telemetry
                    </AppText>
                  </View>
                  <Switch
                    value={draft.monitoring_enabled}
                    disabled={!bundle?.can_configure}
                    onValueChange={v => setDraft({ ...draft, monitoring_enabled: v })}
                    trackColor={{
                      false: theme.colors.borderStrong,
                      true: theme.colors.status.success.solid
                    }}
                    thumbColor={theme.colors.surface}
                  />
                </View>
              </Card>

              <Card style={styles.itemCard}>
                <AppText variant="subheading" weight="800">
                  Smart Maintenance Mode
                </AppText>
                {(bundle?.maintenance ?? []).map(m => (
                  <View key={m.module_key} style={styles.rowBetween}>
                    <View style={styles.flex}>
                      <AppText variant="body" weight="700">
                        {m.display_name}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        {m.affected_apps.join(', ')}
                      </AppText>
                    </View>
                    <Switch
                      value={m.is_enabled}
                      disabled={!bundle?.can_manage_maintenance}
                      onValueChange={v => handleToggleMaintenance(m, v)}
                      trackColor={{
                        false: theme.colors.borderStrong,
                        true: theme.colors.status.info.solid
                      }}
                      thumbColor={theme.colors.surface}
                    />
                  </View>
                ))}
              </Card>

              <Card style={styles.itemCard}>
                <AppText variant="subheading" weight="800">
                  Check Interval (minutes)
                </AppText>
                <FilterChips
                  scrollable
                  options={INTERVAL_OPTIONS.map(m => ({ key: String(m), label: `${m}m` }))}
                  value={String(draft.check_interval_minutes)}
                  onChange={v =>
                    setDraft({
                      ...draft,
                      check_interval_minutes: Number(
                        v
                      ) as SystemHealthSettings['check_interval_minutes']
                    })
                  }
                />
              </Card>

              <Card style={[styles.itemCard, !draft.monitoring_enabled && { opacity: 0.6 }]}>
                <AppText variant="subheading" weight="800">
                  Individual Controls
                </AppText>
                {SETTING_SWITCHES.map(sw => (
                  <View key={sw.key} style={styles.rowBetween}>
                    <AppText variant="caption" weight="600" style={styles.flex}>
                      {sw.label}
                    </AppText>
                    <Switch
                      value={Boolean(draft[sw.key])}
                      disabled={!bundle?.can_configure || !draft.monitoring_enabled}
                      onValueChange={v =>
                        setDraft({ ...draft, [sw.key]: v } as SystemHealthSettings)
                      }
                      trackColor={{
                        false: theme.colors.borderStrong,
                        true: theme.colors.status.success.solid
                      }}
                      thumbColor={theme.colors.surface}
                    />
                  </View>
                ))}
              </Card>

              {bundle?.can_configure ? (
                <Card style={styles.itemCard}>
                  <TextInput
                    value={changeReason}
                    onChangeText={setChangeReason}
                    placeholder="Reason for change (optional)"
                    placeholderTextColor={theme.colors.textMuted}
                    style={[
                      styles.input,
                      { borderColor: theme.colors.border, color: theme.colors.text }
                    ]}
                  />
                  <View style={styles.btnWrap}>
                    <Button
                      label="Save Settings"
                      variant="primary"
                      loading={savingSettings}
                      onPress={() => void handleSaveSettings()}
                    />
                    <Button
                      label="Reset to Defaults"
                      variant="outline"
                      onPress={handleResetDefaults}
                    />
                    <Button
                      label="Run Test Check"
                      variant="outline"
                      loading={runningCheck}
                      onPress={() => void handleRunFullCheck()}
                    />
                  </View>
                </Card>
              ) : null}

              <Card style={styles.itemCard}>
                <AppText variant="caption" weight="800" color="secondary">
                  CHANGE HISTORY ({bundle?.audit_logs.length ?? 0})
                </AppText>
                {(bundle?.audit_logs ?? []).map(a => (
                  <View key={a.id} style={styles.rowBetween}>
                    <View style={styles.flex}>
                      <AppText variant="micro" weight="700">
                        {a.action} · {a.setting_name || 'system'}
                      </AppText>
                      <AppText variant="micro" color="muted">
                        {a.admin_name} · {a.previous_value ?? '—'} → {a.new_value ?? '—'}
                      </AppText>
                    </View>
                    <Ionicons name="time-outline" size={14} color={theme.colors.textMuted} />
                  </View>
                ))}
              </Card>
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
  heroCard: { gap: 10, padding: 16, borderWidth: 1.5 },
  unreachableCard: { gap: 8, padding: 12, borderWidth: 1, marginBottom: 10 },
  itemCard: { gap: 8, padding: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowBetween: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  btnWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  expandBox: { gap: 6, marginTop: 6, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14
  },
  flex: { flex: 1, minWidth: 0 }
});
