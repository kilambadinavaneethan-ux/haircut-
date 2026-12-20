-- ============================================================================
-- Migration: 20261220000002_fix_salon_image_submit_found_and_rpcs.sql
-- Purpose: Corrective additive migration fixing PL/pgSQL FOUND overwrite bug
--          in owner_submit_salon_cover_photo and aligning owner_submit_salon_logo
--          with salon_image_settings enforcement and can_moderate_salon_images().
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_submit_salon_cover_photo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_has_settings BOOLEAN := false;
  v_max_bytes INTEGER := 50000;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  v_has_settings := FOUND;

  IF v_has_settings AND NOT v_settings.cover_photo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Shop cover photo uploads are currently disabled by platform administrators.';
  END IF;

  IF v_has_settings THEN
    v_max_bytes := LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000);
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a shop cover photo.';
  END IF;

  IF v_shop.cover_photo_path IS NOT NULL AND v_has_settings AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Cover photo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'Cover photo file size must be between 1 and % bytes.', v_max_bytes;
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 960 OR p_height > 540 THEN
    RAISE EXCEPTION 'Cover photo dimensions must be at most 960x540 pixels.';
  END IF;

  v_old_pending := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_cover_photo_path = trim(p_pending_path),
      pending_cover_photo_size_bytes = p_size_bytes,
      pending_cover_photo_width = p_width,
      pending_cover_photo_height = p_height,
      cover_photo_status = 'pending',
      cover_photo_uploaded_by = v_uid,
      cover_photo_uploaded_at = now(),
      cover_photo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_cover_photo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'cover_photo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_submit_salon_logo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_has_settings BOOLEAN := false;
  v_max_bytes INTEGER := 10000;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  v_has_settings := FOUND;

  IF v_has_settings AND NOT v_settings.logo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Salon logo uploads are currently disabled by platform administrators.';
  END IF;

  IF v_has_settings THEN
    v_max_bytes := LEAST(COALESCE(v_settings.max_logo_size_bytes, 10000), 10000);
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a salon logo.';
  END IF;

  IF v_shop.logo_path IS NOT NULL AND v_has_settings AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Logo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'Logo file size must be between 1 and % bytes.', v_max_bytes;
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 256 OR p_height > 256 THEN
    RAISE EXCEPTION 'Logo dimensions must be at most 256x256 pixels.';
  END IF;

  v_old_pending := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_logo_path = trim(p_pending_path),
      pending_logo_size_bytes = p_size_bytes,
      pending_logo_width = p_width,
      pending_logo_height = p_height,
      logo_status = 'pending',
      logo_uploaded_by = v_uid,
      logo_updated_at = now(),
      logo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_logo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'logo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
