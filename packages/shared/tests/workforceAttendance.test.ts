import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildAttendanceCsv,
  calculateShiftDurationMinutes,
  DEFAULT_GEOFENCE_SETTINGS,
  evaluateGeofenceStatus,
  formatDurationHM,
  hasAdminPermission,
  haversineDistanceMeters,
  isSalonHolidayOrWeeklyOff,
  LOCATION_PERMISSION_DISCLOSURE,
  sanitizeLocationError
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');

describe('Workforce Geofencing & Smart Attendance Utilities', () => {
  it('computes accurate Haversine distances and respects 100m / 150m boundaries', () => {
    const baseLat = 11.3410;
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
    const res = calculateShiftDurationMinutes(
      '2026-12-21T22:00:00Z',
      '2026-12-22T06:30:00Z',
      [
        { started_at: '2026-12-22T00:00:00Z', ended_at: '2026-12-22T00:30:00Z' },
        { started_at: '2026-12-22T03:00:00Z', ended_at: '2026-12-22T03:15:00Z' }
      ]
    );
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
    assert.equal(occurrences, 1, 'Expected exactly 1 owner_decide_attendance_correction in setup_all.sql');

    // Ensure migration never introduces ACCESS_BACKGROUND_LOCATION or disables RLS
    assert.ok(!migration.toUpperCase().includes('DISABLE ROW LEVEL SECURITY'));
    assert.ok(!migration.toUpperCase().includes('ACCESS_BACKGROUND_LOCATION'));
  });
});
