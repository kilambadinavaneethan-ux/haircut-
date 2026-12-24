import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminSubrole,
  assertTargetNotProduction,
  computeReleaseReadiness,
  DEFAULT_STAGING_SEED_TARGETS,
  getAppEnvironment,
  getTrimlyEnvValidation,
  isStaging,
  isTestingAllowed,
  KNOWN_PRODUCTION_PROJECT_REF,
  KNOWN_STAGING_PROJECT_REF,
  type PaymentSimulationScenario,
  STAGING_CITIES,
  STAGING_TEST_PERSONAS,
  STAGING_WEBHOOK_TEST_SCENARIOS,
  TEST_PAYMENT_BANNER
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  IconButton,
  Screen,
  showConfirmDialog,
  StatusPill,
  trimlyAlert,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';

export interface TestingCenterScreenProps {
  adminScope: AdminSubrole | null;
  bottomInset: number;
  onOpenSystemHealth?: () => void;
  onBack: () => void;
}

const DEFAULT_BATCH_ID = 'TRIMLY-STAGE-BATCH-001';

interface StagingSummaryCounts {
  total_testing_accounts: number;
  test_salons: number;
  customers: number;
  owners: number;
  staff: number;
  admins: number;
  services: number;
  appointments: number;
  queue_entries: number;
  total_bookings: number;
  reviews: number;
  wallet_credits: number;
  holidays: number;
  attendance_records: number;
  admin_role_permissions: number;
}

interface StagingBatchSummary {
  batch_id: string;
  exists?: boolean;
  batch_status: string;
  staging_project_ref: string | null;
  auth_cleanup_pending_count?: number;
  last_started_at: string | null;
  last_completed_at: string | null;
  last_verified_at: string | null;
  last_reset_at: string | null;
  last_error: string | null;
  last_verification: {
    ok?: boolean;
    checked_at?: string;
    failures?: string[];
  } | null;
  counts: StagingSummaryCounts;
  admin_role_breakdown: Record<string, number>;
  platform_totals?: {
    all_profiles?: number;
    all_shops?: number;
    all_appointments?: number;
    all_queue_entries?: number;
    all_wallet_credit_grants?: number;
  };
}

const SIM_SCENARIOS: readonly { key: PaymentSimulationScenario; label: string }[] = [
  { key: 'success', label: 'Successful Payment' },
  { key: 'failure', label: 'Failed Payment' },
  { key: 'cancelled', label: 'Cancelled Payment' },
  { key: 'pending', label: 'Pending Payment' },
  { key: 'refund', label: 'Refund Simulation' },
  { key: 'wallet_testing', label: 'Wallet Testing' },
  { key: 'convenience_fee', label: 'Convenience Fee Testing' },
  { key: 'duplicate_prevention', label: 'Duplicate Payment Prevention' }
];

function formatTimestamp(ts: string | null | undefined): string {
  if (!ts) return 'Never';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Invalid';
  return d.toLocaleString();
}

/**
 * STAGING-ONLY Testing Center & Release Readiness Dashboard.
 * Strictly gated by `isStaging() && isTestingAllowed() && adminScope === 'super_admin'`.
 * Backend RPCs also enforce active Super Admin + non-production checks.
 * Completely excluded from Development and Production builds.
 */
export function TestingCenterScreen({
  adminScope,
  bottomInset,
  onOpenSystemHealth,
  onBack
}: TestingCenterScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const env = getAppEnvironment();
  const validation = useMemo(() => getTrimlyEnvValidation(), []);
  const [lastSimResult, setLastSimResult] = useState<string | null>(null);
  const [tab, setTab] = useState<'status' | 'seed' | 'payments' | 'release'>('status');
  const [checkingLive, setCheckingLive] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [resettingBatch, setResettingBatch] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [batchSummary, setBatchSummary] = useState<StagingBatchSummary | null>(null);
  const [liveChecks, setLiveChecks] = useState<{
    database: string;
    auth: string;
    storage: string;
    edgeFunction: string;
    realtime: string;
    migrationReadiness: string;
    checkedAt: string;
  } | null>(null);

  const allowed =
    isStaging() &&
    isTestingAllowed() &&
    validation.config?.supabaseProjectRef !== KNOWN_PRODUCTION_PROJECT_REF &&
    adminScope === 'super_admin';

  const loadStagingSummary = useCallback(async () => {
    if (!allowed) return;
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      assertTargetNotProduction(
        env,
        validation.config?.supabaseProjectRef,
        'testing_center_summary'
      );
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getSupabaseClient } =
        require('@quickcut/shared') as typeof import('@quickcut/shared');
      const sb = getSupabaseClient();
      const rpc = sb.rpc.bind(sb) as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
      const { data, error } = await rpc('get_staging_testing_center_summary', {
        p_batch_id: DEFAULT_BATCH_ID
      });
      if (error) {
        setSummaryError(error.message || 'Unable to load staging summary.');
        return;
      }
      setBatchSummary(data as unknown as StagingBatchSummary);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Unable to load staging summary.');
    } finally {
      setLoadingSummary(false);
    }
  }, [allowed, env, validation.config?.supabaseProjectRef]);

  useEffect(() => {
    if (allowed) {
      void loadStagingSummary();
    }
  }, [allowed, loadStagingSummary]);

  // Hard staging-only gate — never renders in production or non-staging builds
  if (!isStaging() || !isTestingAllowed()) {
    return null;
  }

  if (validation.config?.supabaseProjectRef === KNOWN_PRODUCTION_PROJECT_REF) {
    return null;
  }

  if (adminScope !== 'super_admin') {
    return (
      <Screen scroll contentContainerStyle={{ paddingBottom: tabBarHeight + bottomInset + 24 }}>
        <View style={styles.headerRow}>
          <IconButton icon="arrow-back" accessibilityLabel="Back" onPress={onBack} />
          <AppText variant="title" weight="800">
            Testing Center
          </AppText>
        </View>
        <Card style={styles.card}>
          <AppText variant="body" color="secondary">
            Only authorized Super Admin accounts in Staging can access the Testing Center.
          </AppText>
        </Card>
      </Screen>
    );
  }

  const runLiveChecks = async () => {
    setCheckingLive(true);
    try {
      assertTargetNotProduction(
        env,
        validation.config?.supabaseProjectRef,
        'testing_center_probes'
      );
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getSupabaseClient } =
        require('@quickcut/shared') as typeof import('@quickcut/shared');
      const sb = getSupabaseClient();
      const [dbRes, authRes, storageRes, fnRes] = await Promise.allSettled([
        sb.from('platform_settings').select('id').eq('id', 1).maybeSingle(),
        sb.auth.getSession(),
        sb.storage.listBuckets(),
        sb.functions.invoke('system-health', { method: 'POST' })
      ]);

      const database = dbRes.status === 'fulfilled' && !dbRes.value.error ? 'REACHABLE' : 'ERROR';
      const auth =
        authRes.status === 'fulfilled' && !authRes.value.error && authRes.value.data.session
          ? 'AUTHENTICATED'
          : authRes.status === 'fulfilled'
            ? 'NO SESSION'
            : 'ERROR';
      const storage =
        storageRes.status === 'fulfilled' && !storageRes.value.error
          ? `REACHABLE (${storageRes.value.data?.length ?? 0} buckets)`
          : 'RESTRICTED / ERROR';
      const edgeFunction =
        fnRes.status === 'fulfilled' && !fnRes.value.error
          ? 'DEPLOYED & HEALTHY'
          : 'NOT DEPLOYED / ERROR';
      const realtime = typeof sb.channel === 'function' ? 'CLIENT READY' : 'UNAVAILABLE';
      const migrationReadiness =
        database === 'REACHABLE' ? 'CORE SCHEMA REACHABLE' : 'NOT VERIFIED';

      setLiveChecks({
        database,
        auth,
        storage,
        edgeFunction,
        realtime,
        migrationReadiness,
        checkedAt: new Date().toLocaleTimeString()
      });
      await loadStagingSummary();
    } catch {
      setLiveChecks({
        database: 'ERROR',
        auth: 'ERROR',
        storage: 'ERROR',
        edgeFunction: 'ERROR',
        realtime: 'ERROR',
        migrationReadiness: 'NOT VERIFIED',
        checkedAt: new Date().toLocaleTimeString()
      });
    } finally {
      setCheckingLive(false);
    }
  };

  const handleGenerateGuidance = () => {
    try {
      assertTargetNotProduction(
        env,
        validation.config?.supabaseProjectRef,
        'testing_center_generate'
      );
      trimlyAlert(
        'Generate Testing Data (Server-Side CLI)',
        `For security, service-role keys are never stored inside mobile apps.\n\nRun in PowerShell against ${KNOWN_STAGING_PROJECT_REF}:\n\n$env:STAGING_SERVICE_ROLE_KEY="<staging-key>"\n$env:ALLOW_STAGING_SEED="yes"\nnpm run seed:staging:apply\n\nThen tap "Refresh Live Counts" here.`
      );
    } catch (err) {
      trimlyAlert('Blocked', err instanceof Error ? err.message : 'Operation blocked.');
    }
  };

  const performResetBatch = async () => {
    setResettingBatch(true);
    try {
      assertTargetNotProduction(env, validation.config?.supabaseProjectRef, 'testing_center_reset');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getSupabaseClient } =
        require('@quickcut/shared') as typeof import('@quickcut/shared');
      const sb = getSupabaseClient();
      const rpc = sb.rpc.bind(sb) as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
      const { data, error } = await rpc('reset_staging_seed_batch', {
        p_batch_id: DEFAULT_BATCH_ID,
        p_confirm: `RESET ${DEFAULT_BATCH_ID}`
      });
      if (error) {
        trimlyAlert('Reset Failed', error.message || 'Unable to reset staging batch.');
        return;
      }
      const shopCount = (data as { shop_count_targeted?: number } | null)?.shop_count_targeted ?? 0;
      const userCount = (data as { user_count_targeted?: number } | null)?.user_count_targeted ?? 0;
      await loadStagingSummary();
      trimlyAlert(
        'Synthetic Data Reset',
        `Removed tagged data for ${shopCount} salon(s) in batch ${DEFAULT_BATCH_ID}.\n\nTo also delete the ${userCount} @staging.trimly.test auth login(s), run:\nnpm run seed:staging:reset`
      );
    } catch (err) {
      trimlyAlert('Reset Error', err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setResettingBatch(false);
    }
  };

  const confirmReset = async () => {
    try {
      assertTargetNotProduction(
        env,
        validation.config?.supabaseProjectRef,
        'testing_center_reset_preview'
      );
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getSupabaseClient } =
        require('@quickcut/shared') as typeof import('@quickcut/shared');
      const sb = getSupabaseClient();
      const rpc = sb.rpc.bind(sb) as unknown as (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
      const { data, error } = await rpc('preview_staging_seed_batch_reset', {
        p_batch_id: DEFAULT_BATCH_ID
      });
      if (error) {
        trimlyAlert('Reset Preview Failed', error.message || 'Unable to verify reset safety.');
        return;
      }
      const preview = data as {
        can_reset?: boolean;
        conflicts?: Array<{ table?: string; count?: number }>;
        would_remove_last_super_admin?: boolean;
        remaining_super_admins_after_reset?: number;
      } | null;

      if (preview?.would_remove_last_super_admin) {
        trimlyAlert(
          'Recovery Super Admin Protected',
          'Reset blocked: this batch contains the last active staging Super Admin. Create a separate recovery Super Admin account first before resetting.'
        );
        return;
      }
      if (!preview?.can_reset) {
        const list = (preview?.conflicts || [])
          .map(item => `${item.table}: ${item.count}`)
          .join(', ');
        trimlyAlert(
          'Reset Blocked by Conflicts',
          `Unrelated dependent records reference this batch (${list || 'unknown'}). Resolve conflicts before resetting.`
        );
        return;
      }

      showConfirmDialog({
        title: 'Reset Synthetic Batch Data?',
        message: `Manifest-only reset for batch ${DEFAULT_BATCH_ID} on staging (${KNOWN_STAGING_PROJECT_REF}). ${preview?.remaining_super_admins_after_reset ?? 1} active recovery Super Admin(s) will remain.`,
        confirmLabel: 'Reset Batch',
        cancelLabel: 'Cancel',
        destructive: true,
        onConfirm: () => {
          void performResetBatch();
        }
      });
    } catch (err) {
      trimlyAlert('Reset Blocked', err instanceof Error ? err.message : 'Unable to preview reset.');
    }
  };

  const verificationOk = batchSummary?.last_verification?.ok === true;
  const verificationFailures = batchSummary?.last_verification?.failures?.length ?? 0;
  const hasVerification = Boolean(batchSummary?.last_verified_at);

  const readiness = computeReleaseReadiness({
    totalTests: hasVerification ? 19 : 0,
    passedTests: hasVerification ? Math.max(0, 19 - verificationFailures) : 0,
    failedTests: verificationFailures,
    criticalIssues: 0,
    highPriorityIssues: 0,
    envValid: validation.valid,
    migrationsVerified: Boolean(batchSummary),
    paymentConfigVerified: validation.config?.paymentMode !== 'live',
    untestedFeatures: verificationOk ? 0 : 1
  });

  const readinessTone =
    readiness.status === 'GREEN'
      ? 'success'
      : readiness.status === 'YELLOW'
        ? 'warning'
        : readiness.status === 'RED'
          ? 'danger'
          : 'neutral';

  const batchStatusTone =
    batchSummary?.batch_status === 'verified'
      ? 'success'
      : batchSummary?.batch_status === 'completed'
        ? 'accent'
        : batchSummary?.batch_status === 'interrupted'
          ? 'danger'
          : batchSummary?.batch_status === 'running'
            ? 'warning'
            : 'neutral';

  const triggerSimulation = (scenario: PaymentSimulationScenario, label: string) => {
    try {
      assertTargetNotProduction(env, validation.config?.supabaseProjectRef, 'payment_simulation');
      setLastSimResult(`Simulated "${label}" (${scenario}) locally — no real money charged.`);
      trimlyAlert(
        'Payment Simulation',
        `${TEST_PAYMENT_BANNER}\n\nScenario: ${label}\nEnvironment: STAGING`
      );
    } catch (err) {
      trimlyAlert('Blocked', err instanceof Error ? err.message : 'Operation blocked.');
    }
  };

  const c = batchSummary?.counts;

  return (
    <Screen
      scroll
      contentContainerStyle={{
        paddingBottom: tabBarHeight + Math.max(bottomInset, 8) + 28
      }}
    >
      <View style={styles.headerRow}>
        <IconButton icon="arrow-back" accessibilityLabel="Back" onPress={onBack} />
        <View style={{ flex: 1 }}>
          <AppText variant="title" weight="800" numberOfLines={1}>
            Testing Center
          </AppText>
          <AppText variant="caption" color="secondary">
            STAGING ONLY • Excluded from Production
          </AppText>
        </View>
        <StatusPill label="BETA" tone="accent" />
      </View>

      <View style={styles.tabRow}>
        {[
          { key: 'status', label: 'Status' },
          { key: 'seed', label: 'Test Data' },
          { key: 'payments', label: 'Payments' },
          { key: 'release', label: 'Readiness' }
        ].map(t => (
          <Button
            key={t.key}
            label={t.label}
            size="sm"
            variant={tab === t.key ? 'primary' : 'outline'}
            onPress={() => setTab(t.key as typeof tab)}
            style={styles.tabBtn}
          />
        ))}
      </View>

      {tab === 'status' ? (
        <View style={styles.stack}>
          <Card style={styles.card}>
            <AppText variant="subheading" weight="800">
              Environment Status
            </AppText>
            <StatusRow label="Current Environment" value={env.toUpperCase()} />
            <StatusRow
              label="Connected Project Ref"
              value={validation.config?.supabaseProjectRef || 'unconfigured'}
            />
            <StatusRow
              label="Config Validation"
              value={validation.valid ? 'VALID' : `${validation.errors.length} ERROR(S)`}
            />
            <StatusRow
              label="Payment Mode"
              value={(validation.config?.paymentMode || 'disabled').toUpperCase()}
            />
            <StatusRow
              label="Health Check Interval"
              value={`${validation.config?.monitoringIntervalMinutes ?? 15} min`}
            />
            {validation.errors.map((err, i) => (
              <AppText key={`te-${i}`} variant="caption" color="danger">
                • {err}
              </AppText>
            ))}
          </Card>

          <Button
            label={checkingLive ? 'Checking Live Services...' : 'Run Live Connectivity Check'}
            icon="refresh-outline"
            variant="primary"
            loading={checkingLive}
            fullWidth
            onPress={() => void runLiveChecks()}
          />

          {liveChecks ? (
            <Card style={styles.card}>
              <AppText variant="subheading" weight="800">
                Live Probes ({liveChecks.checkedAt})
              </AppText>
              <StatusRow label="Database" value={liveChecks.database} />
              <StatusRow label="Authentication" value={liveChecks.auth} />
              <StatusRow label="Storage" value={liveChecks.storage} />
              <StatusRow label="Edge Function" value={liveChecks.edgeFunction} />
              <StatusRow label="Realtime" value={liveChecks.realtime} />
              <StatusRow label="Migration Readiness" value={liveChecks.migrationReadiness} />
            </Card>
          ) : null}

          {onOpenSystemHealth ? (
            <Button
              label="Open System Health & Diagnostics"
              icon="pulse-outline"
              variant="outline"
              fullWidth
              onPress={onOpenSystemHealth}
            />
          ) : null}
        </View>
      ) : null}

      {tab === 'seed' ? (
        <View style={styles.stack}>
          <Card style={styles.card}>
            <View style={styles.headerRow}>
              <AppText variant="subheading" weight="800" style={{ flex: 1 }}>
                Live Staging Batch
              </AppText>
              <StatusPill
                label={(batchSummary?.batch_status || 'unknown').toUpperCase()}
                tone={batchStatusTone}
              />
            </View>
            <StatusRow label="Batch ID" value={batchSummary?.batch_id || DEFAULT_BATCH_ID} />
            <StatusRow
              label="Last Successful Generation"
              value={formatTimestamp(batchSummary?.last_completed_at)}
            />
            <StatusRow
              label="Last Verification"
              value={
                batchSummary?.last_verified_at
                  ? `${verificationOk ? 'PASSED' : `FAILED (${verificationFailures})`} • ${formatTimestamp(batchSummary.last_verified_at)}`
                  : 'Not verified yet'
              }
            />
            {summaryError ? (
              <AppText variant="caption" color="danger">
                {summaryError}
              </AppText>
            ) : null}
            {batchSummary?.last_error ? (
              <AppText variant="caption" color="danger">
                Last error: {batchSummary.last_error}
              </AppText>
            ) : null}
          </Card>

          <Card style={styles.card}>
            <AppText variant="subheading" weight="800">
              Actual Staging Records
            </AppText>
            <AppText variant="caption" color="secondary">
              Authoritative counts for batch {batchSummary?.batch_id || DEFAULT_BATCH_ID} only
              {batchSummary?.auth_cleanup_pending_count
                ? ` • ${batchSummary.auth_cleanup_pending_count} auth login(s) awaiting cleanup`
                : ''}
            </AppText>
            <StatusRow
              label="Total Testing Accounts"
              value={`${c?.total_testing_accounts ?? 0} / 136`}
            />
            <StatusRow
              label="Total Test Salons"
              value={`${c?.test_salons ?? 0} / ${DEFAULT_STAGING_SEED_TARGETS.salons}`}
            />
            <StatusRow
              label="Total Customers"
              value={`${c?.customers ?? 0} / ${DEFAULT_STAGING_SEED_TARGETS.customers}`}
            />
            <StatusRow
              label="Total Owners / Staff"
              value={`${c?.owners ?? 0} / ${c?.staff ?? 0} (target ${DEFAULT_STAGING_SEED_TARGETS.owners} / ${DEFAULT_STAGING_SEED_TARGETS.staff})`}
            />
            <StatusRow
              label="Admin Accounts"
              value={`${c?.admins ?? 0} / ${DEFAULT_STAGING_SEED_TARGETS.admins}`}
            />
            <StatusRow
              label="Total Bookings (Appts + Queue)"
              value={`${c?.total_bookings ?? 0} (${c?.appointments ?? 0} + ${c?.queue_entries ?? 0})`}
            />
            <StatusRow
              label="Services / Reviews"
              value={`${c?.services ?? 0} / ${c?.reviews ?? 0}`}
            />
            <StatusRow
              label="Wallet Credits / Holidays / Attendance"
              value={`${c?.wallet_credits ?? 0} / ${c?.holidays ?? 0} / ${c?.attendance_records ?? 0}`}
            />
            <StatusRow label="Cities" value={STAGING_CITIES.map(city => city.name).join(', ')} />
            <StatusRow label="Personas Configured" value={String(STAGING_TEST_PERSONAS.length)} />
          </Card>

          {batchSummary?.platform_totals ? (
            <Card style={styles.card}>
              <AppText variant="subheading" weight="800">
                Platform-Wide Totals (All Records)
              </AppText>
              <StatusRow
                label="All Profiles / Shops"
                value={`${batchSummary.platform_totals.all_profiles ?? 0} / ${batchSummary.platform_totals.all_shops ?? 0}`}
              />
              <StatusRow
                label="All Appointments / Queue Entries"
                value={`${batchSummary.platform_totals.all_appointments ?? 0} / ${batchSummary.platform_totals.all_queue_entries ?? 0}`}
              />
              <StatusRow
                label="All Wallet Credit Grants"
                value={String(batchSummary.platform_totals.all_wallet_credit_grants ?? 0)}
              />
            </Card>
          ) : null}

          {batchSummary?.admin_role_breakdown &&
          Object.keys(batchSummary.admin_role_breakdown).length > 0 ? (
            <Card style={styles.card}>
              <AppText variant="subheading" weight="800">
                Admin Role Verification
              </AppText>
              {Object.entries(batchSummary.admin_role_breakdown).map(([role, count]) => (
                <StatusRow key={role} label={role} value={String(count)} />
              ))}
            </Card>
          ) : null}

          <Button
            label={loadingSummary ? 'Refreshing...' : 'Refresh Live Counts'}
            icon="refresh-outline"
            variant="outline"
            loading={loadingSummary}
            fullWidth
            onPress={() => void loadStagingSummary()}
          />

          <Button
            label="Generate Testing Data"
            icon="construct-outline"
            variant="primary"
            fullWidth
            onPress={handleGenerateGuidance}
          />

          <Button
            label={resettingBatch ? 'Resetting Batch...' : 'Reset Synthetic Data'}
            icon="trash-outline"
            variant="danger"
            loading={resettingBatch}
            fullWidth
            onPress={() => void confirmReset()}
          />
        </View>
      ) : null}

      {tab === 'payments' ? (
        <View style={styles.stack}>
          <Card style={[styles.card, { borderColor: theme.colors.status.warning.border }]}>
            <View style={styles.bannerRow}>
              <Ionicons name="flask-outline" size={18} color={theme.colors.status.warning.text} />
              <AppText
                variant="caption"
                weight="800"
                style={{ color: theme.colors.status.warning.text, flex: 1 }}
              >
                {TEST_PAYMENT_BANNER}
              </AppText>
            </View>
          </Card>

          <Card style={styles.card}>
            <AppText variant="subheading" weight="800">
              Payment Test Scenarios
            </AppText>
            {SIM_SCENARIOS.map(s => (
              <Button
                key={s.key}
                label={s.label}
                variant="outline"
                fullWidth
                onPress={() => triggerSimulation(s.key, s.label)}
              />
            ))}
            {lastSimResult ? (
              <AppText variant="caption" color="secondary">
                {lastSimResult}
              </AppText>
            ) : null}
          </Card>

          <Card style={styles.card}>
            <AppText variant="subheading" weight="800">
              Razorpay Webhook Scenarios ({STAGING_WEBHOOK_TEST_SCENARIOS.length})
            </AppText>
            <AppText variant="caption" color="secondary">
              Staging-only verification checklist for checkout &amp; wallet webhooks.
            </AppText>
            {STAGING_WEBHOOK_TEST_SCENARIOS.map((sc, idx) => (
              <View key={sc.id} style={styles.statusRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <AppText variant="caption" weight="700">
                    {idx + 1}. {sc.title}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    {sc.source} · {sc.eventType} — {sc.expectedOutcome}
                  </AppText>
                </View>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {tab === 'release' ? (
        <View style={styles.stack}>
          <Card style={styles.card}>
            <View style={styles.headerRow}>
              <AppText variant="subheading" weight="800" style={{ flex: 1 }}>
                Release Readiness
              </AppText>
              <StatusPill label={readiness.status} tone={readinessTone} />
            </View>
            <StatusRow
              label="Production Promotion"
              value={readiness.blockedForProduction ? 'BLOCKED' : 'READY FOR REVIEW'}
            />
            <StatusRow
              label="Recorded Test Pass Rate"
              value={
                readiness.passRatePercent === null ? 'Not tested' : `${readiness.passRatePercent}%`
              }
            />
            <StatusRow
              label="Environment Validation"
              value={validation.valid ? 'Passed' : 'Failed'}
            />
            <StatusRow
              label="Staging Seed Verification"
              value={verificationOk ? 'Verified' : hasVerification ? 'Failed' : 'Pending'}
            />
            {readiness.reasons.map((r, i) => (
              <AppText key={`rr-${i}`} variant="caption" color="secondary">
                • {r}
              </AppText>
            ))}
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}

function StatusRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statusRow}>
      <AppText variant="caption" color="secondary">
        {label}
      </AppText>
      <AppText
        variant="caption"
        weight="700"
        color="primary"
        style={{ flexShrink: 1, textAlign: 'right' }}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14
  },
  tabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14
  },
  tabBtn: {
    flexGrow: 1
  },
  stack: {
    gap: 12
  },
  card: {
    padding: 16,
    gap: 10
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  }
});
