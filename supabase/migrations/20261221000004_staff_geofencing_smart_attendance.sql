-- Trimly GPS Staff Location Restriction, Smart Attendance & Workplace Verification
-- Migration: 20261221000004_staff_geofencing_smart_attendance.sql
--
-- Reuses: public.shops, public.shop_holidays, public.shop_staff, public.barbers,
--         public.professional_profiles, public.staff_breaks, public.queue_entries,
--         public.appointments, public.notifications, public.audit_logs,
--         public.admin_role_permissions.
-- Security: Foreground verification only; zero recursive RLS policies; server-side
--           Haversine distance calculation; ephemeral SHA-256 QR tokens; privacy-minimal
--           approximate-distance event log (no raw GPS track history).
--
-- Rollback instructions (manual only if needed):
--   Drop added RPCs/tables listed below; existing staff_breaks, barbers, queue_entries,
--   appointments, and professional_profiles records remain completely untouched.

-- ============================================================================
-- 1. ADMIN RBAC PERMISSIONS (ALL 6 ROLES RESPECTED)
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'workforce.view'),
  ('super_admin', 'workforce.configure'),
  ('super_admin', 'workforce.analytics'),
  ('operations_admin', 'workforce.view'),
  ('operations_admin', 'workforce.configure'),
  ('operations_admin', 'workforce.analytics'),
  ('finance_admin', 'workforce.view'),
  ('finance_admin', 'workforce.analytics'),
  ('support_admin', 'workforce.view'),
  ('account_admin', 'workforce.view'),
  ('analytics_admin', 'workforce.analytics')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. GLOBAL & PER-SALON GEOFENCING CONFIGURATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.workforce_global_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  geofencing_enabled BOOLEAN NOT NULL DEFAULT true,
  default_allowed_radius_m INTEGER NOT NULL DEFAULT 100 CHECK (default_allowed_radius_m BETWEEN 50 AND 500),
  min_allowed_radius_m INTEGER NOT NULL DEFAULT 50 CHECK (min_allowed_radius_m >= 25),
  max_allowed_radius_m INTEGER NOT NULL DEFAULT 500 CHECK (max_allowed_radius_m <= 2000),
  default_warning_radius_m INTEGER NOT NULL DEFAULT 150,
  default_grace_period_minutes INTEGER NOT NULL DEFAULT 5 CHECK (default_grace_period_minutes BETWEEN 1 AND 60),
  max_gps_accuracy_m INTEGER NOT NULL DEFAULT 50 CHECK (max_gps_accuracy_m BETWEEN 10 AND 200),
  recheck_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (recheck_interval_minutes BETWEEN 1 AND 60),
  verification_expiry_seconds INTEGER NOT NULL DEFAULT 360 CHECK (verification_expiry_seconds BETWEEN 60 AND 3600),
  max_location_age_seconds INTEGER NOT NULL DEFAULT 60 CHECK (max_location_age_seconds BETWEEN 15 AND 300),
  qr_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  qr_validity_seconds INTEGER NOT NULL DEFAULT 60 CHECK (qr_validity_seconds BETWEEN 30 AND 300),
  temp_approval_enabled BOOLEAN NOT NULL DEFAULT true,
  max_temp_approval_minutes INTEGER NOT NULL DEFAULT 120 CHECK (max_temp_approval_minutes BETWEEN 15 AND 480),
  allow_owner_configuration BOOLEAN NOT NULL DEFAULT true,
  suspicious_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  location_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (location_retention_days BETWEEN 7 AND 365),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (default_warning_radius_m >= default_allowed_radius_m),
  CHECK (max_allowed_radius_m >= min_allowed_radius_m)
);

INSERT INTO public.workforce_global_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_geofencing_settings (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  allowed_radius_m INTEGER NOT NULL DEFAULT 100 CHECK (allowed_radius_m BETWEEN 50 AND 500),
  warning_radius_m INTEGER NOT NULL DEFAULT 150,
  grace_period_minutes INTEGER NOT NULL DEFAULT 5 CHECK (grace_period_minutes BETWEEN 1 AND 60),
  max_gps_accuracy_m INTEGER NOT NULL DEFAULT 50 CHECK (max_gps_accuracy_m BETWEEN 10 AND 200),
  recheck_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (recheck_interval_minutes BETWEEN 1 AND 60),
  qr_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  qr_fallback_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (warning_radius_m >= allowed_radius_m)
);

-- ============================================================================
-- 3. SMART ATTENDANCE, VERIFICATION EVENTS, QR, APPROVALS & CORRECTIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE SET NULL,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'checked_in' CHECK (status IN (
    'not_checked_in',
    'checked_in',
    'available',
    'busy',
    'on_break',
    'outside_salon',
    'location_unverified',
    'temporarily_approved',
    'checked_out'
  )),
  check_in_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  check_out_at TIMESTAMPTZ,
  total_break_minutes INTEGER NOT NULL DEFAULT 0,
  total_work_minutes INTEGER NOT NULL DEFAULT 0,
  late_arrival_minutes INTEGER NOT NULL DEFAULT 0,
  early_departure_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  verification_method TEXT NOT NULL DEFAULT 'gps' CHECK (verification_method IN ('gps', 'qr', 'owner_approval', 'gps_qr')),
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'warning', 'outside', 'unverified', 'temp_approved', 'missing_shop_location')),
  last_distance_m INTEGER,
  last_verified_at TIMESTAMPTZ,
  verification_expires_at TIMESTAMPTZ,
  grace_started_at TIMESTAMPTZ,
  outside_alert_sent_at TIMESTAMPTZ,
  active_approval_id UUID,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Prevent duplicate active shifts across ALL salons for the same worker
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_active_attendance_user
  ON public.staff_attendance_sessions(user_id)
  WHERE check_out_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_staff_attendance_shop_date
  ON public.staff_attendance_sessions(shop_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_user_date
  ON public.staff_attendance_sessions(user_id, attendance_date DESC);

-- Privacy-minimal verification event log (approximate rounded distance only, NO raw GPS coordinates)
CREATE TABLE IF NOT EXISTS public.location_verification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attendance_session_id UUID REFERENCES public.staff_attendance_sessions(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('gps', 'qr', 'owner_approval')),
  result TEXT NOT NULL CHECK (result IN ('verified', 'warning', 'outside', 'poor_accuracy', 'stale', 'missing_shop_location', 'qr_expired', 'qr_invalid', 'qr_duplicate', 'mock_detected', 'approved', 'rejected')),
  approx_distance_m INTEGER,
  accuracy_m INTEGER,
  risk_signals TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_loc_events_shop_created
  ON public.location_verification_events(shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_loc_events_user_created
  ON public.location_verification_events(user_id, created_at DESC);

-- Ephemeral dynamic QR attendance tokens (SHA-256 hash stored, never permanent credentials)
CREATE TABLE IF NOT EXISTS public.attendance_qr_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_att_qr_shop_active
  ON public.attendance_qr_sessions(shop_id, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.attendance_qr_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_session_id UUID NOT NULL REFERENCES public.attendance_qr_sessions(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_qr_redemption_once_per_worker UNIQUE (qr_session_id, user_id)
);

-- Owner temporary emergency operational access approvals
CREATE TABLE IF NOT EXISTS public.staff_temp_access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE SET NULL,
  attendance_session_id UUID REFERENCES public.staff_attendance_sessions(id) ON DELETE SET NULL,
  reason_category TEXT NOT NULL CHECK (reason_category IN (
    'gps_unavailable', 'poor_accuracy', 'device_issue',
    'wrong_salon_location', 'outdoor_service', 'other'
  )),
  details TEXT,
  approx_distance_m INTEGER,
  requested_minutes INTEGER NOT NULL DEFAULT 30 CHECK (requested_minutes BETWEEN 15 AND 480),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  approved_minutes INTEGER,
  decision_reason TEXT,
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_temp_access_shop_status
  ON public.staff_temp_access_requests(shop_id, status, created_at DESC);

-- Attendance correction requests (preserves original records immutably)
CREATE TABLE IF NOT EXISTS public.attendance_correction_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_session_id UUID NOT NULL REFERENCES public.staff_attendance_sessions(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_check_in_at TIMESTAMPTZ,
  requested_check_out_at TIMESTAMPTZ,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decision_reason TEXT,
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_att_corr_shop_status
  ON public.attendance_correction_requests(shop_id, status, created_at DESC);

-- ============================================================================
-- 4. NON-RECURSIVE ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'workforce_global_settings',
    'salon_geofencing_settings',
    'staff_attendance_sessions',
    'location_verification_events',
    'attendance_qr_sessions',
    'attendance_qr_redemptions',
    'staff_temp_access_requests',
    'attendance_correction_requests'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS wf_global_read ON public.workforce_global_settings;
CREATE POLICY wf_global_read ON public.workforce_global_settings
  FOR SELECT TO authenticated USING (public.account_active());

DROP POLICY IF EXISTS salon_geo_read ON public.salon_geofencing_settings;
CREATE POLICY salon_geo_read ON public.salon_geofencing_settings
  FOR SELECT TO authenticated USING (
    public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS staff_att_read ON public.staff_attendance_sessions;
CREATE POLICY staff_att_read ON public.staff_attendance_sessions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS loc_events_read ON public.location_verification_events;
CREATE POLICY loc_events_read ON public.location_verification_events
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_qr_read ON public.attendance_qr_sessions;
CREATE POLICY att_qr_read ON public.attendance_qr_sessions
  FOR SELECT TO authenticated USING (
    public.is_shop_owner(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_qr_red_read ON public.attendance_qr_redemptions;
CREATE POLICY att_qr_red_read ON public.attendance_qr_redemptions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS temp_access_read ON public.staff_temp_access_requests;
CREATE POLICY temp_access_read ON public.staff_temp_access_requests
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_corr_read ON public.attendance_correction_requests;
CREATE POLICY att_corr_read ON public.attendance_correction_requests
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

-- ============================================================================
-- 5. PURE SERVER-SIDE HAVERSINE DISTANCE (METRES)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.haversine_distance_meters(
  lat1 DOUBLE PRECISION,
  lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lon2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 2 * 6371000.0 * ASIN(SQRT(
    POWER(SIN(RADIANS(lat2 - lat1) / 2), 2) +
    COS(RADIANS(lat1)) * COS(RADIANS(lat2)) *
    POWER(SIN(RADIANS(lon2 - lon1) / 2), 2)
  ));
$$;

-- ============================================================================
-- 6. VERIFY WORKPLACE LOCATION (GPS) — NEVER TRUSTS CLIENT-COMPUTED DISTANCE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_staff_workplace_location(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_dist_m DOUBLE PRECISION;
  v_rounded_m INTEGER;
  v_risk TEXT[] := '{}';
  v_status TEXT;
  v_event_result TEXT;
  v_message TEXT;
  v_expires TIMESTAMPTZ;
  v_grace_expires TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Salon not found.');
  END IF;

  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT FOUND THEN
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  -- Check if platform-wide and salon geofencing are both active
  IF NOT COALESCE(v_global.geofencing_enabled, true) OR NOT v_cfg.enabled THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'verified',
      'geofencing_disabled', true,
      'distance_m', 0,
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'verification_expires_at', v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360)),
      'message', 'Location restrictions are disabled for this salon.'
    );
  END IF;

  -- Missing salon GPS coordinates guard (never silently grant unrestricted access!)
  IF v_shop.latitude IS NULL OR v_shop.longitude IS NULL THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'gps', 'missing_shop_location');

    INSERT INTO public.notifications (user_id, title, message, type, metadata)
    VALUES (
      v_shop.owner_id,
      'Trimly',
      'Salon location has not been configured for ' || v_shop.name || '. Please pin your salon on the map for staff GPS verification.',
      'workforce_alert',
      jsonb_build_object('event_key', 'missing_gps:' || p_shop_id::text || ':' || to_char(v_now, 'YYYY-MM-DD'), 'shop_id', p_shop_id)
    ) ON CONFLICT DO NOTHING;

    RETURN jsonb_build_object(
      'success', true,
      'status', 'missing_shop_location',
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'message', 'Salon location has not been configured.'
    );
  END IF;

  -- Validate latitude/longitude bounds
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_COORDS', 'message', 'Invalid location reading. Please try again.');
  END IF;

  -- Defensive mock location signal (risk flag — never auto-suspend!)
  IF COALESCE(p_is_mocked, false) THEN
    v_risk := array_append(v_risk, 'mock_location_indicator');
  END IF;

  -- Staleness check
  IF p_captured_at IS NOT NULL AND p_captured_at < v_now - make_interval(secs => COALESCE(v_global.max_location_age_seconds, 60)) THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
    VALUES (p_shop_id, v_uid, 'gps', 'stale', ROUND(COALESCE(p_accuracy_m, 0))::integer, array_append(v_risk, 'stale_gps'));
    RETURN jsonb_build_object(
      'success', true,
      'status', 'stale',
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'risk_signals', array_append(v_risk, 'stale_gps'),
      'message', 'Location reading is outdated. Please capture a fresh location.'
    );
  END IF;

  -- Poor GPS accuracy check
  IF p_accuracy_m IS NOT NULL AND p_accuracy_m > v_cfg.max_gps_accuracy_m THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
    VALUES (p_shop_id, v_uid, 'gps', 'poor_accuracy', ROUND(p_accuracy_m)::integer, array_append(v_risk, 'poor_accuracy'));
    RETURN jsonb_build_object(
      'success', true,
      'status', 'poor_accuracy',
      'accuracy_m', ROUND(p_accuracy_m)::integer,
      'max_accuracy_m', v_cfg.max_gps_accuracy_m,
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'message', 'GPS accuracy is low. Move near a window or retry verification.'
    );
  END IF;

  v_dist_m := public.haversine_distance_meters(p_lat, p_lng, v_shop.latitude, v_shop.longitude);
  v_rounded_m := GREATEST(0, ROUND(v_dist_m)::integer);

  IF v_rounded_m <= v_cfg.allowed_radius_m AND NOT COALESCE(p_is_mocked, false) THEN
    v_status := 'verified';
    v_event_result := 'verified';
    v_expires := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));
    v_message := 'Location verified.';
  ELSIF COALESCE(p_is_mocked, false) THEN
    v_status := 'unverified';
    v_event_result := 'mock_detected';
    v_message := 'Unable to verify physical location. Please use Salon QR Code or request owner approval.';
  ELSIF v_rounded_m <= v_cfg.warning_radius_m THEN
    v_status := 'warning';
    v_event_result := 'warning';
    v_message := 'You are near the edge of your salon zone (' || v_rounded_m || 'm).';
  ELSE
    v_status := 'outside';
    v_event_result := 'outside';
    v_message := 'You are outside your salon (' || v_rounded_m || 'm away).';
  END IF;

  -- Update active attendance session if one exists for this salon
  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  FOR UPDATE;

  IF FOUND THEN
    IF v_status = 'verified' THEN
      UPDATE public.staff_attendance_sessions
      SET verification_status = 'verified',
          verification_method = 'gps',
          last_distance_m = v_rounded_m,
          last_verified_at = v_now,
          verification_expires_at = v_expires,
          grace_started_at = NULL,
          outside_alert_sent_at = NULL,
          status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;
    ELSE
      v_grace_expires := COALESCE(v_sess.grace_started_at, v_now) + make_interval(mins => v_cfg.grace_period_minutes);
      UPDATE public.staff_attendance_sessions
      SET verification_status = CASE WHEN v_status = 'warning' THEN 'warning' ELSE 'outside' END,
          last_distance_m = v_rounded_m,
          grace_started_at = COALESCE(grace_started_at, v_now),
          status = CASE WHEN v_now >= v_grace_expires THEN 'outside_salon' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;

      -- Notify owner once per outside incident after grace period
      IF v_now >= v_grace_expires AND v_sess.outside_alert_sent_at IS NULL THEN
        UPDATE public.staff_attendance_sessions SET outside_alert_sent_at = v_now WHERE id = v_sess.id;
        INSERT INTO public.notifications (user_id, title, message, type, metadata)
        VALUES (
          v_shop.owner_id,
          'Trimly',
          'A checked-in staff member appears outside ' || v_shop.name || ' (' || v_rounded_m || 'm away).',
          'workforce_alert',
          jsonb_build_object('event_key', 'outside:' || v_sess.id::text || ':' || to_char(v_now, 'YYYY-MM-DD-HH24'), 'shop_id', p_shop_id)
        ) ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.location_verification_events (
    shop_id, user_id, attendance_session_id, method, result, approx_distance_m, accuracy_m, risk_signals
  ) VALUES (
    p_shop_id, v_uid, v_sess.id, 'gps', v_event_result, v_rounded_m,
    CASE WHEN p_accuracy_m IS NOT NULL THEN ROUND(p_accuracy_m)::integer ELSE NULL END,
    v_risk
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_status,
    'distance_m', v_rounded_m,
    'allowed_radius_m', v_cfg.allowed_radius_m,
    'warning_radius_m', v_cfg.warning_radius_m,
    'grace_expires_at', v_grace_expires,
    'verification_expires_at', v_expires,
    'risk_signals', v_risk,
    'message', v_message
  );
END;
$$;

-- ============================================================================
-- 7. SMART ATTENDANCE: CHECK-IN, CHECK-OUT (ALWAYS ALLOWED), BREAKS & GATE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_check_in(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_shop public.shops%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
  v_existing public.staff_attendance_sessions%ROWTYPE;
  v_verif JSONB;
  v_tz TEXT;
  v_local_date DATE;
  v_local_time TIME;
  v_late_min INTEGER := 0;
  v_sess_id UUID;
  v_approval public.staff_temp_access_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_existing
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.shop_id = p_shop_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'ALREADY_CHECKED_IN', 'message', 'You are already checked in.', 'session_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'SHIFT_ACTIVE_ELSEWHERE', 'message', 'Please check out from your other salon before checking in here.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  -- Check active temporary owner approval first
  SELECT * INTO v_approval
  FROM public.staff_temp_access_requests
  WHERE shop_id = p_shop_id AND user_id = v_uid AND status = 'approved' AND expires_at > v_now
  ORDER BY expires_at DESC
  LIMIT 1;

  IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
    v_verif := public.verify_staff_workplace_location(p_shop_id, p_lat, p_lng, p_accuracy_m, p_captured_at, p_is_mocked);
  ELSIF v_approval.id IS NOT NULL THEN
    v_verif := jsonb_build_object('success', true, 'status', 'temp_approved', 'verification_expires_at', v_approval.expires_at);
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'LOCATION_REQUIRED', 'message', 'Location verification is required to check in.');
  END IF;

  IF COALESCE((v_verif->>'status'), '') NOT IN ('verified', 'temp_approved') AND v_approval.id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'VERIFICATION_FAILED',
      'verification', v_verif,
      'message', COALESCE(v_verif->>'message', 'You must be inside your salon to check in.')
    );
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid ORDER BY created_at ASC LIMIT 1;

  v_tz := COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata');
  v_local_date := (timezone(v_tz, v_now))::date;
  v_local_time := (timezone(v_tz, v_now))::time;

  IF v_shop.opening_time IS NOT NULL AND v_local_time > v_shop.opening_time THEN
    v_late_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_local_time - v_shop.opening_time)) / 60)::integer);
  END IF;

  INSERT INTO public.staff_attendance_sessions (
    shop_id, user_id, professional_id, barber_id, attendance_date, status,
    check_in_at, late_arrival_minutes, verification_method, verification_status,
    last_distance_m, last_verified_at, verification_expires_at, active_approval_id, approved_by
  ) VALUES (
    p_shop_id, v_uid, v_prof_id, v_barber_id, v_local_date,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temporarily_approved' ELSE 'checked_in' END,
    v_now, v_late_min,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'owner_approval' ELSE 'gps' END,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temp_approved' ELSE 'verified' END,
    (v_verif->>'distance_m')::integer,
    v_now,
    COALESCE((v_verif->>'verification_expires_at')::timestamptz, v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360))),
    v_approval.id,
    v_approval.decided_by
  )
  RETURNING id INTO v_sess_id;

  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = true, membership_status = 'active' WHERE id = v_barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_sess_id,
    'check_in_at', v_now,
    'distance_m', (v_verif->>'distance_m')::integer,
    'message', 'Checked in successfully.'
  );
END;
$$;

-- Check-out is ALWAYS allowed from anywhere (protects active services!)
CREATE OR REPLACE FUNCTION public.staff_check_out(p_shop_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_break_mins INTEGER := 0;
  v_total_mins INTEGER := 0;
  v_work_mins INTEGER := 0;
  v_early_min INTEGER := 0;
  v_over_min INTEGER := 0;
  v_tz TEXT;
  v_local_time TIME;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid
    AND (p_shop_id IS NULL OR shop_id = p_shop_id)
    AND check_out_at IS NULL
  ORDER BY check_in_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_CHECKED_IN', 'message', 'No active check-in session found.');
  END IF;

  -- Preserve active in-chair services cleanly; warn instead of auto-cancelling
  IF EXISTS (
    SELECT 1 FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid AND q.shop_id = v_sess.shop_id AND q.status = 'in_service'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_SERVICE',
      'message', 'Please finish or hand over your active customer service before checking out.'
    );
  END IF;

  -- Auto-close any open break for this worker
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = v_sess.shop_id AND user_id = v_uid AND ended_at IS NULL;

  SELECT COALESCE(FLOOR(SUM(EXTRACT(EPOCH FROM (COALESCE(ended_at, v_now) - started_at)) / 60.0))::integer, 0)
  INTO v_break_mins
  FROM public.staff_breaks
  WHERE shop_id = v_sess.shop_id
    AND user_id = v_uid
    AND started_at >= v_sess.check_in_at;

  v_total_mins := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - v_sess.check_in_at)) / 60.0)::integer);
  v_work_mins := GREATEST(0, v_total_mins - v_break_mins);

  SELECT * INTO v_shop FROM public.shops WHERE id = v_sess.shop_id;
  v_tz := COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata');
  v_local_time := (timezone(v_tz, v_now))::time;

  IF v_shop.closing_time IS NOT NULL THEN
    IF v_local_time < v_shop.closing_time THEN
      v_early_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_shop.closing_time - v_local_time)) / 60.0)::integer);
    ELSE
      v_over_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_local_time - v_shop.closing_time)) / 60.0)::integer);
    END IF;
  END IF;

  UPDATE public.staff_attendance_sessions
  SET status = 'checked_out',
      check_out_at = v_now,
      total_break_minutes = v_break_mins,
      total_work_minutes = v_work_mins,
      early_departure_minutes = v_early_min,
      overtime_minutes = v_over_min,
      updated_at = v_now
  WHERE id = v_sess.id;

  IF v_sess.barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = false WHERE id = v_sess.barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'check_out_at', v_now,
    'total_work_minutes', v_work_mins,
    'total_break_minutes', v_break_mins,
    'message', 'Checked out successfully.'
  );
END;
$$;

-- Operational permission validator (callable inside RPCs and UI)
CREATE OR REPLACE FUNCTION public.validate_staff_operational_permission(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'UNAUTHENTICATED');
  END IF;
  IF public.is_shop_owner(p_shop_id) OR public.is_admin() THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'OWNER_OR_ADMIN');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_STAFF');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT COALESCE(v_global.geofencing_enabled, true) OR (FOUND AND NOT v_cfg.enabled) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'GEOFENCING_DISABLED');
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_CHECKED_IN', 'message', 'Please check in at your salon first.');
  END IF;

  IF v_sess.verification_expires_at IS NOT NULL AND v_sess.verification_expires_at > v_now THEN
    RETURN jsonb_build_object('allowed', true, 'reason', v_sess.verification_status, 'session_id', v_sess.id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff_temp_access_requests
    WHERE user_id = v_uid AND shop_id = p_shop_id AND status = 'approved' AND expires_at > v_now
  ) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'TEMP_APPROVED', 'session_id', v_sess.id);
  END IF;

  RETURN jsonb_build_object('allowed', false, 'reason', 'VERIFICATION_EXPIRED', 'message', 'Please verify your salon location again.');
END;
$$;

-- ============================================================================
-- 8. DYNAMIC 60-SECOND SALON ATTENDANCE QR (OWNER GENERATE / STAFF REDEEM)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_generate_attendance_qr(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_token TEXT;
  v_hash TEXT;
  v_exp TIMESTAMPTZ;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can generate this QR.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.qr_verification_enabled, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'QR verification is currently disabled.');
  END IF;

  UPDATE public.attendance_qr_sessions
  SET revoked_at = v_now
  WHERE shop_id = p_shop_id AND revoked_at IS NULL;

  v_token := 'TRATT-' || upper(encode(gen_random_bytes(12), 'hex'));
  v_hash := encode(digest(v_token, 'sha256'), 'hex');
  v_exp := v_now + make_interval(secs => COALESCE(v_global.qr_validity_seconds, 60));

  INSERT INTO public.attendance_qr_sessions (shop_id, token_hash, created_by, expires_at)
  VALUES (p_shop_id, v_hash, v_uid, v_exp)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'success', true,
    'qr_session_id', v_id,
    'token', v_token,
    'expires_at', v_exp,
    'validity_seconds', COALESCE(v_global.qr_validity_seconds, 60)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_redeem_attendance_qr(
  p_shop_id UUID,
  p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_hash TEXT := encode(digest(trim(COALESCE(p_token, '')), 'sha256'), 'hex');
  v_qr public.attendance_qr_sessions%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_exp TIMESTAMPTZ;
  v_shop public.shops%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'This QR code is not for your assigned salon.');
  END IF;

  SELECT * INTO v_qr
  FROM public.attendance_qr_sessions
  WHERE shop_id = p_shop_id AND token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND OR v_qr.revoked_at IS NOT NULL THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    RETURN jsonb_build_object('success', false, 'error', 'QR_INVALID', 'message', 'Invalid or revoked salon QR code.');
  END IF;

  IF v_qr.expires_at <= v_now THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_expired');
    RETURN jsonb_build_object('success', false, 'error', 'QR_EXPIRED', 'message', 'This QR code has expired. Please scan the latest code.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance_qr_redemptions WHERE qr_session_id = v_qr.id AND user_id = v_uid) THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_duplicate');
    RETURN jsonb_build_object('success', false, 'error', 'QR_DUPLICATE', 'message', 'You have already redeemed this QR code.');
  END IF;

  INSERT INTO public.attendance_qr_redemptions (qr_session_id, shop_id, user_id)
  VALUES (v_qr.id, p_shop_id, v_uid);

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_exp := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.staff_attendance_sessions
    SET verification_method = CASE WHEN verification_method = 'gps' THEN 'gps_qr' ELSE 'qr' END,
        verification_status = 'verified',
        last_verified_at = v_now,
        verification_expires_at = v_exp,
        grace_started_at = NULL,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
        updated_at = v_now
    WHERE id = v_sess.id;
  ELSE
    SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
    v_prof_id := public.ensure_professional_profile_for_user(v_uid);
    SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid LIMIT 1;

    INSERT INTO public.staff_attendance_sessions (
      shop_id, user_id, professional_id, barber_id, attendance_date,
      status, check_in_at, verification_method, verification_status,
      last_verified_at, verification_expires_at
    ) VALUES (
      p_shop_id, v_uid, v_prof_id, v_barber_id,
      (timezone(COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata'), v_now))::date,
      'checked_in', v_now, 'qr', 'verified', v_now, v_exp
    );
  END IF;

  INSERT INTO public.location_verification_events (shop_id, user_id, attendance_session_id, method, result)
  VALUES (p_shop_id, v_uid, v_sess.id, 'qr', 'verified');

  RETURN jsonb_build_object(
    'success', true,
    'verification_expires_at', v_exp,
    'message', 'Salon QR verified successfully.'
  );
END;
$$;

-- ============================================================================
-- 9. TEMPORARY OWNER APPROVALS & ATTENDANCE CORRECTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_request_temp_access(
  p_shop_id UUID,
  p_reason_category TEXT,
  p_details TEXT DEFAULT NULL,
  p_approx_distance_m INTEGER DEFAULT NULL,
  p_requested_minutes INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_prof_id UUID;
  v_shop public.shops%ROWTYPE;
  v_mins INTEGER;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.temp_approval_enabled, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'Temporary approvals are disabled.');
  END IF;

  v_mins := LEAST(COALESCE(v_global.max_temp_approval_minutes, 120), GREATEST(15, COALESCE(p_requested_minutes, 30)));
  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;

  INSERT INTO public.staff_temp_access_requests (
    shop_id, user_id, professional_id, reason_category, details, approx_distance_m, requested_minutes
  ) VALUES (
    p_shop_id, v_uid, v_prof_id, p_reason_category, NULLIF(left(trim(COALESCE(p_details, '')), 400), ''), p_approx_distance_m, v_mins
  )
  RETURNING id INTO v_id;

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    'Trimly',
    'Temporary attendance access requested for ' || v_shop.name || ' (' || v_mins || ' min).',
    'workforce_alert',
    jsonb_build_object('event_key', 'temp_req:' || v_id::text, 'shop_id', p_shop_id)
  ) ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_id, 'message', 'Approval request sent to your salon owner.');
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_decide_temp_access(
  p_request_id UUID,
  p_decision TEXT,
  p_approved_minutes INTEGER DEFAULT 30,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_temp_access_requests%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_mins INTEGER;
  v_exp TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  SELECT * INTO v_req FROM public.staff_temp_access_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Request not found.');
  END IF;
  IF v_req.user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'SELF_APPROVAL_BLOCKED', 'message', 'You cannot approve your own request.');
  END IF;
  IF NOT (public.is_shop_owner(v_req.shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can decide this request.');
  END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_DECISION', 'message', 'Invalid decision.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_mins := LEAST(COALESCE(v_global.max_temp_approval_minutes, 120), GREATEST(15, COALESCE(p_approved_minutes, v_req.requested_minutes)));
  v_exp := CASE WHEN p_decision = 'approved' THEN v_now + make_interval(mins => v_mins) ELSE v_now END;

  UPDATE public.staff_temp_access_requests
  SET status = p_decision,
      approved_minutes = CASE WHEN p_decision = 'approved' THEN v_mins ELSE approved_minutes END,
      decision_reason = NULLIF(left(trim(COALESCE(p_reason, '')), 300), ''),
      decided_by = v_uid,
      decided_at = v_now,
      expires_at = v_exp
  WHERE id = p_request_id;

  IF p_decision = 'approved' THEN
    UPDATE public.staff_attendance_sessions
    SET verification_status = 'temp_approved',
        verification_method = 'owner_approval',
        verification_expires_at = v_exp,
        active_approval_id = p_request_id,
        approved_by = v_uid,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'temporarily_approved' ELSE status END,
        updated_at = v_now
    WHERE user_id = v_req.user_id AND shop_id = v_req.shop_id AND check_out_at IS NULL;
  ELSIF p_decision = 'revoked' THEN
    UPDATE public.staff_attendance_sessions
    SET verification_expires_at = v_now,
        verification_status = 'unverified',
        status = 'location_unverified',
        updated_at = v_now
    WHERE active_approval_id = p_request_id AND check_out_at IS NULL;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'TEMP_ACCESS_' || upper(p_decision), 'staff_temp_access_requests', p_request_id::text, jsonb_build_object(
    'shop_id', v_req.shop_id, 'staff_user_id', v_req.user_id, 'approved_minutes', v_mins, 'reason', p_reason
  ));

  RETURN jsonb_build_object('success', true, 'status', p_decision, 'expires_at', v_exp);
END;
$$;

-- ============================================================================
-- 10. STAFF MY ATTENDANCE, OWNER DASHBOARD & ADMIN WORKFORCE CONTROL RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_attendance_summary(p_month TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_month_start DATE;
  v_month_end DATE;
  v_shop_id UUID;
  v_tz TEXT := 'Asia/Kolkata';
  v_weekly_holidays INTEGER[] := '{}';
  v_holidays JSONB := '[]'::jsonb;
  v_today JSONB;
  v_sessions JSONB := '[]'::jsonb;
  v_corrections JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  SELECT ss.shop_id, COALESCE(NULLIF(trim(sh.timezone), ''), 'Asia/Kolkata'), COALESCE(sh.weekly_holidays, '{}'::integer[])
  INTO v_shop_id, v_tz, v_weekly_holidays
  FROM public.shop_staff ss
  JOIN public.shops sh ON sh.id = ss.shop_id
  WHERE ss.user_id = v_uid
  ORDER BY ss.created_at DESC
  LIMIT 1;

  v_month_start := COALESCE(
    CASE WHEN p_month ~ '^[0-9]{4}-[0-9]{2}$' THEN to_date(p_month || '-01', 'YYYY-MM-DD') ELSE NULL END,
    date_trunc('month', timezone(v_tz, now()))::date
  );
  v_month_end := (v_month_start + interval '1 month' - interval '1 day')::date;

  SELECT to_jsonb(s) INTO v_today
  FROM (
    SELECT * FROM public.staff_attendance_sessions
    WHERE user_id = v_uid
    ORDER BY (check_out_at IS NULL) DESC, check_in_at DESC
    LIMIT 1
  ) s;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_sessions
  FROM (
    SELECT
      a.id, a.attendance_date, a.status, a.check_in_at, a.check_out_at,
      a.total_break_minutes, a.total_work_minutes, a.late_arrival_minutes,
      a.early_departure_minutes, a.overtime_minutes, a.verification_method,
      a.verification_status, sh.name AS shop_name
    FROM public.staff_attendance_sessions a
    JOIN public.shops sh ON sh.id = a.shop_id
    WHERE a.user_id = v_uid
      AND a.attendance_date BETWEEN v_month_start AND v_month_end
    ORDER BY a.attendance_date DESC, a.check_in_at DESC
  ) r;

  IF v_shop_id IS NOT NULL THEN
    BEGIN
      SELECT COALESCE(jsonb_agg(holiday_date::text), '[]'::jsonb) INTO v_holidays
      FROM public.shop_holidays
      WHERE shop_id = v_shop_id AND holiday_date BETWEEN v_month_start AND v_month_end;
    EXCEPTION WHEN undefined_table THEN
      v_holidays := '[]'::jsonb;
    END;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb), '[]'::jsonb) INTO v_corrections
  FROM (
    SELECT id, attendance_session_id, requested_check_in_at, requested_check_out_at, reason, status, decision_reason, created_at
    FROM public.attendance_correction_requests
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 20
  ) c;

  RETURN jsonb_build_object(
    'success', true,
    'timezone', v_tz,
    'month', to_char(v_month_start, 'YYYY-MM'),
    'weekly_holidays', to_jsonb(v_weekly_holidays),
    'holidays', v_holidays,
    'today', v_today,
    'sessions', v_sessions,
    'corrections', v_corrections
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.request_attendance_correction(
  p_session_id UUID,
  p_requested_check_in TIMESTAMPTZ,
  p_requested_check_out TIMESTAMPTZ,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sess public.staff_attendance_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  SELECT * INTO v_sess FROM public.staff_attendance_sessions WHERE id = p_session_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Attendance record not found.');
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'REASON_REQUIRED', 'message', 'Please explain the correction needed.');
  END IF;

  INSERT INTO public.attendance_correction_requests (
    attendance_session_id, shop_id, user_id, requested_check_in_at, requested_check_out_at, reason
  ) VALUES (
    p_session_id, v_sess.shop_id, v_uid, p_requested_check_in, p_requested_check_out, trim(p_reason)
  );
  RETURN jsonb_build_object('success', true, 'message', 'Correction request submitted for owner review.');
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_get_workforce_dashboard(
  p_shop_id UUID,
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_from DATE := COALESCE(p_date_from, CURRENT_DATE - 7);
  v_to DATE := COALESCE(p_date_to, CURRENT_DATE);
  v_pending_approvals JSONB := '[]'::jsonb;
  v_pending_corrections JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_live_counts JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT FOUND THEN
    v_cfg.shop_id := p_shop_id;
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.recheck_interval_minutes := COALESCE(v_global.recheck_interval_minutes, 5);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  SELECT jsonb_build_object(
    'total_staff', (SELECT COUNT(*)::integer FROM public.shop_staff WHERE shop_id = p_shop_id),
    'checked_in', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL),
    'available', (SELECT COUNT(*)::integer FROM public.barbers WHERE shop_id = p_shop_id AND is_active = true AND COALESCE(membership_status, 'active') <> 'former'),
    'on_break', (SELECT COUNT(*)::integer FROM public.staff_breaks WHERE shop_id = p_shop_id AND ended_at IS NULL),
    'outside_salon', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL AND verification_status = 'outside'),
    'pending_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE shop_id = p_shop_id AND status = 'pending'),
    'checked_out_today', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND attendance_date = CURRENT_DATE AND check_out_at IS NOT NULL)
  ) INTO v_live_counts;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_pending_approvals
  FROM (
    SELECT
      t.id, t.user_id, p.full_name AS worker_name, p.avatar_url,
      pp.professional_code AS worker_id, t.reason_category, t.details,
      t.approx_distance_m, t.requested_minutes, t.status, t.expires_at, t.created_at
    FROM public.staff_temp_access_requests t
    JOIN public.profiles p ON p.id = t.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = t.professional_id
    WHERE t.shop_id = p_shop_id AND t.status IN ('pending', 'approved')
    ORDER BY (t.status = 'pending') DESC, t.created_at DESC
    LIMIT 30
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb), '[]'::jsonb) INTO v_pending_corrections
  FROM (
    SELECT
      cr.id, cr.attendance_session_id, p.full_name AS worker_name,
      cr.requested_check_in_at, cr.requested_check_out_at, cr.reason, cr.status, cr.created_at
    FROM public.attendance_correction_requests cr
    JOIN public.profiles p ON p.id = cr.user_id
    WHERE cr.shop_id = p_shop_id AND cr.status = 'pending'
    ORDER BY cr.created_at DESC
    LIMIT 20
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT
      a.id, p.full_name AS worker_name, pp.professional_code AS worker_id,
      a.attendance_date, a.check_in_at, a.check_out_at,
      a.total_work_minutes, a.total_break_minutes,
      a.late_arrival_minutes, a.early_departure_minutes, a.overtime_minutes,
      a.verification_method, a.verification_status, a.status
    FROM public.staff_attendance_sessions a
    JOIN public.profiles p ON p.id = a.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = a.professional_id
    WHERE a.shop_id = p_shop_id
      AND a.attendance_date BETWEEN v_from AND v_to
    ORDER BY a.attendance_date DESC, a.check_in_at DESC
    LIMIT 200
  ) h;

  RETURN jsonb_build_object(
    'success', true,
    'settings', to_jsonb(v_cfg),
    'limits', jsonb_build_object(
      'min_radius_m', COALESCE(v_global.min_allowed_radius_m, 50),
      'max_radius_m', COALESCE(v_global.max_allowed_radius_m, 500),
      'max_temp_approval_minutes', COALESCE(v_global.max_temp_approval_minutes, 120),
      'allow_owner_configuration', COALESCE(v_global.allow_owner_configuration, true)
    ),
    'live', v_live_counts,
    'approvals', v_pending_approvals,
    'corrections', v_pending_corrections,
    'history', v_history
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_update_geofencing_settings(
  p_shop_id UUID,
  p_enabled BOOLEAN,
  p_allowed_radius_m INTEGER,
  p_warning_radius_m INTEGER,
  p_grace_period_minutes INTEGER,
  p_max_gps_accuracy_m INTEGER,
  p_qr_verification_enabled BOOLEAN,
  p_qr_fallback_enabled BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can update these settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.allow_owner_configuration, true) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'LOCKED_BY_ADMIN', 'message', 'Location settings are managed by platform administrators.');
  END IF;
  IF p_allowed_radius_m < COALESCE(v_global.min_allowed_radius_m, 50) OR p_allowed_radius_m > COALESCE(v_global.max_allowed_radius_m, 500) THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_RADIUS', 'message', 'Allowed radius must be within platform limits (50–500 m).');
  END IF;
  IF p_warning_radius_m < p_allowed_radius_m THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_WARNING', 'message', 'Warning radius must be greater than or equal to the allowed radius.');
  END IF;

  INSERT INTO public.salon_geofencing_settings (
    shop_id, enabled, allowed_radius_m, warning_radius_m,
    grace_period_minutes, max_gps_accuracy_m, qr_verification_enabled,
    qr_fallback_enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, p_enabled, p_allowed_radius_m, p_warning_radius_m,
    LEAST(60, GREATEST(1, p_grace_period_minutes)),
    LEAST(200, GREATEST(10, p_max_gps_accuracy_m)),
    p_qr_verification_enabled, p_qr_fallback_enabled, v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    allowed_radius_m = EXCLUDED.allowed_radius_m,
    warning_radius_m = EXCLUDED.warning_radius_m,
    grace_period_minutes = EXCLUDED.grace_period_minutes,
    max_gps_accuracy_m = EXCLUDED.max_gps_accuracy_m,
    qr_verification_enabled = EXCLUDED.qr_verification_enabled,
    qr_fallback_enabled = EXCLUDED.qr_fallback_enabled,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  RETURN jsonb_build_object('success', true, 'message', 'Location and attendance settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_workforce_control()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_global public.workforce_global_settings%ROWTYPE;
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('workforce.view')
    OR public.has_admin_permission('workforce.analytics')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  RETURN jsonb_build_object(
    'success', true,
    'can_configure', (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')),
    'settings', to_jsonb(v_global),
    'analytics', jsonb_build_object(
      'salons_with_geofencing', (SELECT COUNT(*)::integer FROM public.salon_geofencing_settings WHERE enabled = true),
      'checked_in_staff', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE check_out_at IS NULL),
      'gps_passed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'gps_failed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result IN ('outside', 'poor_accuracy', 'stale', 'mock_detected') AND created_at >= now() - interval '30 days'),
      'qr_verifications', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'qr' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'temp_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE status = 'approved' AND created_at >= now() - interval '30 days'),
      'suspicious_events', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE array_length(risk_signals, 1) > 0 AND created_at >= now() - interval '30 days'),
      'salons_missing_gps', (SELECT COUNT(*)::integer FROM public.shops WHERE status = 'approved' AND (latitude IS NULL OR longitude IS NULL))
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_workforce_global_settings(p_settings JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_allowed INTEGER;
  v_warn INTEGER;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;

  v_allowed := LEAST(500, GREATEST(50, COALESCE((p_settings->>'default_allowed_radius_m')::integer, 100)));
  v_warn := GREATEST(v_allowed, COALESCE((p_settings->>'default_warning_radius_m')::integer, 150));

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = COALESCE((p_settings->>'geofencing_enabled')::boolean, geofencing_enabled),
      default_allowed_radius_m = v_allowed,
      default_warning_radius_m = v_warn,
      default_grace_period_minutes = LEAST(60, GREATEST(1, COALESCE((p_settings->>'default_grace_period_minutes')::integer, default_grace_period_minutes))),
      max_gps_accuracy_m = LEAST(200, GREATEST(10, COALESCE((p_settings->>'max_gps_accuracy_m')::integer, max_gps_accuracy_m))),
      qr_verification_enabled = COALESCE((p_settings->>'qr_verification_enabled')::boolean, qr_verification_enabled),
      qr_validity_seconds = LEAST(300, GREATEST(30, COALESCE((p_settings->>'qr_validity_seconds')::integer, qr_validity_seconds))),
      temp_approval_enabled = COALESCE((p_settings->>'temp_approval_enabled')::boolean, temp_approval_enabled),
      max_temp_approval_minutes = LEAST(480, GREATEST(15, COALESCE((p_settings->>'max_temp_approval_minutes')::integer, max_temp_approval_minutes))),
      allow_owner_configuration = COALESCE((p_settings->>'allow_owner_configuration')::boolean, allow_owner_configuration),
      suspicious_alerts_enabled = COALESCE((p_settings->>'suspicious_alerts_enabled')::boolean, suspicious_alerts_enabled),
      location_retention_days = LEAST(365, GREATEST(7, COALESCE((p_settings->>'location_retention_days')::integer, location_retention_days))),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'WORKFORCE_SETTINGS_UPDATED', 'workforce_global_settings', '1', p_settings);

  RETURN jsonb_build_object('success', true, 'message', 'Platform workforce settings updated.');
END;
$$;

-- ============================================================================
-- 11. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.verify_staff_workplace_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_staff_workplace_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_check_in(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_in(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_check_out(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_out(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.validate_staff_operational_permission(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_staff_operational_permission(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_generate_attendance_qr(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_generate_attendance_qr(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_request_temp_access(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_request_temp_access(UUID, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_decide_temp_access(UUID, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_decide_temp_access(UUID, TEXT, INTEGER, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_attendance_summary(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_attendance_summary(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.request_attendance_correction(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_attendance_correction(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_get_workforce_dashboard(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_get_workforce_dashboard(UUID, DATE, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_workforce_control() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_workforce_control() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_workforce_global_settings(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_workforce_global_settings(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_decide_attendance_correction(
  p_correction_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_cr public.attendance_correction_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  SELECT * INTO v_cr FROM public.attendance_correction_requests WHERE id = p_correction_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Correction request not found.');
  END IF;
  IF v_cr.user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'SELF_APPROVAL_BLOCKED', 'message', 'You cannot approve your own correction.');
  END IF;
  IF NOT (public.is_shop_owner(v_cr.shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can review corrections.');
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_DECISION', 'message', 'Invalid decision.');
  END IF;

  UPDATE public.attendance_correction_requests
  SET status = p_decision,
      decision_reason = NULLIF(left(trim(COALESCE(p_reason, '')), 300), ''),
      decided_by = v_uid,
      decided_at = v_now
  WHERE id = p_correction_id;

  IF p_decision = 'approved' THEN
    UPDATE public.staff_attendance_sessions
    SET check_in_at = COALESCE(v_cr.requested_check_in_at, check_in_at),
        check_out_at = COALESCE(v_cr.requested_check_out_at, check_out_at),
        updated_at = v_now
    WHERE id = v_cr.attendance_session_id;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'ATTENDANCE_CORRECTION_' || upper(p_decision), 'attendance_correction_requests', p_correction_id::text, jsonb_build_object(
    'session_id', v_cr.attendance_session_id,
    'staff_user_id', v_cr.user_id,
    'requested_check_in_at', v_cr.requested_check_in_at,
    'requested_check_out_at', v_cr.requested_check_out_at,
    'reason', p_reason
  ));

  RETURN jsonb_build_object('success', true, 'status', p_decision);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_decide_attendance_correction(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_decide_attendance_correction(UUID, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
