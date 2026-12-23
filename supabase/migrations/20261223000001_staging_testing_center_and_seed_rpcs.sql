-- Trimly Staging Testing Center, Synthetic Batch Registry & Safe Reset RPCs
-- Migration: 20261223000001_staging_testing_center_and_seed_rpcs.sql
--
-- Additive, non-destructive migration:
-- 1. Allows trusted server-side service_role / postgres role assignment in
--    fn_prevent_profile_role_escalation() (fixes bootstrap_super_admin and
--    server-side staging seed account provisioning while keeping anon and
--    non-admin authenticated users strictly blocked).
-- 2. Adds public.staging_seed_batches and public.staging_seed_records metadata
--    tables for deterministic, idempotent, resumable staging test data.
-- 3. Adds Super Admin-only backend RPCs:
--      - public.get_staging_testing_center_summary(p_batch_id)
--      - public.reset_staging_seed_batch(p_batch_id, p_confirm)
--
-- Note: Both RPCs refuse execution if app.trimly_env = 'production' and
-- strictly authorize active super_admin (or server-side service_role).
-- Never deletes non-synthetic records or accounts outside @staging.trimly.test.

-- ============================================================================
-- 1. Allow service_role in profile role escalation guard (server-side only)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_prevent_profile_role_escalation()
RETURNS TRIGGER AS $$
DECLARE
    v_is_privileged BOOLEAN;
BEGIN
    v_is_privileged := (
        COALESCE(auth.role(), '') = 'service_role'
        OR session_user IN ('postgres', 'supabase_admin')
        OR public.is_admin()
    );

    IF TG_OP = 'INSERT' THEN
        IF NEW.role != 'customer' AND NOT v_is_privileged THEN
            NEW.role := 'customer'::user_role;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.role IS DISTINCT FROM OLD.role AND NOT v_is_privileged THEN
            RAISE EXCEPTION 'Unauthorized: Only platform administrators can change account roles.';
        END IF;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.fn_prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 2. Staging Seed Batch Metadata & Record Manifest (RLS Enabled)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staging_seed_batches (
    batch_id TEXT PRIMARY KEY CHECK (batch_id ~ '^[A-Z0-9_-]{3,64}$'),
    staging_project_ref TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'completed', 'verified', 'interrupted', 'reset')),
    target_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    inserted_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_verification JSONB,
    last_error TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ,
    reset_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.staging_seed_records (
    batch_id TEXT NOT NULL REFERENCES public.staging_seed_batches(batch_id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    record_id UUID NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    PRIMARY KEY (batch_id, entity_type, record_id)
);

CREATE INDEX IF NOT EXISTS idx_staging_seed_records_lookup
    ON public.staging_seed_records(entity_type, record_id);

ALTER TABLE public.staging_seed_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staging_seed_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.staging_seed_batches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.staging_seed_records FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.staging_seed_batches TO authenticated;
GRANT SELECT ON public.staging_seed_records TO authenticated;
GRANT ALL ON public.staging_seed_batches TO service_role;
GRANT ALL ON public.staging_seed_records TO service_role;

DROP POLICY IF EXISTS staging_seed_batches_super_admin_read ON public.staging_seed_batches;
CREATE POLICY staging_seed_batches_super_admin_read
    ON public.staging_seed_batches
    FOR SELECT TO authenticated
    USING (
        current_setting('app.trimly_env', true) IS DISTINCT FROM 'production'
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'
              AND p.account_state = 'active'
              AND p.admin_scope = 'super_admin'
        )
    );

DROP POLICY IF EXISTS staging_seed_records_super_admin_read ON public.staging_seed_records;
CREATE POLICY staging_seed_records_super_admin_read
    ON public.staging_seed_records
    FOR SELECT TO authenticated
    USING (
        current_setting('app.trimly_env', true) IS DISTINCT FROM 'production'
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'
              AND p.account_state = 'active'
              AND p.admin_scope = 'super_admin'
        )
    );

-- ============================================================================
-- 3. Helper Authorization Check (Active Super Admin or service_role, Non-Prod)
-- ============================================================================
CREATE OR REPLACE FUNCTION public._assert_staging_super_admin(p_action TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role user_role;
    v_scope TEXT;
    v_state TEXT;
BEGIN
    IF current_setting('app.trimly_env', true) = 'production' THEN
        RAISE EXCEPTION 'SAFETY BLOCK: % is strictly forbidden in production.', p_action;
    END IF;

    IF COALESCE(auth.role(), '') = 'service_role' OR session_user IN ('postgres', 'supabase_admin') THEN
        RETURN;
    END IF;

    SELECT role, admin_scope, account_state
    INTO v_role, v_scope, v_state
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_role IS DISTINCT FROM 'admin'::user_role
       OR v_state IS DISTINCT FROM 'active'
       OR v_scope IS DISTINCT FROM 'super_admin' THEN
        RAISE EXCEPTION 'Access denied: Active Super Admin privileges required for %.', p_action;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_staging_super_admin(TEXT) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 4. Testing Center Summary RPC (Real Live Staging Data Counts)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_staging_testing_center_summary(
    p_batch_id TEXT DEFAULT 'TRIMLY-STAGE-BATCH-001'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch public.staging_seed_batches%ROWTYPE;
    v_has_batch BOOLEAN := false;
    v_batch_tag TEXT;
    v_test_user_ids UUID[];
    v_test_shop_ids UUID[];
    v_total_accounts INTEGER := 0;
    v_customers INTEGER := 0;
    v_owners INTEGER := 0;
    v_staff INTEGER := 0;
    v_admins INTEGER := 0;
    v_admin_roles JSONB := '{}'::jsonb;
    v_salons INTEGER := 0;
    v_services INTEGER := 0;
    v_appointments INTEGER := 0;
    v_queue_entries INTEGER := 0;
    v_reviews INTEGER := 0;
    v_wallet_credits INTEGER := 0;
    v_holidays INTEGER := 0;
    v_attendance INTEGER := 0;
    v_perms_count INTEGER := 0;
BEGIN
    PERFORM public._assert_staging_super_admin('get_staging_testing_center_summary');

    v_batch_tag := '%[TRIMLY-TEST]%';
    IF p_batch_id IS NOT NULL AND length(trim(p_batch_id)) > 0 THEN
        SELECT * INTO v_batch
        FROM public.staging_seed_batches
        WHERE batch_id = trim(p_batch_id);
        v_has_batch := FOUND;
    END IF;

    SELECT COALESCE(array_agg(u.id), '{}'::uuid[])
    INTO v_test_user_ids
    FROM auth.users u
    WHERE lower(u.email) LIKE '%@staging.trimly.test';

    SELECT COALESCE(array_agg(s.id), '{}'::uuid[])
    INTO v_test_shop_ids
    FROM public.shops s
    WHERE s.name LIKE v_batch_tag;

    v_total_accounts := COALESCE(array_length(v_test_user_ids, 1), 0);

    SELECT
        COUNT(*) FILTER (WHERE role = 'customer'),
        COUNT(*) FILTER (WHERE role = 'owner'),
        COUNT(*) FILTER (WHERE role = 'staff'),
        COUNT(*) FILTER (WHERE role = 'admin')
    INTO v_customers, v_owners, v_staff, v_admins
    FROM public.profiles
    WHERE id = ANY(v_test_user_ids);

    SELECT COALESCE(jsonb_object_agg(scope_key, cnt), '{}'::jsonb)
    INTO v_admin_roles
    FROM (
        SELECT COALESCE(admin_scope, 'unassigned') AS scope_key, COUNT(*)::int AS cnt
        FROM public.profiles
        WHERE id = ANY(v_test_user_ids) AND role = 'admin'
        GROUP BY COALESCE(admin_scope, 'unassigned')
    ) sub;

    v_salons := COALESCE(array_length(v_test_shop_ids, 1), 0);

    SELECT COUNT(*)::int INTO v_services
    FROM public.services WHERE shop_id = ANY(v_test_shop_ids);

    SELECT COUNT(*)::int INTO v_appointments
    FROM public.appointments WHERE shop_id = ANY(v_test_shop_ids);

    SELECT COUNT(*)::int INTO v_queue_entries
    FROM public.queue_entries WHERE shop_id = ANY(v_test_shop_ids);

    SELECT COUNT(*)::int INTO v_reviews
    FROM public.shop_reviews WHERE shop_id = ANY(v_test_shop_ids);

    SELECT COUNT(*)::int INTO v_wallet_credits
    FROM public.wallet_credit_grants
    WHERE customer_id = ANY(v_test_user_ids)
      AND (source_ref_id LIKE 'TRIMLY-%' OR source_ref_id LIKE '%BATCH%');

    SELECT COUNT(*)::int INTO v_holidays
    FROM public.shop_holidays WHERE shop_id = ANY(v_test_shop_ids);

    SELECT COUNT(*)::int INTO v_attendance
    FROM public.staff_attendance_sessions
    WHERE shop_id = ANY(v_test_shop_ids) OR user_id = ANY(v_test_user_ids);

    SELECT COUNT(*)::int INTO v_perms_count
    FROM public.admin_role_permissions;

    RETURN jsonb_build_object(
        'batch_id', COALESCE(NULLIF(trim(p_batch_id), ''), 'TRIMLY-STAGE-BATCH-001'),
        'batch_status', CASE WHEN v_has_batch THEN v_batch.status ELSE 'not_run' END,
        'staging_project_ref', CASE WHEN v_has_batch THEN v_batch.staging_project_ref ELSE NULL END,
        'last_started_at', CASE WHEN v_has_batch THEN v_batch.started_at ELSE NULL END,
        'last_completed_at', CASE WHEN v_has_batch THEN v_batch.completed_at ELSE NULL END,
        'last_verified_at', CASE WHEN v_has_batch THEN v_batch.verified_at ELSE NULL END,
        'last_reset_at', CASE WHEN v_has_batch THEN v_batch.reset_at ELSE NULL END,
        'last_error', CASE WHEN v_has_batch THEN v_batch.last_error ELSE NULL END,
        'last_verification', CASE WHEN v_has_batch THEN v_batch.last_verification ELSE NULL END,
        'counts', jsonb_build_object(
            'total_testing_accounts', v_total_accounts,
            'test_salons', v_salons,
            'customers', v_customers,
            'owners', v_owners,
            'staff', v_staff,
            'admins', v_admins,
            'services', v_services,
            'appointments', v_appointments,
            'queue_entries', v_queue_entries,
            'total_bookings', v_appointments + v_queue_entries,
            'reviews', v_reviews,
            'wallet_credits', v_wallet_credits,
            'holidays', v_holidays,
            'attendance_records', v_attendance,
            'admin_role_permissions', v_perms_count
        ),
        'admin_role_breakdown', v_admin_roles
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_staging_testing_center_summary(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staging_testing_center_summary(TEXT) TO authenticated, service_role;

-- ============================================================================
-- 5. Safe Targeted Batch Reset RPC (NEVER deletes non-synthetic data)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reset_staging_seed_batch(
    p_batch_id TEXT,
    p_confirm TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_tag TEXT;
    v_shop_ids UUID[];
    v_user_ids UUID[];
    v_wallet_ids UUID[];
    v_cnt INTEGER;
    v_deleted JSONB := '{}'::jsonb;
BEGIN
    PERFORM public._assert_staging_super_admin('reset_staging_seed_batch');

    IF v_batch !~ '^[A-Z0-9_-]{3,64}$' THEN
        RAISE EXCEPTION 'Invalid staging batch ID: %', COALESCE(p_batch_id, 'NULL');
    END IF;

    IF p_confirm IS DISTINCT FROM ('RESET ' || v_batch) THEN
        RAISE EXCEPTION 'Confirmation mismatch. Expected exact string: RESET %', v_batch;
    END IF;

    v_tag := '%[TRIMLY-TEST][BATCH:' || v_batch || ']%';

    -- Identify ONLY synthetic shops belonging to this batch
    SELECT COALESCE(array_agg(DISTINCT id), '{}'::uuid[])
    INTO v_shop_ids
    FROM (
        SELECT s.id
        FROM public.shops s
        WHERE s.name LIKE '[TRIMLY-TEST]%'
          AND (
              COALESCE(s.salon_description, '') LIKE v_tag
              OR EXISTS (
                  SELECT 1 FROM public.staging_seed_records r
                  WHERE r.batch_id = v_batch AND r.entity_type = 'shop' AND r.record_id = s.id
              )
          )
    ) shops_to_reset;

    -- Identify ONLY synthetic @staging.trimly.test users registered to this batch
    SELECT COALESCE(array_agg(DISTINCT u.id), '{}'::uuid[])
    INTO v_user_ids
    FROM auth.users u
    WHERE lower(u.email) LIKE '%@staging.trimly.test'
      AND (
          EXISTS (
              SELECT 1 FROM public.staging_seed_records r
              WHERE r.batch_id = v_batch AND r.entity_type = 'user' AND r.record_id = u.id
          )
          OR COALESCE(u.raw_user_meta_data->>'trimly_batch_id', '') = v_batch
      );

    SELECT COALESCE(array_agg(w.id), '{}'::uuid[])
    INTO v_wallet_ids
    FROM public.customer_wallets w
    WHERE w.customer_id = ANY(v_user_ids)
      AND w.environment = 'sandbox';

    -- FK-safe child-first deletion
    DELETE FROM public.review_revisions WHERE shop_id = ANY(v_shop_ids) OR customer_id = ANY(v_user_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('review_revisions', v_cnt);

    DELETE FROM public.stylist_reviews WHERE shop_id = ANY(v_shop_ids) OR customer_id = ANY(v_user_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('stylist_reviews', v_cnt);

    DELETE FROM public.shop_reviews WHERE shop_id = ANY(v_shop_ids) OR comment LIKE v_tag;
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('shop_reviews', v_cnt);

    DELETE FROM public.wallet_refunds WHERE wallet_id = ANY(v_wallet_ids) OR customer_id = ANY(v_user_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('wallet_refunds', v_cnt);

    DELETE FROM public.wallet_reservations WHERE wallet_id = ANY(v_wallet_ids) OR customer_id = ANY(v_user_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('wallet_reservations', v_cnt);

    DELETE FROM public.wallet_ledger_entries
    WHERE wallet_id = ANY(v_wallet_ids)
       OR (customer_id = ANY(v_user_ids) AND idempotency_key LIKE (v_batch || ':%'));
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('wallet_ledger_entries', v_cnt);

    DELETE FROM public.wallet_credit_grants
    WHERE wallet_id = ANY(v_wallet_ids)
       OR (customer_id = ANY(v_user_ids) AND source_ref_id LIKE (v_batch || ':%'));
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('wallet_credit_grants', v_cnt);

    DELETE FROM public.customer_wallets WHERE id = ANY(v_wallet_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('customer_wallets', v_cnt);

    DELETE FROM public.staff_attendance_sessions WHERE shop_id = ANY(v_shop_ids) OR user_id = ANY(v_user_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('staff_attendance_sessions', v_cnt);

    DELETE FROM public.appointments WHERE shop_id = ANY(v_shop_ids) OR customer_notes LIKE v_tag;
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('appointments', v_cnt);

    DELETE FROM public.queue_entries WHERE shop_id = ANY(v_shop_ids) OR customer_notes LIKE v_tag;
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('queue_entries', v_cnt);

    DELETE FROM public.shop_holidays WHERE shop_id = ANY(v_shop_ids) OR reason LIKE v_tag;
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('shop_holidays', v_cnt);

    DELETE FROM public.staff_breaks WHERE shop_id = ANY(v_shop_ids) OR user_id = ANY(v_user_ids);
    DELETE FROM public.staff_services WHERE shop_id = ANY(v_shop_ids);
    DELETE FROM public.staff_employment_history WHERE shop_id = ANY(v_shop_ids) OR user_id = ANY(v_user_ids);

    DELETE FROM public.barbers WHERE shop_id = ANY(v_shop_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('barbers', v_cnt);

    DELETE FROM public.shop_staff WHERE shop_id = ANY(v_shop_ids) OR user_id = ANY(v_user_ids);
    DELETE FROM public.services WHERE shop_id = ANY(v_shop_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('services', v_cnt);

    DELETE FROM public.notifications WHERE user_id = ANY(v_user_ids);
    DELETE FROM public.support_tickets WHERE shop_id = ANY(v_shop_ids) OR subject LIKE v_tag;

    DELETE FROM public.shops WHERE id = ANY(v_shop_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('shops', v_cnt);

    DELETE FROM public.professional_profiles WHERE user_id = ANY(v_user_ids);

    DELETE FROM public.staging_seed_records WHERE batch_id = v_batch;

    -- Keep staging_seed_batches audit record marked reset
    INSERT INTO public.staging_seed_batches (batch_id, staging_project_ref, status, reset_at, updated_at)
    VALUES (v_batch, 'xqkpasezsdcjezwojpbc', 'reset', timezone('utc'::text, now()), timezone('utc'::text, now()))
    ON CONFLICT (batch_id) DO UPDATE SET
        status = 'reset',
        reset_at = timezone('utc'::text, now()),
        last_error = NULL,
        updated_at = timezone('utc'::text, now());

    RETURN jsonb_build_object(
        'success', true,
        'batch_id', v_batch,
        'shop_count_targeted', COALESCE(array_length(v_shop_ids, 1), 0),
        'user_count_targeted', COALESCE(array_length(v_user_ids, 1), 0),
        'user_ids_for_auth_cleanup', to_jsonb(v_user_ids),
        'deleted', v_deleted
    );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_staging_seed_batch(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_staging_seed_batch(TEXT, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
