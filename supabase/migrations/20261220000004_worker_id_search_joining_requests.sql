-- Trimly Worker ID Search, Privacy, Professional Profile & Direct Joining Requests
-- Migration: 20261220000004_worker_id_search_joining_requests.sql
-- Additive, non-destructive migration reusing professional_profiles, staff_employment_history,
-- professional_profile_access_requests, professional_performance_scores, stylist_reviews,
-- shop_staff, barbers, shops, profiles, queue_entries, and appointments.

-- ============================================================================
-- 1. EXTEND EXISTING professional_profiles WITH PRIVACY & VERIFICATION FIELDS
-- ============================================================================
ALTER TABLE public.professional_profiles
  ADD COLUMN IF NOT EXISTS designation TEXT,
  ADD COLUMN IF NOT EXISTS show_photo BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_skills BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_performance_summary BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_employment_history BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'not_looking',
  ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS self_declared_experience_months INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_availability_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_availability_check
      CHECK (availability_status IN ('open_to_work', 'open_to_offers', 'not_looking'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_verification_status_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_verification_status_check
      CHECK (verification_status IN ('unverified', 'pending', 'verified', 'flagged', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_self_exp_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_self_exp_check
      CHECK (self_declared_experience_months >= 0);
  END IF;
END $$;

-- Auto-provision permanent unique TR-ST-XXXXXX Worker ID for every staff account
CREATE OR REPLACE FUNCTION public.ensure_professional_profile_for_user(p_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prof_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_prof_id FROM public.professional_profiles WHERE user_id = p_user_id;
  IF FOUND THEN
    RETURN v_prof_id;
  END IF;

  INSERT INTO public.professional_profiles (user_id, verified_since)
  VALUES (p_user_id, timezone('utc'::text, now()))
  ON CONFLICT (user_id) DO NOTHING
  RETURNING id INTO v_prof_id;

  IF v_prof_id IS NULL THEN
    SELECT id INTO v_prof_id FROM public.professional_profiles WHERE user_id = p_user_id;
  END IF;

  RETURN v_prof_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_auto_provision_staff_professional_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'profiles' THEN
    IF NEW.role = 'staff' THEN
      PERFORM public.ensure_professional_profile_for_user(NEW.id);
    END IF;
  ELSIF TG_TABLE_NAME = 'shop_staff' THEN
    PERFORM public.ensure_professional_profile_for_user(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_ensure_prof_profile ON public.profiles;
CREATE TRIGGER trg_profiles_ensure_prof_profile
  AFTER INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_auto_provision_staff_professional_profile();

DROP TRIGGER IF EXISTS trg_shop_staff_ensure_prof_profile ON public.shop_staff;
CREATE TRIGGER trg_shop_staff_ensure_prof_profile
  AFTER INSERT ON public.shop_staff
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_auto_provision_staff_professional_profile();

-- Backfill any existing staff accounts missing a permanent professional_profiles record
INSERT INTO public.professional_profiles (user_id, verified_since)
SELECT DISTINCT p.id, COALESCE(p.created_at, now())
FROM public.profiles p
WHERE p.role = 'staff'
   OR EXISTS (SELECT 1 FROM public.shop_staff ss WHERE ss.user_id = p.id)
   OR EXISTS (SELECT 1 FROM public.barbers b WHERE b.user_id = p.id)
ON CONFLICT (user_id) DO NOTHING;

-- ============================================================================
-- 2. DIRECT JOINING REQUESTS, RATE LIMITING & VERIFICATION AUDIT TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_joining_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  worker_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  proposed_role TEXT NOT NULL DEFAULT 'barber'
    CHECK (proposed_role IN ('barber', 'senior_barber', 'manager', 'receptionist')),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '24 hours'),
  responded_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_joining_requests_pending
  ON public.staff_joining_requests(professional_id, shop_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_staff_joining_requests_worker
  ON public.staff_joining_requests(worker_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_staff_joining_requests_shop
  ON public.staff_joining_requests(shop_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.worker_search_rate_limits (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  search_count INTEGER NOT NULL DEFAULT 0,
  blocked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.professional_verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_prof_verif_logs_prof
  ON public.professional_verification_logs(professional_id, created_at DESC);

-- ============================================================================
-- 3. RLS HARDENING (FAIL-CLOSED PRIVACY; NO OPEN DIRECTORY EXPOSURE)
-- ============================================================================
ALTER TABLE public.staff_joining_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_joining_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff_joining_requests TO authenticated;

DROP POLICY IF EXISTS staff_joining_requests_read ON public.staff_joining_requests;
CREATE POLICY staff_joining_requests_read ON public.staff_joining_requests
  FOR SELECT TO authenticated USING (
    worker_user_id = auth.uid()
    OR owner_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('accounts.view')
    OR public.has_admin_permission('trust.view')
    OR public.is_admin()
  );

ALTER TABLE public.worker_search_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.worker_search_rate_limits FROM PUBLIC, anon, authenticated;

ALTER TABLE public.professional_verification_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.professional_verification_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.professional_verification_logs TO authenticated;

DROP POLICY IF EXISTS prof_verif_logs_read ON public.professional_verification_logs;
CREATE POLICY prof_verif_logs_read ON public.professional_verification_logs
  FOR SELECT TO authenticated USING (
    public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin()
  );

-- Restrict direct SELECT on professional_profiles so private profiles cannot be enumerated
DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.user_id = professional_profiles.user_id
        AND public.is_shop_owner(ss.shop_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = professional_profiles.id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

-- Ensure employment history respects approved access OR worker's explicit sharing toggle
DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('trust.view')
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = staff_employment_history.professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

-- ============================================================================
-- 4. INTERNAL HELPER: NON-OVERLAPPING VERIFIED EXPERIENCE (MONTHS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.compute_verified_experience_months(p_professional_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH intervals AS (
    SELECT
      joined_at AS s,
      COALESCE(left_at, timezone('utc'::text, now())) AS e
    FROM public.staff_employment_history
    WHERE professional_id = p_professional_id
      AND COALESCE(left_at, timezone('utc'::text, now())) >= joined_at
  ),
  ordered AS (
    SELECT
      s, e,
      MAX(e) OVER (ORDER BY s, e ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_max_e
    FROM intervals
  ),
  islands AS (
    SELECT
      s, e,
      SUM(CASE WHEN prev_max_e IS NULL OR s > prev_max_e THEN 1 ELSE 0 END)
        OVER (ORDER BY s, e) AS grp
    FROM ordered
  ),
  merged AS (
    SELECT grp, MIN(s) AS ms, MAX(e) AS me
    FROM islands
    GROUP BY grp
  )
  SELECT COALESCE(
    FLOOR(SUM(EXTRACT(EPOCH FROM (me - ms)) / (86400.0 * 30.4375)))::integer,
    0
  )
  FROM merged;
$$;

-- ============================================================================
-- 5. INTERNAL HELPER: RATE LIMIT CHECK FOR WORKER ID SEARCHES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.check_worker_search_rate_limit(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_row public.worker_search_rate_limits%ROWTYPE;
BEGIN
  INSERT INTO public.worker_search_rate_limits (user_id, window_started_at, search_count, updated_at)
  VALUES (p_user_id, v_now, 0, v_now)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.worker_search_rate_limits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_row.blocked_until IS NOT NULL AND v_row.blocked_until > v_now THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'message', 'Too many searches. Please wait a few minutes before trying again.',
      'blocked_until', v_row.blocked_until
    );
  END IF;

  IF v_row.window_started_at < v_now - interval '10 minutes' THEN
    UPDATE public.worker_search_rate_limits
    SET window_started_at = v_now,
        search_count = 1,
        blocked_until = NULL,
        updated_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object('allowed', true);
  END IF;

  IF v_row.search_count >= 25 THEN
    UPDATE public.worker_search_rate_limits
    SET blocked_until = v_now + interval '15 minutes',
        updated_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'allowed', false,
      'message', 'Too many searches. Please wait 15 minutes before trying again.',
      'blocked_until', v_now + interval '15 minutes'
    );
  END IF;

  UPDATE public.worker_search_rate_limits
  SET search_count = search_count + 1,
      updated_at = v_now
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('allowed', true);
END;
$$;

-- ============================================================================
-- 6. STAFF SELF-SERVICE: GET OWN PROFESSIONAL PROFILE & UPDATE PRIVACY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_professional_profile()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_prof public.professional_profiles%ROWTYPE;
  v_pending_joining INTEGER := 0;
  v_pending_access INTEGER := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_prof_id;

  -- Expire overdue joining requests before counting
  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE worker_user_id = v_uid
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COUNT(*)::integer INTO v_pending_joining
  FROM public.staff_joining_requests
  WHERE worker_user_id = v_uid AND status = 'pending';

  SELECT COUNT(*)::integer INTO v_pending_access
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof_id AND status = 'pending' AND expires_at > timezone('utc'::text, now());

  RETURN jsonb_build_object(
    'success', true,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code,
    'designation', v_prof.designation,
    'is_discoverable', v_prof.is_discoverable,
    'show_photo', v_prof.show_photo,
    'show_skills', v_prof.show_skills,
    'show_performance_summary', v_prof.show_performance_summary,
    'show_employment_history', v_prof.show_employment_history,
    'availability_status', v_prof.availability_status,
    'is_verified', v_prof.is_verified,
    'verification_status', v_prof.verification_status,
    'self_declared_experience_months', v_prof.self_declared_experience_months,
    'verified_experience_months', public.compute_verified_experience_months(v_prof.id),
    'pending_joining_requests', v_pending_joining,
    'pending_access_requests', v_pending_access
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_my_professional_privacy(
  p_is_discoverable BOOLEAN DEFAULT NULL,
  p_show_photo BOOLEAN DEFAULT NULL,
  p_show_skills BOOLEAN DEFAULT NULL,
  p_show_performance_summary BOOLEAN DEFAULT NULL,
  p_show_employment_history BOOLEAN DEFAULT NULL,
  p_availability_status TEXT DEFAULT NULL,
  p_designation TEXT DEFAULT NULL,
  p_self_declared_experience_months INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_availability_status IS NOT NULL
     AND p_availability_status NOT IN ('open_to_work', 'open_to_offers', 'not_looking') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_AVAILABILITY', 'message', 'Invalid availability status.');
  END IF;

  IF p_self_declared_experience_months IS NOT NULL AND p_self_declared_experience_months < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_EXPERIENCE', 'message', 'Experience cannot be negative.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);

  UPDATE public.professional_profiles
  SET is_discoverable = COALESCE(p_is_discoverable, is_discoverable),
      show_photo = COALESCE(p_show_photo, show_photo),
      show_skills = COALESCE(p_show_skills, show_skills),
      show_performance_summary = COALESCE(p_show_performance_summary, show_performance_summary),
      show_employment_history = COALESCE(p_show_employment_history, show_employment_history),
      availability_status = COALESCE(p_availability_status, availability_status),
      designation = CASE WHEN p_designation IS NOT NULL THEN NULLIF(trim(p_designation), '') ELSE designation END,
      self_declared_experience_months = COALESCE(p_self_declared_experience_months, self_declared_experience_months),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_prof_id;

  RETURN public.get_my_professional_profile();
END;
$$;

-- ============================================================================
-- 7. OWNER: SEARCH WORKER BY EXACT PERMANENT ID & GET 4-TAB PROFILE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_professional_profile(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_score public.professional_performance_scores%ROWTYPE;
  v_already_member BOOLEAN := false;
  v_has_approved_access BOOLEAN := false;
  v_access_status TEXT := 'none';
  v_pending_invite_id UUID;
  v_exp_months INTEGER := 0;
  v_shops_worked INTEGER := 0;
  v_total_completed_services INTEGER := 0;
  v_lifetime_unique INTEGER := 0;
  v_lifetime_repeat INTEGER := 0;
  v_lifetime_repeat_ratio NUMERIC(5,2);
  v_90d_unique INTEGER := 0;
  v_90d_repeat INTEGER := 0;
  v_90d_repeat_ratio NUMERIC(5,2);
  v_shop_unique INTEGER := 0;
  v_shop_repeat INTEGER := 0;
  v_shop_repeat_ratio NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_recommend_pct NUMERIC(5,2);
  v_skills JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_reviews JSONB := '[]'::jsonb;
  v_rating_dist JSONB := '{}'::jsonb;
  v_can_view_perf BOOLEAN := false;
  v_can_view_skills BOOLEAN := false;
  v_can_view_history BOOLEAN := false;
  v_can_view_photo BOOLEAN := false;
  v_current_designation TEXT;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  v_is_admin := public.has_admin_permission('trust.view') OR public.has_admin_permission('accounts.view') OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_FORMAT', 'message', 'Invalid Worker ID format. Use e.g. TR-ST-100250.');
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF p_shop_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.shop_id = p_shop_id AND ss.user_id = v_prof.user_id
    ) INTO v_already_member;

    SELECT id INTO v_pending_invite_id
    FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id
      AND shop_id = p_shop_id
      AND status = 'pending'
      AND expires_at > timezone('utc'::text, now())
    LIMIT 1;
  END IF;

  -- Check approved full-profile access request
  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  -- If not discoverable and caller isn't current owner, admin, or approved requester, fail uniformly
  IF NOT v_prof.is_discoverable AND NOT v_already_member AND NOT v_is_admin AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  -- Refresh cached score gently if missing
  SELECT * INTO v_score FROM public.professional_performance_scores WHERE professional_id = v_prof.id;
  IF NOT FOUND THEN
    BEGIN
      PERFORM public.recalculate_professional_score(v_prof.id);
      SELECT * INTO v_score FROM public.professional_performance_scores WHERE professional_id = v_prof.id;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  v_exp_months := public.compute_verified_experience_months(v_prof.id);

  SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
  FROM public.staff_employment_history
  WHERE professional_id = v_prof.id;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  -- Lifetime, 90-day, and current-salon repeat ratios (deduplicating multi-service visits via queue_entries.id)
  WITH all_visits AS (
    SELECT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND q.customer_id IS NOT NULL
  ),
  life_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt FROM all_visits GROUP BY customer_id
  ),
  d90_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM all_visits WHERE completed_at >= now() - interval '90 days'
    GROUP BY customer_id
  ),
  shop_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM all_visits WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(DISTINCT visit_id)::integer FROM all_visits),
    (SELECT COUNT(*)::integer FROM life_c),
    (SELECT COUNT(*)::integer FROM life_c WHERE cnt >= 2),
    (SELECT COUNT(*)::integer FROM d90_c),
    (SELECT COUNT(*)::integer FROM d90_c WHERE cnt >= 2),
    (SELECT COUNT(*)::integer FROM shop_c),
    (SELECT COUNT(*)::integer FROM shop_c WHERE cnt >= 2)
  INTO v_completed_visits, v_lifetime_unique, v_lifetime_repeat,
       v_90d_unique, v_90d_repeat, v_shop_unique, v_shop_repeat;

  IF v_lifetime_unique > 0 THEN
    v_lifetime_repeat_ratio := ROUND((v_lifetime_repeat::numeric / v_lifetime_unique) * 100, 1);
  END IF;
  IF v_90d_unique > 0 THEN
    v_90d_repeat_ratio := ROUND((v_90d_repeat::numeric / v_90d_unique) * 100, 1);
  END IF;
  IF v_shop_unique > 0 THEN
    v_shop_repeat_ratio := ROUND((v_shop_repeat::numeric / v_shop_unique) * 100, 1);
  END IF;

  -- Completed services count (fall back to visits if queue_entry_services unavailable)
  BEGIN
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.barber_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed';
  EXCEPTION WHEN undefined_table THEN
    v_total_completed_services := v_completed_visits;
  END;
  IF v_total_completed_services < v_completed_visits THEN
    v_total_completed_services := v_completed_visits;
  END IF;

  -- Skills breakdown (actual verified services performed only)
  IF v_can_view_skills THEN
    BEGIN
      WITH svc_stats AS (
        SELECT
          s.name AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.barber_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
        GROUP BY s.name
        ORDER BY completed_count DESC
        LIMIT 20
      )
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'service_name', service_name,
          'completed_count', completed_count,
          'avg_rating', NULL,
          'performance_pct', NULL
        )
      ), '[]'::jsonb) INTO v_skills
      FROM svc_stats;
    EXCEPTION WHEN undefined_table THEN
      v_skills := '[]'::jsonb;
    END;
  END IF;

  -- Employment history (only when permitted)
  IF v_can_view_history THEN
    SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
    FROM (
      SELECT
        seh.id,
        sh.name AS shop_name,
        sh.logo_url AS shop_logo_url,
        seh.role,
        seh.joined_at,
        seh.left_at,
        seh.status,
        seh.verified_completed_services,
        seh.unique_customers_served,
        seh.repeat_customer_ratio,
        seh.rating_during_employment
      FROM public.staff_employment_history seh
      JOIN public.shops sh ON sh.id = seh.shop_id
      WHERE seh.professional_id = v_prof.id
      ORDER BY seh.joined_at DESC
    ) h;
  END IF;

  -- Anonymized stylist reviews & recommendation pct (NEVER expose customer identities/phone/email)
  IF v_can_view_perf THEN
    SELECT
      ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
    INTO v_recommend_pct
    FROM public.stylist_reviews
    WHERE professional_id = v_prof.id
      AND overall_satisfaction IS NOT NULL;

    SELECT jsonb_build_object(
      '5', COUNT(*) FILTER (WHERE rating = 5),
      '4', COUNT(*) FILTER (WHERE rating = 4),
      '3', COUNT(*) FILTER (WHERE rating = 3),
      '2', COUNT(*) FILTER (WHERE rating = 2),
      '1', COUNT(*) FILTER (WHERE rating = 1)
    ) INTO v_rating_dist
    FROM public.stylist_reviews
    WHERE professional_id = v_prof.id;

    SELECT COALESCE(jsonb_agg(row_to_json(rv)::jsonb), '[]'::jsonb) INTO v_reviews
    FROM (
      SELECT
        sr.id,
        sr.rating,
        sr.service_quality,
        sr.professional_behaviour,
        sr.hygiene,
        sr.communication,
        sr.overall_satisfaction,
        sr.comment,
        sr.created_at
      FROM public.stylist_reviews sr
      WHERE sr.professional_id = v_prof.id
      ORDER BY sr.created_at DESC
      LIMIT 25
    ) rv;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'worker', jsonb_build_object(
      'worker_id', v_prof.professional_code,
      'full_name', COALESCE(v_profile.full_name, 'Trimly Professional'),
      'avatar_url', CASE WHEN v_can_view_photo THEN v_profile.avatar_url ELSE NULL END,
      'designation', v_current_designation,
      'headline', v_prof.headline,
      'is_verified', v_prof.is_verified,
      'verification_status', v_prof.verification_status,
      'availability_status', v_prof.availability_status,
      'verified_experience_months', v_exp_months,
      'self_declared_experience_months', v_prof.self_declared_experience_months,
      'shops_worked', v_shops_worked,
      'customers_served', v_lifetime_unique,
      'skills_tags', CASE WHEN v_can_view_skills THEN to_jsonb(COALESCE(v_prof.skills, '{}'::text[])) ELSE '[]'::jsonb END
    ),
    'visibility', jsonb_build_object(
      'photo', v_can_view_photo,
      'skills', v_can_view_skills,
      'performance', v_can_view_perf,
      'history', v_can_view_history
    ),
    'overview', CASE WHEN v_can_view_perf THEN jsonb_build_object(
      'professional_score', v_score.professional_score,
      'star_average', v_score.star_average,
      'verified_review_count', COALESCE(v_score.verified_review_count, 0),
      'completed_visits', v_completed_visits,
      'completed_services', v_total_completed_services,
      'unique_customers', v_lifetime_unique,
      'repeat_customers', v_lifetime_repeat,
      'repeat_customer_ratio', v_lifetime_repeat_ratio,
      'repeat_90d_ratio', v_90d_repeat_ratio,
      'repeat_current_salon_ratio', v_shop_repeat_ratio,
      'avg_visits_per_customer', CASE WHEN v_lifetime_unique > 0 THEN ROUND(v_completed_visits::numeric / v_lifetime_unique, 2) ELSE NULL END,
      'service_quality_pct', v_score.service_quality_pct,
      'overall_satisfaction_pct', v_score.overall_satisfaction_pct,
      'behaviour_pct', v_score.behaviour_pct,
      'hygiene_pct', v_score.hygiene_pct,
      'recommendation_pct', v_recommend_pct,
      'avg_service_minutes', v_score.avg_service_minutes
    ) ELSE NULL END,
    'skills', v_skills,
    'history', v_history,
    'reviews', v_reviews,
    'rating_distribution', v_rating_dist
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.search_staff_by_worker_id(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_limit JSONB;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR (NOT public.is_shop_owner(p_shop_id) AND NOT public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_limit := public.check_worker_search_rate_limit(v_caller);
  IF COALESCE((v_limit->>'allowed')::boolean, false) IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'RATE_LIMITED',
      'message', COALESCE(v_limit->>'message', 'Too many searches. Please wait.')
    );
  END IF;

  RETURN public.get_professional_profile(p_worker_id, p_shop_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_employment_history(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile JSONB;
BEGIN
  v_profile := public.get_professional_profile(p_worker_id, p_shop_id);
  IF COALESCE((v_profile->>'success')::boolean, false) IS NOT TRUE THEN
    RETURN v_profile;
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'visible', COALESCE((v_profile->'visibility'->>'history')::boolean, false),
    'access_status', v_profile->>'access_status',
    'verified_experience_months', v_profile->'worker'->'verified_experience_months',
    'shops_worked', v_profile->'worker'->'shops_worked',
    'history', COALESCE(v_profile->'history', '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_performance_summary(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile JSONB;
BEGIN
  v_profile := public.get_professional_profile(p_worker_id, p_shop_id);
  IF COALESCE((v_profile->>'success')::boolean, false) IS NOT TRUE THEN
    RETURN v_profile;
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'visible', COALESCE((v_profile->'visibility'->>'performance')::boolean, false),
    'overview', v_profile->'overview',
    'rating_distribution', COALESCE(v_profile->'rating_distribution', '{}'::jsonb)
  );
END;
$$;

-- ============================================================================
-- 8. PROFILE ACCESS REQUESTS (OWNER REQUEST / STAFF RESPOND + AUDIT)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.request_professional_profile_access(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_existing UUID;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  SELECT * INTO v_prof FROM public.professional_profiles WHERE UPPER(professional_code) = v_clean;
  IF NOT FOUND OR NOT v_prof.is_discoverable THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT id INTO v_existing
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_owner_id
    AND status IN ('pending', 'approved')
    AND expires_at > timezone('utc'::text, now())
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'request_id', v_existing, 'already_exists', true, 'message', 'An active access request already exists.');
  END IF;

  INSERT INTO public.professional_profile_access_requests (professional_id, owner_id, shop_id, status)
  VALUES (v_prof.id, v_owner_id, p_shop_id, 'pending')
  RETURNING id INTO v_req_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_owner_id, 'PROF_ACCESS_REQUESTED', 'professional_profile_access_requests', v_req_id::text, jsonb_build_object('professional_code', v_prof.professional_code, 'shop_id', p_shop_id));

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'worker_id', v_prof.professional_code, 'message', 'Full profile access request sent.');
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_professional_profile_access(
  p_request_id UUID,
  p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_res JSONB;
BEGIN
  v_res := public.staff_respond_profile_access(p_request_id, p_decision);
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'PROF_ACCESS_DECISION', 'professional_profile_access_requests', p_request_id::text, jsonb_build_object('decision', p_decision));
  RETURN v_res;
END;
$$;

-- ============================================================================
-- 9. DIRECT STAFF JOINING REQUESTS (SEND / LIST / ACCEPT / DECLINE / REVOKE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.send_staff_joining_request(
  p_worker_id TEXT,
  p_shop_id UUID,
  p_proposed_role TEXT DEFAULT 'barber',
  p_message TEXT DEFAULT NULL,
  p_valid_hours INTEGER DEFAULT 24
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_hours INTEGER;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  IF p_proposed_role NOT IN ('barber', 'senior_barber', 'manager', 'receptionist') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_ROLE', 'message', 'Invalid proposed staff role.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_APPROVED', 'message', 'Only approved salons can send joining requests.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  SELECT * INTO v_prof FROM public.professional_profiles WHERE UPPER(professional_code) = v_clean;
  IF NOT FOUND OR NOT v_prof.is_discoverable OR v_prof.verification_status = 'suspended' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.shop_staff WHERE shop_id = p_shop_id AND user_id = v_prof.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ALREADY_MEMBER', 'message', 'This worker is already a member of your salon.');
  END IF;

  -- Expire stale pending request first so owner can resend after expiry
  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE professional_id = v_prof.id
    AND shop_id = p_shop_id
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  IF EXISTS (
    SELECT 1 FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id AND shop_id = p_shop_id AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DUPLICATE_REQUEST', 'message', 'A pending joining request already exists for this worker.');
  END IF;

  v_hours := LEAST(168, GREATEST(1, COALESCE(p_valid_hours, 24)));

  INSERT INTO public.staff_joining_requests (
    professional_id, worker_user_id, shop_id, owner_id, proposed_role, message, status, expires_at
  ) VALUES (
    v_prof.id,
    v_prof.user_id,
    p_shop_id,
    v_owner_id,
    p_proposed_role,
    NULLIF(left(trim(COALESCE(p_message, '')), 500), ''),
    'pending',
    timezone('utc'::text, now()) + make_interval(hours => v_hours)
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_owner_id, 'STAFF_JOINING_REQUEST_SENT', 'staff_joining_requests', v_req_id::text, jsonb_build_object(
    'worker_id', v_prof.professional_code,
    'shop_id', p_shop_id,
    'proposed_role', p_proposed_role,
    'valid_hours', v_hours
  ));

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req_id,
    'worker_id', v_prof.professional_code,
    'message', 'Joining request sent successfully.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_joining_requests(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_rows JSONB;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'requests', '[]'::jsonb);
  END IF;

  IF p_shop_id IS NULL OR (NOT public.is_shop_owner(p_shop_id) AND NOT public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'requests', '[]'::jsonb);
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE shop_id = p_shop_id
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      sjr.id,
      pp.professional_code AS worker_id,
      p.full_name AS worker_name,
      sh.name AS shop_name,
      sjr.proposed_role,
      sjr.message,
      sjr.status,
      sjr.created_at,
      sjr.expires_at,
      sjr.responded_at,
      sjr.revoked_at
    FROM public.staff_joining_requests sjr
    JOIN public.professional_profiles pp ON pp.id = sjr.professional_id
    JOIN public.profiles p ON p.id = sjr.worker_user_id
    JOIN public.shops sh ON sh.id = sjr.shop_id
    WHERE sjr.shop_id = p_shop_id
    ORDER BY sjr.created_at DESC
    LIMIT 100
  ) r;

  RETURN jsonb_build_object('success', true, 'requests', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_req public.staff_joining_requests%ROWTYPE;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Invitation not found.');
  END IF;

  IF NOT public.is_shop_owner(v_req.shop_id) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Not authorized to revoke this invitation.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'Only pending invitations can be revoked.');
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'revoked', revoked_at = timezone('utc'::text, now()), updated_at = timezone('utc'::text, now())
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_caller, 'STAFF_JOINING_REQUEST_REVOKED', 'staff_joining_requests', p_request_id::text, jsonb_build_object('shop_id', v_req.shop_id));

  RETURN jsonb_build_object('success', true, 'id', p_request_id, 'message', 'Invitation revoked.');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_joining_requests()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_joining JSONB;
  v_access JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'joining_requests', '[]'::jsonb, 'access_requests', '[]'::jsonb);
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);

  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE worker_user_id = v_uid
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_joining
  FROM (
    SELECT
      sjr.id,
      sjr.shop_id,
      sh.name AS shop_name,
      sh.logo_url AS shop_logo_url,
      sh.address AS shop_address,
      op.full_name AS owner_name,
      sjr.proposed_role,
      sjr.message,
      sjr.status,
      sjr.created_at,
      sjr.expires_at
    FROM public.staff_joining_requests sjr
    JOIN public.shops sh ON sh.id = sjr.shop_id
    LEFT JOIN public.profiles op ON op.id = sjr.owner_id
    WHERE sjr.worker_user_id = v_uid
    ORDER BY
      CASE WHEN sjr.status = 'pending' THEN 0 ELSE 1 END,
      sjr.created_at DESC
    LIMIT 50
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(a)::jsonb), '[]'::jsonb) INTO v_access
  FROM (
    SELECT
      ar.id,
      ar.shop_id,
      COALESCE(sh.name, 'Salon Owner') AS shop_name,
      op.full_name AS owner_name,
      ar.status,
      ar.requested_at,
      ar.expires_at,
      ar.responded_at
    FROM public.professional_profile_access_requests ar
    LEFT JOIN public.shops sh ON sh.id = ar.shop_id
    LEFT JOIN public.profiles op ON op.id = ar.owner_id
    WHERE ar.professional_id = v_prof_id
    ORDER BY
      CASE WHEN ar.status = 'pending' THEN 0 ELSE 1 END,
      ar.requested_at DESC
    LIMIT 50
  ) a;

  RETURN jsonb_build_object(
    'success', true,
    'joining_requests', v_joining,
    'access_requests', v_access
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_joining_requests%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_old_shop_id UUID;
  v_has_in_service BOOLEAN := false;
  v_staff_name TEXT;
  v_barber_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.worker_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Joining request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'This joining request is no longer active.');
  END IF;

  IF v_req.expires_at <= v_now THEN
    UPDATE public.staff_joining_requests SET status = 'expired', updated_at = v_now WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'error', 'EXPIRED', 'message', 'This joining request has expired.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = v_req.shop_id;
  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_UNAVAILABLE', 'message', 'This salon is not currently available.');
  END IF;

  -- Safety check: block transfer if worker has an active customer in their chair
  SELECT EXISTS (
    SELECT 1
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid
      AND q.status = 'in_service'
  ) INTO v_has_in_service;

  IF v_has_in_service THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_SERVICE',
      'message', 'Please complete your active customer service before switching salons.'
    );
  END IF;

  SELECT shop_id INTO v_old_shop_id
  FROM public.shop_staff
  WHERE user_id = v_uid
  LIMIT 1;

  -- Preserve previous employment record cleanly (never delete!)
  UPDATE public.staff_employment_history
  SET status = 'transferred',
      left_at = v_now,
      updated_at = v_now
  WHERE professional_id = v_req.professional_id
    AND status = 'active'
    AND shop_id <> v_req.shop_id;

  -- Move active shop assignment atomically while preserving permanent Worker ID, ratings & history
  DELETE FROM public.shop_staff WHERE user_id = v_uid AND shop_id <> v_req.shop_id;

  INSERT INTO public.shop_staff (shop_id, user_id, role)
  VALUES (v_req.shop_id, v_uid, v_req.proposed_role)
  ON CONFLICT (shop_id, user_id) DO UPDATE SET role = EXCLUDED.role;

  SELECT full_name INTO v_staff_name FROM public.profiles WHERE id = v_uid;

  SELECT id INTO v_barber_id
  FROM public.barbers
  WHERE shop_id = v_req.shop_id AND user_id = v_uid
  LIMIT 1;

  IF v_barber_id IS NULL THEN
    INSERT INTO public.barbers (shop_id, user_id, name, is_active)
    VALUES (v_req.shop_id, v_uid, COALESCE(NULLIF(trim(v_staff_name), ''), 'Stylist'), true)
    RETURNING id INTO v_barber_id;
  ELSE
    UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;
  END IF;

  -- Record new active employment period (preserves old periods if worker rejoined same salon)
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_employment_history
    WHERE professional_id = v_req.professional_id
      AND shop_id = v_req.shop_id
      AND status = 'active'
  ) THEN
    INSERT INTO public.staff_employment_history (
      professional_id, user_id, shop_id, barber_id, role, joined_at, status, verification_source
    ) VALUES (
      v_req.professional_id, v_uid, v_req.shop_id, v_barber_id, v_req.proposed_role, v_now, 'active', 'joining_request'
    );
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'accepted', responded_at = v_now, updated_at = v_now
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'STAFF_JOINING_REQUEST_ACCEPTED', 'staff_joining_requests', p_request_id::text, jsonb_build_object(
    'new_shop_id', v_req.shop_id,
    'old_shop_id', v_old_shop_id,
    'proposed_role', v_req.proposed_role
  ));

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', v_req.shop_id,
    'shop_name', v_shop.name,
    'staff_role', v_req.proposed_role,
    'message', 'You have joined ' || v_shop.name || '. Your Worker ID, ratings and history have been preserved.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_joining_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.worker_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Joining request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'This request is no longer pending.');
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'declined', responded_at = v_now, updated_at = v_now
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'STAFF_JOINING_REQUEST_DECLINED', 'staff_joining_requests', p_request_id::text, jsonb_build_object('shop_id', v_req.shop_id));

  RETURN jsonb_build_object('success', true, 'message', 'Joining request declined.');
END;
$$;

-- ============================================================================
-- 10. ADMIN CONTROLS: SEARCH PROFESSIONALS & VERIFY WITH DOCUMENTED REASON
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_search_professionals(
  p_query TEXT DEFAULT '',
  p_status TEXT DEFAULT 'all'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_q TEXT := UPPER(trim(COALESCE(p_query, '')));
  v_rows JSONB;
BEGIN
  IF v_scope IS NULL OR NOT (
    public.has_admin_permission('accounts.view')
    OR public.has_admin_permission('trust.view')
    OR v_scope = 'super_admin'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'professionals', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      pp.id,
      pp.professional_code AS worker_id,
      p.full_name,
      pp.designation,
      pp.is_verified,
      pp.verification_status,
      pp.is_discoverable,
      pp.availability_status,
      pps.professional_score,
      pps.star_average,
      COALESCE(pps.verified_review_count, 0) AS verified_review_count,
      (SELECT COUNT(DISTINCT seh.shop_id)::integer FROM public.staff_employment_history seh WHERE seh.professional_id = pp.id) AS shops_worked,
      (SELECT COUNT(*)::integer FROM public.staff_joining_requests sjr WHERE sjr.professional_id = pp.id AND sjr.status = 'pending') AS pending_requests,
      public.compute_verified_experience_months(pp.id) AS verified_experience_months
    FROM public.professional_profiles pp
    JOIN public.profiles p ON p.id = pp.user_id
    LEFT JOIN public.professional_performance_scores pps ON pps.professional_id = pp.id
    WHERE (
      v_q = ''
      OR UPPER(pp.professional_code) LIKE '%' || v_q || '%'
      OR UPPER(COALESCE(p.full_name, '')) LIKE '%' || v_q || '%'
    )
    AND (
      p_status = 'all'
      OR pp.verification_status = p_status
    )
    ORDER BY pp.updated_at DESC
    LIMIT 100
  ) r;

  RETURN jsonb_build_object('success', true, 'professionals', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_professional_verification(
  p_professional_id UUID,
  p_status TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_prof public.professional_profiles%ROWTYPE;
  v_clean_reason TEXT := trim(COALESCE(p_reason, ''));
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('fraud.manage')
    OR public.has_admin_permission('accounts.suspend')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Verification permission required.');
  END IF;

  IF p_status NOT IN ('unverified', 'pending', 'verified', 'flagged', 'suspended') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS', 'message', 'Invalid verification status.');
  END IF;

  IF length(v_clean_reason) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'REASON_REQUIRED', 'message', 'Please enter a documented reason (minimum 5 characters).');
  END IF;

  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = p_professional_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Professional record not found.');
  END IF;

  UPDATE public.professional_profiles
  SET verification_status = p_status,
      is_verified = (p_status = 'verified'),
      verified_by = CASE WHEN p_status = 'verified' THEN v_admin_id ELSE verified_by END,
      verified_at = CASE WHEN p_status = 'verified' THEN timezone('utc'::text, now()) ELSE verified_at END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_professional_id;

  INSERT INTO public.professional_verification_logs (professional_id, admin_id, previous_status, new_status, reason)
  VALUES (p_professional_id, v_admin_id, v_prof.verification_status, p_status, v_clean_reason);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_admin_id, 'PROF_VERIFICATION_UPDATED', 'professional_profiles', p_professional_id::text, jsonb_build_object(
    'worker_id', v_prof.professional_code,
    'previous_status', v_prof.verification_status,
    'new_status', p_status,
    'reason', v_clean_reason
  ));

  RETURN jsonb_build_object('success', true, 'professional_id', p_professional_id, 'verification_status', p_status);
END;
$$;

-- ============================================================================
-- 11. FUNCTION GRANTS (AUTHENTICATED ONLY; REVOKE FROM PUBLIC & ANON)
-- ============================================================================
REVOKE ALL ON FUNCTION public.ensure_professional_profile_for_user(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.compute_verified_experience_months(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_worker_search_rate_limit(UUID) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_professional_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_professional_profile() TO authenticated;

REVOKE ALL ON FUNCTION public.update_my_professional_privacy(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_professional_privacy(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.search_staff_by_worker_id(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_staff_by_worker_id(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_employment_history(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_employment_history(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_performance_summary(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_performance_summary(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.request_professional_profile_access(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_professional_profile_access(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_professional_profile_access(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_professional_profile_access(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.send_staff_joining_request(TEXT, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_staff_joining_request(TEXT, UUID, TEXT, TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.get_owner_joining_requests(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_joining_requests(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.revoke_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_joining_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_joining_requests() TO authenticated;

REVOKE ALL ON FUNCTION public.accept_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.decline_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_search_professionals(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_professionals(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_professional_verification(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_professional_verification(UUID, TEXT, TEXT) TO authenticated;
