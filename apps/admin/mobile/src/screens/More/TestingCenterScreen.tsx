import React, { useMemo, useState } from 'react';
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
  type PaymentSimulationScenario,
  STAGING_CITIES,
  STAGING_TEST_PERSONAS,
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
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';

export interface TestingCenterScreenProps {
  adminScope: AdminSubrole | null;
  bottomInset: number;
  onOpenSystemHealth?: () => void;
  onBack: () => void;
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

/**
 * STAGING-ONLY Testing Center & Release Readiness Dashboard.
 * Strictly gated by `isStaging() && isTestingAllowed() && adminScope === 'super_admin'`.
 * Completely unavailable in Development and Production builds.
 */
export function TestingCenterScreen({
  adminScope,
  bottomInset,
  onOpenSystemHealth,
  onBack
}: TestingCenterScreenProps) {
  const theme = useTheme();
  const env = getAppEnvironment();
  const validation = useMemo(() => getTrimlyEnvValidation(), []);
  const [lastSimResult, setLastSimResult] = useState<string | null>(null);
  const [tab, setTab] = useState<'status' | 'seed' | 'payments' | 'release'>('status');
  const [checkingLive, setCheckingLive] = useState(false);
  const [liveChecks, setLiveChecks] = useState<{
    database: string;
    auth: string;
    storage: string;
    edgeFunction: string;
    realtime: string;
    migrationReadiness: string;
    checkedAt: string;
  } | null>(null);

  // Hard staging-only gate — never renders in production or non-staging builds
  if (!isStaging() || !isTestingAllowed()) {
    return null;
  }

  if (validation.config?.supabaseProjectRef === KNOWN_PRODUCTION_PROJECT_REF) {
    return null;
  }

  if (adminScope !== 'super_admin') {
    return (
      <Screen scroll contentContainerStyle={{ paddingBottom: UI_FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }}>
        <View style={styles.headerRow}>
          <IconButton icon="arrow-back" accessibilityLabel="Back" onPress={onBack} />
          <AppText variant="title" weight="800">Testing Center</AppText>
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
      assertTargetNotProduction(env, validation.config?.supabaseProjectRef, 'testing_center_probes');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getSupabaseClient } = require('@quickcut/shared') as typeof import('@quickcut/shared');
      const sb = getSupabaseClient();
      const [dbRes, authRes, storageRes, fnRes] = await Promise.allSettled([
        sb.from('platform_settings').select('id').eq('id', 1).maybeSingle(),
        sb.auth.getSession(),
        sb.storage.listBuckets(),
        sb.functions.invoke('system-health', { method: 'POST' })
      ]);

      const database =
        dbRes.status === 'fulfilled' && !dbRes.value.error ? 'REACHABLE' : 'ERROR';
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

  // Honest Release Readiness — never fakes 100% without verified staging evidence
  const readiness = computeReleaseReadiness({
    totalTests: 0,
    passedTests: 0,
    failedTests: 0,
    criticalIssues: 0,
    highPriorityIssues: 0,
    envValid: validation.valid,
    migrationsVerified: false,
    paymentConfigVerified: validation.config?.paymentMode !== 'live',
    untestedFeatures: 1
  });

  const readinessTone =
    readiness.status === 'GREEN'
      ? 'success'
      : readiness.status === 'YELLOW'
        ? 'warning'
        : readiness.status === 'RED'
          ? 'danger'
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

  const confirmReset = () => {
    showConfirmDialog({
      title: 'Remove Tagged Synthetic Data?',
      message:
        'Targets ONLY synthetic records tagged with a [TRIMLY-TEST] batch ID / @staging.trimly.test. Never deletes real accounts. Run `npm run seed:staging:reset` with ALLOW_STAGING_SEED=yes to execute safely against xqkpasezsdcjezwojpbc.',
      confirmLabel: 'View Command',
      cancelLabel: 'Cancel',
      destructive: true,
      onConfirm: () => {
        trimlyAlert(
          'Safe Reset Command',
          'Set ALLOW_STAGING_SEED=yes and run:\nnpm run seed:staging:reset'
        );
      }
    });
  };

  return (
    <Screen
      scroll
      contentContainerStyle={{
        paddingBottom: UI_FLOATING_TAB_BAR_HEIGHT + Math.max(bottomInset, 8) + 28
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
            <AppText variant="subheading" weight="800">Environment Status</AppText>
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
            <AppText variant="subheading" weight="800">Synthetic Test Data Targets</AppText>
            <AppText variant="caption" color="secondary">
              Run `npm run seed:staging` in PowerShell (dry-run by default). Every record is tagged with a batch ID and zero real notifications are sent.
            </AppText>
            <StatusRow label="Cities" value={STAGING_CITIES.map(c => c.name).join(', ')} />
            <StatusRow label="Salons" value={String(DEFAULT_STAGING_SEED_TARGETS.salons)} />
            <StatusRow label="Customers" value={String(DEFAULT_STAGING_SEED_TARGETS.customers)} />
            <StatusRow label="Owners / Staff" value={`${DEFAULT_STAGING_SEED_TARGETS.owners} / ${DEFAULT_STAGING_SEED_TARGETS.staff}`} />
            <StatusRow label="Test Admin Roles" value={String(DEFAULT_STAGING_SEED_TARGETS.admins)} />
            <StatusRow label="Appointments / Queues" value={`${DEFAULT_STAGING_SEED_TARGETS.appointments} / ${DEFAULT_STAGING_SEED_TARGETS.queueRecords}`} />
            <StatusRow label="Reviews / Holidays" value={`${DEFAULT_STAGING_SEED_TARGETS.reviews} / ${DEFAULT_STAGING_SEED_TARGETS.holidays}`} />
            <StatusRow label="Personas" value={String(STAGING_TEST_PERSONAS.length)} />
          </Card>

          <Button
            label="Remove Only Tagged Synthetic Data"
            icon="trash-outline"
            variant="danger"
            fullWidth
            onPress={confirmReset}
          />
        </View>
      ) : null}

      {tab === 'payments' ? (
        <View style={styles.stack}>
          <Card style={[styles.card, { borderColor: theme.colors.status.warning.border }]}>
            <View style={styles.bannerRow}>
              <Ionicons name="flask-outline" size={18} color={theme.colors.status.warning.text} />
              <AppText variant="caption" weight="800" style={{ color: theme.colors.status.warning.text, flex: 1 }}>
                {TEST_PAYMENT_BANNER}
              </AppText>
            </View>
          </Card>

          <Card style={styles.card}>
            <AppText variant="subheading" weight="800">Payment Test Scenarios</AppText>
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
                readiness.passRatePercent === null
                  ? 'Not tested'
                  : `${readiness.passRatePercent}%`
              }
            />
            <StatusRow
              label="Environment Validation"
              value={validation.valid ? 'Passed' : 'Failed'}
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
      <AppText variant="caption" color="secondary">{label}</AppText>
      <AppText variant="caption" weight="700" color="primary" style={{ flexShrink: 1, textAlign: 'right' }}>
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
