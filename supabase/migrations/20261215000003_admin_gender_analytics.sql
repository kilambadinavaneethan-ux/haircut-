-- ============================================================================
-- 20261215000003: Super Admin Customer Gender Demographics & Analytics RPCs
-- ============================================================================

-- 1. Supporting indexes for fast server-side demographic & booking aggregations
CREATE INDEX IF NOT EXISTS idx_profiles_role_gender_created
  ON public.profiles (role, gender, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_queue_entries_status_created_customer
  ON public.queue_entries (status, created_at DESC, customer_id, shop_id);

-- 2. Compact Customer Demographics RPC for Admin Home
CREATE OR REPLACE FUNCTION public.get_admin_customer_demographics()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role user_role;
  v_total BIGINT := 0;
  v_male BIGINT := 0;
  v_female BIGINT := 0;
  v_unspecified BIGINT := 0;
BEGIN
  SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin'::user_role THEN
    RAISE EXCEPTION 'Unauthorized: admin role required.';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male'),
    COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female'),
    COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female'))
  INTO v_total, v_male, v_female, v_unspecified
  FROM public.profiles
  WHERE role = 'customer'::user_role;

  RETURN jsonb_build_object(
    'total_customers', v_total,
    'male_count', v_male,
    'female_count', v_female,
    'unspecified_count', v_unspecified
  );
END;
$$;

-- 3. Comprehensive Customer Analytics, Salon Preferences & Gender Revenue RPC
CREATE OR REPLACE FUNCTION public.get_admin_customer_analytics(
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_tz TEXT DEFAULT 'Asia/Kolkata'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role user_role;
  v_tz TEXT := COALESCE(NULLIF(TRIM(p_tz), ''), 'Asia/Kolkata');
  v_start_ts TIMESTAMPTZ;
  v_end_ts TIMESTAMPTZ;
  v_demo JSONB;
  v_daily JSONB;
  v_bookings JSONB;
  v_retention JSONB;
  v_prefs JSONB;
  v_revenue JSONB;
BEGIN
  SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin'::user_role THEN
    RAISE EXCEPTION 'Unauthorized: admin role required.';
  END IF;

  v_start_ts := CASE
    WHEN p_start_date IS NOT NULL THEN (p_start_date::timestamp AT TIME ZONE v_tz)
    ELSE NULL
  END;
  v_end_ts := CASE
    WHEN p_end_date IS NOT NULL THEN ((p_end_date + 1)::timestamp AT TIME ZONE v_tz)
    ELSE NULL
  END;

  -- Registration & Overall Demographics
  SELECT jsonb_build_object(
    'total_customers', COUNT(*),
    'male_count', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male'),
    'female_count', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female'),
    'unspecified_count', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female')),
    'new_registrations', COUNT(*) FILTER (
      WHERE (v_start_ts IS NULL OR created_at >= v_start_ts)
        AND (v_end_ts IS NULL OR created_at < v_end_ts)
    ),
    'male_registrations', COUNT(*) FILTER (
      WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male'
        AND (v_start_ts IS NULL OR created_at >= v_start_ts)
        AND (v_end_ts IS NULL OR created_at < v_end_ts)
    ),
    'female_registrations', COUNT(*) FILTER (
      WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female'
        AND (v_start_ts IS NULL OR created_at >= v_start_ts)
        AND (v_end_ts IS NULL OR created_at < v_end_ts)
    ),
    'unspecified_registrations', COUNT(*) FILTER (
      WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female')
        AND (v_start_ts IS NULL OR created_at >= v_start_ts)
        AND (v_end_ts IS NULL OR created_at < v_end_ts)
    )
  )
  INTO v_demo
  FROM public.profiles
  WHERE role = 'customer'::user_role;

  -- Daily registration trends within selected range
  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.day), '[]'::jsonb)
  INTO v_daily
  FROM (
    SELECT
      to_char((created_at AT TIME ZONE v_tz)::date, 'YYYY-MM-DD') AS day,
      COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male') AS male,
      COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female') AS female,
      COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female')) AS unspecified,
      COUNT(*) AS total
    FROM public.profiles
    WHERE role = 'customer'::user_role
      AND (v_start_ts IS NULL OR created_at >= v_start_ts)
      AND (v_end_ts IS NULL OR created_at < v_end_ts)
    GROUP BY (created_at AT TIME ZONE v_tz)::date
    ORDER BY (created_at AT TIME ZONE v_tz)::date DESC
    LIMIT 90
  ) t;

  -- Booking analytics (1 queue_entry = 1 booking regardless of number of services)
  WITH scoped_entries AS (
    SELECT
      qe.id,
      qe.customer_id,
      qe.shop_id,
      qe.status,
      qe.is_walkin,
      qe.appointment_id,
      qe.called_at,
      qe.service_started_at,
      qe.total_duration_minutes,
      COALESCE(qe.final_price_paise, qe.total_price_paise, qe.original_price_paise, qe.collected_paise, 0)::BIGINT AS service_paise,
      COALESCE(qe.fee_paise, ROUND(COALESCE(qe.platform_fee_inr, 0) * 100)::BIGINT, 0) AS fee_paise,
      qe.created_at,
      CASE
        WHEN qe.customer_id IS NULL THEN 'guest'
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female'
        ELSE 'unspecified'
      END AS gender_bucket
    FROM public.queue_entries qe
    LEFT JOIN public.profiles p ON p.id = qe.customer_id
    WHERE (v_start_ts IS NULL OR qe.created_at >= v_start_ts)
      AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
  ),
  customer_booking_counts AS (
    SELECT customer_id, COUNT(*) AS cnt
    FROM scoped_entries
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
  )
  SELECT jsonb_build_object(
    'total_bookings', COUNT(*),
    'male_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'male'),
    'female_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'female'),
    'unspecified_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'unspecified'),
    'guest_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'guest'),
    'online_bookings', COUNT(*) FILTER (WHERE COALESCE(is_walkin, false) = false AND appointment_id IS NULL),
    'walkin_bookings', COUNT(*) FILTER (WHERE COALESCE(is_walkin, false) = true),
    'appointment_bookings', COUNT(*) FILTER (WHERE appointment_id IS NOT NULL),
    'completed_bookings', COUNT(*) FILTER (WHERE status = 'completed'),
    'cancelled_bookings', COUNT(*) FILTER (WHERE status = 'cancelled'),
    'no_show_bookings', COUNT(*) FILTER (WHERE status = 'no_show'),
    'unique_booking_customers', (SELECT COUNT(*) FROM customer_booking_counts),
    'repeat_customers', (SELECT COUNT(*) FROM customer_booking_counts WHERE cnt > 1),
    'avg_wait_minutes', COALESCE(ROUND(AVG(
      CASE WHEN COALESCE(service_started_at, called_at) IS NOT NULL
        THEN GREATEST(0, EXTRACT(EPOCH FROM (COALESCE(service_started_at, called_at) - created_at)) / 60.0)
      END
    )::numeric, 1), 0),
    'avg_service_duration_minutes', COALESCE(ROUND(AVG(NULLIF(total_duration_minutes, 0))::numeric, 1), 0),
    'avg_booking_value_paise', COALESCE(ROUND(AVG(service_paise)::numeric), 0)
  )
  INTO v_bookings
  FROM scoped_entries;

  -- Retention summary for active customers in period
  WITH scoped_customers AS (
    SELECT
      qe.customer_id,
      CASE
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female'
        ELSE 'unspecified'
      END AS gender_bucket,
      COUNT(*) AS period_count,
      (SELECT COUNT(*) FROM public.queue_entries qe2 WHERE qe2.customer_id = qe.customer_id) AS lifetime_count
    FROM public.queue_entries qe
    JOIN public.profiles p ON p.id = qe.customer_id
    WHERE qe.customer_id IS NOT NULL
      AND (v_start_ts IS NULL OR qe.created_at >= v_start_ts)
      AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
    GROUP BY qe.customer_id, p.gender
  )
  SELECT jsonb_build_object(
    'active_customers', COUNT(*),
    'first_time_customers', COUNT(*) FILTER (WHERE lifetime_count = 1),
    'returning_customers', COUNT(*) FILTER (WHERE lifetime_count > 1),
    'repeat_booking_customers', COUNT(*) FILTER (WHERE period_count > 1),
    'male_active', COUNT(*) FILTER (WHERE gender_bucket = 'male'),
    'male_returning', COUNT(*) FILTER (WHERE gender_bucket = 'male' AND lifetime_count > 1),
    'female_active', COUNT(*) FILTER (WHERE gender_bucket = 'female'),
    'female_returning', COUNT(*) FILTER (WHERE gender_bucket = 'female' AND lifetime_count > 1),
    'unspecified_active', COUNT(*) FILTER (WHERE gender_bucket = 'unspecified'),
    'unspecified_returning', COUNT(*) FILTER (WHERE gender_bucket = 'unspecified' AND lifetime_count > 1)
  )
  INTO v_retention
  FROM scoped_customers;

  -- Salon preference matrix (completed bookings across Men / Women / Unisex / Unclassified)
  WITH completed_prefs AS (
    SELECT
      CASE
        WHEN qe.customer_id IS NULL THEN 'guest'
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female'
        ELSE 'unspecified'
      END AS gender_bucket,
      COALESCE(s.salon_type::text, 'unclassified') AS salon_category
    FROM public.queue_entries qe
    LEFT JOIN public.profiles p ON p.id = qe.customer_id
    LEFT JOIN public.shops s ON s.id = qe.shop_id
    WHERE qe.status = 'completed'
      AND (v_start_ts IS NULL OR qe.created_at >= v_start_ts)
      AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
  )
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_prefs
  FROM (
    SELECT
      g.bucket AS customer_group,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'men') AS men_count,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'women') AS women_count,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'unisex') AS unisex_count,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'unclassified') AS unclassified_count,
      COUNT(cp.*) AS total_count
    FROM (VALUES ('male'), ('female'), ('unspecified'), ('guest')) AS g(bucket)
    LEFT JOIN completed_prefs cp ON cp.gender_bucket = g.bucket
    GROUP BY g.bucket
  ) t;

  -- Gender-based service value & convenience fee breakdown (completed bookings + refunds)
  WITH completed_fin AS (
    SELECT
      CASE
        WHEN qe.customer_id IS NULL THEN 'guest'
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
        WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female'
        ELSE 'unspecified'
      END AS gender_bucket,
      COALESCE(qe.is_walkin, false) AS is_walkin,
      COALESCE(qe.final_price_paise, qe.total_price_paise, qe.original_price_paise, qe.collected_paise, 0)::BIGINT AS service_paise,
      COALESCE(qe.fee_paise, ROUND(COALESCE(qe.platform_fee_inr, 0) * 100)::BIGINT, 0) AS fee_paise
    FROM public.queue_entries qe
    LEFT JOIN public.profiles p ON p.id = qe.customer_id
    WHERE qe.status = 'completed'
      AND (v_start_ts IS NULL OR qe.created_at >= v_start_ts)
      AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
  ),
  refunds_sum AS (
    SELECT COALESCE(SUM(amount_paise), 0)::BIGINT AS refund_paise
    FROM public.payment_orders
    WHERE status = 'refunded'
      AND (v_start_ts IS NULL OR created_at >= v_start_ts)
      AND (v_end_ts IS NULL OR created_at < v_end_ts)
  )
  SELECT jsonb_build_object(
    'male_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'male'), 0),
    'female_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'female'), 0),
    'unspecified_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'unspecified'), 0),
    'guest_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'guest'), 0),
    'online_fees_paise', COALESCE(SUM(fee_paise) FILTER (WHERE NOT is_walkin), 0),
    'walkin_fees_paise', COALESCE(SUM(fee_paise) FILTER (WHERE is_walkin), 0),
    'refund_paise', (SELECT refund_paise FROM refunds_sum),
    'net_fees_paise', GREATEST(0, COALESCE(SUM(fee_paise), 0) - (SELECT refund_paise FROM refunds_sum))
  )
  INTO v_revenue
  FROM completed_fin;

  RETURN jsonb_build_object(
    'demographics', v_demo || jsonb_build_object('daily_registrations', v_daily),
    'bookings', v_bookings,
    'retention', v_retention,
    'salon_preferences', v_prefs,
    'revenue', v_revenue
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_customer_demographics() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_admin_customer_analytics(DATE, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_customer_demographics() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_customer_analytics(DATE, DATE, TEXT) TO authenticated;
