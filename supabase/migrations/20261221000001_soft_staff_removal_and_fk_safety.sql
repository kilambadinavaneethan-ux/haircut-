-- Trimly Safe Soft Staff Removal & Foreign Key Integrity Fix
-- Migration: 20261221000001_soft_staff_removal_and_fk_safety.sql
--
-- Root cause fixed:
--   owner_release_staff_from_shop() and staff_leave_shop() previously executed
--   `DELETE FROM public.barbers`, which violated foreign key constraints
--   (staff_breaks_barber_id_fkey, payment_orders_barber_id_fkey) whenever the
--   worker had any historical break or payment record.
--
-- Solution:
--   Non-destructive soft removal. Marks public.barbers row as membership_status='former'
--   and is_active=false, records removed_at / removed_by / removal_reason, auto-closes
--   any open staff_breaks row while preserving all break history, checks active queue
--   and upcoming appointments, removes only the selected salon's shop_staff membership,
--   updates staff_employment_history, notifies the worker, and logs an audit entry.
--   NEVER deletes barbers, profiles, professional_profiles, reviews, breaks, or payments.

-- ============================================================================
-- 1. ADDITIVE MEMBERSHIP LIFECYCLE COLUMNS
-- ============================================================================
ALTER TABLE public.barbers
  ADD COLUMN IF NOT EXISTS membership_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS removed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS removal_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'barbers_membership_status_check'
  ) THEN
    ALTER TABLE public.barbers
      ADD CONSTRAINT barbers_membership_status_check
      CHECK (membership_status IN ('active', 'inactive', 'former'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_barbers_shop_membership
  ON public.barbers(shop_id, membership_status);

ALTER TABLE public.staff_employment_history
  ADD COLUMN IF NOT EXISTS removed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS removal_reason TEXT;

-- ============================================================================
-- 2. PREVENT FORMER STAFF FROM REACTIVATING THEIR OLD SALON CHAIR
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_chair_state(chair uuid, action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  b public.barbers;
BEGIN
  SELECT * INTO STRICT b FROM public.barbers WHERE id = chair AND user_id = auth.uid() FOR UPDATE;
  IF NOT public.account_active() OR NOT public.is_shop_staff(b.shop_id) THEN
    RAISE EXCEPTION 'You do not have permission to perform this action.';
  END IF;
  IF COALESCE(b.membership_status, 'active') = 'former' THEN
    RAISE EXCEPTION 'This worker is already inactive.';
  END IF;

  IF action = 'resume' THEN
    UPDATE public.staff_breaks
      SET ended_at = now()
      WHERE barber_id = chair AND user_id = auth.uid() AND ended_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Contact your owner to activate this chair.';
    END IF;
  ELSE
    IF NOT b.is_active OR EXISTS (
      SELECT 1 FROM public.queue_entries WHERE barber_id = chair AND status = 'in_service'
    ) THEN
      RAISE EXCEPTION 'Finish active service first.';
    END IF;
    INSERT INTO public.staff_breaks (shop_id, user_id, barber_id, kind)
    VALUES (b.shop_id, auth.uid(), chair, action);
  END IF;

  UPDATE public.barbers
    SET is_active = (action = 'resume'),
        membership_status = CASE WHEN action = 'resume' THEN 'active' ELSE 'inactive' END
    WHERE id = chair;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chair_state(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chair_state(uuid, text) TO authenticated;

-- ============================================================================
-- 3. PRE-REMOVAL PREVIEW RPC (PHOTO, WORKER ID, JOIN DATE, ACTIVE BOOKINGS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_staff_removal_preview(
  p_shop_id UUID,
  p_barber_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_barber public.barbers%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_worker_id TEXT;
  v_joined_at TIMESTAMPTZ;
  v_completed_services INTEGER := 0;
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
  v_on_break BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You do not have permission to perform this action.');
  END IF;

  SELECT * INTO v_barber FROM public.barbers WHERE id = p_barber_id AND shop_id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Staff member not found in this salon.');
  END IF;

  IF v_barber.user_id IS NOT NULL THEN
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_barber.user_id;
    SELECT professional_code INTO v_worker_id
    FROM public.professional_profiles
    WHERE user_id = v_barber.user_id;

    SELECT created_at INTO v_joined_at
    FROM public.shop_staff
    WHERE shop_id = p_shop_id AND user_id = v_barber.user_id
    LIMIT 1;
  END IF;

  SELECT COUNT(*)::integer INTO v_completed_services
  FROM public.queue_entries
  WHERE shop_id = p_shop_id
    AND barber_id = p_barber_id
    AND status = 'completed';

  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries
  WHERE shop_id = p_shop_id
    AND barber_id = p_barber_id
    AND status IN ('waiting', 'called', 'skipped', 'in_service');

  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments
  WHERE shop_id = p_shop_id
    AND assigned_stylist_id = p_barber_id
    AND appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND appointment_end > timezone('utc'::text, now());

  SELECT EXISTS (
    SELECT 1 FROM public.staff_breaks
    WHERE barber_id = p_barber_id AND ended_at IS NULL
  ) INTO v_on_break;

  RETURN jsonb_build_object(
    'success', true,
    'barber_id', v_barber.id,
    'staff_user_id', v_barber.user_id,
    'worker_name', COALESCE(NULLIF(trim(v_profile.full_name), ''), v_barber.name),
    'avatar_url', v_profile.avatar_url,
    'worker_id', v_worker_id,
    'joined_at', COALESCE(v_joined_at, v_barber.created_at),
    'completed_services', v_completed_services,
    'active_queue_count', v_active_queue,
    'active_appointment_count', v_active_appointments,
    'has_active_bookings', (v_active_queue + v_active_appointments) > 0,
    'on_active_break', v_on_break,
    'membership_status', COALESCE(v_barber.membership_status, 'active')
  );
END;
$$;

-- ============================================================================
-- 4. SAFE TRANSACTIONAL OWNER SOFT-REMOVAL RPC (NO DELETE FROM barbers!)
-- ============================================================================
DROP FUNCTION IF EXISTS public.owner_release_staff_from_shop(UUID, UUID, UUID);

CREATE OR REPLACE FUNCTION public.owner_release_staff_from_shop(
  p_shop_id UUID,
  p_barber_id UUID DEFAULT NULL,
  p_staff_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_barber public.barbers%ROWTYPE;
  v_barber_id UUID := p_barber_id;
  v_staff_user_id UUID := NULL;
  v_shop_name TEXT;
  v_worker_id TEXT;
  v_clean_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 400), '');
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
  v_closed_breaks INTEGER := 0;
  v_had_active_row BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  IF p_shop_id IS NULL OR NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You do not have permission to perform this action.'
    );
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHOP_NOT_FOUND',
      'message', 'Selected salon not found.'
    );
  END IF;

  IF p_barber_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers
    WHERE id = p_barber_id AND shop_id = p_shop_id
    FOR UPDATE;
    IF FOUND THEN
      v_barber_id := v_barber.id;
      v_staff_user_id := v_barber.user_id;
    END IF;
  END IF;

  IF p_staff_id IS NOT NULL AND v_staff_user_id IS NULL THEN
    SELECT user_id INTO v_staff_user_id
    FROM public.shop_staff
    WHERE id = p_staff_id AND shop_id = p_shop_id;
  END IF;

  IF v_barber_id IS NULL AND v_staff_user_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;
    IF FOUND THEN
      v_barber_id := v_barber.id;
    END IF;
  END IF;

  IF v_barber_id IS NULL AND v_staff_user_id IS NULL AND p_staff_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NOT_FOUND',
      'message', 'Staff member not found in this salon.'
    );
  END IF;

  -- Duplicate removal protection
  IF v_barber_id IS NOT NULL AND COALESCE(v_barber.membership_status, 'active') = 'former' THEN
    IF v_staff_user_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.shop_staff WHERE shop_id = p_shop_id AND user_id = v_staff_user_id
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'ALREADY_INACTIVE',
        'message', 'This worker is already inactive.'
      );
    END IF;
  END IF;

  -- Check ALL active queue assignments (in_service, waiting, called, skipped)
  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries qe
  WHERE qe.shop_id = p_shop_id
    AND qe.status IN ('waiting', 'called', 'skipped', 'in_service')
    AND (
      (v_barber_id IS NOT NULL AND qe.barber_id = v_barber_id)
      OR (
        v_staff_user_id IS NOT NULL
        AND qe.barber_id IN (
          SELECT b.id FROM public.barbers b
          WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
        )
      )
    );

  -- Check ALL upcoming/active appointments assigned to this worker
  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments a
  WHERE a.shop_id = p_shop_id
    AND a.appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND a.appointment_end > v_now
    AND (
      (v_barber_id IS NOT NULL AND a.assigned_stylist_id = v_barber_id)
      OR (
        v_staff_user_id IS NOT NULL
        AND a.assigned_stylist_id IN (
          SELECT b.id FROM public.barbers b
          WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
        )
      )
    );

  IF (v_active_queue + v_active_appointments) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_BOOKINGS',
      'message', 'This staff member has active bookings. Please reassign or complete them before removing the staff member.',
      'active_queue_count', v_active_queue,
      'active_appointment_count', v_active_appointments
    );
  END IF;

  -- Auto-close any open breaks WITHOUT deleting historical break records
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = p_shop_id
    AND ended_at IS NULL
    AND (
      (v_barber_id IS NOT NULL AND barber_id = v_barber_id)
      OR (v_staff_user_id IS NOT NULL AND user_id = v_staff_user_id)
    );
  GET DIAGNOSTICS v_closed_breaks = ROW_COUNT;

  -- Soft-remove barber chair(s) for THIS salon only (preserves ALL foreign keys & history!)
  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers
    SET is_active = false,
        membership_status = 'former',
        removed_at = v_now,
        removed_by = v_caller,
        removal_reason = v_clean_reason
    WHERE id = v_barber_id AND shop_id = p_shop_id;
    v_had_active_row := true;
  END IF;

  IF v_staff_user_id IS NOT NULL THEN
    UPDATE public.barbers
    SET is_active = false,
        membership_status = 'former',
        removed_at = COALESCE(removed_at, v_now),
        removed_by = COALESCE(removed_by, v_caller),
        removal_reason = COALESCE(removal_reason, v_clean_reason)
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id AND membership_status <> 'former';

    -- Remove salon operational access ONLY for this selected salon
    DELETE FROM public.shop_staff
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id;

    -- Preserve & close employment history record
    UPDATE public.staff_employment_history
    SET status = 'ended',
        left_at = v_now,
        removed_by = v_caller,
        removal_reason = v_clean_reason,
        updated_at = v_now
    WHERE user_id = v_staff_user_id
      AND shop_id = p_shop_id
      AND status = 'active';

    SELECT professional_code INTO v_worker_id
    FROM public.professional_profiles
    WHERE user_id = v_staff_user_id;

    -- Notify the removed worker (keeps personal account & permanent TR-ST ID!)
    INSERT INTO public.notifications (user_id, title, message, type, metadata)
    VALUES (
      v_staff_user_id,
      'Trimly',
      'You have been removed from ' || COALESCE(v_shop_name, 'a salon') || '. Your Trimly account, Worker ID, ratings and history remain preserved.',
      'staff_removed',
      jsonb_build_object(
        'event_key', 'staff_removed:' || p_shop_id::text || ':' || extract(epoch from v_now)::bigint::text,
        'shop_id', p_shop_id,
        'shop_name', v_shop_name,
        'worker_id', v_worker_id
      )
    )
    ON CONFLICT DO NOTHING;
  END IF;

  IF p_staff_id IS NOT NULL THEN
    DELETE FROM public.shop_staff
    WHERE id = p_staff_id AND shop_id = p_shop_id;
  END IF;

  -- Write immutable audit log
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_caller,
    'STAFF_REMOVED_FROM_SALON',
    'shop_staff',
    COALESCE(v_staff_user_id, v_barber_id, p_staff_id)::text,
    jsonb_build_object(
      'shop_id', p_shop_id,
      'barber_id', v_barber_id,
      'staff_user_id', v_staff_user_id,
      'worker_id', v_worker_id,
      'removed_by', v_caller,
      'reason', v_clean_reason,
      'closed_breaks_count', v_closed_breaks,
      'initiated_by', 'owner',
      'soft_removed', true,
      'account_preserved', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'barber_id', v_barber_id,
    'staff_user_id', v_staff_user_id,
    'worker_id', v_worker_id,
    'closed_breaks_count', v_closed_breaks,
    'had_active_row', v_had_active_row,
    'message', 'Staff member removed from your salon successfully.'
  );
END;
$$;

-- ============================================================================
-- 5. SAFE SOFT STAFF SELF-LEAVE RPC (NO DELETE FROM barbers!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_leave_shop(
  p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_shop_id UUID := p_shop_id;
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
BEGIN
  IF v_user_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF v_shop_id IS NULL THEN
    SELECT shop_id INTO v_shop_id
    FROM public.shop_staff
    WHERE user_id = v_user_id
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_shop_id IS NULL THEN
    SELECT shop_id INTO v_shop_id
    FROM public.barbers
    WHERE user_id = v_user_id AND membership_status <> 'former'
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_shop_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'shop_id', NULL, 'message', 'You are not currently assigned to any shop.');
  END IF;

  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries qe
  JOIN public.barbers b ON b.id = qe.barber_id
  WHERE qe.shop_id = v_shop_id
    AND b.shop_id = v_shop_id
    AND b.user_id = v_user_id
    AND qe.status IN ('waiting', 'called', 'skipped', 'in_service');

  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments a
  JOIN public.barbers b ON b.id = a.assigned_stylist_id
  WHERE a.shop_id = v_shop_id
    AND b.shop_id = v_shop_id
    AND b.user_id = v_user_id
    AND a.appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND a.appointment_end > v_now;

  IF (v_active_queue + v_active_appointments) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_BOOKINGS',
      'message', 'This staff member has active bookings. Please reassign or complete them before leaving the salon.'
    );
  END IF;

  -- Auto-close open breaks without deleting historical break rows
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = v_shop_id
    AND user_id = v_user_id
    AND ended_at IS NULL;

  -- Soft-remove barber chair so all historical FKs remain intact
  UPDATE public.barbers
  SET is_active = false,
      membership_status = 'former',
      removed_at = v_now,
      removed_by = v_user_id,
      removal_reason = 'Left salon voluntarily'
  WHERE shop_id = v_shop_id AND user_id = v_user_id;

  DELETE FROM public.shop_staff
  WHERE shop_id = v_shop_id AND user_id = v_user_id;

  UPDATE public.staff_employment_history
  SET status = 'ended',
      left_at = v_now,
      removed_by = v_user_id,
      removal_reason = 'Left salon voluntarily',
      updated_at = v_now
  WHERE user_id = v_user_id
    AND shop_id = v_shop_id
    AND status = 'active';

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_user_id,
    'STAFF_LEFT_OWNER_SHOP',
    'shop_staff',
    v_shop_id::text,
    jsonb_build_object(
      'shop_id', v_shop_id,
      'staff_user_id', v_user_id,
      'initiated_by', 'staff',
      'soft_removed', true,
      'account_preserved', true
    )
  );

  RETURN jsonb_build_object('success', true, 'shop_id', v_shop_id);
END;
$$;

-- ============================================================================
-- 6. REACTIVATING FORMER BARBER ROW CLEANLY WHEN ACCEPTING A NEW JOIN REQUEST
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_barber_reactivate_reset_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Whenever a former worker rejoins via accepted invitation or join code and
  -- is set back to is_active=true by an authoritative server path, clear removal fields
  -- only if membership_status is explicitly restored to 'active'.
  IF NEW.membership_status = 'active' AND OLD.membership_status = 'former' THEN
    NEW.removed_at := NULL;
    NEW.removed_by := NULL;
    NEW.removal_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_barbers_reactivate_cleanup ON public.barbers;
CREATE TRIGGER trg_barbers_reactivate_cleanup
  BEFORE UPDATE OF membership_status ON public.barbers
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_barber_reactivate_reset_removal();

-- Update accept_staff_joining_request to restore membership_status='active' on rejoin
DO $$
DECLARE
  v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.accept_staff_joining_request(uuid)'::regprocedure) INTO v_src;
  IF v_src IS NOT NULL AND v_src LIKE '%UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;%' THEN
    v_src := replace(
      v_src,
      'UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;',
      'UPDATE public.barbers SET is_active = true, membership_status = ''active'', removed_at = NULL, removed_by = NULL, removal_reason = NULL WHERE id = v_barber_id;'
    );
    EXECUTE v_src;
  END IF;
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

-- Update staff_redeem_shop_join_code to also reset membership_status='active' on rejoin
DO $$
DECLARE
  v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.staff_redeem_shop_join_code(text)'::regprocedure) INTO v_src;
  IF v_src IS NOT NULL AND v_src LIKE '%SET is_active = true,%' THEN
    v_src := replace(
      v_src,
      'SET is_active = true,',
      'SET is_active = true, membership_status = ''active'', removed_at = NULL, removed_by = NULL, removal_reason = NULL,'
    );
    EXECUTE v_src;
  END IF;
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

REVOKE ALL ON FUNCTION public.get_staff_removal_preview(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_removal_preview(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_leave_shop(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_leave_shop(UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
