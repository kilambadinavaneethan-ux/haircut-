-- Trimly Flexible Geofencing Limits (10m–10km Allowed, 10m–15km Warning),
-- Independent Owner Min/Max Bounds, and Independent Master Switch Toggle
-- Migration: 20261222000002_expand_geofence_limits_and_owner_bounds.sql
--
-- Updates ONLY constraints and RPC validations; preserves all existing settings,
-- salon overrides, audit history, and attendance records.

-- ============================================================================
-- 1. DROP OLD 500m / RESTRICTIVE CHECK CONSTRAINTS & APPLY FLEXIBLE RANGES
-- ============================================================================
DO $$
DECLARE
  r RECORD;
BEGIN
  -- Safely drop existing auto-named CHECK constraints on workforce_global_settings
  -- that reference the old 500m/30s/10m/1m limits, keeping id = 1 check intact.
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.workforce_global_settings'::regclass
      AND contype = 'c'
      AND conname NOT IN ('workforce_global_settings_id_check')
      AND pg_get_constraintdef(oid) ~ '(default_allowed_radius_m|min_allowed_radius_m|max_allowed_radius_m|default_warning_radius_m|default_grace_period_minutes|max_gps_accuracy_m|recheck_interval_minutes|qr_validity_seconds)'
  LOOP
    EXECUTE format('ALTER TABLE public.workforce_global_settings DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.salon_geofencing_settings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~ '(allowed_radius_m|warning_radius_m|grace_period_minutes|max_gps_accuracy_m|recheck_interval_minutes)'
  LOOP
    EXECUTE format('ALTER TABLE public.salon_geofencing_settings DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.workforce_global_settings
  ADD CONSTRAINT wf_global_allowed_radius_chk
    CHECK (default_allowed_radius_m BETWEEN 10 AND 10000),
  ADD CONSTRAINT wf_global_min_radius_chk
    CHECK (min_allowed_radius_m BETWEEN 10 AND 10000),
  ADD CONSTRAINT wf_global_max_radius_chk
    CHECK (max_allowed_radius_m BETWEEN 10 AND 10000 AND max_allowed_radius_m >= min_allowed_radius_m),
  ADD CONSTRAINT wf_global_warning_radius_chk
    CHECK (default_warning_radius_m BETWEEN 10 AND 15000 AND default_warning_radius_m >= default_allowed_radius_m),
  ADD CONSTRAINT wf_global_grace_period_chk
    CHECK (default_grace_period_minutes BETWEEN 0 AND 60),
  ADD CONSTRAINT wf_global_gps_accuracy_chk
    CHECK (max_gps_accuracy_m BETWEEN 5 AND 200),
  ADD CONSTRAINT wf_global_recheck_interval_chk
    CHECK (recheck_interval_minutes BETWEEN 1 AND 120),
  ADD CONSTRAINT wf_global_qr_validity_chk
    CHECK (qr_validity_seconds BETWEEN 15 AND 600);

ALTER TABLE public.salon_geofencing_settings
  ADD CONSTRAINT salon_geo_allowed_radius_chk
    CHECK (allowed_radius_m BETWEEN 10 AND 10000),
  ADD CONSTRAINT salon_geo_warning_radius_chk
    CHECK (warning_radius_m BETWEEN 10 AND 15000 AND warning_radius_m >= allowed_radius_m),
  ADD CONSTRAINT salon_geo_grace_period_chk
    CHECK (grace_period_minutes BETWEEN 0 AND 60),
  ADD CONSTRAINT salon_geo_gps_accuracy_chk
    CHECK (max_gps_accuracy_m BETWEEN 5 AND 200),
  ADD CONSTRAINT salon_geo_recheck_interval_chk
    CHECK (recheck_interval_minutes BETWEEN 1 AND 120);

-- ============================================================================
-- 2. INDEPENDENT MASTER SWITCH RPC (NEVER BLOCKED BY UNSAVED DRAFT RADII)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_set_master_location_switch(
  p_enabled BOOLEAN,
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
  v_old public.workforce_global_settings%ROWTYPE;
  v_admin_name TEXT;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SUPER_ADMIN_ONLY',
      'message', 'Only a Super Admin can turn the global Staff Location Restriction switch ON or OFF.'
    );
  END IF;

  SELECT * INTO v_old FROM public.workforce_global_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_MISSING', 'message', 'Global settings record not found.');
  END IF;

  -- When enabling, require at least one saved verification method
  IF p_enabled AND NOT v_old.gps_verification_enabled AND NOT v_old.qr_verification_enabled THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NO_VERIFICATION_METHOD',
      'message', 'Enable at least GPS Verification or Dynamic QR Verification before enabling Staff Location Restriction.'
    );
  END IF;

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = p_enabled,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  IF v_old.geofencing_enabled IS DISTINCT FROM p_enabled THEN
    SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name
    FROM public.profiles WHERE id = v_uid;

    INSERT INTO public.workforce_settings_history (
      admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason
    ) VALUES (
      v_uid, v_admin_name, 'global', 'Enable Staff Location Restriction',
      v_old.geofencing_enabled::text, p_enabled::text,
      COALESCE(v_reason, CASE WHEN p_enabled THEN 'Master switch enabled' ELSE 'Master switch disabled' END)
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'geofencing_enabled', p_enabled,
    'message', CASE WHEN p_enabled THEN 'Staff location restriction enabled.' ELSE 'Staff location restriction disabled globally.' END
  );
END;
$$;

-- ============================================================================
-- 3. UPDATED admin_update_workforce_global_settings (STRICT VALIDATION, NO 500m CAP)
-- ============================================================================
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
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;

  SELECT * INTO v_old FROM public.workforce_global_settings WHERE id = 1 FOR UPDATE;
  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name FROM public.profiles WHERE id = v_uid;

  IF (p_settings ? 'geofencing_enabled')
     AND (p_settings->>'geofencing_enabled')::boolean IS DISTINCT FROM v_old.geofencing_enabled
     AND v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SUPER_ADMIN_ONLY',
      'message', 'Only a Super Admin can turn the global Staff Location Restriction switch ON or OFF.'
    );
  END IF;

  -- If turning master switch OFF, preserve all previously saved valid settings cleanly
  IF (p_settings ? 'geofencing_enabled') AND (p_settings->>'geofencing_enabled')::boolean = false THEN
    RETURN public.admin_set_master_location_switch(false, v_reason);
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

  v_new.default_allowed_radius_m := COALESCE((p_settings->>'default_allowed_radius_m')::integer, v_old.default_allowed_radius_m);
  v_new.default_warning_radius_m := COALESCE((p_settings->>'default_warning_radius_m')::integer, v_old.default_warning_radius_m);
  v_new.min_allowed_radius_m := COALESCE((p_settings->>'min_allowed_radius_m')::integer, v_old.min_allowed_radius_m);
  v_new.max_allowed_radius_m := COALESCE((p_settings->>'max_allowed_radius_m')::integer, v_old.max_allowed_radius_m);
  v_new.default_grace_period_minutes := COALESCE((p_settings->>'default_grace_period_minutes')::integer, v_old.default_grace_period_minutes);
  v_new.max_gps_accuracy_m := COALESCE((p_settings->>'max_gps_accuracy_m')::integer, v_old.max_gps_accuracy_m);
  v_new.recheck_interval_minutes := COALESCE((p_settings->>'recheck_interval_minutes')::integer, v_old.recheck_interval_minutes);
  v_new.default_temp_approval_minutes := COALESCE((p_settings->>'default_temp_approval_minutes')::integer, v_old.default_temp_approval_minutes);
  v_new.max_temp_approval_minutes := COALESCE((p_settings->>'max_temp_approval_minutes')::integer, v_old.max_temp_approval_minutes);
  v_new.qr_validity_seconds := COALESCE((p_settings->>'qr_validity_seconds')::integer, v_old.qr_validity_seconds);
  v_new.location_retention_days := COALESCE((p_settings->>'location_retention_days')::integer, v_old.location_retention_days);

  -- Explicit validation errors (never silently clamp bad inputs!)
  IF v_new.geofencing_enabled AND NOT v_new.gps_verification_enabled AND NOT v_new.qr_verification_enabled THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NO_VERIFICATION_METHOD',
      'message', 'Enable at least GPS verification or Dynamic QR verification before enabling Staff Location Restriction.'
    );
  END IF;

  IF v_new.default_allowed_radius_m < 10 OR v_new.default_allowed_radius_m > 10000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_ALLOWED_RADIUS',
      'message', 'Allowed radius must be between 10 and 10,000 metres (10 km).'
    );
  END IF;

  IF v_new.default_warning_radius_m < 10 OR v_new.default_warning_radius_m > 15000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_WARNING_RADIUS',
      'message', 'Warning radius must be between 10 and 15,000 metres (15 km).'
    );
  END IF;

  IF v_new.default_warning_radius_m < v_new.default_allowed_radius_m THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'WARNING_BELOW_ALLOWED',
      'message', 'Warning radius must be greater than or equal to the allowed radius.'
    );
  END IF;

  IF v_new.min_allowed_radius_m < 10 OR v_new.min_allowed_radius_m > 10000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_OWNER_MIN_RADIUS',
      'message', 'Owner minimum radius limit must be between 10 and 10,000 metres.'
    );
  END IF;

  IF v_new.max_allowed_radius_m < v_new.min_allowed_radius_m OR v_new.max_allowed_radius_m > 10000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_OWNER_MAX_RADIUS',
      'message', 'Owner maximum radius limit must be between the owner minimum and 10,000 metres.'
    );
  END IF;

  IF v_new.default_grace_period_minutes < 0 OR v_new.default_grace_period_minutes > 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GRACE_PERIOD', 'message', 'Grace period must be between 0 and 60 minutes.');
  END IF;

  IF v_new.max_gps_accuracy_m < 5 OR v_new.max_gps_accuracy_m > 200 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GPS_ACCURACY', 'message', 'GPS accuracy threshold must be between 5 and 200 metres.');
  END IF;

  IF v_new.recheck_interval_minutes < 1 OR v_new.recheck_interval_minutes > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_RECHECK_INTERVAL', 'message', 'Reverification interval must be between 1 and 120 minutes.');
  END IF;

  IF v_new.qr_validity_seconds < 15 OR v_new.qr_validity_seconds > 600 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_QR_EXPIRATION', 'message', 'QR expiration must be between 15 and 600 seconds.');
  END IF;

  v_new.default_temp_approval_minutes := LEAST(480, GREATEST(15, v_new.default_temp_approval_minutes));
  v_new.max_temp_approval_minutes := GREATEST(v_new.default_temp_approval_minutes, LEAST(480, v_new.max_temp_approval_minutes));
  v_new.location_retention_days := LEAST(365, GREATEST(7, v_new.location_retention_days));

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
      min_allowed_radius_m = v_new.min_allowed_radius_m,
      max_allowed_radius_m = v_new.max_allowed_radius_m,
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

  -- Immutable settings change history (retained even when location_audit_logs_enabled = false)
  IF v_new.geofencing_enabled IS DISTINCT FROM v_old.geofencing_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Enable Staff Location Restriction', v_old.geofencing_enabled::text, v_new.geofencing_enabled::text, v_reason);
  END IF;
  IF v_new.default_allowed_radius_m IS DISTINCT FROM v_old.default_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Allowed Radius (m)', v_old.default_allowed_radius_m::text, v_new.default_allowed_radius_m::text, v_reason);
  END IF;
  IF v_new.default_warning_radius_m IS DISTINCT FROM v_old.default_warning_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Warning Radius (m)', v_old.default_warning_radius_m::text, v_new.default_warning_radius_m::text, v_reason);
  END IF;
  IF v_new.min_allowed_radius_m IS DISTINCT FROM v_old.min_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Min Radius (m)', v_old.min_allowed_radius_m::text, v_new.min_allowed_radius_m::text, v_reason);
  END IF;
  IF v_new.max_allowed_radius_m IS DISTINCT FROM v_old.max_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Max Radius (m)', v_old.max_allowed_radius_m::text, v_new.max_allowed_radius_m::text, v_reason);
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
  IF v_new.qr_validity_seconds IS DISTINCT FROM v_old.qr_validity_seconds THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'QR Expiration (sec)', v_old.qr_validity_seconds::text, v_new.qr_validity_seconds::text, v_reason);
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

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'WORKFORCE_SETTINGS_UPDATED', 'workforce_global_settings', '1', jsonb_build_object('settings', p_settings, 'reason', v_reason));

  RETURN jsonb_build_object('success', true, 'message', 'Location & attendance settings saved.');
END;
$$;

-- ============================================================================
-- 4. UPDATED owner_update_geofencing_settings (ENFORCES ADMIN-ASSIGNED BOUNDS)
-- ============================================================================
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
  v_min_r INTEGER;
  v_max_r INTEGER;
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

  v_min_r := CASE WHEN public.is_admin() THEN 10 ELSE COALESCE(v_global.min_allowed_radius_m, 10) END;
  v_max_r := CASE WHEN public.is_admin() THEN 10000 ELSE COALESCE(v_global.max_allowed_radius_m, 500) END;

  IF p_allowed_radius_m < v_min_r OR p_allowed_radius_m > v_max_r THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_RADIUS',
      'message', 'Allowed radius must be between ' || v_min_r || ' and ' || v_max_r || ' metres.'
    );
  END IF;
  IF p_warning_radius_m < 10 OR p_warning_radius_m > 15000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_WARNING', 'message', 'Warning radius must be between 10 and 15,000 metres.');
  END IF;
  IF p_warning_radius_m < p_allowed_radius_m THEN
    RETURN jsonb_build_object('success', false, 'error', 'WARNING_BELOW_ALLOWED', 'message', 'Warning radius must be greater than or equal to the allowed radius.');
  END IF;
  IF p_grace_period_minutes < 0 OR p_grace_period_minutes > 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GRACE_PERIOD', 'message', 'Grace period must be between 0 and 60 minutes.');
  END IF;
  IF p_max_gps_accuracy_m < 5 OR p_max_gps_accuracy_m > 200 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GPS_ACCURACY', 'message', 'GPS accuracy threshold must be between 5 and 200 metres.');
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
    p_grace_period_minutes, p_max_gps_accuracy_m,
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

-- ============================================================================
-- 5. GRANTS
-- ============================================================================
REVOKE ALL ON FUNCTION public.admin_set_master_location_switch(BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_master_location_switch(BOOLEAN, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload schema';
