-- ============================================================================
-- Migration: 20261220000001_salon_cover_photos_and_image_settings.sql
-- Purpose: Dual Salon Image Management System (Salon Logo <= 10 KB + Shop Cover
--          Photo <= 50 KB; max 60 KB combined active storage per salon),
--          private 'salon-covers' bucket, independent admin moderation,
--          Super Admin image settings, storage analytics & cleanup audit log.
-- ============================================================================

-- 1. Additive columns on public.shops (preserving all existing salon logos & records)
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS logo_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cover_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS pending_cover_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_status TEXT NOT NULL DEFAULT 'none'
    CHECK (cover_photo_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS cover_photo_size_bytes INTEGER
    CHECK (cover_photo_size_bytes IS NULL OR (cover_photo_size_bytes > 0 AND cover_photo_size_bytes <= 50000)),
  ADD COLUMN IF NOT EXISTS cover_photo_width INTEGER
    CHECK (cover_photo_width IS NULL OR (cover_photo_width > 0 AND cover_photo_width <= 960)),
  ADD COLUMN IF NOT EXISTS cover_photo_height INTEGER
    CHECK (cover_photo_height IS NULL OR (cover_photo_height > 0 AND cover_photo_height <= 540)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_size_bytes INTEGER
    CHECK (pending_cover_photo_size_bytes IS NULL OR (pending_cover_photo_size_bytes > 0 AND pending_cover_photo_size_bytes <= 50000)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_width INTEGER
    CHECK (pending_cover_photo_width IS NULL OR (pending_cover_photo_width > 0 AND pending_cover_photo_width <= 960)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_height INTEGER
    CHECK (pending_cover_photo_height IS NULL OR (pending_cover_photo_height > 0 AND pending_cover_photo_height <= 540)),
  ADD COLUMN IF NOT EXISTS cover_photo_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cover_photo_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cover_photo_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cover_photo_reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cover_photo_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_version INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_shops_cover_photo_status
  ON public.shops (cover_photo_status)
  WHERE cover_photo_status IN ('pending', 'rejected');

-- 2. Private Storage Bucket: salon-covers (max 50,000 bytes, WebP/JPEG/PNG only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'salon-covers',
      'salon-covers',
      false,
      50000,
      ARRAY['image/webp', 'image/jpeg', 'image/png']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = 50000,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

    DROP POLICY IF EXISTS "salon_covers_admin_select" ON storage.objects;
    CREATE POLICY "salon_covers_admin_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'salon-covers' AND public.is_admin());

    DROP POLICY IF EXISTS "salon_covers_owner_select" ON storage.objects;
    CREATE POLICY "salon_covers_owner_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'salon-covers'
        AND EXISTS (
          SELECT 1 FROM public.shops s
          WHERE s.id::text = (storage.foldername(name))[1]
            AND s.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS "salon_covers_owner_insert" ON storage.objects;
    CREATE POLICY "salon_covers_owner_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'salon-covers'
        AND (
          public.is_admin()
          OR EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id::text = (storage.foldername(name))[1]
              AND s.owner_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "salon_covers_admin_delete" ON storage.objects;
    CREATE POLICY "salon_covers_admin_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'salon-covers'
        AND (
          public.is_admin()
          OR (
            EXISTS (
              SELECT 1 FROM public.shops s
              WHERE s.id::text = (storage.foldername(name))[1]
                AND s.owner_id = auth.uid()
                AND COALESCE(s.cover_photo_path, '') <> name
            )
          )
        )
      );
  END IF;
END $$;

-- 3. Authorization Helper: Only Super Admin & Operations Admin can moderate salon images
CREATE OR REPLACE FUNCTION public.can_moderate_salon_images()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND COALESCE(p.admin_scope, '') IN ('super_admin', 'operations_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.can_moderate_salon_images() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_moderate_salon_images() TO authenticated;

-- 4. Singleton Salon Image Settings Table (strict hard-limit enforcement)
CREATE TABLE IF NOT EXISTS public.salon_image_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  logo_upload_enabled BOOLEAN NOT NULL DEFAULT true,
  cover_photo_upload_enabled BOOLEAN NOT NULL DEFAULT true,
  require_logo_approval BOOLEAN NOT NULL DEFAULT true,
  require_cover_photo_approval BOOLEAN NOT NULL DEFAULT true,
  max_logo_size_bytes INTEGER NOT NULL DEFAULT 10000
    CHECK (max_logo_size_bytes > 0 AND max_logo_size_bytes <= 10000),
  max_cover_size_bytes INTEGER NOT NULL DEFAULT 50000
    CHECK (max_cover_size_bytes > 0 AND max_cover_size_bytes <= 50000),
  max_original_logo_bytes INTEGER NOT NULL DEFAULT 10485760
    CHECK (max_original_logo_bytes > 0 AND max_original_logo_bytes <= 10485760),
  max_original_cover_bytes INTEGER NOT NULL DEFAULT 15728640
    CHECK (max_original_cover_bytes > 0 AND max_original_cover_bytes <= 15728640),
  max_pending_per_type INTEGER NOT NULL DEFAULT 1
    CHECK (max_pending_per_type = 1),
  upload_cooldown_seconds INTEGER NOT NULL DEFAULT 30
    CHECK (upload_cooldown_seconds >= 0 AND upload_cooldown_seconds <= 86400),
  auto_cleanup_enabled BOOLEAN NOT NULL DEFAULT true,
  allow_replacement BOOLEAN NOT NULL DEFAULT true,
  storage_alert_thresholds JSONB NOT NULL DEFAULT '[50, 75, 90, 95]'::jsonb,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.salon_image_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.salon_image_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salon_image_settings_select" ON public.salon_image_settings;
CREATE POLICY "salon_image_settings_select" ON public.salon_image_settings
  FOR SELECT TO authenticated
  USING (true);

-- 5. Storage Cleanup Audit History Table
CREATE TABLE IF NOT EXISTS public.salon_image_cleanup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  bucket_name TEXT NOT NULL CHECK (bucket_name IN ('salon-logos', 'salon-covers', 'both')),
  files_removed INTEGER NOT NULL DEFAULT 0 CHECK (files_removed >= 0),
  bytes_reclaimed INTEGER NOT NULL DEFAULT 0 CHECK (bytes_reclaimed >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'partial', 'failed')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.salon_image_cleanup_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salon_image_cleanup_logs_admin_select" ON public.salon_image_cleanup_logs;
CREATE POLICY "salon_image_cleanup_logs_admin_select" ON public.salon_image_cleanup_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- 6. Trigger to protect cover photo moderation fields from direct client edits
CREATE OR REPLACE FUNCTION public.fn_protect_shop_cover_photo_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (
    OLD.cover_photo_status IS DISTINCT FROM NEW.cover_photo_status
    OR OLD.cover_photo_path IS DISTINCT FROM NEW.cover_photo_path
    OR OLD.cover_photo_url IS DISTINCT FROM NEW.cover_photo_url
    OR OLD.cover_photo_reviewed_by IS DISTINCT FROM NEW.cover_photo_reviewed_by
    OR OLD.cover_photo_reviewed_at IS DISTINCT FROM NEW.cover_photo_reviewed_at
    OR OLD.cover_photo_rejection_reason IS DISTINCT FROM NEW.cover_photo_rejection_reason
    OR OLD.cover_photo_version IS DISTINCT FROM NEW.cover_photo_version
  ) THEN
    IF NOT (
      public.can_moderate_salon_images()
      OR COALESCE(current_setting('trimly.cover_rpc_bypass', true), '') = 'on'
    ) THEN
      RAISE EXCEPTION 'Unauthorized: Shop cover photo moderation fields can only be updated through verified server operations.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_cover_photo_fields ON public.shops;
CREATE TRIGGER trg_protect_shop_cover_photo_fields
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_shop_cover_photo_fields();

-- 7. Owner RPC: Submit or Replace Pending Shop Cover Photo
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
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  IF FOUND AND NOT v_settings.cover_photo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Shop cover photo uploads are currently disabled by platform administrators.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a shop cover photo.';
  END IF;

  IF v_shop.cover_photo_path IS NOT NULL AND FOUND AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Cover photo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000) THEN
    RAISE EXCEPTION 'Cover photo file size must be between 1 and % bytes.', LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000);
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

-- 8. Owner RPC: Remove Shop Cover Photo (never affects salon logo)
CREATE OR REPLACE FUNCTION public.owner_remove_salon_cover_photo(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can remove this shop cover photo.';
  END IF;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET cover_photo_path = NULL,
      cover_photo_url = NULL,
      pending_cover_photo_path = NULL,
      cover_photo_status = 'none',
      cover_photo_size_bytes = NULL,
      cover_photo_width = NULL,
      cover_photo_height = NULL,
      pending_cover_photo_size_bytes = NULL,
      pending_cover_photo_width = NULL,
      pending_cover_photo_height = NULL,
      cover_photo_rejection_reason = NULL,
      cover_photo_uploaded_at = now(),
      cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_REMOVED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'removed_cover_photo_path', v_shop.cover_photo_path,
      'removed_pending_path', v_shop.pending_cover_photo_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'removed_cover_photo_path', v_shop.cover_photo_path,
    'removed_pending_path', v_shop.pending_cover_photo_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_remove_salon_cover_photo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_remove_salon_cover_photo(UUID) TO authenticated;

-- 9. Admin RPC: Independently Approve, Reject, or Remove Shop Cover Photo
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_cover_photo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_cover_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only Super Admin or Operations Admin can moderate shop cover photos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove', 'request_replacement') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_cover_path := v_shop.cover_photo_path;
  v_old_pending_path := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_cover_photo_path IS NULL THEN
      RAISE EXCEPTION 'No pending shop cover photo found to approve.';
    END IF;

    UPDATE public.shops
    SET cover_photo_path = v_shop.pending_cover_photo_path,
        cover_photo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), cover_photo_url),
        cover_photo_size_bytes = COALESCE(v_shop.pending_cover_photo_size_bytes, cover_photo_size_bytes),
        cover_photo_width = COALESCE(v_shop.pending_cover_photo_width, cover_photo_width),
        cover_photo_height = COALESCE(v_shop.pending_cover_photo_height, cover_photo_height),
        pending_cover_photo_path = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = 'approved',
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = NULL,
        cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Approved';
    v_notify_msg := format('Your shop cover photo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_cover_photo_path = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = CASE WHEN v_shop.cover_photo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Rejected';
    v_notify_msg := format('Your shop cover photo for %s was rejected: %s', v_shop.name, v_reason);
  ELSIF v_decision = 'request_replacement' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Please provide a reason for requesting a replacement.';
    END IF;

    UPDATE public.shops
    SET cover_photo_rejection_reason = v_reason,
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Replacement Shop Photo Requested';
    v_notify_msg := format('Trimly requested a replacement cover photo for %s: %s', v_shop.name, v_reason);
  ELSE
    UPDATE public.shops
    SET cover_photo_path = NULL,
        cover_photo_url = NULL,
        pending_cover_photo_path = NULL,
        cover_photo_size_bytes = NULL,
        cover_photo_width = NULL,
        cover_photo_height = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = 'rejected',
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Removed';
    v_notify_msg := format('The shop cover photo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_cover_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_COVER_PHOTO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_COVER_PHOTO_REJECTED'
      WHEN v_decision = 'request_replacement' THEN 'SALON_COVER_PHOTO_REPLACEMENT_REQUESTED'
      ELSE 'SALON_COVER_PHOTO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_cover_photo_path', v_old_cover_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_cover_path IS NOT NULL AND v_old_cover_path <> v_old_pending_path THEN jsonb_build_array(v_old_cover_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN COALESCE((
        SELECT jsonb_agg(p) FROM (VALUES (v_old_cover_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_cover_photo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_cover_photo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 10. Harden admin_moderate_salon_logo to enforce can_moderate_salon_images() and bump logo_version
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_logo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_logo_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only Super Admin or Operations Admin can moderate salon logos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove', 'request_replacement') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_logo_path := v_shop.logo_path;
  v_old_pending_path := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_logo_path IS NULL THEN
      RAISE EXCEPTION 'No pending logo found to approve.';
    END IF;

    UPDATE public.shops
    SET logo_path = v_shop.pending_logo_path,
        logo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), logo_url),
        logo_size_bytes = COALESCE(v_shop.pending_logo_size_bytes, logo_size_bytes),
        logo_width = COALESCE(v_shop.pending_logo_width, logo_width),
        logo_height = COALESCE(v_shop.pending_logo_height, logo_height),
        pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'approved',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = NULL,
        logo_version = COALESCE(logo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Approved';
    v_notify_msg := format('Your logo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = CASE WHEN v_shop.logo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Rejected';
    v_notify_msg := format('Your logo submission for %s was rejected: %s', v_shop.name, v_reason);
  ELSIF v_decision = 'request_replacement' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Please provide a reason for requesting a replacement.';
    END IF;

    UPDATE public.shops
    SET logo_rejection_reason = v_reason,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Replacement Salon Logo Requested';
    v_notify_msg := format('Trimly requested a replacement logo for %s: %s', v_shop.name, v_reason);
  ELSE
    UPDATE public.shops
    SET logo_path = NULL,
        logo_url = NULL,
        pending_logo_path = NULL,
        logo_size_bytes = NULL,
        logo_width = NULL,
        logo_height = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'rejected',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        logo_version = COALESCE(logo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Removed';
    v_notify_msg := format('The logo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_logo_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_LOGO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_LOGO_REJECTED'
      WHEN v_decision = 'request_replacement' THEN 'SALON_LOGO_REPLACEMENT_REQUESTED'
      ELSE 'SALON_LOGO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_logo_path', v_old_logo_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_logo_path IS NOT NULL AND v_old_logo_path <> v_old_pending_path THEN jsonb_build_array(v_old_logo_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN COALESCE((
        SELECT jsonb_agg(p) FROM (VALUES (v_old_logo_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 11. Admin RPC: Real Storage Analytics (from public.shops & cleanup logs)
CREATE OR REPLACE FUNCTION public.admin_get_salon_image_storage_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_stats JSONB;
  v_cleanup JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required.';
  END IF;

  SELECT jsonb_build_object(
    'total_salons', COUNT(*),
    'salons_with_logo', COUNT(*) FILTER (WHERE logo_path IS NOT NULL),
    'salons_without_logo', COUNT(*) FILTER (WHERE logo_path IS NULL),
    'salons_with_cover', COUNT(*) FILTER (WHERE cover_photo_path IS NOT NULL),
    'salons_without_cover', COUNT(*) FILTER (WHERE cover_photo_path IS NULL),
    'pending_logos', COUNT(*) FILTER (WHERE logo_status = 'pending' OR pending_logo_path IS NOT NULL),
    'pending_covers', COUNT(*) FILTER (WHERE cover_photo_status = 'pending' OR pending_cover_photo_path IS NOT NULL),
    'total_logo_bytes', COALESCE(SUM(logo_size_bytes) FILTER (WHERE logo_path IS NOT NULL), 0),
    'total_cover_bytes', COALESCE(SUM(cover_photo_size_bytes) FILTER (WHERE cover_photo_path IS NOT NULL), 0),
    'pending_logo_bytes', COALESCE(SUM(pending_logo_size_bytes) FILTER (WHERE pending_logo_path IS NOT NULL), 0),
    'pending_cover_bytes', COALESCE(SUM(pending_cover_photo_size_bytes) FILTER (WHERE pending_cover_photo_path IS NOT NULL), 0),
    'avg_logo_bytes', COALESCE(ROUND(AVG(logo_size_bytes) FILTER (WHERE logo_path IS NOT NULL)), 0),
    'avg_cover_bytes', COALESCE(ROUND(AVG(cover_photo_size_bytes) FILTER (WHERE cover_photo_path IS NOT NULL)), 0)
  ) INTO v_stats
  FROM public.shops;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_cleanup
  FROM (
    SELECT id, bucket_name, files_removed, bytes_reclaimed, status, created_at
    FROM public.salon_image_cleanup_logs
    ORDER BY created_at DESC
    LIMIT 10
  ) t;

  RETURN v_stats || jsonb_build_object(
    'total_managed_bytes',
      COALESCE((v_stats->>'total_logo_bytes')::bigint, 0) +
      COALESCE((v_stats->>'total_cover_bytes')::bigint, 0) +
      COALESCE((v_stats->>'pending_logo_bytes')::bigint, 0) +
      COALESCE((v_stats->>'pending_cover_bytes')::bigint, 0),
    'cleanup_history', v_cleanup
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_salon_image_storage_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_salon_image_storage_stats() TO authenticated;

-- 12. Super Admin RPC: Update Salon Image Settings (never exceeding hard limits)
CREATE OR REPLACE FUNCTION public.admin_update_salon_image_settings(
  p_logo_upload_enabled BOOLEAN,
  p_cover_photo_upload_enabled BOOLEAN,
  p_require_logo_approval BOOLEAN,
  p_require_cover_photo_approval BOOLEAN,
  p_max_logo_size_bytes INTEGER,
  p_max_cover_size_bytes INTEGER,
  p_max_original_logo_bytes INTEGER,
  p_max_original_cover_bytes INTEGER,
  p_upload_cooldown_seconds INTEGER,
  p_auto_cleanup_enabled BOOLEAN,
  p_allow_replacement BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_super BOOLEAN;
  v_row public.salon_image_settings%ROWTYPE;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'admin' AND admin_scope = 'super_admin'
  ) INTO v_is_super;

  IF NOT v_is_super THEN
    RAISE EXCEPTION 'Only Super Admin can update salon image settings.';
  END IF;

  IF p_max_logo_size_bytes < 1024 OR p_max_logo_size_bytes > 10000 THEN
    RAISE EXCEPTION 'Maximum logo size must be between 1,024 and 10,000 bytes.';
  END IF;
  IF p_max_cover_size_bytes < 5120 OR p_max_cover_size_bytes > 50000 THEN
    RAISE EXCEPTION 'Maximum cover photo size must be between 5,120 and 50,000 bytes.';
  END IF;

  UPDATE public.salon_image_settings
  SET logo_upload_enabled = COALESCE(p_logo_upload_enabled, logo_upload_enabled),
      cover_photo_upload_enabled = COALESCE(p_cover_photo_upload_enabled, cover_photo_upload_enabled),
      require_logo_approval = COALESCE(p_require_logo_approval, require_logo_approval),
      require_cover_photo_approval = COALESCE(p_require_cover_photo_approval, require_cover_photo_approval),
      max_logo_size_bytes = p_max_logo_size_bytes,
      max_cover_size_bytes = p_max_cover_size_bytes,
      max_original_logo_bytes = LEAST(GREATEST(p_max_original_logo_bytes, 102400), 10485760),
      max_original_cover_bytes = LEAST(GREATEST(p_max_original_cover_bytes, 204800), 15728640),
      upload_cooldown_seconds = LEAST(GREATEST(p_upload_cooldown_seconds, 0), 86400),
      auto_cleanup_enabled = COALESCE(p_auto_cleanup_enabled, auto_cleanup_enabled),
      allow_replacement = COALESCE(p_allow_replacement, allow_replacement),
      updated_by = v_uid,
      updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_IMAGE_SETTINGS_UPDATED',
    'salon_image_settings',
    '1',
    to_jsonb(v_row)
  );

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_salon_image_settings(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_salon_image_settings(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
