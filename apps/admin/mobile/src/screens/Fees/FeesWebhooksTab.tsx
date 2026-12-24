import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getSupabaseClient,
  hasAdminPermission,
  isStaging,
  type Language,
  TEST_PAYMENT_BANNER,
  WEBHOOK_INFRA_ESTIMATES
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  FilterChips,
  LoadingState,
  StatusPill,
  showConfirmDialog,
  trimlyAlert,
  useTheme
} from '@quickcut/ui';

type WebhookSubTab = 'overview' | 'history' | 'failed' | 'reconciliation' | 'settings';
type HistoryDaysKey = '1' | '7' | '30' | '90';

interface RpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

interface WebhookSettingsRow {
  online_payments_enabled: boolean;
  wallet_recharge_enabled: boolean;
  convenience_fee_payments_enabled: boolean;
  auto_reconciliation_enabled: boolean;
  auto_retry_enabled: boolean;
  payment_notifications_enabled: boolean;
  admin_failure_alerts_enabled: boolean;
  maintenance_mode: boolean;
  max_retry_attempts: number;
  retention_days: number;
  updated_at?: string;
}

interface WebhookOverviewData {
  health_status: 'GREEN' | 'YELLOW' | 'RED' | 'GREY';
  period_days: number;
  total_events: number;
  processed_events: number;
  failed_events: number;
  duplicate_events: number;
  pending_events: number;
  reconciliation_required_events: number;
  unresolved_reconciliation_count: number;
  open_disputes: number;
  avg_processing_ms: number;
  success_rate_percent: number | null;
  last_received_at: string | null;
  last_processed_at: string | null;
  oldest_pending_at: string | null;
  last_reconciliation_at: string | null;
  settings: WebhookSettingsRow | null;
}

interface WebhookEventRow {
  event_id: string;
  source: 'checkout' | 'wallet_topup';
  event_type: string;
  payment_id: string | null;
  razorpay_order_id: string | null;
  amount_paise: number | null;
  currency: string | null;
  environment: string;
  processing_status: string;
  retry_count: number;
  next_retry_at: string | null;
  processing_duration_ms: number | null;
  error_message: string | null;
  received_at: string;
  processed_at: string | null;
}

interface ReconciliationResult {
  run_id: string;
  status: string;
  discrepancy_count: number;
  discrepancies: Array<{ type: string; count: number; severity: string }>;
}

const SETTING_CONTROLS: ReadonlyArray<{
  key: keyof Pick<
    WebhookSettingsRow,
    | 'online_payments_enabled'
    | 'wallet_recharge_enabled'
    | 'convenience_fee_payments_enabled'
    | 'auto_reconciliation_enabled'
    | 'auto_retry_enabled'
    | 'payment_notifications_enabled'
    | 'admin_failure_alerts_enabled'
    | 'maintenance_mode'
  >;
  label: string;
  description: string;
  sensitive?: boolean;
}> = [
  {
    key: 'online_payments_enabled',
    label: 'Online Payments',
    description: 'Allow new Razorpay checkout links. Incoming webhooks are always accepted.'
  },
  {
    key: 'wallet_recharge_enabled',
    label: 'Wallet Recharge',
    description: 'Allow new customer wallet top-ups. Existing confirmations & refunds never pause.'
  },
  {
    key: 'convenience_fee_payments_enabled',
    label: 'Convenience Fee Payments',
    description: 'Collect dynamic platform convenience fees online when enabled in fee settings.'
  },
  {
    key: 'auto_reconciliation_enabled',
    label: 'Automatic Reconciliation',
    description: 'Run discrepancy checks during scheduled jobs.'
  },
  {
    key: 'auto_retry_enabled',
    label: 'Automatic Retry Backoff',
    description:
      'Schedule exponential retry timestamps [1, 5, 15, 30, 60 min] for transient failures.'
  },
  {
    key: 'payment_notifications_enabled',
    label: 'Customer Payment Notifications',
    description: 'Send wallet/payment confirmation alerts when transactions are captured.'
  },
  {
    key: 'admin_failure_alerts_enabled',
    label: 'Admin Failure Alerts',
    description: 'Log critical audit alerts when retries are exhausted.'
  },
  {
    key: 'maintenance_mode',
    label: 'Payment Maintenance Mode',
    description: 'Pause new customer payments during incident windows without dropping webhooks.',
    sensitive: true
  }
];

function healthTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'GREEN') return 'success';
  if (status === 'YELLOW') return 'warning';
  if (status === 'RED') return 'danger';
  return 'neutral';
}

function healthLabel(status: string): string {
  if (status === 'GREEN') return 'Healthy';
  if (status === 'YELLOW') return 'Delayed';
  if (status === 'RED') return 'Action Required';
  return 'No Traffic';
}

function eventStatusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'processed') return 'success';
  if (status === 'failed' || status === 'reconciliation_required') return 'danger';
  if (status === 'retry_pending' || status === 'processing' || status === 'received')
    return 'warning';
  if (status === 'duplicate') return 'info';
  return 'neutral';
}

function formatTs(ts: string | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN');
}

export function FeesWebhooksTab({
  lang,
  adminScope
}: {
  lang: Language;
  adminScope?: string | null;
}) {
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(3);
  const theme = useTheme();
  const canView = hasAdminPermission(adminScope, 'webhooks.view');
  const canRetry = hasAdminPermission(adminScope, 'webhooks.retry');
  const canReconcile = hasAdminPermission(adminScope, 'webhooks.reconcile');
  const canConfigure = hasAdminPermission(adminScope, 'webhooks.configure');

  const [subTab, setSubTab] = useState<WebhookSubTab>('overview');
  const [daysKey, setDaysKey] = useState<HistoryDaysKey>('30');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<WebhookOverviewData | null>(null);
  const [events, setEvents] = useState<WebhookEventRow[]>([]);
  const [failedEvents, setFailedEvents] = useState<WebhookEventRow[]>([]);
  const [reconResult, setReconResult] = useState<ReconciliationResult | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [changeReason, setChangeReason] = useState('');
  const [minRechargeInr, setMinRechargeInr] = useState('50');
  const [maxRechargeInr, setMaxRechargeInr] = useState('5000');
  const [gatewayHealth, setGatewayHealth] = useState<{
    checkoutOk: boolean;
    checkoutApiReady: boolean;
    checkoutWebhookReady: boolean;
    checkoutTestMode: boolean;
    walletOk: boolean;
    walletApiReady: boolean;
    walletWebhookReady: boolean;
  } | null>(null);
  const staging = isStaging();

  const rpc = useCallback(() => getSupabaseClient() as unknown as RpcClient, []);

  const loadOverview = useCallback(async () => {
    const handleSaveRechargeLimits = () => {
      if (!canConfigure) {
        trimlyAlert('Super Admin Required', 'Only Super Admin can change recharge limits.');
        return;
      }
      const minVal = Math.round(Number(minRechargeInr));
      const maxVal = Math.round(Number(maxRechargeInr));
      if (
        !Number.isFinite(minVal) ||
        minVal < 10 ||
        !Number.isFinite(maxVal) ||
        maxVal < minVal ||
        maxVal > 100000
      ) {
        trimlyAlert(
          'Invalid Limits',
          'Minimum must be >= ₹10 and Maximum must be between Minimum and ₹1,00,000.'
        );
        return;
      }
      showConfirmDialog({
        title: 'Update Wallet Recharge Limits?',
        message: `Set minimum recharge to ₹${minVal} and maximum to ₹${maxVal}?`,
        confirmLabel: 'Save Limits',
        cancelLabel: 'Cancel',
        onConfirm: async () => {
          setBusyAction('recharge_limits');
          try {
            const { error: err } = await rpc().rpc('admin_update_wallet_settings', {
              p_min_topup_paise: minVal * 100,
              p_max_topup_paise: maxVal * 100
            });
            if (err) throw new Error(err.message || 'Could not update recharge limits.');
            trimlyAlert('Saved', `Recharge limits updated: ₹${minVal} – ₹${maxVal}.`);
          } catch (e) {
            trimlyAlert('Update Failed', e instanceof Error ? e.message : 'Unable to save limits.');
          } finally {
            setBusyAction(null);
          }
        }
      });
    };

    if (!canView) {
      setLoading(false);
      return;
    }
    setError(null);
    const { data, error: err } = await rpc().rpc('get_admin_webhook_overview', {
      p_days: Number(daysKey)
    });
    if (err) {
      setError(err.message || 'Unable to load webhook overview.');
      return;
    }
    setOverview((data as WebhookOverviewData) ?? null);

    // Non-secret live Edge Function health probes (no keys ever returned)
    const sb = getSupabaseClient();
    const [coRes, wtRes] = await Promise.allSettled([
      sb.functions.invoke('checkout', { body: { action: 'health' } }),
      sb.functions.invoke('wallet-topup', { body: { action: 'health' } })
    ]);
    const coData =
      coRes.status === 'fulfilled' && !coRes.value.error && coRes.value.data
        ? (coRes.value.data as Record<string, unknown>)
        : null;
    const wtData =
      wtRes.status === 'fulfilled' && !wtRes.value.error && wtRes.value.data
        ? (wtRes.value.data as Record<string, unknown>)
        : null;
    setGatewayHealth({
      checkoutOk: Boolean(coData?.ok),
      checkoutApiReady: Boolean(coData?.razorpay_configured),
      checkoutWebhookReady: Boolean(coData?.webhook_secret_configured),
      checkoutTestMode: Boolean(coData?.test_mode_keys),
      walletOk: Boolean(wtData?.ok),
      walletApiReady: Boolean(wtData?.razorpay_configured),
      walletWebhookReady: Boolean(wtData?.webhook_secret_configured)
    });

    // Load current admin wallet recharge bounds
    void sb
      .from('wallet_settings' as never)
      .select('min_topup_paise, max_topup_paise')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data: ws }) => {
        const rec = ws as { min_topup_paise?: number; max_topup_paise?: number } | null;
        if (rec?.min_topup_paise) setMinRechargeInr(String(Math.round(rec.min_topup_paise / 100)));
        if (rec?.max_topup_paise) setMaxRechargeInr(String(Math.round(rec.max_topup_paise / 100)));
      });
  }, [canView, daysKey, rpc]);

  const loadEvents = useCallback(async () => {
    if (!canView) return;
    const [allRes, failRes] = await Promise.all([
      rpc().rpc('list_admin_webhook_events', {
        p_status: 'all',
        p_search: search.trim() || null,
        p_days: Number(daysKey),
        p_limit: 50
      }),
      rpc().rpc('list_admin_webhook_events', {
        p_status: 'failed',
        p_search: null,
        p_days: 90,
        p_limit: 50
      })
    ]);
    if (!allRes.error) {
      setEvents(Array.isArray(allRes.data) ? (allRes.data as WebhookEventRow[]) : []);
    }
    if (!failRes.error) {
      setFailedEvents(Array.isArray(failRes.data) ? (failRes.data as WebhookEventRow[]) : []);
    }
  }, [canView, daysKey, rpc, search]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadOverview(), loadEvents()]);
    } finally {
      setLoading(false);
    }
  }, [loadEvents, loadOverview]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRetry = async (ev: WebhookEventRow) => {
    if (!canRetry) {
      trimlyAlert('Permission Required', 'Only Finance or Super Admin can retry failed webhooks.');
      return;
    }
    showConfirmDialog({
      title: 'Retry Webhook Event?',
      message: `Re-queue ${ev.event_type} (${ev.event_id}) for safe idempotent processing?`,
      confirmLabel: 'Queue Retry',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setBusyAction(ev.event_id);
        try {
          const { error: err } = await rpc().rpc('admin_request_webhook_retry', {
            p_source: ev.source,
            p_event_id: ev.event_id
          });
          if (err) throw new Error(err.message || 'Retry request failed.');
          trimlyAlert('Retry Queued', 'Event marked retry_pending and recorded in audit logs.');
          await loadAll();
        } catch (e) {
          trimlyAlert('Retry Failed', e instanceof Error ? e.message : 'Unable to queue retry.');
        } finally {
          setBusyAction(null);
        }
      }
    });
  };

  const handleRunReconciliation = async () => {
    if (!canReconcile) {
      trimlyAlert('Permission Required', 'Only Finance or Super Admin can run reconciliation.');
      return;
    }
    setBusyAction('reconcile');
    try {
      const { data, error: err } = await rpc().rpc('run_payment_reconciliation_audit', {
        p_trigger: 'manual'
      });
      if (err) throw new Error(err.message || 'Reconciliation failed.');
      setReconResult(data as ReconciliationResult);
      await loadOverview();
    } catch (e) {
      trimlyAlert('Reconciliation Failed', e instanceof Error ? e.message : 'Unexpected error.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleSetting = async (
    key: keyof WebhookSettingsRow,
    nextVal: boolean,
    label: string
  ) => {
    if (!canConfigure) {
      trimlyAlert('Super Admin Required', 'Only Super Admin can change webhook controls.');
      return;
    }
    const reason = changeReason.trim() || `Admin toggled ${label} ${nextVal ? 'ON' : 'OFF'}`;
    showConfirmDialog({
      title: `${nextVal ? 'Enable' : 'Disable'} ${label}?`,
      message: `This updates live payment configuration immediately and writes an audit entry.\nReason: ${reason}`,
      confirmLabel: nextVal ? 'Enable' : 'Disable',
      cancelLabel: 'Cancel',
      destructive: key === 'maintenance_mode' && nextVal,
      onConfirm: async () => {
        setBusyAction(String(key));
        try {
          const { error: err } = await rpc().rpc('admin_update_webhook_settings', {
            p_patch: { [key]: nextVal },
            p_reason: reason
          });
          if (err) throw new Error(err.message || 'Could not update setting.');
          setChangeReason('');
          await loadOverview();
        } catch (e) {
          trimlyAlert(
            'Update Failed',
            e instanceof Error ? e.message : 'Could not update setting.'
          );
        } finally {
          setBusyAction(null);
        }
      }
    });
  };

  const handleSaveRechargeLimits = () => {
    if (!canConfigure) {
      trimlyAlert('Super Admin Required', 'Only Super Admin can change recharge limits.');
      return;
    }
    const minVal = Math.round(Number(minRechargeInr));
    const maxVal = Math.round(Number(maxRechargeInr));
    if (
      !Number.isFinite(minVal) ||
      minVal < 10 ||
      !Number.isFinite(maxVal) ||
      maxVal < minVal ||
      maxVal > 100000
    ) {
      trimlyAlert(
        'Invalid Limits',
        'Minimum must be >= ₹10 and Maximum must be between Minimum and ₹1,00,000.'
      );
      return;
    }
    showConfirmDialog({
      title: 'Update Wallet Recharge Limits?',
      message: `Set minimum recharge to ₹${minVal} and maximum to ₹${maxVal}?`,
      confirmLabel: 'Save Limits',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        setBusyAction('recharge_limits');
        try {
          const { error: err } = await rpc().rpc('admin_update_wallet_settings', {
            p_min_topup_paise: minVal * 100,
            p_max_topup_paise: maxVal * 100
          });
          if (err) throw new Error(err.message || 'Could not update recharge limits.');
          trimlyAlert('Saved', `Recharge limits updated: ₹${minVal} – ₹${maxVal}.`);
        } catch (e) {
          trimlyAlert('Update Failed', e instanceof Error ? e.message : 'Unable to save limits.');
        } finally {
          setBusyAction(null);
        }
      }
    });
  };

  if (!canView) {
    return (
      <EmptyState
        icon="shield-outline"
        title="Webhook Access Restricted"
        subtitle="Your administrator role does not include webhooks.view permission."
      />
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.subTabRow}
      >
        {(
          [
            { key: 'overview', label: lang === 'ta' ? 'மேலோட்டம்' : 'Overview' },
            { key: 'history', label: lang === 'ta' ? 'வரலாறு' : 'Event History' },
            {
              key: 'failed',
              label: `${lang === 'ta' ? 'தோல்வி' : 'Failed'} (${overview?.failed_events ?? 0})`
            },
            { key: 'reconciliation', label: lang === 'ta' ? 'ஒத்திசைவு' : 'Reconciliation' },
            { key: 'settings', label: lang === 'ta' ? 'அமைப்புகள்' : 'Settings' }
          ] as Array<{ key: WebhookSubTab; label: string }>
        ).map(item => {
          const active = subTab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setSubTab(item.key)}
              style={[
                styles.subTabChip,
                {
                  backgroundColor: active ? theme.colors.ink : theme.colors.surface,
                  borderColor: active ? theme.colors.ink : theme.colors.border
                }
              ]}
            >
              <AppText
                variant="caption"
                weight="700"
                style={{ color: active ? '#FFFDF8' : theme.colors.text }}
              >
                {item.label}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>

      <FilterChips
        options={[
          { key: '1', label: 'Today' },
          { key: '7', label: '7 Days' },
          { key: '30', label: '30 Days' },
          { key: '90', label: '90 Days' }
        ]}
        value={daysKey}
        onChange={k => setDaysKey(k as HistoryDaysKey)}
      />

      {loading && !overview ? <LoadingState message="Loading webhook metrics..." /> : null}
      {error ? (
        <Card style={styles.card}>
          <AppText variant="body" style={{ color: theme.colors.status.danger.text }}>
            {error}
          </AppText>
          <Button
            label="Retry"
            size="sm"
            variant="outline"
            onPress={() => void loadAll()}
            style={styles.mt8}
          />
        </Card>
      ) : null}

      {subTab === 'overview' && overview ? (
        <View style={styles.stack}>
          {staging ? (
            <Card style={[styles.card, { backgroundColor: '#DBEAFE', borderColor: '#93C5FD' }]}>
              <View style={styles.rowBetween}>
                <AppText variant="caption" weight="800" style={{ color: '#1D4ED8', flex: 1 }}>
                  {TEST_PAYMENT_BANNER}
                </AppText>
                <StatusPill label="BETA · TEST" tone="info" />
              </View>
            </Card>
          ) : null}

          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <View>
                <AppText variant="caption" color="secondary">
                  Razorpay Connection &amp; Webhook Health
                </AppText>
                <AppText variant="title" weight="800">
                  {healthLabel(overview.health_status)}
                </AppText>
              </View>
              <StatusPill
                label={overview.health_status}
                tone={healthTone(overview.health_status)}
              />
            </View>
            {gatewayHealth ? (
              <View style={{ marginTop: 8, gap: 2 }}>
                <AppText variant="micro" color="secondary">
                  Mode:{' '}
                  {gatewayHealth.checkoutTestMode
                    ? 'TEST MODE (rzp_test_*)'
                    : gatewayHealth.checkoutApiReady
                      ? 'CONFIGURED'
                      : 'NOT CONFIGURED'}
                </AppText>
                <AppText variant="micro" color="secondary">
                  Checkout Edge: {gatewayHealth.checkoutOk ? 'Online' : 'Offline'} · API:{' '}
                  {gatewayHealth.checkoutApiReady ? 'Ready' : 'Missing'} · Webhook Secret:{' '}
                  {gatewayHealth.checkoutWebhookReady ? 'Ready' : 'Missing'}
                </AppText>
                <AppText variant="micro" color="secondary">
                  Wallet Edge: {gatewayHealth.walletOk ? 'Online' : 'Offline'} · API:{' '}
                  {gatewayHealth.walletApiReady ? 'Ready' : 'Missing'} · Webhook Secret:{' '}
                  {gatewayHealth.walletWebhookReady ? 'Ready' : 'Missing'}
                </AppText>
              </View>
            ) : null}
            <AppText variant="micro" color="secondary" style={styles.mt8}>
              Quiet periods with zero events show No Traffic (GREY), never a fake outage.
            </AppText>
          </Card>

          <View style={styles.grid}>
            <Card style={[styles.kpiCard, tileSize]}>
              <AppText variant="micro" color="secondary">
                Total Events
              </AppText>
              <AppText variant="title" weight="800">
                {overview.total_events}
              </AppText>
            </Card>
            <Card style={[styles.kpiCard, tileSize]}>
              <AppText variant="micro" color="secondary">
                Processed
              </AppText>
              <AppText variant="title" weight="800" style={{ color: '#16A34A' }}>
                {overview.processed_events}
              </AppText>
            </Card>
            <Card style={[styles.kpiCard, tileSize]}>
              <AppText variant="micro" color="secondary">
                Failed
              </AppText>
              <AppText
                variant="title"
                weight="800"
                style={{ color: overview.failed_events > 0 ? '#DC2626' : theme.colors.text }}
              >
                {overview.failed_events}
              </AppText>
            </Card>
            <Card style={[styles.kpiCard, tileSize]}>
              <AppText variant="micro" color="secondary">
                Duplicates Blocked
              </AppText>
              <AppText variant="title" weight="800">
                {overview.duplicate_events}
              </AppText>
            </Card>
            <Card style={[styles.kpiCard, tileSize]}>
              <AppText variant="micro" color="secondary">
                Success Rate
              </AppText>
              <AppText variant="title" weight="800">
                {overview.success_rate_percent !== null ? `${overview.success_rate_percent}%` : '—'}
              </AppText>
            </Card>
            <Card style={[styles.kpiCard, tileSize]}>
              <AppText variant="micro" color="secondary">
                Open Disputes
              </AppText>
              <AppText variant="title" weight="800">
                {overview.open_disputes}
              </AppText>
            </Card>
          </View>

          <Card style={styles.card}>
            <AppText variant="caption" weight="700">
              Live Timestamps & Security
            </AppText>
            <AppText variant="micro" color="secondary" style={styles.mt4}>
              Last received: {formatTs(overview.last_received_at)}
            </AppText>
            <AppText variant="micro" color="secondary">
              Last processed: {formatTs(overview.last_processed_at)}
            </AppText>
            <AppText variant="micro" color="secondary">
              Avg duration: {overview.avg_processing_ms} ms
            </AppText>
            <AppText variant="micro" color="secondary">
              Last reconciliation: {formatTs(overview.last_reconciliation_at)}
            </AppText>
            <View style={styles.lockRow}>
              <Ionicons name="lock-closed" size={14} color="#16A34A" />
              <AppText variant="micro" weight="700" style={{ color: '#16A34A' }}>
                HMAC-SHA256 Signature Verification: ALWAYS ENFORCED
              </AppText>
            </View>
          </Card>

          <Card style={styles.card}>
            <AppText variant="caption" weight="700">
              Estimated Supabase Capacity
            </AppText>
            {WEBHOOK_INFRA_ESTIMATES.map(est => (
              <View key={est.dailyTransactions} style={styles.estimateRow}>
                <AppText variant="micro" weight="700">
                  {est.dailyTransactions.toLocaleString('en-IN')}/day
                </AppText>
                <AppText variant="micro" color="secondary">
                  {est.estWebhooksPerMonth.toLocaleString('en-IN')} events ·{' '}
                  {est.estStorageMbPerMonth} MB/mo ·{' '}
                  {est.fitsSupabaseFreeTier ? 'Free OK' : 'Pro Recommended'}
                </AppText>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {subTab === 'history' ? (
        <View style={styles.stack}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search event ID, payment ID, or order ID..."
            placeholderTextColor={theme.colors.textMuted}
            style={[
              styles.input,
              {
                color: theme.colors.text,
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border
              }
            ]}
          />
          {events.length === 0 ? (
            <EmptyState
              icon="pulse-outline"
              title="No Webhook Events"
              subtitle="No checkout or wallet webhook events matched this filter window."
            />
          ) : (
            events.map(ev => (
              <Card key={`${ev.source}:${ev.event_id}`} style={styles.card}>
                <View style={styles.rowBetween}>
                  <AppText variant="caption" weight="700">
                    {ev.event_type}
                  </AppText>
                  <StatusPill
                    label={ev.processing_status}
                    tone={eventStatusTone(ev.processing_status)}
                  />
                </View>
                <AppText variant="micro" color="secondary" selectable>
                  {ev.source} · {ev.event_id}
                </AppText>
                <AppText variant="micro" color="secondary">
                  Payment: {ev.payment_id || '—'} · Order: {ev.razorpay_order_id || '—'}
                </AppText>
                <AppText variant="micro" color="secondary">
                  Amount:{' '}
                  {ev.amount_paise !== null ? `₹${(ev.amount_paise / 100).toFixed(2)}` : '—'} ·
                  Retries: {ev.retry_count} · {formatTs(ev.received_at)}
                </AppText>
                {ev.error_message ? (
                  <AppText variant="micro" style={{ color: '#DC2626', marginTop: 4 }}>
                    {ev.error_message}
                  </AppText>
                ) : null}
              </Card>
            ))
          )}
        </View>
      ) : null}

      {subTab === 'failed' ? (
        <View style={styles.stack}>
          {failedEvents.length === 0 ? (
            <EmptyState
              icon="checkmark-circle-outline"
              title="No Failed Webhooks"
              subtitle="All recent events processed without persistent failures."
            />
          ) : (
            failedEvents.map(ev => (
              <Card key={`fail:${ev.source}:${ev.event_id}`} style={styles.card}>
                <View style={styles.rowBetween}>
                  <AppText variant="caption" weight="700">
                    {ev.event_type}
                  </AppText>
                  <StatusPill label={`Retry #${ev.retry_count}`} tone="danger" />
                </View>
                <AppText variant="micro" color="secondary" selectable>
                  {ev.source} · {ev.event_id}
                </AppText>
                <AppText variant="micro" style={{ color: '#DC2626', marginTop: 4 }}>
                  {ev.error_message || 'Processing failed'}
                </AppText>
                <AppText variant="micro" color="secondary">
                  Next retry: {formatTs(ev.next_retry_at)}
                </AppText>
                {canRetry ? (
                  <Button
                    label="Queue Safe Retry"
                    size="sm"
                    variant="outline"
                    loading={busyAction === ev.event_id}
                    onPress={() => void handleRetry(ev)}
                    style={styles.mt8}
                  />
                ) : null}
              </Card>
            ))
          )}
        </View>
      ) : null}

      {subTab === 'reconciliation' ? (
        <View style={styles.stack}>
          <Card style={styles.card}>
            <AppText variant="caption" weight="700">
              Payment & Ledger Reconciliation Audit
            </AppText>
            <AppText variant="micro" color="secondary" style={styles.mt4}>
              Checks captured top-ups missing ledger entries, stale pending orders (&gt;15 min),
              failed/exhausted webhooks, duplicate credits, and open disputes.
            </AppText>
            <Button
              label="Run Reconciliation Audit"
              icon="refresh-outline"
              size="sm"
              loading={busyAction === 'reconcile'}
              disabled={!canReconcile}
              onPress={() => void handleRunReconciliation()}
              style={styles.mt8}
            />
            {!canReconcile ? (
              <AppText variant="micro" color="secondary" style={styles.mt4}>
                Finance Admin or Super Admin required to trigger audits.
              </AppText>
            ) : null}
          </Card>

          {reconResult ? (
            <Card style={styles.card}>
              <View style={styles.rowBetween}>
                <AppText variant="caption" weight="700">
                  Latest Audit Result
                </AppText>
                <StatusPill
                  label={
                    reconResult.status === 'healthy'
                      ? 'Healthy'
                      : `${reconResult.discrepancy_count} Issue(s)`
                  }
                  tone={reconResult.status === 'healthy' ? 'success' : 'danger'}
                />
              </View>
              {reconResult.discrepancies.length === 0 ? (
                <AppText variant="micro" style={{ color: '#16A34A', marginTop: 6 }}>
                  Zero discrepancies found across orders, wallet ledger, webhooks, and disputes.
                </AppText>
              ) : (
                reconResult.discrepancies.map((d, idx) => (
                  <AppText
                    key={`${d.type}-${idx}`}
                    variant="micro"
                    style={{ color: '#DC2626', marginTop: 4 }}
                  >
                    • {d.type.replaceAll('_', ' ')}: {d.count} ({d.severity})
                  </AppText>
                ))
              )}
            </Card>
          ) : null}
        </View>
      ) : null}

      {subTab === 'settings' && overview?.settings ? (
        <View style={styles.stack}>
          <Card style={styles.card}>
            <View style={styles.lockRow}>
              <Ionicons name="shield-checkmark" size={16} color="#16A34A" />
              <AppText variant="caption" weight="700" style={{ color: '#16A34A' }}>
                Signature Verification Cannot Be Disabled
              </AppText>
            </View>
            <AppText variant="micro" color="secondary" style={styles.mt4}>
              Raw-body HMAC-SHA256 verification and environment key isolation remain permanently
              enforced server-side.
            </AppText>
          </Card>

          {canConfigure ? (
            <TextInput
              value={changeReason}
              onChangeText={setChangeReason}
              placeholder="Optional audit reason for configuration changes..."
              placeholderTextColor={theme.colors.textMuted}
              style={[
                styles.input,
                {
                  color: theme.colors.text,
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border
                }
              ]}
            />
          ) : (
            <AppText variant="micro" color="secondary">
              Read-only view. Only Super Admin can modify webhook switches.
            </AppText>
          )}

          {SETTING_CONTROLS.map(ctrl => {
            const val = Boolean(overview.settings?.[ctrl.key]);
            return (
              <Card key={ctrl.key} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.ctrlCopy}>
                    <AppText variant="caption" weight="700">
                      {ctrl.label}
                    </AppText>
                    <AppText variant="micro" color="secondary">
                      {ctrl.description}
                    </AppText>
                  </View>
                  <Switch
                    value={val}
                    disabled={!canConfigure || busyAction === ctrl.key}
                    onValueChange={next => void handleToggleSetting(ctrl.key, next, ctrl.label)}
                  />
                </View>
              </Card>
            );
          })}

          <Card style={styles.card}>
            <AppText variant="caption" weight="700">
              Wallet Recharge Limits (INR)
            </AppText>
            <AppText variant="micro" color="secondary" style={styles.mt4}>
              Server-enforced minimum and maximum customer top-up amounts.
            </AppText>
            <View style={[styles.rowBetween, styles.mt8]}>
              <TextInput
                value={minRechargeInr}
                onChangeText={setMinRechargeInr}
                editable={canConfigure}
                keyboardType="number-pad"
                placeholder="Min ₹"
                placeholderTextColor={theme.colors.textMuted}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    color: theme.colors.text,
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border
                  }
                ]}
              />
              <TextInput
                value={maxRechargeInr}
                onChangeText={setMaxRechargeInr}
                editable={canConfigure}
                keyboardType="number-pad"
                placeholder="Max ₹"
                placeholderTextColor={theme.colors.textMuted}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    color: theme.colors.text,
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border
                  }
                ]}
              />
            </View>
            {canConfigure ? (
              <Button
                label="Save Recharge Limits"
                size="sm"
                variant="outline"
                loading={busyAction === 'recharge_limits'}
                onPress={handleSaveRechargeLimits}
                style={styles.mt8}
              />
            ) : null}
          </Card>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  subTabRow: { gap: 8, paddingVertical: 2 },
  subTabChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1
  },
  stack: { gap: 10 },
  card: { padding: 14, borderRadius: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiCard: { padding: 12, borderRadius: 14 },
  rowBetween: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8
  },
  ctrlCopy: { flex: 1, paddingRight: 10 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  estimateRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13
  },
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 }
});
