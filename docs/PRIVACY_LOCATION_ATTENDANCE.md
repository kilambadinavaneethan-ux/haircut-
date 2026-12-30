# Trimmly Privacy & Data Safety — Staff Location & Attendance

## 1. Purpose of Location Collection

The **Trimmly Staff App** uses **foreground-only device location** solely to verify that a staff member is physically near their assigned salon when checking in and during active working hours.

Exact disclosure displayed prior to requesting OS location permission:

> "Trimmly uses your location to verify that you are at your assigned salon during working hours. Location verification helps manage attendance and customer assignments."

## 2. Strict Permission Scope (Foreground Only)

- Android permissions declared in `apps/staff/app.json`:
  - `ACCESS_FINE_LOCATION`
  - `ACCESS_COARSE_LOCATION`
- Android **background** permission (`ACCESS_BACKGROUND_LOCATION`) is **explicitly NOT requested**.
- iOS permission declared: `NSLocationWhenInUseUsageDescription` (when-in-use only).
- **Zero off-duty or logged-out tracking**: checks run only when the app is in the foreground (`AppState === 'active'`), during check-in, on app resume, and every 5 minutes while checked in.

## 3. Data Minimization & Server-Side Verification

- Raw latitude/longitude coordinates are **never stored** permanently in `location_verification_events` or `staff_attendance_sessions`.
- Distance calculation uses PostgreSQL Haversine distance (`public.haversine_distance_meters`) against the salon's configured coordinates (`shops.latitude`, `shops.longitude`).
- Only rounded distance in metres (`distance_m`), GPS accuracy (`accuracy_m`), verification result, method (`gps`, `qr`, `gps_qr`, `owner_approval`), and risk signals (e.g., `stale_gps`, `poor_accuracy`, `mock_location_indicator`) are retained for audit and dispute resolution.
- Dynamic salon attendance QR tokens are stored only as SHA-256 hashes (`token_hash`) with a 60-second expiry.

## 4. Retention & Access Controls

- Default verification event retention: **30 days** (configurable between 7 and 365 days via `workforce_global_settings.location_retention_days` by Super Admin / `workforce.configure`).
- Row Level Security (RLS) is enabled on all 8 workforce/attendance tables with non-recursive policies.
- **Trimmly Admin** displays **aggregated analytics only** — there is no platform-wide live employee tracking map.
- Staff may always view their own attendance history, check out from anywhere, and submit correction requests (original check-in/out records are preserved in `audit_logs`).

## 5. Google Play Data Safety Guidance

When updating Google Play Console Data Safety for **Trimmly Staff**:

- **Precise & Approximate Location**: Collected — _App functionality_ & _Fraud prevention / compliance_; Ephemeral/short retention (not shared with third parties, not used for advertising).
- **No Background Location declaration required** because `ACCESS_BACKGROUND_LOCATION` is not declared.
