import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildAttendanceCsv,
  calculateShiftDurationMinutes,
  DEFAULT_GEOFENCE_SETTINGS,
  DEFAULT_WORKFORCE_MASTER_SETTINGS,
  evaluateGeofenceStatus,
  formatDistanceEquivalent,
  formatDurationHM,
  hasAdminPermission,
  haversineDistanceMeters,
  isSalonHolidayOrWeeklyOff,
  LOCATION_PERMISSION_DISCLOSURE,
  metresToUnitValue,
  RADIUS_PRESETS_M,
  resolveEffectiveWorkforcePolicy,
  sanitizeLocationError,
  unitInputToMetres,
  validateMasterWorkforceSettings
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');

describe('Workforce Geofencing & Smart Attendance Utilities', () => {
  it('computes accurate Haversine distances and respects 100m / 150m boundaries', () => {
    const baseLat = 11.341;
    const baseLng = 77.7172;
    assert.equal(Math.round(haversineDistanceMeters(baseLat, baseLng, baseLat, baseLng)), 0);

    // ~100m north (~0.000899 deg lat)
    const d100 = haversineDistanceMeters(baseLat, baseLng, baseLat + 0.000899, baseLng);
    assert.ok(d100 >= 95 && d100 <= 105, `Expected ~100m, got ${d100}`);

    const exact100 = evaluateGeofenceStatus({
      distanceM: 100,
      accuracyM: 20,
      ageSeconds: 10,
      hasShopCoords: true
    });
    assert.equal(exact100.status, 'verified');
    assert.equal(exact100.allowNewCheckIn, true);

    const at101 = evaluateGeofenceStatus({
      distanceM: 101,
      accuracyM: 20,
      ageSeconds: 10,
      hasShopCoords: true
    });
    assert.equal(at101.status, 'warning');
    assert.equal(at101.allowNewCheckIn, false);

    const exact150 = evaluateGeofenceStatus({
      distanceM: 150,
      accuracyM: 20,
      ageSeconds: 10,
      hasShopCoords: true
    });
    assert.equal(exact150.status, 'warning');
    assert.equal(exact150.allowNewCheckIn, false);

    const at151 = evaluateGeofenceStatus({
      distanceM: 151,
      accuracyM: 20,
      ageSeconds: 10,
      hasShopCoords: true
    });
    assert.equal(at151.status, 'outside');
    assert.equal(at151.allowNewCheckIn, false);
  });

  it('rejects poor accuracy, stale GPS, mock location signal, and missing shop coords', () => {
    const poor = evaluateGeofenceStatus({
      distanceM: 15,
      accuracyM: DEFAULT_GEOFENCE_SETTINGS.max_gps_accuracy_m + 1,
      ageSeconds: 5,
      hasShopCoords: true
    });
    assert.equal(poor.status, 'poor_accuracy');
    assert.equal(poor.allowNewCheckIn, false);
    assert.ok(poor.riskSignals.includes('poor_accuracy'));

    const stale = evaluateGeofenceStatus({
      distanceM: 15,
      accuracyM: 10,
      ageSeconds: 61,
      hasShopCoords: true
    });
    assert.equal(stale.status, 'stale');
    assert.equal(stale.allowNewCheckIn, false);
    assert.ok(stale.riskSignals.includes('stale_gps'));

    const mocked = evaluateGeofenceStatus({
      distanceM: 15,
      accuracyM: 10,
      ageSeconds: 5,
      isMocked: true,
      hasShopCoords: true
    });
    assert.equal(mocked.status, 'unverified');
    assert.equal(mocked.allowNewCheckIn, false);
    assert.ok(mocked.riskSignals.includes('mock_location_indicator'));

    const missing = evaluateGeofenceStatus({
      distanceM: null,
      hasShopCoords: false
    });
    assert.equal(missing.status, 'missing_shop_location');
    assert.equal(missing.allowNewCheckIn, false);
  });

  it('calculates shift duration accurately across midnight and multiple breaks', () => {
    const res = calculateShiftDurationMinutes('2026-12-21T22:00:00Z', '2026-12-22T06:30:00Z', [
      { started_at: '2026-12-22T00:00:00Z', ended_at: '2026-12-22T00:30:00Z' },
      { started_at: '2026-12-22T03:00:00Z', ended_at: '2026-12-22T03:15:00Z' }
    ]);
    assert.equal(res.grossMinutes, 510);
    assert.equal(res.breakMinutes, 45);
    assert.equal(res.netWorkMinutes, 465);
    assert.equal(formatDurationHM(res.netWorkMinutes), '7h 45m');
  });

  it('identifies configured weekly offs and explicit salon holidays without assuming Sunday', () => {
    // 2026-12-27 is a Sunday (UTC day 0); 2026-12-29 is a Tuesday (UTC day 2)
    assert.equal(isSalonHolidayOrWeeklyOff('2026-12-27', [], []), false);
    assert.equal(isSalonHolidayOrWeeklyOff('2026-12-29', [2], []), true);
    assert.equal(isSalonHolidayOrWeeklyOff('2026-12-25', [], ['2026-12-25']), true);
  });

  it('builds CSV safely with escaped quotes and sanitizes SQL errors', () => {
    const csv = buildAttendanceCsv([
      {
        id: '1',
        worker_name: 'Arun "Pro" Kumar',
        worker_id: 'TR-ST-100251',
        attendance_date: '2026-12-21',
        check_in_at: '2026-12-21T03:30:00Z',
        check_out_at: '2026-12-21T12:30:00Z',
        total_work_minutes: 510,
        total_break_minutes: 30,
        late_arrival_minutes: 0,
        early_departure_minutes: 0,
        overtime_minutes: 30,
        verification_method: 'gps',
        verification_status: 'verified',
        status: 'checked_out'
      }
    ]);
    assert.ok(csv.includes('"Arun ""Pro"" Kumar"'));
    assert.ok(csv.includes('TR-ST-100251'));

    const sanitized = sanitizeLocationError(new Error('column foo.bar does not exist'));
    assert.ok(!sanitized.toLowerCase().includes('column'));
  });

  it('enforces foreground-only location permissions in Staff app.json and disclosure copy', () => {
    const staffAppJson = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'apps/staff/app.json'), 'utf8')
    );
    const androidPerms: string[] = staffAppJson.expo?.android?.permissions ?? [];
    assert.ok(androidPerms.includes('ACCESS_FINE_LOCATION'));
    assert.ok(androidPerms.includes('ACCESS_COARSE_LOCATION'));
    assert.ok(!androidPerms.includes('ACCESS_BACKGROUND_LOCATION'));
    assert.ok(staffAppJson.expo?.ios?.infoPlist?.NSLocationWhenInUseUsageDescription);
    assert.ok(
      LOCATION_PERMISSION_DISCLOSURE.includes(
        'verify that you are at your assigned salon during working hours'
      )
    );
  });

  it('grants workforce RBAC permissions strictly by role', () => {
    assert.equal(hasAdminPermission('super_admin', 'workforce.configure'), true);
    assert.equal(hasAdminPermission('operations_admin', 'workforce.view'), true);
    assert.equal(hasAdminPermission('operations_admin', 'workforce.configure'), true);
    assert.equal(hasAdminPermission('operations_admin', 'workforce.analytics'), true);
    assert.equal(hasAdminPermission('support_admin', 'workforce.view'), true);
    assert.equal(hasAdminPermission('support_admin', 'workforce.configure'), false);
    assert.equal(hasAdminPermission('account_admin', 'workforce.view'), true);
    assert.equal(hasAdminPermission('account_admin', 'workforce.configure'), false);
    assert.equal(hasAdminPermission('analytics_admin', 'workforce.analytics'), true);
    assert.equal(hasAdminPermission('analytics_admin', 'workforce.configure'), false);
    assert.equal(hasAdminPermission('finance_admin', 'workforce.configure'), false);
  });

  it('ships migration 20261221000004 in setup_all.sql with non-recursive RLS and correction RPC', () => {
    const migration = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/20261221000004_staff_geofencing_smart_attendance.sql'),
      'utf8'
    );
    const setupAll = fs.readFileSync(path.join(ROOT, 'supabase/setup_all.sql'), 'utf8');

    for (const fn of [
      'haversine_distance_meters',
      'verify_staff_workplace_location',
      'staff_check_in',
      'staff_check_out',
      'validate_staff_operational_permission',
      'owner_generate_attendance_qr',
      'staff_redeem_attendance_qr',
      'staff_request_temp_access',
      'owner_decide_temp_access',
      'owner_decide_attendance_correction',
      'get_my_attendance_summary',
      'request_attendance_correction',
      'owner_get_workforce_dashboard',
      'owner_update_geofencing_settings',
      'admin_get_workforce_control',
      'admin_update_workforce_global_settings'
    ]) {
      assert.ok(migration.includes(`FUNCTION public.${fn}`), `Missing ${fn} in migration`);
      assert.ok(setupAll.includes(`FUNCTION public.${fn}`), `Missing ${fn} in setup_all.sql`);
    }

    // Ensure no duplicate owner_decide_attendance_correction in setup_all.sql
    const occurrences =
      setupAll.split('CREATE OR REPLACE FUNCTION public.owner_decide_attendance_correction(')
        .length - 1;
    assert.equal(
      occurrences,
      1,
      'Expected exactly 1 owner_decide_attendance_correction in setup_all.sql'
    );

    // Ensure migration never introduces ACCESS_BACKGROUND_LOCATION or disables RLS
    assert.ok(!migration.toUpperCase().includes('DISABLE ROW LEVEL SECURITY'));
    assert.ok(!migration.toUpperCase().includes('ACCESS_BACKGROUND_LOCATION'));
  });

  it('resolves master ON/OFF and individual salon overrides cleanly (global OFF always wins)', () => {
    assert.deepEqual(resolveEffectiveWorkforcePolicy(false, 'enabled'), {
      effectiveEnabled: false,
      reason: 'global_master_off'
    });
    assert.deepEqual(resolveEffectiveWorkforcePolicy(false, 'global'), {
      effectiveEnabled: false,
      reason: 'global_master_off'
    });
    assert.deepEqual(resolveEffectiveWorkforcePolicy(false, 'disabled'), {
      effectiveEnabled: false,
      reason: 'global_master_off'
    });
    assert.deepEqual(resolveEffectiveWorkforcePolicy(true, 'global'), {
      effectiveEnabled: true,
      reason: 'global_master_on'
    });
    assert.deepEqual(resolveEffectiveWorkforcePolicy(true, 'enabled'), {
      effectiveEnabled: true,
      reason: 'salon_override_enabled'
    });
    assert.deepEqual(resolveEffectiveWorkforcePolicy(true, 'disabled'), {
      effectiveEnabled: false,
      reason: 'salon_override_disabled'
    });
  });

  it('blocks enabling master restriction with no verification method and invalid radii', () => {
    assert.equal(validateMasterWorkforceSettings(DEFAULT_WORKFORCE_MASTER_SETTINGS).valid, true);
    assert.equal(
      validateMasterWorkforceSettings({
        ...DEFAULT_WORKFORCE_MASTER_SETTINGS,
        geofencing_enabled: true,
        gps_verification_enabled: false,
        qr_verification_enabled: false
      }).valid,
      false
    );
    // Turning master OFF while preserving methods is valid
    assert.equal(
      validateMasterWorkforceSettings({
        ...DEFAULT_WORKFORCE_MASTER_SETTINGS,
        geofencing_enabled: false,
        gps_verification_enabled: false,
        qr_verification_enabled: false
      }).valid,
      true
    );
    assert.equal(validateMasterWorkforceSettings({ default_allowed_radius_m: 9 }).valid, false);
    assert.equal(validateMasterWorkforceSettings({ default_allowed_radius_m: 40 }).valid, true);
    assert.equal(
      validateMasterWorkforceSettings({
        default_allowed_radius_m: 200,
        default_warning_radius_m: 150
      }).valid,
      false
    );
  });

  it('ships master control migration 20261222000001 with super_admin lock, realtime, history & fail-closed UI', () => {
    const mig = fs.readFileSync(
      path.join(
        ROOT,
        'supabase/migrations/20261222000001_master_location_control_and_overrides.sql'
      ),
      'utf8'
    );
    const setupAll = fs.readFileSync(path.join(ROOT, 'supabase/setup_all.sql'), 'utf8');
    const adminUi = fs.readFileSync(
      path.join(ROOT, 'apps/admin/mobile/src/screens/More/WorkforceControlScreen.tsx'),
      'utf8'
    );
    const staffCard = fs.readFileSync(
      path.join(ROOT, 'apps/staff/src/components/WorkplaceVerificationCard.tsx'),
      'utf8'
    );

    // DB guarantees
    for (const token of [
      'SUPER_ADMIN_ONLY',
      'NO_VERIFICATION_METHOD',
      'GLOBAL_MASTER_OFF',
      'workforce_settings_history',
      'get_effective_workforce_settings',
      'admin_set_salon_location_override',
      'admin_reset_workforce_defaults',
      'ALTER PUBLICATION supabase_realtime ADD TABLE public.workforce_global_settings',
      'ALTER PUBLICATION supabase_realtime ADD TABLE public.salon_geofencing_settings'
    ]) {
      assert.ok(mig.includes(token), `Missing ${token} in migration 20261222000001`);
      assert.ok(setupAll.includes(token), `Missing ${token} in setup_all.sql`);
    }

    // Exact confirmation popup copy & Admin UI controls
    assert.ok(adminUi.includes('Disable Staff Location Restriction?'));
    assert.ok(adminUi.includes('Enable Staff Location Restriction?'));
    assert.ok(adminUi.includes('Disable Restriction'));
    assert.ok(adminUi.includes('Enable Restriction'));
    assert.ok(adminUi.includes('Reset to Defaults'));

    // Staff UI fails closed on policyError and subscribes to Realtime
    assert.ok(staffCard.includes('if (policyError || !policy)'));
    assert.ok(staffCard.includes('operationalAllowed: false'));
    assert.ok(staffCard.includes("table: 'workforce_global_settings'"));
    assert.ok(staffCard.includes("table: 'salon_geofencing_settings'"));
  });

  it('supports flexible 10m–10km allowed / 10m–15km warning radii, m/km conversion & master OFF draft bypass', () => {
    // Unit conversion
    assert.equal(metresToUnitValue(1000, 'km'), '1');
    assert.equal(metresToUnitValue(1500, 'km'), '1.5');
    assert.equal(metresToUnitValue(2500, 'km'), '2.5');
    assert.equal(unitInputToMetres('1.5', 'km'), 1500);
    assert.equal(unitInputToMetres('2.5', 'km'), 2500);
    assert.equal(formatDistanceEquivalent(1500), '1,500 m = 1.5 km');
    assert.deepEqual(
      RADIUS_PRESETS_M.map(p => p.metres),
      [50, 100, 250, 500, 1000, 2000, 5000, 10000]
    );

    // Accepted configurations
    const ok100 = validateMasterWorkforceSettings({
      default_allowed_radius_m: 100,
      default_warning_radius_m: 150
    });
    assert.equal(ok100.valid, true);
    assert.equal(ok100.warnsLargeRadius, false);

    const ok500 = validateMasterWorkforceSettings({
      default_allowed_radius_m: 500,
      default_warning_radius_m: 750
    });
    assert.equal(ok500.valid, true);
    assert.equal(ok500.warnsLargeRadius, false);

    const ok1000 = validateMasterWorkforceSettings({
      default_allowed_radius_m: 1000,
      default_warning_radius_m: 1500
    });
    assert.equal(ok1000.valid, true);
    assert.equal(ok1000.warnsLargeRadius, true);

    const ok5000 = validateMasterWorkforceSettings({
      default_allowed_radius_m: 5000,
      default_warning_radius_m: 7500
    });
    assert.equal(ok5000.valid, true);
    assert.equal(ok5000.warnsLargeRadius, true);

    const ok10000 = validateMasterWorkforceSettings({
      default_allowed_radius_m: 10000,
      default_warning_radius_m: 15000
    });
    assert.equal(ok10000.valid, true);
    assert.equal(ok10000.warnsLargeRadius, true);

    // Rejected configurations
    assert.equal(
      validateMasterWorkforceSettings({
        default_allowed_radius_m: 1000,
        default_warning_radius_m: 500
      }).valid,
      false
    );
    assert.equal(
      validateMasterWorkforceSettings({
        default_allowed_radius_m: -100,
        default_warning_radius_m: 150
      }).valid,
      false
    );
    assert.equal(
      validateMasterWorkforceSettings({
        default_allowed_radius_m: 10001,
        default_warning_radius_m: 15000
      }).valid,
      false
    );
    assert.equal(validateMasterWorkforceSettings({ default_grace_period_minutes: 0 }).valid, true);
    assert.equal(validateMasterWorkforceSettings({ max_gps_accuracy_m: 5 }).valid, true);
    assert.equal(validateMasterWorkforceSettings({ recheck_interval_minutes: 120 }).valid, true);
    assert.equal(validateMasterWorkforceSettings({ qr_validity_seconds: 600 }).valid, true);

    // Master OFF with invalid draft inputs is ALWAYS accepted
    assert.equal(
      validateMasterWorkforceSettings({
        geofencing_enabled: false,
        default_allowed_radius_m: -999,
        default_warning_radius_m: 1,
        gps_verification_enabled: false,
        qr_verification_enabled: false
      }).valid,
      true
    );

    // Migration 20261222000002 synced into setup_all.sql & setup_all_part2.sql
    const mig = fs.readFileSync(
      path.join(
        ROOT,
        'supabase/migrations/20261222000002_expand_geofence_limits_and_owner_bounds.sql'
      ),
      'utf8'
    );
    const setupAll = fs.readFileSync(path.join(ROOT, 'supabase/setup_all.sql'), 'utf8');
    const setupPart2 = fs.readFileSync(path.join(ROOT, 'supabase/setup_all_part2.sql'), 'utf8');
    for (const token of [
      'BETWEEN 10 AND 10000',
      'BETWEEN 10 AND 15000',
      'BETWEEN 0 AND 60',
      'BETWEEN 5 AND 200',
      'BETWEEN 1 AND 120',
      'BETWEEN 15 AND 600',
      'admin_set_master_location_switch'
    ]) {
      assert.ok(mig.includes(token), `Missing ${token} in migration 20261222000002`);
      assert.ok(setupAll.includes(token), `Missing ${token} in setup_all.sql`);
      assert.ok(setupPart2.includes(token), `Missing ${token} in setup_all_part2.sql`);
    }
  });

  it('fixes attendance QR pgcrypto search_path, removes infinite loop & validates states', () => {
    const mig = fs.readFileSync(
      path.join(
        ROOT,
        'supabase/migrations/20261222000003_fix_attendance_qr_pgcrypto_and_expiry.sql'
      ),
      'utf8'
    );
    const setupAll = fs.readFileSync(path.join(ROOT, 'supabase/setup_all.sql'), 'utf8');
    const setupPart2 = fs.readFileSync(path.join(ROOT, 'supabase/setup_all_part2.sql'), 'utf8');
    const ownerModal = fs.readFileSync(
      path.join(ROOT, 'apps/owner/mobile/src/components/LocationAttendanceModal.tsx'),
      'utf8'
    );
    const scanner = fs.readFileSync(
      path.join(ROOT, 'apps/staff/src/components/AttendanceQRScannerModal.tsx'),
      'utf8'
    );

    // Backend pgcrypto schema & error contract (exact non-comment lines on both QR RPCs)
    const spCount = (mig.match(/^SET search_path = public, extensions, pg_temp$/gm) || []).length;
    assert.equal(spCount, 2, 'Both QR RPCs must include extensions in search_path');
    for (const tok of [
      'QR_REVOKED',
      'QR_EXPIRED',
      'QR_DUPLICATE',
      'SHIFT_ACTIVE_ELSEWHERE',
      'MASTER_OFF',
      'Workplace Verified Successfully'
    ]) {
      assert.ok(mig.includes(tok), `Missing ${tok} in migration 20261222000003`);
      assert.ok(setupAll.includes(tok), `Missing ${tok} in setup_all.sql`);
      assert.ok(setupPart2.includes(tok), `Missing ${tok} in setup_all_part2.sql`);
    }

    // Owner UI: explicit state machine, timeout, no qrBusy loop, branding, disabled copy
    assert.ok(!ownerModal.includes('!qrToken && !qrBusy'));
    assert.ok(ownerModal.includes('QR_REQUEST_TIMEOUT_MS'));
    assert.ok(
      ownerModal.includes('QR attendance verification has been disabled by the administrator.')
    );
    assert.ok(ownerModal.includes('Generating QR code...'));
    assert.ok(ownerModal.includes('Unable to generate QR code.'));
    assert.ok(ownerModal.includes('label="Active"'));
    assert.ok(ownerModal.includes('TrimlyLogo'));
    assert.ok(ownerModal.includes('qrInFlightRef'));
    assert.ok(ownerModal.includes('buildQRBitmapDataUri(qrToken) : null), [qrToken]'));

    // Staff scanner: lock + confirmation message
    assert.ok(scanner.includes('scanLockRef'));
    assert.ok(scanner.includes('Workplace Verified Successfully'));
  });
});
