-- Trimly Trust, Analysis & Professional Performance RPCs
-- Migration: 20261217000003_trimly_scoring_and_staff_rpcs.sql

CREATE OR REPLACE FUNCTION public.recalculate_professional_score(p_professional_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.scoring_configuration_versions%ROWTYPE;
  v_prof public.professional_profiles%ROWTYPE;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(5,2);
  v_svc_q NUMERIC(5,2);
  v_sat NUMERIC(5,2);
  v_beh NUMERIC(5,2);
  v_hyg NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2);
  v_avg_svc NUMERIC(6,2);
  v_score NUMERIC(6,2);
  v_w JSONB;
  v_weight_sum NUMERIC := 0;
  v_weighted_sum NUMERIC := 0;
BEGIN
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = p_professional_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Professional profile not found'; END IF;

  SELECT * INTO v_cfg
  FROM public.scoring_configuration_versions
  WHERE status = 'published'
  ORDER BY version_number DESC
  LIMIT 1;
  v_w := v_cfg.staff_weights;

  SELECT
    COUNT(*)::integer,
    ROUND(AVG(rating)::numeric, 2),
    ROUND(AVG(service_quality) * 20, 2),
    ROUND(AVG(overall_satisfaction) * 20, 2),
    ROUND(AVG(professional_behaviour) * 20, 2),
    ROUND(AVG(hygiene) * 20, 2)
  INTO v_review_count, v_star_avg, v_svc_q, v_sat, v_beh, v_hyg
  FROM public.stylist_reviews
  WHERE professional_id = p_professional_id;

  WITH prof_visits AS (
    SELECT q.customer_id, q.service_started_at, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND q.customer_id IS NOT NULL
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(*) AS cnt FROM prof_visits GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(*)::integer FROM prof_visits),
    (SELECT COUNT(*)::integer FROM cust_counts),
    (SELECT COUNT(*)::integer FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 2)
     FROM prof_visits WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_svc;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 2);
  END IF;

  IF v_svc_q IS NULL AND v_star_avg IS NOT NULL THEN
    v_svc_q := ROUND(v_star_avg * 20, 2);
  END IF;

  IF v_svc_q IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_svc_q * COALESCE((v_w->>'service_quality')::numeric, 35);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'service_quality')::numeric, 35);
  END IF;
  IF v_sat IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_sat * COALESCE((v_w->>'overall_satisfaction')::numeric, 20);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'overall_satisfaction')::numeric, 20);
  END IF;
  IF v_beh IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_beh * COALESCE((v_w->>'behaviour')::numeric, 15);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'behaviour')::numeric, 15);
  END IF;
  IF v_hyg IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_hyg * COALESCE((v_w->>'hygiene')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'hygiene')::numeric, 10);
  END IF;
  IF v_repeat_ratio IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_repeat_ratio * COALESCE((v_w->>'repeat_customer_ratio')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'repeat_customer_ratio')::numeric, 10);
  END IF;

  IF v_review_count > 0 AND v_weight_sum > 0 THEN
    v_score := ROUND(v_weighted_sum / v_weight_sum, 2);
  END IF;

  INSERT INTO public.professional_performance_scores (
    professional_id, professional_score, star_average, verified_review_count,
    completed_visits, unique_customers, repeat_customers, repeat_customer_ratio,
    service_quality_pct, overall_satisfaction_pct, behaviour_pct, hygiene_pct,
    avg_service_minutes, config_version_id, calculated_at
  ) VALUES (
    p_professional_id, v_score, v_star_avg, v_review_count,
    v_completed_visits, v_unique_customers, v_repeat_customers, v_repeat_ratio,
    v_svc_q, v_sat, v_beh, v_hyg,
    v_avg_svc, v_cfg.id, now()
  )
  ON CONFLICT (professional_id) DO UPDATE SET
    professional_score = EXCLUDED.professional_score,
    star_average = EXCLUDED.star_average,
    verified_review_count = EXCLUDED.verified_review_count,
    completed_visits = EXCLUDED.completed_visits,
    unique_customers = EXCLUDED.unique_customers,
    repeat_customers = EXCLUDED.repeat_customers,
    repeat_customer_ratio = EXCLUDED.repeat_customer_ratio,
    service_quality_pct = EXCLUDED.service_quality_pct,
    overall_satisfaction_pct = EXCLUDED.overall_satisfaction_pct,
    behaviour_pct = EXCLUDED.behaviour_pct,
    hygiene_pct = EXCLUDED.hygiene_pct,
    avg_service_minutes = EXCLUDED.avg_service_minutes,
    config_version_id = EXCLUDED.config_version_id,
    calculated_at = EXCLUDED.calculated_at;

  RETURN jsonb_build_object(
    'professional_id', p_professional_id,
    'professional_score', v_score,
    'verified_review_count', v_review_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_request_professional_access(
  p_professional_code TEXT,
  p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_prof public.professional_profiles%ROWTYPE;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE upper(professional_code) = upper(trim(p_professional_code));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No Trimly professional found with code %', p_professional_code;
  END IF;

  INSERT INTO public.professional_profile_access_requests (
    professional_id, owner_id, shop_id, status
  ) VALUES (
    v_prof.id, v_owner_id, p_shop_id, 'pending'
  )
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req_id,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_respond_profile_access(
  p_request_id UUID,
  p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.professional_profile_access_requests%ROWTYPE;
  v_prof public.professional_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT * INTO v_req FROM public.professional_profile_access_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;

  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_req.professional_id;
  IF v_prof.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the professional can respond to this request';
  END IF;

  UPDATE public.professional_profile_access_requests
  SET status = p_decision,
      responded_at = CASE WHEN p_decision IN ('approved', 'rejected') THEN now() ELSE responded_at END,
      revoked_at = CASE WHEN p_decision = 'revoked' THEN now() ELSE revoked_at END
  WHERE id = p_request_id;

  RETURN jsonb_build_object('ok', true, 'request_id', p_request_id, 'status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_publish_scoring_config(
  p_salon_weights JSONB,
  p_staff_weights JSONB,
  p_bayesian_m INTEGER DEFAULT 20,
  p_period_days INTEGER DEFAULT 90
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_next_ver INTEGER;
  v_id UUID;
BEGIN
  IF NOT (public.has_admin_permission('scoring.configure') OR public.is_admin()) THEN
    RAISE EXCEPTION 'Scoring configuration permission required';
  END IF;

  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_next_ver FROM public.scoring_configuration_versions;

  UPDATE public.scoring_configuration_versions SET status = 'archived' WHERE status = 'published';

  INSERT INTO public.scoring_configuration_versions (
    version_number, status, salon_weights, staff_weights,
    bayesian_confidence_m, analysis_period_days, created_by, published_by, published_at
  ) VALUES (
    v_next_ver, 'published', p_salon_weights, p_staff_weights,
    GREATEST(1, COALESCE(p_bayesian_m, 20)),
    LEAST(365, GREATEST(7, COALESCE(p_period_days, 90))),
    auth.uid(), auth.uid(), now()
  )
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'SCORING_CONFIG_PUBLISHED', 'scoring_configuration_versions', v_id::text, jsonb_build_object('version', v_next_ver));

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'version_number', v_next_ver);
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_professional_score(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_professional_score(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_request_professional_access(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_request_professional_access(TEXT, UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.staff_respond_profile_access(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_respond_profile_access(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_publish_scoring_config(JSONB, JSONB, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_publish_scoring_config(JSONB, JSONB, INTEGER, INTEGER) TO authenticated;
