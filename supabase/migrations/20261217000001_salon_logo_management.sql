-- ============================================================================
-- Migration: 20261217000001_salon_logo_management.sql
-- Purpose: Complete Salon Logo Management System (one approved logo + at most
--          one pending replacement per salon, <= 10,000 bytes, <= 256x256,
--          private 'salon-logos' bucket, admin moderation, audit & notifications).
-- ============================================================================

-- 1. Additive columns on public.shops (preserving all existing salon records)
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS logo_path TEXT,
  ADD COLUMN IF NOT EXISTS pending_logo_path TEXT,
  ADD COLUMN IF NOT EXISTS logo_status TEXT NOT NULL DEFAULT 'none'
    CHECK (logo_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS logo_size_bytes INTEGER
    CHECK (logo_size_bytes IS NULL OR (logo_size_bytes > 0 AND logo_size_bytes <= 10000)),
  ADD COLUMN IF NOT EXISTS logo_width INTEGER
    CHECK (logo_width IS NULL OR (logo_width > 0 AND logo_width <= 256)),
  ADD COLUMN IF NOT EXISTS logo_height INTEGER
    CHECK (logo_height IS NULL OR (logo_height > 0 AND logo_height <= 256)),
  ADD COLUMN IF NOT EXISTS pending_logo_size_bytes INTEGER
    CHECK (pending_logo_size_bytes IS NULL OR (pending_logo_size_bytes > 0 AND pending_logo_size_bytes <= 10000)),
  ADD COLUMN IF NOT EXISTS pending_logo_width INTEGER
    CHECK (pending_logo_width IS NULL OR (pending_logo_width > 0 AND pending_logo_width <= 256)),
  ADD COLUMN IF NOT EXISTS pending_logo_height INTEGER
    CHECK (pending_logo_height IS NULL OR (pending_logo_height > 0 AND pending_logo_height <= 256)),
  ADD COLUMN IF NOT EXISTS logo_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS logo_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS logo_reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS logo_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS logo_rejection_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_shops_logo_status
  ON public.shops (logo_status)
  WHERE logo_status IN ('pending', 'rejected');

-- 2. Private Storage Bucket: salon-logos (max 10,000 bytes, WebP/JPEG/PNG only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'salon-logos',
      'salon-logos',
      false,
      10000,
      ARRAY['image/webp', 'image/jpeg', 'image/png']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = 10000,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

    DROP POLICY IF EXISTS "salon_logos_admin_select" ON storage.objects;
    CREATE POLICY "salon_logos_admin_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'salon-logos' AND public.is_admin());

    DROP POLICY IF EXISTS "salon_logos_owner_select" ON storage.objects;
    CREATE POLICY "salon_logos_owner_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'salon-logos'
        AND EXISTS (
          SELECT 1 FROM public.shops s
          WHERE s.id::text = (storage.foldername(name))[1]
            AND s.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS "salon_logos_owner_insert" ON storage.objects;
    CREATE POLICY "salon_logos_owner_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'salon-logos'
        AND (
          public.is_admin()
          OR EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id::text = (storage.foldername(name))[1]
              AND s.owner_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "salon_logos_admin_delete" ON storage.objects;
    CREATE POLICY "salon_logos_admin_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'salon-logos'
        AND (
          public.is_admin()
          OR (
            EXISTS (
              SELECT 1 FROM public.shops s
              WHERE s.id::text = (storage.foldername(name))[1]
                AND s.owner_id = auth.uid()
                AND COALESCE(s.logo_path, '') <> name
            )
          )
        )
      );
  END IF;
END $$;

-- 3. Prevent owners or staff from self-approving logos via direct table updates
CREATE OR REPLACE FUNCTION public.fn_protect_shop_logo_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (
    OLD.logo_status IS DISTINCT FROM NEW.logo_status
    OR OLD.logo_path IS DISTINCT FROM NEW.logo_path
    OR OLD.logo_reviewed_by IS DISTINCT FROM NEW.logo_reviewed_by
    OR OLD.logo_reviewed_at IS DISTINCT FROM NEW.logo_reviewed_at
    OR OLD.logo_rejection_reason IS DISTINCT FROM NEW.logo_rejection_reason
  ) THEN
    IF NOT (
      public.is_admin()
      OR COALESCE(current_setting('trimly.logo_rpc_bypass', true), '') = 'on'
    ) THEN
      RAISE EXCEPTION 'Unauthorized: Salon logo moderation fields can only be updated through verified server operations.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_logo_fields ON public.shops;
CREATE TRIGGER trg_protect_shop_logo_fields
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_shop_logo_fields();

-- 4. Owner RPC: Submit or Replace Pending Salon Logo (keeps existing approved logo_path)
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
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a salon logo.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Logo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > 10000 THEN
    RAISE EXCEPTION 'Logo file size must be between 1 and 10,000 bytes.';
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

-- 5. Owner RPC: Remove Salon Logo (clears active & pending references)
CREATE OR REPLACE FUNCTION public.owner_remove_salon_logo(p_shop_id UUID)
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

  IF v_shop.owner_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the salon owner can remove this salon logo.';
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET logo_path = NULL,
      logo_url = NULL,
      pending_logo_path = NULL,
      logo_status = 'none',
      logo_size_bytes = NULL,
      logo_width = NULL,
      logo_height = NULL,
      pending_logo_size_bytes = NULL,
      pending_logo_width = NULL,
      pending_logo_height = NULL,
      logo_rejection_reason = NULL,
      logo_updated_at = now(),
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_REMOVED',
    'shops',
    p_shop_id::text,
    jsonb_build_object('removed_logo_path', v_shop.logo_path, 'removed_pending_path', v_shop.pending_logo_path)
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'removed_logo_path', v_shop.logo_path,
    'removed_pending_path', v_shop.pending_logo_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_remove_salon_logo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_remove_salon_logo(UUID) TO authenticated;

-- 6. Admin RPC: Approve, Reject, or Remove Salon Logo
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
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only authorized administrators can moderate salon logos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove') THEN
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
  ELSE
    -- remove inappropriate logo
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
      WHEN v_decision = 'remove' THEN (
        SELECT jsonb_agg(p) FROM (VALUES (v_old_logo_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      )
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) TO authenticated;
