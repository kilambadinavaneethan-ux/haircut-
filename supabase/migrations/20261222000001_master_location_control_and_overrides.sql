-- Trimly Centralized Master Staff Location Restriction Switch, Feature Toggles,
-- Individual Salon Overrides, Settings Change History & Realtime Sync
-- Migration: 20261222000001_master_location_control_and_overrides.sql
--
-- Reuses: workforce_global_settings, salon_geofencing_settings, staff_attendance_sessions,
--         location_verification_events, attendance_qr_sessions, staff_temp_access_requests,
--         shops, profiles, audit_logs, admin_role_permissions.
-- Security: ONLY super_admin can toggle global master switch (geofencing_enabled) or reset
--           defaults. All errors fail closed (UI never treats errors as Master OFF).
--           Settings change history is retained even when location_audit_logs_enabled = false.
--           Customer App discovery/maps untouched. Existing attendance records preserved.

-- ============================================================================
-- 1. EXTEND workforce_global_settings WITH ALL INDIVIDUAL FEATURE SWITCHES
-- ============================================================================
ALTER TABLE public.workforce_global_settings
  ADD COLUMN IF NOT EXISTS gps_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_attendance_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS mock_location_detection_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_reverification_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS outside_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS location_audit_logs_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS default_temp_approval_minutes INTEGER NOT NULL DEFAULT 30;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workforce_global_default_temp_mins_chk'
  ) THEN
    ALTER TABLE public.workforce_global_settings
      ADD CONSTRAINT workforce_global_default_temp_mins_chk
      CHECK (default_temp_approval_minutes BETWEEN 15 AND 480);
  END IF;
END $$;

-- ============================================================================
-- 2. EXTEND salon_geofencing_settings WITH 3-STATE INDIVIDUAL SALON OVERRIDE
-- ============================================================================
ALTER TABLE public.salon_geofencing_settings
  ADD COLUMN IF NOT EXISTS override_mode TEXT NOT NULL DEFAULT 'global';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'salon_geo_override_mode_chk'
  ) THEN
    ALTER TABLE public.salon_geofencing_settings
      ADD CONSTRAINT salon_geo_override_mode_chk
      CHECK (override_mode IN ('global', 'enabled', 'disabled'));
  END IF;
END $$;

-- Backfill override_mode safely for any existing rows (preserve disabled rows)
UPDATE public.salon_geofencing_settings
SET override_mode = CASE WHEN enabled = false THEN 'disabled' ELSE 'global' END
WHERE override_mode IS NULL;

-- ============================================================================
-- 3. ALLOW MANUAL ATTENDANCE WHEN MASTER SWITCH / OVERRIDE IS OFF
-- ============================================================================
ALTER TABLE public.staff_attendance_sessions
  DROP CONSTRAINT IF EXISTS staff_attendance_sessions_verification_method_check;
ALTER TABLE public.staff_attendance_sessions
  ADD CONSTRAINT staff_attendance_sessions_verification_method_check
  CHECK (verification_method IN ('gps', 'qr', 'owner_approval', 'gps_qr', 'manual'));

ALTER TABLE public.staff_attendance_sessions
  DROP CONSTRAINT IF EXISTS staff_attendance_sessions_verification_status_check;
ALTER TABLE public.staff_attendance_sessions
  ADD CONSTRAINT staff_attendance_sessions_verification_status_check
  CHECK (verification_status IN (
    'verified', 'warning', 'outside', 'unverified', 'temp_approved',
    'missing_shop_location', 'manual', 'restriction_off'
  ));

-- ============================================================================
-- 4. IMMUTABLE ADMINISTRATIVE SETTINGS CHANGE HISTORY
--    (Always retained even when location_audit_logs_enabled = false)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.workforce_settings_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_name TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('global', 'salon')),
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  shop_name TEXT,
  setting_name TEXT NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_wf_settings_hist_created
  ON public.workforce_settings_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wf_settings_hist_shop
  ON public.workforce_settings_history(shop_id, created_at DESC)
  WHERE shop_id IS NOT NULL;

ALTER TABLE public.workforce_settings_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.workforce_settings_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.workforce_settings_history TO authenticated;

DROP POLICY IF EXISTS wf_settings_hist_read ON public.workforce_settings_history;
CREATE POLICY wf_settings_hist_read ON public.workforce_settings_history
  FOR SELECT TO authenticated USING (
    public.is_admin()
    OR public.has_admin_permission('workforce.view')
    OR public.has_admin_permission('audit.view')
    OR (shop_id IS NOT NULL AND public.is_shop_owner(shop_id))
  );

-- ============================================================================
-- 5. ENABLE SUPABASE REALTIME FOR SETTINGS TABLES (SAFE / IDEMPOTENT)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.workforce_global_settings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.salon_geofencing_settings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- ============================================================================
-- 6. EFFECTIVE WORKFORCE POLICY RESOLVER (SINGLE SOURCE OF TRUTH)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_effective_workforce_settings(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_has_cfg BOOLEAN := false;
  v_override_mode TEXT := 'global';
  v_effective_enabled BOOLEAN;
  v_effective_reason TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  IF p_shop_id IS NULL OR NOT (
    public.is_shop_staff(p_shop_id)
    OR public.is_shop_owner(p_shop_id)
    OR public.is_admin()
    OR public.has_admin_permission('workforce.view')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_MISSING');
  END IF;

  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  v_has_cfg := FOUND;
  IF v_has_cfg THEN
    v_override_mode := COALESCE(v_cfg.override_mode, CASE WHEN v_cfg.enabled = false THEN 'disabled' ELSE 'global' END);
  END IF;

  -- Global Master OFF ALWAYS overrides every individual salon override
  IF NOT COALESCE(v_global.geofencing_enabled, true) THEN
    v_effective_enabled := false;
    v_effective_reason := 'global_master_off';
  ELSIF v_override_mode = 'disabled' THEN
    v_effective_enabled := false;
    v_effective_reason := 'salon_override_disabled';
  ELSIF v_override_mode = 'enabled' THEN
    v_effective_enabled := true;
    v_effective_reason := 'salon_override_enabled';
  ELSE
    v_effective_enabled := true;
    v_effective_reason := 'global_master_on';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'global_master_enabled', COALESCE(v_global.geofencing_enabled, true),
    'override_mode', v_override_mode,
    'effective_enabled', v_effective_enabled,
    'effective_reason', v_effective_reason,
    'gps_verification_enabled', COALESCE(v_global.gps_verification_enabled, true),
    'qr_verification_enabled', COALESCE(v_global.qr_verification_enabled, true) AND (NOT v_has_cfg OR COALESCE(v_cfg.qr_verification_enabled, true)),
    'qr_fallback_enabled', CASE WHEN v_has_cfg THEN COALESCE(v_cfg.qr_fallback_enabled, false) ELSE false END,
    'auto_attendance_enabled', COALESCE(v_global.auto_attendance_enabled, true),
    'mock_location_detection_enabled', COALESCE(v_global.mock_location_detection_enabled, true),
    'temp_approval_enabled', COALESCE(v_global.temp_approval_enabled, true),
    'allow_owner_configuration', COALESCE(v_global.allow_owner_configuration, true),
    'auto_reverification_enabled', COALESCE(v_global.auto_reverification_enabled, true),
    'outside_notifications_enabled', COALESCE(v_global.outside_notifications_enabled, true),
    'location_audit_logs_enabled', COALESCE(v_global.location_audit_logs_enabled, true),
    'allowed_radius_m', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.allowed_radius_m ELSE COALESCE(v_global.default_allowed_radius_m, 100) END,
    'warning_radius_m', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.warning_radius_m ELSE COALESCE(v_global.default_warning_radius_m, 150) END,
    'grace_period_minutes', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.grace_period_minutes ELSE COALESCE(v_global.default_grace_period_minutes, 5) END,
    'max_gps_accuracy_m', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.max_gps_accuracy_m ELSE COALESCE(v_global.max_gps_accuracy_m, 50) END,
    'recheck_interval_minutes', COALESCE(v_global.recheck_interval_minutes, 5),
    'default_temp_approval_minutes', COALESCE(v_global.default_temp_approval_minutes, 30),
    'max_temp_approval_minutes', COALESCE(v_global.max_temp_approval_minutes, 120),
    'qr_validity_seconds', COALESCE(v_global.qr_validity_seconds, 60),
    'updated_at', GREATEST(v_global.updated_at, COALESCE(v_cfg.updated_at, v_global.updated_at))
  );
END;
$$;

-- ============================================================================
-- 7. UPDATE LOCATION VERIFICATION, CHECK-IN, QR & OPERATIONAL GATE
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
  v_eff JSONB;
  v_global public.workforce_global_settings%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_dist_m DOUBLE PRECISION;
  v_rounded_m INTEGER;
  v_allowed_m INTEGER;
  v_warning_m INTEGER;
  v_grace_m INTEGER;
  v_max_acc_m INTEGER;
  v_mock_on BOOLEAN;
  v_notify_on BOOLEAN;
  v_audit_on BOOLEAN;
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

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', COALESCE(v_eff->>'error', 'SETTINGS_ERROR'), 'message', 'Unable to load location verification settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Salon not found.');
  END IF;

  v_allowed_m := COALESCE((v_eff->>'allowed_radius_m')::integer, 100);
  v_warning_m := COALESCE((v_eff->>'warning_radius_m')::integer, 150);
  v_grace_m := COALESCE((v_eff->>'grace_period_minutes')::integer, 5);
  v_max_acc_m := COALESCE((v_eff->>'max_gps_accuracy_m')::integer, 50);
  v_mock_on := COALESCE((v_eff->>'mock_location_detection_enabled')::boolean, true);
  v_notify_on := COALESCE((v_eff->>'outside_notifications_enabled')::boolean, true);
  v_audit_on := COALESCE((v_eff->>'location_audit_logs_enabled')::boolean, true);

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'verified',
      'geofencing_disabled', true,
      'override_reason', v_eff->>'effective_reason',
      'distance_m', NULL,
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'Location restrictions are currently disabled.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'gps_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'unverified',
      'gps_disabled', true,
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'GPS verification is disabled. Please scan the Salon QR code or request owner approval.'
    );
  END IF;

  IF v_shop.latitude IS NULL OR v_shop.longitude IS NULL THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'gps', 'missing_shop_location');
    END IF;
    IF v_notify_on THEN
      INSERT INTO public.notifications (user_id, title, message, type, metadata)
      VALUES (
        v_shop.owner_id,
        'Trimly',
        'Salon location has not been configured for ' || v_shop.name || '. Please pin your salon on the map for staff GPS verification.',
        'workforce_alert',
        jsonb_build_object('event_key', 'missing_gps:' || p_shop_id::text || ':' || to_char(v_now, 'YYYY-MM-DD'), 'shop_id', p_shop_id)
      ) ON CONFLICT DO NOTHING;
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'status', 'missing_shop_location',
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'Salon location has not been configured.'
    );
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_COORDS', 'message', 'Invalid location reading. Please try again.');
  END IF;

  IF v_mock_on AND COALESCE(p_is_mocked, false) THEN
    v_risk := array_append(v_risk, 'mock_location_indicator');
  END IF;

  IF p_captured_at IS NOT NULL AND p_captured_at < v_now - make_interval(secs => COALESCE(v_global.max_location_age_seconds, 60)) THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
      VALUES (p_shop_id, v_uid, 'gps', 'stale', ROUND(COALESCE(p_accuracy_m, 0))::integer, array_append(v_risk, 'stale_gps'));
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'status', 'stale',
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'risk_signals', array_append(v_risk, 'stale_gps'),
      'message', 'Location reading is outdated. Please capture a fresh location.'
    );
  END IF;

  IF p_accuracy_m IS NOT NULL AND p_accuracy_m > v_max_acc_m THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
      VALUES (p_shop_id, v_uid, 'gps', 'poor_accuracy', ROUND(p_accuracy_m)::integer, array_append(v_risk, 'poor_accuracy'));
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'status', 'poor_accuracy',
      'accuracy_m', ROUND(p_accuracy_m)::integer,
      'max_accuracy_m', v_max_acc_m,
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'GPS accuracy is low. Move near a window or retry verification.'
    );
  END IF;

  v_dist_m := public.haversine_distance_meters(p_lat, p_lng, v_shop.latitude, v_shop.longitude);
  v_rounded_m := GREATEST(0, ROUND(v_dist_m)::integer);

  IF v_mock_on AND COALESCE(p_is_mocked, false) THEN
    v_status := 'unverified';
    v_event_result := 'mock_detected';
    v_message := 'Unable to verify physical location. Please use Salon QR Code or request owner approval.';
  ELSIF v_rounded_m <= v_allowed_m THEN
    v_status := 'verified';
    v_event_result := 'verified';
    v_expires := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));
    v_message := 'Location verified.';
  ELSIF v_rounded_m <= v_warning_m THEN
    v_status := 'warning';
    v_event_result := 'warning';
    v_message := 'You are near the edge of your salon zone (' || v_rounded_m || 'm).';
  ELSE
    v_status := 'outside';
    v_event_result := 'outside';
    v_message := 'You are outside your salon (' || v_rounded_m || 'm away).';
  END IF;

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
      v_grace_expires := COALESCE(v_sess.grace_started_at, v_now) + make_interval(mins => v_grace_m);
      UPDATE public.staff_attendance_sessions
      SET verification_status = CASE WHEN v_status = 'warning' THEN 'warning' ELSE 'outside' END,
          last_distance_m = v_rounded_m,
          grace_started_at = COALESCE(grace_started_at, v_now),
          status = CASE WHEN v_now >= v_grace_expires THEN 'outside_salon' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;

      IF v_notify_on AND v_now >= v_grace_expires AND v_sess.outside_alert_sent_at IS NULL THEN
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

  IF v_audit_on THEN
    INSERT INTO public.location_verification_events (
      shop_id, user_id, attendance_session_id, method, result, approx_distance_m, accuracy_m, risk_signals
    ) VALUES (
      p_shop_id, v_uid, v_sess.id, 'gps', v_event_result, v_rounded_m,
      CASE WHEN p_accuracy_m IS NOT NULL THEN ROUND(p_accuracy_m)::integer ELSE NULL END,
      v_risk
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'status', v_status,
    'distance_m', v_rounded_m,
    'allowed_radius_m', v_allowed_m,
    'warning_radius_m', v_warning_m,
    'grace_expires_at', v_grace_expires,
    'verification_expires_at', v_expires,
    'risk_signals', v_risk,
    'message', v_message
  );
END;
$$;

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
  v_eff JSONB;
  v_effective_enabled BOOLEAN;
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
  v_method TEXT := 'gps';
  v_vstatus TEXT := 'verified';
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

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_ERROR', 'message', 'Unable to verify attendance settings. Please try again.');
  END IF;
  v_effective_enabled := COALESCE((v_eff->>'effective_enabled')::boolean, true);

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  IF NOT v_effective_enabled THEN
    -- Manual attendance allowed when Master OFF or salon override Disabled
    v_method := 'manual';
    v_vstatus := 'restriction_off';
    v_verif := jsonb_build_object('success', true, 'status', 'verified', 'distance_m', NULL);
  ELSE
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

    v_method := CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'owner_approval' ELSE 'gps' END;
    v_vstatus := CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temp_approved' ELSE 'verified' END;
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
    CASE WHEN v_vstatus = 'temp_approved' THEN 'temporarily_approved' ELSE 'checked_in' END,
    v_now, v_late_min, v_method, v_vstatus,
    (v_verif->>'distance_m')::integer,
    v_now,
    CASE
      WHEN NOT v_effective_enabled THEN v_now + interval '24 hours'
      ELSE COALESCE((v_verif->>'verification_expires_at')::timestamptz, v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360)))
    END,
    v_approval.id,
    v_approval.decided_by
  )
  RETURNING id INTO v_sess_id;

  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = true, membership_status = 'active'
    WHERE id = v_barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_sess_id,
    'check_in_at', v_now,
    'verification_method', v_method,
    'distance_m', (v_verif->>'distance_m')::integer,
    'message', CASE WHEN v_method = 'manual' THEN 'Checked in manually.' ELSE 'Checked in successfully.' END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_staff_operational_permission(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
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

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'SETTINGS_ERROR', 'message', 'Unable to verify location policy.');
  END IF;

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', COALESCE(v_eff->>'effective_reason', 'RESTRICTION_DISABLED'));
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
-- 8. UPDATE ADMIN WORKFORCE CONTROL RPCs (STRICT SUPER_ADMIN MASTER SWITCH,
--    SALON OVERRIDES, RESET DEFAULTS & CHANGE HISTORY)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_get_workforce_control()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_global public.workforce_global_settings%ROWTYPE;
  v_salons JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('workforce.view')
    OR public.has_admin_permission('workforce.analytics')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  SELECT COALESCE(jsonb_agg(row_to_json(s)::jsonb), '[]'::jsonb) INTO v_salons
  FROM (
    SELECT
      sh.id,
      sh.name,
      sh.address,
      sh.status,
      (sh.latitude IS NOT NULL AND sh.longitude IS NOT NULL) AS has_gps,
      COALESCE(sg.override_mode, CASE WHEN sg.enabled = false THEN 'disabled' ELSE 'global' END) AS override_mode,
      COALESCE(sg.allowed_radius_m, v_global.default_allowed_radius_m) AS allowed_radius_m,
      COALESCE(sg.warning_radius_m, v_global.default_warning_radius_m) AS warning_radius_m,
      COALESCE(sg.qr_verification_enabled, v_global.qr_verification_enabled) AS qr_verification_enabled,
      sg.updated_at AS override_updated_at
    FROM public.shops sh
    LEFT JOIN public.salon_geofencing_settings sg ON sg.shop_id = sh.id
    ORDER BY sh.name ASC
    LIMIT 300
  ) s;

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT id, admin_id, admin_name, scope_type, shop_id, shop_name, setting_name, previous_value, new_value, reason, created_at
    FROM public.workforce_settings_history
    ORDER BY created_at DESC
    LIMIT 50
  ) h;

  RETURN jsonb_build_object(
    'success', true,
    'is_super_admin', (v_scope = 'super_admin'),
    'can_toggle_master', (v_scope = 'super_admin'),
    'can_configure', (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')),
    'settings', to_jsonb(v_global),
    'salons', v_salons,
    'history', v_history,
    'analytics', jsonb_build_object(
      'salons_with_geofencing', (
        SELECT COUNT(*)::integer FROM public.shops sh
        LEFT JOIN public.salon_geofencing_settings sg ON sg.shop_id = sh.id
        WHERE COALESCE(v_global.geofencing_enabled, true) = true
          AND COALESCE(sg.override_mode, CASE WHEN sg.enabled = false THEN 'disabled' ELSE 'global' END) <> 'disabled'
      ),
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

CREATE OR REPLACE FUNCTION public.admin_update_workforce_global_settings(
  p_settings JSONB,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_admin_name TEXT;
  v_old public.workforce_global_settings%ROWTYPE;
  v_new public.workforce_global_settings%ROWTYPE;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;

  SELECT * INTO v_old FROM public.workforce_global_settings WHERE id = 1 FOR UPDATE;
  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name FROM public.profiles WHERE id = v_uid;

  -- Strictly restrict Master Switch toggle to Super Admin ONLY
  IF (p_settings ? 'geofencing_enabled')
     AND (p_settings->>'geofencing_enabled')::boolean IS DISTINCT FROM v_old.geofencing_enabled
     AND v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SUPER_ADMIN_ONLY',
      'message', 'Only a Super Admin can turn the global Staff Location Restriction switch ON or OFF.'
    );
  END IF;

  v_new := v_old;
  v_new.geofencing_enabled := COALESCE((p_settings->>'geofencing_enabled')::boolean, v_old.geofencing_enabled);
  v_new.gps_verification_enabled := COALESCE((p_settings->>'gps_verification_enabled')::boolean, v_old.gps_verification_enabled);
  v_new.qr_verification_enabled := COALESCE((p_settings->>'qr_verification_enabled')::boolean, v_old.qr_verification_enabled);
  v_new.auto_attendance_enabled := COALESCE((p_settings->>'auto_attendance_enabled')::boolean, v_old.auto_attendance_enabled);
  v_new.mock_location_detection_enabled := COALESCE((p_settings->>'mock_location_detection_enabled')::boolean, v_old.mock_location_detection_enabled);
  v_new.temp_approval_enabled := COALESCE((p_settings->>'temp_approval_enabled')::boolean, v_old.temp_approval_enabled);
  v_new.allow_owner_configuration := COALESCE((p_settings->>'allow_owner_configuration')::boolean, v_old.allow_owner_configuration);
  v_new.auto_reverification_enabled := COALESCE((p_settings->>'auto_reverification_enabled')::boolean, v_old.auto_reverification_enabled);
  v_new.outside_notifications_enabled := COALESCE((p_settings->>'outside_notifications_enabled')::boolean, v_old.outside_notifications_enabled);
  v_new.location_audit_logs_enabled := COALESCE((p_settings->>'location_audit_logs_enabled')::boolean, v_old.location_audit_logs_enabled);
  v_new.suspicious_alerts_enabled := COALESCE((p_settings->>'suspicious_alerts_enabled')::boolean, v_old.suspicious_alerts_enabled);
  v_new.default_allowed_radius_m := LEAST(500, GREATEST(50, COALESCE((p_settings->>'default_allowed_radius_m')::integer, v_old.default_allowed_radius_m)));
  v_new.default_warning_radius_m := GREATEST(v_new.default_allowed_radius_m, COALESCE((p_settings->>'default_warning_radius_m')::integer, v_old.default_warning_radius_m));
  v_new.default_grace_period_minutes := LEAST(60, GREATEST(1, COALESCE((p_settings->>'default_grace_period_minutes')::integer, v_old.default_grace_period_minutes)));
  v_new.max_gps_accuracy_m := LEAST(200, GREATEST(10, COALESCE((p_settings->>'max_gps_accuracy_m')::integer, v_old.max_gps_accuracy_m)));
  v_new.recheck_interval_minutes := LEAST(60, GREATEST(1, COALESCE((p_settings->>'recheck_interval_minutes')::integer, v_old.recheck_interval_minutes)));
  v_new.default_temp_approval_minutes := LEAST(480, GREATEST(15, COALESCE((p_settings->>'default_temp_approval_minutes')::integer, v_old.default_temp_approval_minutes)));
  v_new.max_temp_approval_minutes := GREATEST(v_new.default_temp_approval_minutes, LEAST(480, GREATEST(15, COALESCE((p_settings->>'max_temp_approval_minutes')::integer, v_old.max_temp_approval_minutes))));
  v_new.qr_validity_seconds := LEAST(300, GREATEST(30, COALESCE((p_settings->>'qr_validity_seconds')::integer, v_old.qr_validity_seconds)));
  v_new.location_retention_days := LEAST(365, GREATEST(7, COALESCE((p_settings->>'location_retention_days')::integer, v_old.location_retention_days)));

  -- Prevent invalid configuration: restriction ON without any verification method
  IF v_new.geofencing_enabled AND NOT v_new.gps_verification_enabled AND NOT v_new.qr_verification_enabled THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NO_VERIFICATION_METHOD',
      'message', 'Enable at least GPS verification or Dynamic QR verification before enabling Staff Location Restriction.'
    );
  END IF;

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = v_new.geofencing_enabled,
      gps_verification_enabled = v_new.gps_verification_enabled,
      qr_verification_enabled = v_new.qr_verification_enabled,
      auto_attendance_enabled = v_new.auto_attendance_enabled,
      mock_location_detection_enabled = v_new.mock_location_detection_enabled,
      temp_approval_enabled = v_new.temp_approval_enabled,
      allow_owner_configuration = v_new.allow_owner_configuration,
      auto_reverification_enabled = v_new.auto_reverification_enabled,
      outside_notifications_enabled = v_new.outside_notifications_enabled,
      location_audit_logs_enabled = v_new.location_audit_logs_enabled,
      suspicious_alerts_enabled = v_new.suspicious_alerts_enabled,
      default_allowed_radius_m = v_new.default_allowed_radius_m,
      default_warning_radius_m = v_new.default_warning_radius_m,
      default_grace_period_minutes = v_new.default_grace_period_minutes,
      max_gps_accuracy_m = v_new.max_gps_accuracy_m,
      recheck_interval_minutes = v_new.recheck_interval_minutes,
      default_temp_approval_minutes = v_new.default_temp_approval_minutes,
      max_temp_approval_minutes = v_new.max_temp_approval_minutes,
      qr_validity_seconds = v_new.qr_validity_seconds,
      location_retention_days = v_new.location_retention_days,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  -- Record every changed setting in immutable history (ignores location_audit_logs_enabled)
  IF v_new.geofencing_enabled IS DISTINCT FROM v_old.geofencing_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Enable Staff Location Restriction', v_old.geofencing_enabled::text, v_new.geofencing_enabled::text, v_reason);
  END IF;
  IF v_new.gps_verification_enabled IS DISTINCT FROM v_old.gps_verification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'GPS Verification', v_old.gps_verification_enabled::text, v_new.gps_verification_enabled::text, v_reason);
  END IF;
  IF v_new.qr_verification_enabled IS DISTINCT FROM v_old.qr_verification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Dynamic QR Verification', v_old.qr_verification_enabled::text, v_new.qr_verification_enabled::text, v_reason);
  END IF;
  IF v_new.auto_attendance_enabled IS DISTINCT FROM v_old.auto_attendance_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Automatic Attendance', v_old.auto_attendance_enabled::text, v_new.auto_attendance_enabled::text, v_reason);
  END IF;
  IF v_new.mock_location_detection_enabled IS DISTINCT FROM v_old.mock_location_detection_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Mock Location Detection', v_old.mock_location_detection_enabled::text, v_new.mock_location_detection_enabled::text, v_reason);
  END IF;
  IF v_new.temp_approval_enabled IS DISTINCT FROM v_old.temp_approval_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Emergency Approval', v_old.temp_approval_enabled::text, v_new.temp_approval_enabled::text, v_reason);
  END IF;
  IF v_new.allow_owner_configuration IS DISTINCT FROM v_old.allow_owner_configuration THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Location Customization', v_old.allow_owner_configuration::text, v_new.allow_owner_configuration::text, v_reason);
  END IF;
  IF v_new.auto_reverification_enabled IS DISTINCT FROM v_old.auto_reverification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Automatic Location Reverification', v_old.auto_reverification_enabled::text, v_new.auto_reverification_enabled::text, v_reason);
  END IF;
  IF v_new.outside_notifications_enabled IS DISTINCT FROM v_old.outside_notifications_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Outside Salon Notifications', v_old.outside_notifications_enabled::text, v_new.outside_notifications_enabled::text, v_reason);
  END IF;
  IF v_new.location_audit_logs_enabled IS DISTINCT FROM v_old.location_audit_logs_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Location Verification Audit Logs', v_old.location_audit_logs_enabled::text, v_new.location_audit_logs_enabled::text, v_reason);
  END IF;
  IF v_new.default_allowed_radius_m IS DISTINCT FROM v_old.default_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Allowed Radius (m)', v_old.default_allowed_radius_m::text, v_new.default_allowed_radius_m::text, v_reason);
  END IF;
  IF v_new.default_warning_radius_m IS DISTINCT FROM v_old.default_warning_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Warning Radius (m)', v_old.default_warning_radius_m::text, v_new.default_warning_radius_m::text, v_reason);
  END IF;
  IF v_new.default_grace_period_minutes IS DISTINCT FROM v_old.default_grace_period_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Grace Period (min)', v_old.default_grace_period_minutes::text, v_new.default_grace_period_minutes::text, v_reason);
  END IF;
  IF v_new.max_gps_accuracy_m IS DISTINCT FROM v_old.max_gps_accuracy_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'GPS Accuracy Threshold (m)', v_old.max_gps_accuracy_m::text, v_new.max_gps_accuracy_m::text, v_reason);
  END IF;
  IF v_new.recheck_interval_minutes IS DISTINCT FROM v_old.recheck_interval_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Reverification Interval (min)', v_old.recheck_interval_minutes::text, v_new.recheck_interval_minutes::text, v_reason);
  END IF;
  IF v_new.default_temp_approval_minutes IS DISTINCT FROM v_old.default_temp_approval_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Temporary Approval Duration (min)', v_old.default_temp_approval_minutes::text, v_new.default_temp_approval_minutes::text, v_reason);
  END IF;
  IF v_new.qr_validity_seconds IS DISTINCT FROM v_old.qr_validity_seconds THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'QR Expiration (sec)', v_old.qr_validity_seconds::text, v_new.qr_validity_seconds::text, v_reason);
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'WORKFORCE_SETTINGS_UPDATED', 'workforce_global_settings', '1', jsonb_build_object('settings', p_settings, 'reason', v_reason));

  RETURN jsonb_build_object('success', true, 'message', 'Location & attendance settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_salon_location_override(
  p_shop_id UUID,
  p_override_mode TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_admin_name TEXT;
  v_shop_name TEXT;
  v_old_mode TEXT := 'global';
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;
  IF p_override_mode NOT IN ('global', 'enabled', 'disabled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_MODE', 'message', 'Override mode must be global, enabled, or disabled.');
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Salon not found.');
  END IF;

  SELECT COALESCE(override_mode, CASE WHEN enabled = false THEN 'disabled' ELSE 'global' END)
  INTO v_old_mode
  FROM public.salon_geofencing_settings
  WHERE shop_id = p_shop_id;
  v_old_mode := COALESCE(v_old_mode, 'global');

  INSERT INTO public.salon_geofencing_settings (
    shop_id, override_mode, enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, p_override_mode, (p_override_mode <> 'disabled'), v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    override_mode = EXCLUDED.override_mode,
    enabled = (EXCLUDED.override_mode <> 'disabled'),
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name FROM public.profiles WHERE id = v_uid;

  IF v_old_mode IS DISTINCT FROM p_override_mode THEN
    INSERT INTO public.workforce_settings_history (
      admin_id, admin_name, scope_type, shop_id, shop_name, setting_name, previous_value, new_value, reason
    ) VALUES (
      v_uid, v_admin_name, 'salon', p_shop_id, v_shop_name, 'Salon Location Restriction', v_old_mode, p_override_mode, v_reason
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'override_mode', p_override_mode, 'message', 'Salon override updated.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_workforce_defaults(p_reason TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only a Super Admin can reset workforce settings to defaults.');
  END IF;

  RETURN public.admin_update_workforce_global_settings(
    jsonb_build_object(
      'geofencing_enabled', true,
      'gps_verification_enabled', true,
      'qr_verification_enabled', true,
      'auto_attendance_enabled', true,
      'mock_location_detection_enabled', true,
      'temp_approval_enabled', true,
      'allow_owner_configuration', true,
      'auto_reverification_enabled', true,
      'outside_notifications_enabled', true,
      'location_audit_logs_enabled', true,
      'suspicious_alerts_enabled', true,
      'default_allowed_radius_m', 100,
      'default_warning_radius_m', 150,
      'default_grace_period_minutes', 5,
      'max_gps_accuracy_m', 50,
      'recheck_interval_minutes', 5,
      'default_temp_approval_minutes', 30,
      'max_temp_approval_minutes', 120,
      'qr_validity_seconds', 60,
      'location_retention_days', 30
    ),
    COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Reset to platform defaults')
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
  v_shop_name TEXT;
  v_old_mode TEXT := 'global';
  v_new_mode TEXT;
  v_actor_name TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can update these settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.geofencing_enabled, true) AND p_enabled AND NOT public.is_admin() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'GLOBAL_MASTER_OFF',
      'message', 'Staff location restriction is currently turned OFF globally by Trimly Super Admin.'
    );
  END IF;
  IF NOT COALESCE(v_global.allow_owner_configuration, true) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'LOCKED_BY_ADMIN', 'message', 'Location settings are managed by platform administrators.');
  END IF;
  IF p_allowed_radius_m < COALESCE(v_global.min_allowed_radius_m, 50) OR p_allowed_radius_m > COALESCE(v_global.max_allowed_radius_m, 500) THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_RADIUS', 'message', 'Allowed radius must be within platform limits (50–500 m).');
  END IF;
  IF p_warning_radius_m < p_allowed_radius_m THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_WARNING', 'message', 'Warning radius must be greater than or equal to the allowed radius.');
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  SELECT COALESCE(override_mode, CASE WHEN enabled = false THEN 'disabled' ELSE 'global' END)
  INTO v_old_mode FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  v_old_mode := COALESCE(v_old_mode, 'global');
  v_new_mode := CASE WHEN p_enabled THEN 'enabled' ELSE 'disabled' END;

  INSERT INTO public.salon_geofencing_settings (
    shop_id, override_mode, enabled, allowed_radius_m, warning_radius_m,
    grace_period_minutes, max_gps_accuracy_m, qr_verification_enabled,
    qr_fallback_enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, v_new_mode, p_enabled, p_allowed_radius_m, p_warning_radius_m,
    LEAST(60, GREATEST(1, p_grace_period_minutes)),
    LEAST(200, GREATEST(10, p_max_gps_accuracy_m)),
    p_qr_verification_enabled, p_qr_fallback_enabled, v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    override_mode = EXCLUDED.override_mode,
    enabled = EXCLUDED.enabled,
    allowed_radius_m = EXCLUDED.allowed_radius_m,
    warning_radius_m = EXCLUDED.warning_radius_m,
    grace_period_minutes = EXCLUDED.grace_period_minutes,
    max_gps_accuracy_m = EXCLUDED.max_gps_accuracy_m,
    qr_verification_enabled = EXCLUDED.qr_verification_enabled,
    qr_fallback_enabled = EXCLUDED.qr_fallback_enabled,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Owner') INTO v_actor_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.workforce_settings_history (
    admin_id, admin_name, scope_type, shop_id, shop_name, setting_name, previous_value, new_value, reason
  ) VALUES (
    v_uid, v_actor_name, 'salon', p_shop_id, v_shop_name, 'Owner Salon Geofence Update',
    v_old_mode, v_new_mode || ' (' || p_allowed_radius_m || 'm/' || p_warning_radius_m || 'm)', 'Updated from Owner App'
  );

  RETURN jsonb_build_object('success', true, 'message', 'Location and attendance settings saved.');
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
  v_eff JSONB;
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
    v_cfg.override_mode := 'global';
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.recheck_interval_minutes := COALESCE(v_global.recheck_interval_minutes, 5);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);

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
    'effective', v_eff,
    'limits', jsonb_build_object(
      'min_radius_m', COALESCE(v_global.min_allowed_radius_m, 50),
      'max_radius_m', COALESCE(v_global.max_allowed_radius_m, 500),
      'max_temp_approval_minutes', COALESCE(v_global.max_temp_approval_minutes, 120),
      'allow_owner_configuration', COALESCE(v_global.allow_owner_configuration, true),
      'global_master_enabled', COALESCE(v_global.geofencing_enabled, true)
    ),
    'live', v_live_counts,
    'approvals', v_pending_approvals,
    'corrections', v_pending_corrections,
    'history', v_history
  );
END;
$$;

-- ============================================================================
-- 9. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.get_effective_workforce_settings(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_effective_workforce_settings(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_salon_location_override(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_salon_location_override(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_workforce_defaults(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_workforce_defaults(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_generate_attendance_qr(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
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

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF NOT COALESCE((v_eff->>'global_master_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'MASTER_OFF', 'message', 'Staff location restriction is currently turned OFF globally.');
  END IF;
  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'Dynamic QR verification is currently disabled.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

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
  v_eff JSONB;
  v_audit_on BOOLEAN := true;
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

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_ERROR', 'message', 'Unable to verify location settings.');
  END IF;
  v_audit_on := COALESCE((v_eff->>'location_audit_logs_enabled')::boolean, true);

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', true, 'message', 'Location restrictions are disabled. QR verification is not required.');
  END IF;
  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'QR verification is currently disabled.');
  END IF;

  SELECT * INTO v_qr
  FROM public.attendance_qr_sessions
  WHERE shop_id = p_shop_id AND token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND OR v_qr.revoked_at IS NOT NULL THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'QR_INVALID', 'message', 'Invalid or revoked salon QR code.');
  END IF;

  IF v_qr.expires_at <= v_now THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_expired');
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'QR_EXPIRED', 'message', 'This QR code has expired. Please scan the latest code.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance_qr_redemptions WHERE qr_session_id = v_qr.id AND user_id = v_uid) THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_duplicate');
    END IF;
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

  IF v_audit_on THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, attendance_session_id, method, result)
    VALUES (p_shop_id, v_uid, v_sess.id, 'qr', 'verified');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'verification_expires_at', v_exp,
    'message', 'Salon QR verified successfully.'
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
