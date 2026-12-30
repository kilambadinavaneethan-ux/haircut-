import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  BoundedErrorQueue,
  buildDiagnosticReportText,
  buildErrorFingerprint,
  calculateErrorRatePct,
  calculateLatencyStats,
  calculateUptimePct,
  calculateWeightedHealthScore,
  classifyErrorSeverity,
  hasAdminPermission,
  isExpectedBusinessRestriction,
  redactSensitiveData
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');

describe('Internal System Health, Monitoring & Diagnostics', () => {
  it('redacts passwords, OTPs, JWTs, API keys, emails, UPI IDs, phones, GPS & QR tokens', () => {
    const raw =
      'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c ' +
      'password=MySecret123 otp=456789 email=john@example.com phone=+91 9876543210 coords=11.341023, 77.717245 token=TRATT-AABBCCDDEEFF0011';
    const clean = redactSensitiveData(raw);
    assert.ok(!clean.includes('MySecret123'));
    assert.ok(!clean.includes('456789'));
    assert.ok(!clean.includes('john@example.com'));
    assert.ok(!clean.includes('9876543210'));
    assert.ok(!clean.includes('11.341023'));
    assert.ok(!clean.includes('AABBCCDDEEFF0011'));
    assert.ok(clean.includes('[REDACTED]'));
  });

  it('distinguishes expected business restrictions from genuine system failures', () => {
    assert.equal(
      isExpectedBusinessRestriction('OUTSIDE_SALON', 'You are outside your salon'),
      true
    );
    assert.equal(isExpectedBusinessRestriction('QR_EXPIRED', 'This QR code has expired.'), true);
    assert.equal(
      isExpectedBusinessRestriction('42703', 'column qes.barber_id does not exist'),
      false
    );
    assert.equal(
      isExpectedBusinessRestriction('42P17', 'infinite recursion detected in policy'),
      false
    );
  });

  it('groups identical errors with stable fingerprints and classifies severity accurately', () => {
    const fp1 = buildErrorFingerprint(
      'owner',
      'Worker Search',
      '42703',
      'column qes.barber_id does not exist'
    );
    const fp2 = buildErrorFingerprint(
      'owner',
      'worker search',
      '42703',
      'column qes.barber_id does not exist'
    );
    assert.equal(fp1, fp2);

    assert.equal(classifyErrorSeverity('Wallet', 'negative balance detected'), 'critical');
    assert.equal(
      classifyErrorSeverity('Worker Search', 'column qes.barber_id does not exist', '42703'),
      'high'
    );
    assert.equal(classifyErrorSeverity('Salon Logo', 'image upload timeout'), 'medium');
    assert.equal(classifyErrorSeverity('Home', 'missing minor translation'), 'low');
  });

  it('calculates weighted health scores, uptime, error rates & latency percentiles accurately', () => {
    // Missing/unknown data must NEVER report healthy!
    const unknown = calculateWeightedHealthScore([
      { status: 'unknown', weight_pct: 20, is_essential: true },
      { status: 'unknown', weight_pct: 15 }
    ]);
    assert.equal(unknown.overallStatus, 'unknown');
    assert.equal(unknown.score, null);
    assert.equal(unknown.insufficientData, true);

    // Essential service critical forces overall CRITICAL even if others are healthy
    const crit = calculateWeightedHealthScore([
      { status: 'critical', weight_pct: 20, is_essential: true },
      { status: 'healthy', weight_pct: 80 }
    ]);
    assert.equal(crit.overallStatus, 'critical');

    // Maintenance excluded from denominator
    const maint = calculateWeightedHealthScore([
      { status: 'maintenance', weight_pct: 15 },
      { status: 'healthy', weight_pct: 20 }
    ]);
    assert.equal(maint.overallStatus, 'healthy');
    assert.equal(maint.score, 100);

    assert.equal(calculateUptimePct(99, 100), 99);
    assert.equal(calculateUptimePct(0, 0), null);
    assert.equal(calculateErrorRatePct(3, 100), 3);
    assert.deepEqual(calculateLatencyStats([100, 200, 300, 400, 1000]), {
      avg: 400,
      median: 300,
      p95: 400,
      max: 1000
    });
    assert.deepEqual(calculateLatencyStats([]), { avg: null, median: null, p95: null, max: null });
  });

  it('enforces bounded offline error queue, anti-loop guard & safe flush', async () => {
    const q = new BoundedErrorQueue(3);
    assert.equal(
      q.enqueue({
        fingerprint: 'x',
        app_name: 'admin',
        module_name: 'system_health',
        operation_name: 'report_client_system_error',
        error_category: 'runtime',
        sanitized_message: 'loop',
        severity: 'low'
      }),
      false
    );
    assert.equal(
      q.enqueue({
        fingerprint: 'g',
        app_name: 'staff',
        module_name: 'GPS',
        error_category: 'restriction',
        sanitized_message: 'Outside your salon',
        sanitized_code: 'OUTSIDE_SALON',
        severity: 'low'
      }),
      false
    );
    for (let i = 1; i <= 5; i++) {
      q.enqueue({
        fingerprint: `fp-${i}`,
        app_name: 'owner',
        module_name: 'QR',
        error_category: 'rpc',
        sanitized_message: `err ${i}`,
        severity: 'high'
      });
    }
    assert.equal(q.size(), 3);
    const flushed = await q.flush(async batch => batch.length === 2, 2);
    assert.equal(flushed, 2);
    assert.equal(q.size(), 1);
  });

  it('enforces RBAC health permissions across all 6 roles & builds sanitized report', () => {
    assert.equal(hasAdminPermission('super_admin', 'health.configure'), true);
    assert.equal(hasAdminPermission('super_admin', 'health.maintenance'), true);
    assert.equal(hasAdminPermission('operations_admin', 'health.manage_incidents'), true);
    assert.equal(hasAdminPermission('operations_admin', 'health.configure'), false);
    assert.equal(hasAdminPermission('support_admin', 'health.manage_incidents'), true);
    assert.equal(hasAdminPermission('finance_admin', 'health.view'), true);
    assert.equal(hasAdminPermission('finance_admin', 'health.configure'), false);
    assert.equal(hasAdminPermission('account_admin', 'health.view'), true);
    assert.equal(hasAdminPermission('analytics_admin', 'health.view'), true);

    const report = buildDiagnosticReportText({
      overallStatus: 'degraded',
      healthScore: 82.5,
      uptimePct: 99.1,
      avgResponseMs: 310,
      errorsToday: 4,
      criticalErrors: 1,
      activeIncidents: 1,
      lastCheckedAt: '2026-12-22T00:00:00Z',
      failingServices: [
        {
          display_name: 'QR Service',
          status: 'warning',
          last_error_summary: 'email=a@b.com failed'
        }
      ],
      topErrors: []
    });
    assert.ok(report.includes('TRIMMLY SYSTEM DIAGNOSTIC REPORT'));
    assert.ok(!report.includes('a@b.com'));
  });

  it('ships migration 20261222000004, Edge Function & Admin 8-tab screen with zero external SaaS', () => {
    const mig = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/20261222000004_internal_system_health_monitoring.sql'),
      'utf8'
    );
    const fn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/system-health/index.ts'),
      'utf8'
    );
    const setupAll = fs.readFileSync(path.join(ROOT, 'supabase/setup_all.sql'), 'utf8');
    const setupPart2 = fs.readFileSync(path.join(ROOT, 'supabase/setup_all_part2.sql'), 'utf8');
    const ui = fs.readFileSync(
      path.join(ROOT, 'apps/admin/mobile/src/screens/More/SystemHealthScreen.tsx'),
      'utf8'
    );

    for (const tok of [
      'system_health_settings',
      'system_service_status',
      'system_health_checks',
      'system_error_groups',
      'system_error_logs',
      'system_incidents',
      'system_incident_history',
      'system_performance_metrics',
      'system_monitoring_alerts',
      'system_scheduler_heartbeats',
      'system_monitoring_audit_logs',
      'system_daily_aggregates',
      'run_internal_health_check',
      'report_client_system_error',
      'cleanup_expired_monitoring_data'
    ]) {
      assert.ok(mig.includes(tok), `Missing ${tok} in migration 20261222000004`);
      assert.ok(setupAll.includes(tok), `Missing ${tok} in setup_all.sql`);
      assert.ok(setupPart2.includes(tok), `Missing ${tok} in setup_all_part2.sql`);
    }
    assert.ok(!mig.toUpperCase().includes('DISABLE ROW LEVEL SECURITY'));
    assert.ok(fn.includes('run_internal_health_check'));
    for (const banned of ['sentry', 'uptimerobot', 'betterstack', 'better stack']) {
      assert.ok(!ui.toLowerCase().includes(banned), `Unexpected external SaaS ${banned}`);
      assert.ok(!fn.toLowerCase().includes(banned), `Unexpected external SaaS ${banned}`);
    }
    assert.ok(ui.includes('Unable to connect to Trimmly servers.'));
    assert.ok(ui.includes('Run Full Health Check'));
    assert.ok(ui.includes('Copy Diagnostic Report'));
  });
});
