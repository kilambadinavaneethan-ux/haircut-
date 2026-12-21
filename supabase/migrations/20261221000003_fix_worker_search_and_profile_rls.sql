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
