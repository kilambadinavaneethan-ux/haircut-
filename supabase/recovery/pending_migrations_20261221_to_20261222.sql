-- ============================================================================
-- TRIMLY DEVELOPMENT (wdmnmkhtavqgfgcnxpdd) PENDING MIGRATIONS BUNDLE
-- Range: 20261221000003 through 20261222000004 (6 additive migrations)
-- SAFETY: Zero DROP TABLE / TRUNCATE. Preserves all existing database data.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- MIGRATION: 20261221000003_fix_worker_search_and_profile_rls.sql
-- ----------------------------------------------------------------------------
-- Trimly Corrective Migration: Fix Worker Search qes.barber_id & Infinite RLS Recursion
-- Migration: 20261221000003_fix_worker_search_and_profile_rls.sql
-- Also saved verbatim at repo root: fix_trimly_worker_search_and_profile_rls.sql
--
-- Confirmed live root causes on project wdmnmkhtavqgfgcnxpdd:
--   1. public.get_professional_profile(text, uuid) referenced qes.barber_id, which does NOT exist
--      on public.queue_entry_services. The real FK column is qes.assigned_stylist_id.
--   2. Circular RLS recursion between:
--        professional_profiles (prof_profiles_read) -> queries professional_profile_access_requests
--        professional_profile_access_requests (prof_access_read) -> queries professional_profiles
--        staff_employment_history (staff_emp_read) -> queries professional_profile_access_requests
--      Causing PostgreSQL 42P17: infinite recursion detected in policy for relation "professional_profiles".
--
-- Rollback instructions (run manually only if needed):
--   To revert policies, restore prior definitions from 20261217000002 / 20261220000004 (note: reverting
--   prof_profiles_read and prof_access_read together will reintroduce 42P17 recursion).
--   DROP FUNCTION IF EXISTS public.get_my_performance_stats(TEXT);
--   DROP FUNCTION IF EXISTS public.is_own_professional_profile(UUID);
--   DROP FUNCTION IF EXISTS public.has_approved_professional_access(UUID);
--   DROP FUNCTION IF EXISTS public.is_current_owner_of_worker(UUID);

-- ============================================================================
-- 1. NARROW, NON-RECURSIVE SECURITY DEFINER AUTHORIZATION HELPERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_own_professional_profile(p_professional_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_professional_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.professional_profiles pp
      WHERE pp.id = p_professional_id
        AND pp.user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.has_approved_professional_access(p_professional_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_professional_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.professional_profile_access_requests r
      WHERE r.professional_id = p_professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > timezone('utc'::text, now())
    );
$$;

CREATE OR REPLACE FUNCTION public.is_current_owner_of_worker(p_worker_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_worker_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.shop_staff ss
      JOIN public.shops sh ON sh.id = ss.shop_id
      WHERE ss.user_id = p_worker_user_id
        AND sh.owner_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_own_professional_profile(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_professional_profile(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.has_approved_professional_access(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_approved_professional_access(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_current_owner_of_worker(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_owner_of_worker(UUID) TO authenticated;

-- ============================================================================
-- 2. REBUILD AFFECTED RLS POLICIES (ZERO RECURSION, FAIL-CLOSED, RLS ENABLED)
-- ============================================================================
DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_current_owner_of_worker(user_id)
    OR public.has_approved_professional_access(id)
  );

DROP POLICY IF EXISTS prof_access_read ON public.professional_profile_access_requests;
CREATE POLICY prof_access_read ON public.professional_profile_access_requests
  FOR SELECT TO authenticated USING (
    owner_id = auth.uid()
    OR public.is_own_professional_profile(professional_id)
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
  );

DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
    OR public.has_approved_professional_access(professional_id)
  );

-- ============================================================================
-- 3. FIX public.get_professional_profile (qes.barber_id -> qes.assigned_stylist_id)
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
  v_stats_unavailable BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  v_is_admin := public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You must select a salon you own.'
    );
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_FORMAT',
      'message', 'Invalid Worker ID.'
    );
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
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

  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  IF NOT v_prof.is_discoverable
     AND NOT v_already_member
     AND NOT v_is_admin
     AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  BEGIN
    v_exp_months := public.compute_verified_experience_months(v_prof.id);
    SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
    FROM public.staff_employment_history
    WHERE professional_id = v_prof.id;
  EXCEPTION WHEN OTHERS THEN
    v_exp_months := 0;
    v_shops_worked := 0;
  END;

  BEGIN
    SELECT * INTO v_score
    FROM public.professional_performance_scores
    WHERE professional_id = v_prof.id;

    IF NOT FOUND THEN
      BEGIN
        PERFORM public.recalculate_professional_score(v_prof.id);
        SELECT * INTO v_score
        FROM public.professional_performance_scores
        WHERE professional_id = v_prof.id;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;

    WITH all_visits AS (
      SELECT DISTINCT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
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
      FROM all_visits
      WHERE completed_at >= now() - interval '90 days'
      GROUP BY customer_id
    ),
    shop_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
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

    -- FIXED: public.queue_entry_services uses `assigned_stylist_id`, NOT `barber_id`
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND COALESCE(qes.service_status, 'completed') <> 'cancelled';

    IF v_total_completed_services < v_completed_visits THEN
      v_total_completed_services := v_completed_visits;
    END IF;

    IF v_can_view_skills THEN
      WITH svc_stats AS (
        SELECT
          COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service') AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        LEFT JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
          AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
        GROUP BY COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service')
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
    END IF;

    IF v_can_view_perf THEN
      SELECT ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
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
  EXCEPTION WHEN OTHERS THEN
    v_stats_unavailable := true;
    v_skills := '[]'::jsonb;
    v_reviews := '[]'::jsonb;
    v_rating_dist := '{}'::jsonb;
  END;

  IF v_can_view_history THEN
    BEGIN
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
    EXCEPTION WHEN OTHERS THEN
      v_history := '[]'::jsonb;
    END;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'stats_unavailable', v_stats_unavailable,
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
    'overview', CASE WHEN v_can_view_perf AND NOT v_stats_unavailable THEN jsonb_build_object(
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

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

-- ============================================================================
-- 4. STAFF SELF-SERVICE PERIOD PERFORMANCE RPC (ALL 6 DATE FILTERS, TZ-AWARE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_performance_stats(
  p_period TEXT DEFAULT 'lifetime'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_prof public.professional_profiles%ROWTYPE;
  v_tz TEXT := 'Asia/Kolkata';
  v_since TIMESTAMPTZ := NULL;
  v_completed_visits INTEGER := 0;
  v_completed_services INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2) := NULL;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(4,2) := NULL;
  v_svc_q NUMERIC(5,2) := NULL;
  v_sat NUMERIC(5,2) := NULL;
  v_beh NUMERIC(5,2) := NULL;
  v_hyg NUMERIC(5,2) := NULL;
  v_prof_score NUMERIC(5,2) := NULL;
  v_shops_worked INTEGER := 0;
  v_exp_months INTEGER := 0;
  v_avg_minutes NUMERIC(6,2) := NULL;
  v_history JSONB := '[]'::jsonb;
  v_access_requests JSONB := '[]'::jsonb;
  v_period_norm TEXT := lower(trim(COALESCE(p_period, 'lifetime')));
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_prof_id;

  -- Pick active salon timezone if assigned
  SELECT COALESCE(NULLIF(trim(sh.timezone), ''), 'Asia/Kolkata') INTO v_tz
  FROM public.shop_staff ss
  JOIN public.shops sh ON sh.id = ss.shop_id
  WHERE ss.user_id = v_uid
  ORDER BY ss.created_at DESC
  LIMIT 1;
  v_tz := COALESCE(v_tz, 'Asia/Kolkata');

  -- Compute period boundary in business timezone
  v_since := CASE v_period_norm
    WHEN 'today' THEN date_trunc('day', timezone(v_tz, now())) AT TIME ZONE v_tz
    WHEN '7d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '6 days') AT TIME ZONE v_tz
    WHEN '30d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '29 days') AT TIME ZONE v_tz
    WHEN '90d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '89 days') AT TIME ZONE v_tz
    WHEN 'year' THEN date_trunc('year', timezone(v_tz, now())) AT TIME ZONE v_tz
    ELSE NULL
  END;

  -- Deduplicated completed visits & repeat customer ratio
  WITH p_visits AS (
    SELECT DISTINCT q.id AS visit_id, q.customer_id, q.service_started_at, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid
      AND q.status = 'completed'
      AND (v_since IS NULL OR COALESCE(q.completed_at, q.created_at) >= v_since)
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM p_visits
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(DISTINCT visit_id)::integer FROM p_visits),
    (SELECT COUNT(*)::integer FROM cust_counts),
    (SELECT COUNT(*)::integer FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 1)
     FROM p_visits
     WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_minutes;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 1);
  END IF;

  -- Completed services count (using qes.assigned_stylist_id, NOT barber_id)
  SELECT COUNT(*)::integer INTO v_completed_services
  FROM public.queue_entry_services qes
  JOIN public.queue_entries q ON q.id = qes.queue_entry_id
  LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
  WHERE b.user_id = v_uid
    AND q.status = 'completed'
    AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
    AND (v_since IS NULL OR COALESCE(q.completed_at, q.created_at) >= v_since);

  IF v_completed_services < v_completed_visits THEN
    v_completed_services := v_completed_visits;
  END IF;

  -- Verified stylist reviews within period
  SELECT
    COUNT(*)::integer,
    ROUND(AVG(rating)::numeric, 2),
    ROUND(AVG(service_quality) * 20, 1),
    ROUND(AVG(overall_satisfaction) * 20, 1),
    ROUND(AVG(professional_behaviour) * 20, 1),
    ROUND(AVG(hygiene) * 20, 1)
  INTO v_review_count, v_star_avg, v_svc_q, v_sat, v_beh, v_hyg
  FROM public.stylist_reviews
  WHERE professional_id = v_prof_id
    AND (v_since IS NULL OR created_at >= v_since);

  -- Use cached weighted professional score when lifetime, otherwise compute from available period metrics
  IF v_period_norm = 'lifetime' THEN
    BEGIN
      PERFORM public.recalculate_professional_score(v_prof_id);
      SELECT professional_score INTO v_prof_score
      FROM public.professional_performance_scores
      WHERE professional_id = v_prof_id;
    EXCEPTION WHEN OTHERS THEN
      v_prof_score := NULL;
    END;
  ELSIF v_review_count > 0 THEN
    v_prof_score := ROUND((COALESCE(v_svc_q, v_star_avg * 20) * 0.45
      + COALESCE(v_sat, v_star_avg * 20) * 0.25
      + COALESCE(v_beh, v_star_avg * 20) * 0.15
      + COALESCE(v_hyg, v_star_avg * 20) * 0.15)::numeric, 1);
  END IF;

  SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
  FROM public.staff_employment_history
  WHERE professional_id = v_prof_id;

  v_exp_months := public.compute_verified_experience_months(v_prof_id);

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT
      seh.id,
      seh.shop_id,
      sh.name AS shop_name,
      seh.role,
      seh.joined_at,
      seh.left_at,
      seh.status,
      seh.verified_completed_services,
      seh.repeat_customer_ratio
    FROM public.staff_employment_history seh
    JOIN public.shops sh ON sh.id = seh.shop_id
    WHERE seh.professional_id = v_prof_id
    ORDER BY seh.joined_at DESC
  ) h;

  SELECT COALESCE(jsonb_agg(row_to_json(ar)::jsonb), '[]'::jsonb) INTO v_access_requests
  FROM (
    SELECT
      r.id,
      COALESCE(op.full_name, 'Salon Owner') AS owner_name,
      sh.name AS shop_name,
      r.status,
      r.requested_at
    FROM public.professional_profile_access_requests r
    LEFT JOIN public.profiles op ON op.id = r.owner_id
    LEFT JOIN public.shops sh ON sh.id = r.shop_id
    WHERE r.professional_id = v_prof_id
      AND r.status IN ('pending', 'approved')
    ORDER BY r.requested_at DESC
  ) ar;

  RETURN jsonb_build_object(
    'success', true,
    'period', v_period_norm,
    'timezone', v_tz,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code,
    'verified_since', v_prof.verified_since,
    'designation', v_prof.designation,
    'skills', COALESCE(to_jsonb(v_prof.skills), '[]'::jsonb),
    'verified_experience_months', v_exp_months,
    'shops_worked', v_shops_worked,
    'score', jsonb_build_object(
      'professional_score', v_prof_score,
      'star_average', v_star_avg,
      'verified_review_count', v_review_count,
      'completed_visits', v_completed_visits,
      'completed_services', v_completed_services,
      'unique_customers', v_unique_customers,
      'repeat_customers', v_repeat_customers,
      'repeat_customer_ratio', v_repeat_ratio,
      'service_quality_pct', v_svc_q,
      'overall_satisfaction_pct', v_sat,
      'behaviour_pct', v_beh,
      'hygiene_pct', v_hyg,
      'avg_service_minutes', v_avg_minutes
    ),
    'history', v_history,
    'access_requests', v_access_requests
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_performance_stats(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_performance_stats(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- MIGRATION: 20261221000004_staff_geofencing_smart_attendance.sql
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- MIGRATION: 20261222000001_master_location_control_and_overrides.sql
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- MIGRATION: 20261222000002_expand_geofence_limits_and_owner_bounds.sql
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- MIGRATION: 20261222000003_fix_attendance_qr_pgcrypto_and_expiry.sql
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- MIGRATION: 20261222000004_internal_system_health_monitoring.sql
-- ----------------------------------------------------------------------------
-- Trimly Internal System Health, Error Monitoring, Incident Management & Diagnostics
-- Migration: 20261222000004_internal_system_health_monitoring.sql
--
-- Zero external monitoring SaaS. Reuses existing Supabase PostgreSQL, RLS, Realtime,
-- platform_settings.maintenance_mode, admin_role_permissions, and audit_logs.
-- Safe & read-only checks only: never creates real bookings, payments, or queue rows.
-- Privacy-first: strict redaction, bounded payloads, non-recursive RLS, separate from
-- financial tables. Retention cleanup never deletes financial or security audit logs.

-- ============================================================================
-- 1. ADMIN RBAC PERMISSIONS (ALL 6 TRIMLY ADMIN ROLES)
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'health.view'),
  ('super_admin', 'health.manage_incidents'),
  ('super_admin', 'health.configure'),
  ('super_admin', 'health.maintenance'),
  ('operations_admin', 'health.view'),
  ('operations_admin', 'health.manage_incidents'),
  ('finance_admin', 'health.view'),
  ('support_admin', 'health.view'),
  ('support_admin', 'health.manage_incidents'),
  ('account_admin', 'health.view'),
  ('analytics_admin', 'health.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. SETTINGS, SERVICE STATUS, HEALTH CHECKS & SCHEDULER HEARTBEATS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_health_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_health_checks_enabled BOOLEAN NOT NULL DEFAULT true,
  customer_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  owner_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  staff_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  admin_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  database_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  auth_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  queue_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  booking_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  wallet_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  payment_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  storage_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  attendance_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  performance_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  error_collection_enabled BOOLEAN NOT NULL DEFAULT true,
  realtime_updates_enabled BOOLEAN NOT NULL DEFAULT true,
  critical_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  recovery_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_incidents_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_cleanup_enabled BOOLEAN NOT NULL DEFAULT true,
  check_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (check_interval_minutes IN (1, 5, 10, 15, 30, 60)),
  slow_api_warning_ms INTEGER NOT NULL DEFAULT 2000 CHECK (slow_api_warning_ms BETWEEN 200 AND 30000),
  critical_api_ms INTEGER NOT NULL DEFAULT 5000 CHECK (critical_api_ms BETWEEN 500 AND 60000),
  failed_checks_before_incident INTEGER NOT NULL DEFAULT 3 CHECK (failed_checks_before_incident BETWEEN 1 AND 20),
  success_checks_before_recovery INTEGER NOT NULL DEFAULT 2 CHECK (success_checks_before_recovery BETWEEN 1 AND 20),
  alert_cooldown_minutes INTEGER NOT NULL DEFAULT 15 CHECK (alert_cooldown_minutes BETWEEN 1 AND 180),
  raw_error_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (raw_error_retention_days BETWEEN 7 AND 365),
  aggregate_retention_days INTEGER NOT NULL DEFAULT 90 CHECK (aggregate_retention_days BETWEEN 30 AND 730),
  weights JSONB NOT NULL DEFAULT jsonb_build_object(
    'database', 20, 'authentication', 15, 'queue', 15, 'appointments', 15,
    'payments_wallets', 15, 'staff_attendance', 10, 'storage', 5, 'notifications', 5
  ),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (critical_api_ms >= slow_api_warning_ms)
);

INSERT INTO public.system_health_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.system_service_status (
  service_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'database', 'authentication', 'queue', 'appointments',
    'payments_wallets', 'staff_attendance', 'storage', 'notifications',
    'edge_functions', 'realtime', 'schema', 'scheduler'
  )),
  app_scope TEXT NOT NULL DEFAULT 'platform' CHECK (app_scope IN ('platform', 'customer', 'owner', 'staff', 'admin')),
  weight_pct INTEGER NOT NULL DEFAULT 5 CHECK (weight_pct BETWEEN 0 AND 100),
  is_essential BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('healthy', 'degraded', 'warning', 'critical', 'unknown', 'maintenance')),
  last_checked_at TIMESTAMPTZ,
  last_response_ms INTEGER,
  error_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  consecutive_successes INTEGER NOT NULL DEFAULT 0,
  last_error_summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_service_status (service_key, display_name, category, app_scope, weight_pct, is_essential)
VALUES
  ('database_core', 'PostgreSQL Database', 'database', 'platform', 20, true),
  ('auth_service', 'Authentication & Sessions', 'authentication', 'platform', 15, true),
  ('queue_engine', 'Live Queue Management', 'queue', 'customer', 15, true),
  ('appointment_engine', 'Appointment Booking', 'appointments', 'customer', 15, true),
  ('payments_wallets', 'Payments & Trimly Wallet', 'payments_wallets', 'customer', 15, true),
  ('staff_attendance', 'Staff, Worker ID & Attendance', 'staff_attendance', 'staff', 10, false),
  ('storage_service', 'Salon Logo & Cover Storage', 'storage', 'owner', 5, false),
  ('notifications_service', 'Notifications & Realtime', 'notifications', 'platform', 5, false),
  ('schema_compatibility', 'Database Schema & RPC Parity', 'schema', 'admin', 0, true),
  ('scheduler_heartbeat', 'Background Health Scheduler', 'scheduler', 'admin', 0, false)
ON CONFLICT (service_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.system_health_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('cron', 'manual', 'admin_open', 'edge_function')),
  overall_status TEXT NOT NULL CHECK (overall_status IN ('healthy', 'degraded', 'warning', 'critical', 'unknown', 'maintenance')),
  health_score NUMERIC(5,2),
  coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  checked_services INTEGER NOT NULL DEFAULT 0,
  healthy_services INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_health_checks_created
  ON public.system_health_checks(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_scheduler_heartbeats (
  scheduler_name TEXT PRIMARY KEY,
  last_started_at TIMESTAMPTZ,
  last_completed_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'unknown' CHECK (last_status IN ('healthy', 'degraded', 'failed', 'unknown')),
  last_duration_ms INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_scheduler_heartbeats (scheduler_name)
VALUES ('internal_health_check'), ('monitoring_cleanup')
ON CONFLICT (scheduler_name) DO NOTHING;

-- ============================================================================
-- 3. ERROR GROUPS, ERROR LOGS, INCIDENTS & TIMELINE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_error_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint TEXT NOT NULL UNIQUE,
  app_name TEXT NOT NULL CHECK (app_name IN ('customer', 'owner', 'staff', 'admin', 'backend')),
  module_name TEXT NOT NULL,
  screen_name TEXT,
  operation_name TEXT,
  error_category TEXT NOT NULL DEFAULT 'runtime',
  sanitized_message TEXT NOT NULL,
  sanitized_code TEXT,
  latest_stack TEXT,
  app_version TEXT,
  os_version TEXT,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'unresolved' CHECK (status IN ('unresolved', 'acknowledged', 'investigating', 'resolved', 'ignored')),
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  affected_sessions INTEGER NOT NULL DEFAULT 1,
  assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_err_groups_status_sev
  ON public.system_error_groups(status, severity, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_err_groups_app_mod
  ON public.system_error_groups(app_name, module_name, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS public.system_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.system_error_groups(id) ON DELETE CASCADE,
  app_name TEXT NOT NULL,
  module_name TEXT NOT NULL,
  screen_name TEXT,
  operation_name TEXT,
  error_category TEXT NOT NULL DEFAULT 'runtime',
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  sanitized_message TEXT NOT NULL,
  sanitized_code TEXT,
  sanitized_stack TEXT,
  session_hash TEXT,
  app_version TEXT,
  build_number TEXT,
  os_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_err_logs_created
  ON public.system_error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_err_logs_group
  ON public.system_error_logs(group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  app_name TEXT NOT NULL DEFAULT 'platform',
  module_name TEXT NOT NULL,
  service_key TEXT REFERENCES public.system_service_status(service_key) ON DELETE SET NULL,
  error_group_id UUID REFERENCES public.system_error_groups(id) ON DELETE SET NULL,
  severity TEXT NOT NULL DEFAULT 'high' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'acknowledged', 'investigating', 'fix_in_progress', 'monitoring', 'resolved', 'reopened')),
  assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  downtime_seconds INTEGER,
  summary TEXT,
  recommended_action TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_incidents_status_sev
  ON public.system_incidents(status, severity, detected_at DESC);

CREATE TABLE IF NOT EXISTS public.system_incident_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.system_incidents(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_inc_hist_inc
  ON public.system_incident_history(incident_id, created_at DESC);

-- ============================================================================
-- 4. PERFORMANCE, ALERTS, DAILY AGGREGATES, AUDIT & MODULE MAINTENANCE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_performance_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_name TEXT NOT NULL CHECK (app_name IN ('customer', 'owner', 'staff', 'admin', 'backend')),
  module_name TEXT NOT NULL,
  operation_name TEXT NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0 AND duration_ms <= 120000),
  succeeded BOOLEAN NOT NULL DEFAULT true,
  app_version TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_perf_recorded
  ON public.system_performance_metrics(recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_perf_app_mod
  ON public.system_performance_metrics(app_name, module_name, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.system_monitoring_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_key TEXT,
  incident_id UUID REFERENCES public.system_incidents(id) ON DELETE SET NULL,
  app_name TEXT NOT NULL DEFAULT 'platform',
  module_name TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  acknowledged_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_alerts_created
  ON public.system_monitoring_alerts(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_daily_aggregates (
  metric_date DATE PRIMARY KEY,
  total_checks INTEGER NOT NULL DEFAULT 0,
  successful_checks INTEGER NOT NULL DEFAULT 0,
  uptime_pct NUMERIC(5,2),
  total_errors INTEGER NOT NULL DEFAULT 0,
  critical_errors INTEGER NOT NULL DEFAULT 0,
  avg_response_ms INTEGER,
  p95_response_ms INTEGER,
  max_response_ms INTEGER,
  app_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Always retained even when monitoring_enabled = false
CREATE TABLE IF NOT EXISTS public.system_monitoring_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_name TEXT NOT NULL,
  action TEXT NOT NULL,
  setting_name TEXT,
  previous_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_mon_audit_created
  ON public.system_monitoring_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_module_maintenance (
  module_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  affected_apps TEXT[] NOT NULL DEFAULT ARRAY['customer', 'owner', 'staff'],
  message TEXT,
  scheduled_start_at TIMESTAMPTZ,
  expected_recovery_at TIMESTAMPTZ,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_module_maintenance (module_key, display_name, affected_apps, message)
VALUES
  ('global_platform', 'Global Platform Maintenance', ARRAY['customer','owner','staff'], 'Trimly is briefly undergoing scheduled maintenance. Please check back soon.'),
  ('appointment_booking', 'Appointment Booking', ARRAY['customer','owner'], 'Appointment booking is temporarily paused for maintenance.'),
  ('wallet_recharge', 'Wallet Recharge', ARRAY['customer'], 'Wallet recharges are temporarily unavailable. Existing balances remain safe.'),
  ('qr_attendance', 'QR Attendance Verification', ARRAY['owner','staff'], 'QR attendance verification is temporarily under maintenance.'),
  ('new_queue_entries', 'New Live Queue Entries', ARRAY['customer','staff'], 'New queue entries are temporarily paused. Active customers continue normally.')
ON CONFLICT (module_key) DO NOTHING;

-- ============================================================================
-- 5. NON-RECURSIVE ROW LEVEL SECURITY (ADMINS ONLY FOR DIAGNOSTICS)
-- ============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'system_health_settings',
    'system_service_status',
    'system_health_checks',
    'system_scheduler_heartbeats',
    'system_error_groups',
    'system_error_logs',
    'system_incidents',
    'system_incident_history',
    'system_performance_metrics',
    'system_monitoring_alerts',
    'system_daily_aggregates',
    'system_monitoring_audit_logs',
    'system_module_maintenance'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

-- Module maintenance notices are safe to read by all active users
DROP POLICY IF EXISTS sys_mod_maint_read ON public.system_module_maintenance;
CREATE POLICY sys_mod_maint_read ON public.system_module_maintenance
  FOR SELECT TO authenticated USING (public.account_active());

-- All diagnostic & monitoring tables restricted to authorized admins ONLY
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'system_health_settings',
    'system_service_status',
    'system_health_checks',
    'system_scheduler_heartbeats',
    'system_error_groups',
    'system_error_logs',
    'system_incidents',
    'system_incident_history',
    'system_performance_metrics',
    'system_monitoring_alerts',
    'system_daily_aggregates',
    'system_monitoring_audit_logs'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_read', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_admin() OR public.has_admin_permission(''health.view''))',
      t || '_admin_read', t
    );
  END LOOP;
END $$;

-- Enable Supabase Realtime safely for live Admin Health Dashboard
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_service_status;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_incidents;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_monitoring_alerts;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- ============================================================================
-- 6. SAFE, READ-ONLY INTERNAL HEALTH CHECK ENGINE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.run_internal_health_check(
  p_trigger_type TEXT DEFAULT 'manual'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_cron BOOLEAN := (p_trigger_type IN ('cron', 'edge_function') AND current_user IN ('postgres', 'service_role', 'supabase_admin'));
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_start TIMESTAMPTZ := clock_timestamp();
  v_cfg public.system_health_settings%ROWTYPE;
  v_t0 TIMESTAMPTZ;
  v_ms INTEGER;
  v_status TEXT;
  v_err TEXT;
  v_count INTEGER;
  v_missing TEXT[] := '{}';
  v_weighted_sum NUMERIC := 0;
  v_active_weight NUMERIC := 0;
  v_total_weight NUMERIC := 0;
  v_score NUMERIC;
  v_coverage NUMERIC := 0;
  v_overall TEXT := 'unknown';
  v_checked INTEGER := 0;
  v_healthy INTEGER := 0;
  v_essential_down BOOLEAN := false;
  v_svc RECORD;
  v_inc_id UUID;
BEGIN
  IF NOT v_is_cron AND NOT (public.is_admin() OR public.has_admin_permission('health.view')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Admin health permission required.');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;

  -- Check 1: Database core read latency
  v_t0 := clock_timestamp();
  BEGIN
    PERFORM 1 FROM public.platform_settings WHERE id = 1;
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE
      WHEN v_ms >= v_cfg.critical_api_ms THEN 'critical'
      WHEN v_ms >= v_cfg.slow_api_warning_ms THEN 'degraded'
      ELSE 'healthy'
    END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Database core query failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'database_core';

  -- Check 2: Auth service tables reachability
  v_t0 := clock_timestamp();
  BEGIN
    SELECT COUNT(*)::integer INTO v_count FROM public.profiles LIMIT 1;
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Profile/auth linkage check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'auth_service';

  -- Check 3: Queue management (read-only count, never creates queue entries)
  v_t0 := clock_timestamp();
  BEGIN
    PERFORM COUNT(*) FROM public.queue_entries WHERE status = 'waiting';
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Queue read check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'queue_engine';

  -- Check 4: Appointment booking read check
  v_t0 := clock_timestamp();
  BEGIN
    IF EXISTS (SELECT 1 FROM public.system_module_maintenance WHERE module_key = 'appointment_booking' AND is_enabled = true) THEN
      v_status := 'maintenance'; v_ms := 0; v_err := 'Under scheduled maintenance';
    ELSE
      PERFORM COUNT(*) FROM public.appointments WHERE appointment_start >= v_now - interval '1 day';
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
      v_err := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Appointments read check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'appointment_engine';

  -- Check 5: Payments & Wallet integrity (negative balance guard!)
  v_t0 := clock_timestamp();
  BEGIN
    IF to_regclass('public.customer_wallets') IS NOT NULL THEN
      SELECT COUNT(*)::integer INTO v_count FROM public.customer_wallets WHERE cash_balance_paise < 0 OR promo_balance_paise < 0;
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      IF v_count > 0 THEN
        v_status := 'critical'; v_err := v_count || ' wallet(s) have negative balance';
      ELSE
        v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
        v_err := NULL;
      END IF;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Wallet table not deployed yet';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Wallet integrity check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'payments_wallets';

  -- Check 6: Staff & Attendance read check
  v_t0 := clock_timestamp();
  BEGIN
    IF to_regclass('public.staff_attendance_sessions') IS NOT NULL THEN
      PERFORM COUNT(*) FROM public.staff_attendance_sessions WHERE check_out_at IS NULL;
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := 'healthy'; v_err := NULL;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Attendance table not deployed yet';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Attendance check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'staff_attendance';

  -- Check 7: Storage buckets availability (metadata only)
  v_t0 := clock_timestamp();
  BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
      SELECT COUNT(*)::integer INTO v_count FROM storage.buckets WHERE id IN ('salon-logos', 'salon-covers');
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := CASE WHEN v_count >= 2 THEN 'healthy' WHEN v_count >= 1 THEN 'warning' ELSE 'degraded' END;
      v_err := CASE WHEN v_count < 2 THEN 'Expected salon-logos and salon-covers buckets' ELSE NULL END;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Storage schema unavailable';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Storage metadata check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'storage_service';

  -- Check 8: Notifications & Realtime publication check
  v_t0 := clock_timestamp();
  BEGIN
    SELECT COUNT(*)::integer INTO v_count FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public';
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_count >= 3 THEN 'healthy' ELSE 'warning' END;
    v_err := CASE WHEN v_count < 3 THEN 'Realtime publication missing tables' ELSE NULL END;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Realtime check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'notifications_service';

  -- Check 9: Schema & RPC compatibility (no SQL leaked!)
  v_missing := '{}';
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='queue_entry_services' AND column_name='assigned_stylist_id') THEN
    v_missing := array_append(v_missing, 'queue_entry_services.assigned_stylist_id');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='get_professional_profile') THEN
    v_missing := array_append(v_missing, 'rpc:get_professional_profile');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='owner_generate_attendance_qr') THEN
    v_missing := array_append(v_missing, 'rpc:owner_generate_attendance_qr');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='get_effective_workforce_settings') THEN
    v_missing := array_append(v_missing, 'rpc:get_effective_workforce_settings');
  END IF;
  UPDATE public.system_service_status
  SET status = CASE WHEN array_length(v_missing, 1) IS NULL THEN 'healthy' ELSE 'warning' END,
      last_checked_at = v_now,
      last_response_ms = 0,
      last_error_summary = CASE WHEN array_length(v_missing, 1) IS NULL THEN NULL ELSE array_length(v_missing, 1) || ' required object(s) missing' END,
      updated_at = v_now
  WHERE service_key = 'schema_compatibility';

  -- Check 10: Scheduler heartbeat
  UPDATE public.system_scheduler_heartbeats
  SET last_started_at = v_start, last_completed_at = v_now, last_status = 'healthy',
      last_duration_ms = GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_start)) * 1000)::integer),
      consecutive_failures = 0, last_error = NULL, updated_at = v_now
  WHERE scheduler_name = 'internal_health_check';

  UPDATE public.system_service_status
  SET status = 'healthy', last_checked_at = v_now, last_response_ms = 0, last_error_summary = NULL, updated_at = v_now
  WHERE service_key = 'scheduler_heartbeat';

  -- Compute weighted overall health score (excludes unknown & maintenance from denominator; shows coverage separately!)
  FOR v_svc IN SELECT * FROM public.system_service_status LOOP
    IF v_svc.weight_pct > 0 THEN
      v_total_weight := v_total_weight + v_svc.weight_pct;
      IF v_svc.status NOT IN ('unknown', 'maintenance') THEN
        v_active_weight := v_active_weight + v_svc.weight_pct;
        v_weighted_sum := v_weighted_sum + v_svc.weight_pct * CASE v_svc.status
          WHEN 'healthy' THEN 1.0
          WHEN 'degraded' THEN 0.7
          WHEN 'warning' THEN 0.45
          ELSE 0.0
        END;
      END IF;
    END IF;
    IF v_svc.status <> 'unknown' THEN
      v_checked := v_checked + 1;
    END IF;
    IF v_svc.status = 'healthy' THEN
      v_healthy := v_healthy + 1;
    END IF;
    IF v_svc.is_essential AND v_svc.status = 'critical' THEN
      v_essential_down := true;
    END IF;

    -- Auto-incident creation & auto-recovery
    IF v_cfg.auto_incidents_enabled THEN
      IF v_svc.status IN ('critical', 'warning') AND v_svc.consecutive_failures >= v_cfg.failed_checks_before_incident THEN
        SELECT id INTO v_inc_id FROM public.system_incidents
        WHERE service_key = v_svc.service_key AND status NOT IN ('resolved') LIMIT 1;
        IF NOT FOUND THEN
          INSERT INTO public.system_incidents (title, app_name, module_name, service_key, severity, status, summary, recommended_action)
          VALUES (
            v_svc.display_name || ' ' || upper(v_svc.status),
            v_svc.app_scope,
            v_svc.category,
            v_svc.service_key,
            CASE WHEN v_svc.status = 'critical' THEN 'critical' ELSE 'high' END,
            'new',
            COALESCE(v_svc.last_error_summary, 'Consecutive health checks failed.'),
            'Run a full health check, inspect recent error logs, and verify Supabase service health.'
          )
          RETURNING id INTO v_inc_id;

          INSERT INTO public.system_incident_history (incident_id, actor_name, action, new_status, note)
          VALUES (v_inc_id, 'Trimly Health Monitor', 'AUTO_CREATED', 'new', COALESCE(v_svc.last_error_summary, 'Failure threshold reached'));

          IF v_cfg.critical_alerts_enabled AND NOT EXISTS (
            SELECT 1 FROM public.system_monitoring_alerts
            WHERE service_key = v_svc.service_key AND created_at >= v_now - make_interval(mins => v_cfg.alert_cooldown_minutes)
          ) THEN
            INSERT INTO public.system_monitoring_alerts (service_key, incident_id, app_name, module_name, severity, title, message)
            VALUES (
              v_svc.service_key, v_inc_id, v_svc.app_scope, v_svc.category,
              CASE WHEN v_svc.status = 'critical' THEN 'critical' ELSE 'high' END,
              v_svc.display_name || ' Issue Detected',
              COALESCE(v_svc.last_error_summary, 'Repeated check failures detected.')
            );
          END IF;
        END IF;
      ELSIF v_svc.status = 'healthy' AND v_svc.consecutive_successes >= v_cfg.success_checks_before_recovery THEN
        FOR v_inc_id IN
          SELECT id FROM public.system_incidents
          WHERE service_key = v_svc.service_key AND status NOT IN ('resolved')
        LOOP
          UPDATE public.system_incidents
          SET status = 'resolved', resolved_at = v_now,
              downtime_seconds = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - detected_at)))::integer),
              updated_at = v_now
          WHERE id = v_inc_id;
          INSERT INTO public.system_incident_history (incident_id, actor_name, action, new_status, note)
          VALUES (v_inc_id, 'Trimly Health Monitor', 'AUTO_RECOVERED', 'resolved', 'Service passed required consecutive healthy checks.');
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  IF v_total_weight > 0 THEN
    v_coverage := ROUND((v_active_weight / v_total_weight) * 100, 1);
  END IF;
  IF v_active_weight > 0 THEN
    v_score := ROUND((v_weighted_sum / v_active_weight) * 100, 1);
  ELSE
    v_score := NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.system_module_maintenance WHERE module_key = 'global_platform' AND is_enabled = true) THEN
    v_overall := 'maintenance';
  ELSIF v_essential_down THEN
    v_overall := 'critical';
  ELSIF v_score IS NULL THEN
    v_overall := 'unknown';
  ELSIF v_score >= 95 THEN
    v_overall := 'healthy';
  ELSIF v_score >= 75 THEN
    v_overall := 'degraded';
  ELSIF v_score >= 50 THEN
    v_overall := 'warning';
  ELSE
    v_overall := 'critical';
  END IF;

  INSERT INTO public.system_health_checks (
    trigger_type, overall_status, health_score, coverage_pct,
    checked_services, healthy_services, duration_ms, details, created_by
  ) VALUES (
    p_trigger_type, v_overall, v_score, v_coverage,
    v_checked, v_healthy,
    GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_start)) * 1000)::integer),
    jsonb_build_object('missing_objects_count', COALESCE(array_length(v_missing, 1), 0)),
    v_uid
  );

  -- Update daily aggregate row
  INSERT INTO public.system_daily_aggregates (metric_date, total_checks, successful_checks, uptime_pct, updated_at)
  VALUES (
    CURRENT_DATE, 1,
    CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END,
    CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 100.0 ELSE 0.0 END,
    v_now
  )
  ON CONFLICT (metric_date) DO UPDATE SET
    total_checks = public.system_daily_aggregates.total_checks + 1,
    successful_checks = public.system_daily_aggregates.successful_checks + CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END,
    uptime_pct = ROUND(
      ((public.system_daily_aggregates.successful_checks + CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END)::numeric
        / GREATEST(1, public.system_daily_aggregates.total_checks + 1)) * 100, 2
    ),
    updated_at = v_now;

  RETURN jsonb_build_object(
    'success', true,
    'overall_status', v_overall,
    'health_score', v_score,
    'coverage_pct', v_coverage,
    'checked_services', v_checked,
    'healthy_services', v_healthy,
    'checked_at', v_now
  );
END;
$$;

-- ============================================================================
-- 7. BATCHED CLIENT ERROR & PERFORMANCE INGESTION (RATE-LIMITED & REDACTED)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.report_client_system_error(p_events JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg public.system_health_settings%ROWTYPE;
  v_ev JSONB;
  v_idx INTEGER := 0;
  v_accepted INTEGER := 0;
  v_fp TEXT;
  v_app TEXT;
  v_mod TEXT;
  v_msg TEXT;
  v_sev TEXT;
  v_gid UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.monitoring_enabled, true) OR NOT COALESCE(v_cfg.error_collection_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'accepted', 0, 'skipped', 'monitoring_disabled');
  END IF;

  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  FOR v_ev IN SELECT * FROM jsonb_array_elements(p_events) LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_idx > 20; -- Strict batch cap to protect DB storage

    v_app := lower(COALESCE(v_ev->>'app_name', 'customer'));
    IF v_app NOT IN ('customer', 'owner', 'staff', 'admin', 'backend') THEN
      CONTINUE;
    END IF;
    v_mod := left(COALESCE(NULLIF(trim(v_ev->>'module_name'), ''), 'general'), 80);
    v_msg := left(COALESCE(NULLIF(trim(v_ev->>'sanitized_message'), ''), 'Unexpected error'), 400);
    v_sev := lower(COALESCE(v_ev->>'severity', 'medium'));
    IF v_sev NOT IN ('critical', 'high', 'medium', 'low') THEN v_sev := 'medium'; END IF;
    v_fp := left(COALESCE(NULLIF(trim(v_ev->>'fingerprint'), ''), md5(v_app || ':' || v_mod || ':' || v_msg)), 120);

    INSERT INTO public.system_error_groups (
      fingerprint, app_name, module_name, screen_name, operation_name,
      error_category, sanitized_message, sanitized_code, latest_stack,
      app_version, os_version, severity, status, occurrence_count, affected_sessions
    ) VALUES (
      v_fp, v_app, v_mod, left(v_ev->>'screen_name', 80), left(v_ev->>'operation_name', 80),
      left(COALESCE(v_ev->>'error_category', 'runtime'), 40), v_msg, left(v_ev->>'sanitized_code', 60),
      left(v_ev->>'sanitized_stack', 1500), left(v_ev->>'app_version', 30), left(v_ev->>'os_version', 40),
      v_sev, 'unresolved', 1, 1
    )
    ON CONFLICT (fingerprint) DO UPDATE SET
      occurrence_count = public.system_error_groups.occurrence_count + 1,
      last_seen_at = timezone('utc'::text, now()),
      status = CASE WHEN public.system_error_groups.status = 'resolved' THEN 'unresolved' ELSE public.system_error_groups.status END,
      latest_stack = COALESCE(EXCLUDED.latest_stack, public.system_error_groups.latest_stack)
    RETURNING id INTO v_gid;

    INSERT INTO public.system_error_logs (
      group_id, app_name, module_name, screen_name, operation_name,
      error_category, severity, sanitized_message, sanitized_code, sanitized_stack,
      session_hash, app_version, build_number, os_version
    ) VALUES (
      v_gid, v_app, v_mod, left(v_ev->>'screen_name', 80), left(v_ev->>'operation_name', 80),
      left(COALESCE(v_ev->>'error_category', 'runtime'), 40), v_sev, v_msg,
      left(v_ev->>'sanitized_code', 60), left(v_ev->>'sanitized_stack', 1500),
      left(v_ev->>'session_hash', 64), left(v_ev->>'app_version', 30),
      left(v_ev->>'build_number', 20), left(v_ev->>'os_version', 40)
    );

    v_accepted := v_accepted + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'accepted', v_accepted);
END;
$$;

CREATE OR REPLACE FUNCTION public.report_client_perf_sample(p_samples JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg public.system_health_settings%ROWTYPE;
  v_s JSONB;
  v_idx INTEGER := 0;
  v_accepted INTEGER := 0;
  v_app TEXT;
  v_dur INTEGER;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.monitoring_enabled, true) OR NOT COALESCE(v_cfg.performance_monitoring_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'accepted', 0);
  END IF;
  IF p_samples IS NULL OR jsonb_typeof(p_samples) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  FOR v_s IN SELECT * FROM jsonb_array_elements(p_samples) LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_idx > 20;
    v_app := lower(COALESCE(v_s->>'app_name', 'customer'));
    IF v_app NOT IN ('customer', 'owner', 'staff', 'admin', 'backend') THEN CONTINUE; END IF;
    v_dur := LEAST(120000, GREATEST(0, COALESCE((v_s->>'duration_ms')::integer, 0)));
    INSERT INTO public.system_performance_metrics (app_name, module_name, operation_name, duration_ms, succeeded, app_version)
    VALUES (v_app, left(COALESCE(v_s->>'module_name', 'general'), 60), left(COALESCE(v_s->>'operation_name', 'op'), 60), v_dur, COALESCE((v_s->>'succeeded')::boolean, true), left(v_s->>'app_version', 30));
    v_accepted := v_accepted + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'accepted', v_accepted);
END;
$$;

-- ============================================================================
-- 8. ADMIN DASHBOARD, INCIDENTS, MAINTENANCE, SETTINGS & CLEANUP RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_get_system_health_dashboard(
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_from DATE := COALESCE(p_date_from, CURRENT_DATE - 7);
  v_to DATE := COALESCE(p_date_to, CURRENT_DATE);
  v_cfg public.system_health_settings%ROWTYPE;
  v_latest JSONB;
  v_services JSONB;
  v_errors JSONB;
  v_incidents JSONB;
  v_alerts JSONB;
  v_heartbeats JSONB;
  v_maintenance JSONB;
  v_aggregates JSONB;
  v_audit JSONB;
  v_perf JSONB;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.view')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  SELECT to_jsonb(c) INTO v_latest FROM (
    SELECT * FROM public.system_health_checks ORDER BY created_at DESC LIMIT 1
  ) c;
  SELECT COALESCE(jsonb_agg(row_to_json(s)::jsonb ORDER BY weight_pct DESC, display_name ASC), '[]'::jsonb)
    INTO v_services FROM public.system_service_status s;
  SELECT COALESCE(jsonb_agg(row_to_json(e)::jsonb), '[]'::jsonb) INTO v_errors FROM (
    SELECT * FROM public.system_error_groups ORDER BY last_seen_at DESC LIMIT 60
  ) e;
  SELECT COALESCE(jsonb_agg(row_to_json(i)::jsonb), '[]'::jsonb) INTO v_incidents FROM (
    SELECT * FROM public.system_incidents ORDER BY detected_at DESC LIMIT 40
  ) i;
  SELECT COALESCE(jsonb_agg(row_to_json(a)::jsonb), '[]'::jsonb) INTO v_alerts FROM (
    SELECT * FROM public.system_monitoring_alerts WHERE acknowledged_at IS NULL ORDER BY created_at DESC LIMIT 20
  ) a;
  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_heartbeats FROM public.system_scheduler_heartbeats h;
  SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb ORDER BY module_key), '[]'::jsonb) INTO v_maintenance FROM public.system_module_maintenance m;
  SELECT COALESCE(jsonb_agg(row_to_json(g)::jsonb ORDER BY metric_date ASC), '[]'::jsonb) INTO v_aggregates FROM (
    SELECT * FROM public.system_daily_aggregates WHERE metric_date BETWEEN v_from AND v_to
  ) g;
  SELECT COALESCE(jsonb_agg(row_to_json(l)::jsonb), '[]'::jsonb) INTO v_audit FROM (
    SELECT * FROM public.system_monitoring_audit_logs ORDER BY created_at DESC LIMIT 40
  ) l;

  SELECT jsonb_build_object(
    'sample_count', COUNT(*)::integer,
    'avg_ms', ROUND(AVG(duration_ms))::integer,
    'median_ms', ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms))::integer,
    'p95_ms', ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms))::integer,
    'max_ms', MAX(duration_ms)::integer,
    'error_rate_pct', CASE WHEN COUNT(*) > 0 THEN ROUND((COUNT(*) FILTER (WHERE NOT succeeded)::numeric / COUNT(*)) * 100, 2) ELSE NULL END
  ) INTO v_perf
  FROM public.system_performance_metrics
  WHERE recorded_at::date BETWEEN v_from AND v_to;

  RETURN jsonb_build_object(
    'success', true,
    'is_super_admin', (v_scope = 'super_admin'),
    'can_configure', (v_scope = 'super_admin'),
    'can_manage_incidents', (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')),
    'can_manage_maintenance', (v_scope = 'super_admin'),
    'settings', to_jsonb(v_cfg),
    'latest_check', v_latest,
    'services', v_services,
    'error_groups', v_errors,
    'incidents', v_incidents,
    'alerts', v_alerts,
    'heartbeats', v_heartbeats,
    'maintenance', v_maintenance,
    'daily_aggregates', v_aggregates,
    'perf_summary', v_perf,
    'audit_logs', v_audit,
    'kpi', jsonb_build_object(
      'errors_today', (SELECT COALESCE(SUM(occurrence_count), 0)::integer FROM public.system_error_groups WHERE last_seen_at::date = CURRENT_DATE),
      'critical_errors', (SELECT COUNT(*)::integer FROM public.system_error_groups WHERE severity = 'critical' AND status = 'unresolved'),
      'active_incidents', (SELECT COUNT(*)::integer FROM public.system_incidents WHERE status <> 'resolved'),
      'resolved_incidents', (SELECT COUNT(*)::integer FROM public.system_incidents WHERE status = 'resolved'),
      'measured_uptime_pct', (SELECT ROUND(AVG(uptime_pct), 2) FROM public.system_daily_aggregates WHERE metric_date BETWEEN v_from AND v_to AND total_checks > 0)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_incident_status(
  p_incident_id UUID,
  p_status TEXT,
  p_severity TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_inc public.system_incidents%ROWTYPE;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  IF p_status NOT IN ('new', 'acknowledged', 'investigating', 'fix_in_progress', 'monitoring', 'resolved', 'reopened') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS');
  END IF;
  SELECT * INTO v_inc FROM public.system_incidents WHERE id = p_incident_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND'); END IF;

  UPDATE public.system_incidents
  SET status = p_status,
      severity = COALESCE(p_severity, severity),
      acknowledged_at = CASE WHEN p_status = 'acknowledged' AND acknowledged_at IS NULL THEN timezone('utc'::text, now()) ELSE acknowledged_at END,
      resolved_at = CASE WHEN p_status = 'resolved' THEN timezone('utc'::text, now()) WHEN p_status = 'reopened' THEN NULL ELSE resolved_at END,
      downtime_seconds = CASE WHEN p_status = 'resolved' THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (timezone('utc'::text, now()) - detected_at)))::integer) ELSE downtime_seconds END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_incident_id;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_incident_history (incident_id, actor_id, actor_name, action, previous_status, new_status, note)
  VALUES (p_incident_id, v_uid, v_name, 'STATUS_UPDATED', v_inc.status, p_status, NULLIF(left(trim(COALESCE(p_note, '')), 400), ''));

  RETURN jsonb_build_object('success', true, 'status', p_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_error_group_status(
  p_group_id UUID,
  p_status TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  IF p_status NOT IN ('unresolved', 'acknowledged', 'investigating', 'resolved', 'ignored') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS');
  END IF;
  UPDATE public.system_error_groups
  SET status = p_status,
      resolution_notes = COALESCE(NULLIF(left(trim(COALESCE(p_note, '')), 400), ''), resolution_notes)
  WHERE id = p_group_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_acknowledge_health_alert(p_alert_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  UPDATE public.system_monitoring_alerts
  SET acknowledged_by = v_uid, acknowledged_at = timezone('utc'::text, now())
  WHERE id = p_alert_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_system_health_settings(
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
  v_name TEXT;
  v_old public.system_health_settings%ROWTYPE;
  v_warn INTEGER;
  v_crit INTEGER;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only Super Admin can change global monitoring settings.');
  END IF;
  SELECT * INTO v_old FROM public.system_health_settings WHERE id = 1 FOR UPDATE;
  v_warn := LEAST(30000, GREATEST(200, COALESCE((p_settings->>'slow_api_warning_ms')::integer, v_old.slow_api_warning_ms)));
  v_crit := GREATEST(v_warn, LEAST(60000, GREATEST(500, COALESCE((p_settings->>'critical_api_ms')::integer, v_old.critical_api_ms))));

  UPDATE public.system_health_settings
  SET monitoring_enabled = COALESCE((p_settings->>'monitoring_enabled')::boolean, monitoring_enabled),
      auto_health_checks_enabled = COALESCE((p_settings->>'auto_health_checks_enabled')::boolean, auto_health_checks_enabled),
      customer_monitoring_enabled = COALESCE((p_settings->>'customer_monitoring_enabled')::boolean, customer_monitoring_enabled),
      owner_monitoring_enabled = COALESCE((p_settings->>'owner_monitoring_enabled')::boolean, owner_monitoring_enabled),
      staff_monitoring_enabled = COALESCE((p_settings->>'staff_monitoring_enabled')::boolean, staff_monitoring_enabled),
      admin_monitoring_enabled = COALESCE((p_settings->>'admin_monitoring_enabled')::boolean, admin_monitoring_enabled),
      database_monitoring_enabled = COALESCE((p_settings->>'database_monitoring_enabled')::boolean, database_monitoring_enabled),
      auth_monitoring_enabled = COALESCE((p_settings->>'auth_monitoring_enabled')::boolean, auth_monitoring_enabled),
      queue_monitoring_enabled = COALESCE((p_settings->>'queue_monitoring_enabled')::boolean, queue_monitoring_enabled),
      booking_monitoring_enabled = COALESCE((p_settings->>'booking_monitoring_enabled')::boolean, booking_monitoring_enabled),
      wallet_monitoring_enabled = COALESCE((p_settings->>'wallet_monitoring_enabled')::boolean, wallet_monitoring_enabled),
      payment_monitoring_enabled = COALESCE((p_settings->>'payment_monitoring_enabled')::boolean, payment_monitoring_enabled),
      storage_monitoring_enabled = COALESCE((p_settings->>'storage_monitoring_enabled')::boolean, storage_monitoring_enabled),
      attendance_monitoring_enabled = COALESCE((p_settings->>'attendance_monitoring_enabled')::boolean, attendance_monitoring_enabled),
      performance_monitoring_enabled = COALESCE((p_settings->>'performance_monitoring_enabled')::boolean, performance_monitoring_enabled),
      error_collection_enabled = COALESCE((p_settings->>'error_collection_enabled')::boolean, error_collection_enabled),
      realtime_updates_enabled = COALESCE((p_settings->>'realtime_updates_enabled')::boolean, realtime_updates_enabled),
      critical_alerts_enabled = COALESCE((p_settings->>'critical_alerts_enabled')::boolean, critical_alerts_enabled),
      recovery_notifications_enabled = COALESCE((p_settings->>'recovery_notifications_enabled')::boolean, recovery_notifications_enabled),
      auto_incidents_enabled = COALESCE((p_settings->>'auto_incidents_enabled')::boolean, auto_incidents_enabled),
      auto_cleanup_enabled = COALESCE((p_settings->>'auto_cleanup_enabled')::boolean, auto_cleanup_enabled),
      check_interval_minutes = CASE WHEN (p_settings->>'check_interval_minutes')::integer IN (1,5,10,15,30,60) THEN (p_settings->>'check_interval_minutes')::integer ELSE check_interval_minutes END,
      slow_api_warning_ms = v_warn,
      critical_api_ms = v_crit,
      failed_checks_before_incident = LEAST(20, GREATEST(1, COALESCE((p_settings->>'failed_checks_before_incident')::integer, failed_checks_before_incident))),
      success_checks_before_recovery = LEAST(20, GREATEST(1, COALESCE((p_settings->>'success_checks_before_recovery')::integer, success_checks_before_recovery))),
      alert_cooldown_minutes = LEAST(180, GREATEST(1, COALESCE((p_settings->>'alert_cooldown_minutes')::integer, alert_cooldown_minutes))),
      raw_error_retention_days = LEAST(365, GREATEST(7, COALESCE((p_settings->>'raw_error_retention_days')::integer, raw_error_retention_days))),
      aggregate_retention_days = LEAST(730, GREATEST(30, COALESCE((p_settings->>'aggregate_retention_days')::integer, aggregate_retention_days))),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_monitoring_audit_logs (admin_id, admin_name, action, setting_name, previous_value, new_value, reason)
  VALUES (v_uid, v_name, 'SETTINGS_UPDATED', 'system_health_settings', v_old.monitoring_enabled::text, COALESCE(p_settings->>'monitoring_enabled', v_old.monitoring_enabled::text), v_reason);

  RETURN jsonb_build_object('success', true, 'message', 'System monitoring settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_module_maintenance(
  p_module_key TEXT,
  p_enabled BOOLEAN,
  p_message TEXT DEFAULT NULL,
  p_expected_recovery TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_old BOOLEAN := false;
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only Super Admin can change maintenance mode.');
  END IF;
  SELECT is_enabled INTO v_old FROM public.system_module_maintenance WHERE module_key = p_module_key;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND'); END IF;

  UPDATE public.system_module_maintenance
  SET is_enabled = p_enabled,
      message = COALESCE(NULLIF(left(trim(COALESCE(p_message, '')), 300), ''), message),
      expected_recovery_at = p_expected_recovery,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE module_key = p_module_key;

  IF p_module_key = 'global_platform' THEN
    UPDATE public.platform_settings SET maintenance_mode = p_enabled, updated_by = v_uid, updated_at = now() WHERE id = 1;
  END IF;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_monitoring_audit_logs (admin_id, admin_name, action, setting_name, previous_value, new_value, reason)
  VALUES (v_uid, v_name, 'MAINTENANCE_CHANGED', p_module_key, v_old::text, p_enabled::text, left(COALESCE(p_message, ''), 200));

  RETURN jsonb_build_object('success', true, 'is_enabled', p_enabled);
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_monitoring_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.system_health_settings%ROWTYPE;
  v_raw INTEGER := 0;
  v_perf INTEGER := 0;
  v_chk INTEGER := 0;
  v_agg INTEGER := 0;
BEGIN
  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.auto_cleanup_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'skipped', true);
  END IF;

  DELETE FROM public.system_error_logs WHERE created_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_raw = ROW_COUNT;
  DELETE FROM public.system_performance_metrics WHERE recorded_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_perf = ROW_COUNT;
  DELETE FROM public.system_health_checks WHERE created_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_chk = ROW_COUNT;
  DELETE FROM public.system_daily_aggregates WHERE metric_date < CURRENT_DATE - COALESCE(v_cfg.aggregate_retention_days, 90);
  GET DIAGNOSTICS v_agg = ROW_COUNT;

  UPDATE public.system_scheduler_heartbeats
  SET last_completed_at = timezone('utc'::text, now()), last_status = 'healthy', last_error = NULL, updated_at = timezone('utc'::text, now())
  WHERE scheduler_name = 'monitoring_cleanup';

  RETURN jsonb_build_object('success', true, 'deleted_error_logs', v_raw, 'deleted_perf', v_perf, 'deleted_checks', v_chk, 'deleted_aggregates', v_agg);
END;
$$;

-- ============================================================================
-- 9. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.run_internal_health_check(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_internal_health_check(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.report_client_system_error(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_client_system_error(JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.report_client_perf_sample(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_client_perf_sample(JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_system_health_dashboard(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_system_health_dashboard(DATE, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_incident_status(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_incident_status(UUID, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_error_group_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_error_group_status(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_acknowledge_health_alert(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_acknowledge_health_alert(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_system_health_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_system_health_settings(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_module_maintenance(TEXT, BOOLEAN, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_module_maintenance(TEXT, BOOLEAN, TEXT, TIMESTAMPTZ) TO authenticated;

REVOKE ALL ON FUNCTION public.cleanup_expired_monitoring_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_monitoring_data() TO service_role;

-- Optional pg_cron schedule (safe no-op if extension not enabled on project)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('trimly-health-check-5m', '*/5 * * * *', $job$SELECT public.run_internal_health_check('cron');$job$);
    PERFORM cron.schedule('trimly-monitoring-cleanup-daily', '15 3 * * *', $job$SELECT public.cleanup_expired_monitoring_data();$job$);
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
