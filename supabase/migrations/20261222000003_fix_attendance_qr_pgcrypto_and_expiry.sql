-- Trimly Fix: Live Staff Attendance QR Generation & Redemption (pgcrypto schema fix)
-- Migration: 20261222000003_fix_attendance_qr_pgcrypto_and_expiry.sql
--
-- ROOT CAUSE:
--   On Supabase PostgreSQL, `pgcrypto` functions (`gen_random_bytes` and `digest`) live
--   in the `extensions` schema. Previous `owner_generate_attendance_qr` and
--   `staff_redeem_attendance_qr` used `SET search_path = public, pg_temp`, causing
--   runtime errors (`function gen_random_bytes(integer) does not exist` /
--   `function digest(text, unknown) does not exist`).
--
-- FIX:
--   - Add `extensions` to `search_path` on both RPCs (`SET search_path = public, extensions, pg_temp`).
--   - Enforce dynamic Admin `qr_validity_seconds` (15–600s, default 60s).
--   - Return clear structured error codes (`MASTER_OFF`, `DISABLED`, `FORBIDDEN`, `UNAUTHENTICATED`).
--   - Allow multiple distinct staff members to scan the same active salon QR independently
--     while preventing duplicate attendance sessions for the same worker.
--   - Return "Workplace Verified Successfully" on valid scan.

CREATE OR REPLACE FUNCTION public.owner_generate_attendance_qr(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
  v_global public.workforce_global_settings%ROWTYPE;
  v_shop_name TEXT;
  v_validity INTEGER := 60;
  v_token TEXT;
  v_hash TEXT;
  v_exp TIMESTAMPTZ;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Your session has expired. Please sign in again.'
    );
  END IF;

  IF p_shop_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_SHOP',
      'message', 'No salon selected.'
    );
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHOP_NOT_FOUND',
      'message', 'Selected salon was not found.'
    );
  END IF;

  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'Only the salon owner can generate this attendance QR code.'
    );
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', COALESCE(v_eff->>'error', 'SETTINGS_ERROR'),
      'message', 'Unable to verify QR attendance settings. Please try again.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'global_master_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'MASTER_OFF',
      'message', 'QR attendance verification has been disabled by the administrator.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'DISABLED',
      'message', 'QR attendance verification has been disabled by the administrator.'
    );
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_validity := LEAST(600, GREATEST(15, COALESCE(v_global.qr_validity_seconds, 60)));

  -- Revoke previous active QR sessions for this salon only
  UPDATE public.attendance_qr_sessions
  SET revoked_at = v_now
  WHERE shop_id = p_shop_id AND revoked_at IS NULL;

  -- Generate ephemeral cryptographic token (never embeds credentials or PII)
  v_token := 'TRATT-' || upper(encode(gen_random_bytes(16), 'hex'));
  v_hash := encode(digest(v_token, 'sha256'), 'hex');
  v_exp := v_now + make_interval(secs => v_validity);

  INSERT INTO public.attendance_qr_sessions (shop_id, token_hash, created_by, expires_at)
  VALUES (p_shop_id, v_hash, v_uid, v_exp)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'success', true,
    'qr_session_id', v_id,
    'shop_id', p_shop_id,
    'shop_name', v_shop_name,
    'token', v_token,
    'issued_at', v_now,
    'expires_at', v_exp,
    'validity_seconds', v_validity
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
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_clean_token TEXT := upper(trim(COALESCE(p_token, '')));
  v_eff JSONB;
  v_audit_on BOOLEAN := true;
  v_hash TEXT;
  v_qr public.attendance_qr_sessions%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_other_sess public.staff_attendance_sessions%ROWTYPE;
  v_exp TIMESTAMPTZ;
  v_shop public.shops%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
  v_sess_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Your session has expired. Please sign in again.'
    );
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You are not an active staff member of this salon.'
    );
  END IF;

  IF v_clean_token = '' OR length(v_clean_token) < 12 OR v_clean_token NOT LIKE 'TRATT-%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_INVALID',
      'message', 'Invalid salon attendance QR code.'
    );
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SETTINGS_ERROR',
      'message', 'Unable to verify location settings. Please try again.'
    );
  END IF;
  v_audit_on := COALESCE((v_eff->>'location_audit_logs_enabled')::boolean, true);

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', true,
      'restriction_off', true,
      'message', 'Location restrictions are currently disabled. QR verification is not required.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'DISABLED',
      'message', 'QR attendance verification has been disabled by the administrator.'
    );
  END IF;

  v_hash := encode(digest(v_clean_token, 'sha256'), 'hex');

  SELECT * INTO v_qr
  FROM public.attendance_qr_sessions
  WHERE shop_id = p_shop_id AND token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_INVALID',
      'message', 'This QR code is invalid or belongs to a different salon.'
    );
  END IF;

  IF v_qr.revoked_at IS NOT NULL THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_REVOKED',
      'message', 'This QR code has been replaced. Please scan the latest code.'
    );
  END IF;

  IF v_qr.expires_at <= v_now THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_expired');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_EXPIRED',
      'message', 'This QR code has expired. Please scan the latest code.'
    );
  END IF;

  -- Prevent duplicate redemption by the same worker while allowing other staff to scan independently
  IF EXISTS (
    SELECT 1 FROM public.attendance_qr_redemptions
    WHERE qr_session_id = v_qr.id AND user_id = v_uid
  ) THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_duplicate');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_DUPLICATE',
      'message', 'You have already used this QR code. Please wait for the next code to refresh.'
    );
  END IF;

  -- Prevent duplicate active attendance across different salons
  SELECT * INTO v_other_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id <> p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHIFT_ACTIVE_ELSEWHERE',
      'message', 'Please check out from your other salon before checking in here.'
    );
  END IF;

  INSERT INTO public.attendance_qr_redemptions (qr_session_id, shop_id, user_id)
  VALUES (v_qr.id, p_shop_id, v_uid);

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_exp := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_sess_id := v_sess.id;
    UPDATE public.staff_attendance_sessions
    SET verification_method = CASE WHEN verification_method = 'gps' THEN 'gps_qr' ELSE 'qr' END,
        verification_status = 'verified',
        last_verified_at = v_now,
        verification_expires_at = v_exp,
        grace_started_at = NULL,
        outside_alert_sent_at = NULL,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
        updated_at = v_now
    WHERE id = v_sess.id;
  ELSE
    SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
    v_prof_id := public.ensure_professional_profile_for_user(v_uid);
    SELECT id INTO v_barber_id
    FROM public.barbers
    WHERE shop_id = p_shop_id AND user_id = v_uid AND COALESCE(membership_status, 'active') <> 'former'
    ORDER BY created_at ASC LIMIT 1;

    INSERT INTO public.staff_attendance_sessions (
      shop_id, user_id, professional_id, barber_id, attendance_date,
      status, check_in_at, verification_method, verification_status,
      last_verified_at, verification_expires_at
    ) VALUES (
      p_shop_id, v_uid, v_prof_id, v_barber_id,
      (timezone(COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata'), v_now))::date,
      'checked_in', v_now, 'qr', 'verified', v_now, v_exp
    )
    RETURNING id INTO v_sess_id;

    IF v_barber_id IS NOT NULL THEN
      UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;
    END IF;
  END IF;

  IF v_audit_on THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, attendance_session_id, method, result)
    VALUES (p_shop_id, v_uid, v_sess_id, 'qr', 'verified');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_sess_id,
    'verification_expires_at', v_exp,
    'message', 'Workplace Verified Successfully'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_generate_attendance_qr(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_generate_attendance_qr(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
