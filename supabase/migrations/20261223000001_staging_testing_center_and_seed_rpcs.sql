-- Trimly Staging Testing Center, Trusted Environment Registry, Manifest & Safe Reset RPCs
-- Migration: 20261223000001_staging_testing_center_and_seed_rpcs.sql
--
-- IMPORTANT SAFETY NOTICE:
-- 1. FAIL-CLOSED: This migration DOES NOT label any database as staging!
--    Until an operator explicitly inserts the verified staging row into
--    public.trimly_environment_config via SQL Editor (postgres / supabase_admin),
--    EVERY staging RPC refuses execution (rejects NULL, empty, unknown, and prod).
-- 2. PRODUCTION PROTECTED: CHECK constraints mathematically forbid setting
--    wdmnmkhtavqgfgcnxpdd as 'staging' or enabling staging_tools_enabled on it.
--    Even service_role calls are blocked on production or unconfigured databases.
-- 3. ZERO BROAD DELETES: reset_staging_seed_batch() uses ONLY the server-managed
--    public.staging_seed_records manifest (exact batch_id + entity_type + UUID +
--    project_ref). Zero LIKE patterns, zero comments/notes matching, zero
--    editable shop names, zero raw_user_meta_data matching.
-- 4. PRESERVES ROLE PROTECTION: fn_prevent_profile_role_escalation() keeps all
--    original restrictions for customers, staff, owners, restricted admins, anon,
--    NULL auth results, and production. Only the staging-only, service_role-only
--    staging_provision_test_profile_role() RPC can provision @staging.trimly.test
--    test profiles inside an active 'running' batch with audited logging.
-- 5. MANUAL STAGING BOOTSTRAP (run ONLY in xqkpasezsdcjezwojpbc SQL Editor):
--    INSERT INTO public.trimly_environment_config
--      (id, environment, project_ref, staging_tools_enabled, configured_by)
--    VALUES
--      (1, 'staging', 'xqkpasezsdcjezwojpbc', true, current_user)
--    ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 1. Trusted Deployment-Controlled Environment Registry (EMPTY by default!)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trimly_environment_config (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    environment TEXT NOT NULL CHECK (environment IN ('development', 'staging', 'production')),
    project_ref TEXT NOT NULL CHECK (project_ref ~ '^[a-z0-9]{10,40}$'),
    staging_tools_enabled BOOLEAN NOT NULL DEFAULT false,
    configured_by TEXT,
    configured_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_prod_never_staging_tools
        CHECK (environment <> 'production' OR staging_tools_enabled = false),
    CONSTRAINT chk_known_prod_ref_locked
        CHECK (
            project_ref <> 'wdmnmkhtavqgfgcnxpdd'
            OR (environment = 'production' AND staging_tools_enabled = false)
        )
);

ALTER TABLE public.trimly_environment_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trimly_environment_config FROM PUBLIC, anon, authenticated, service_role;

-- Note: Intentionally NO INSERT here so every database starts fail-closed.

-- ============================================================================
-- 2. Fail-Closed Environment & Authorization Helpers (NULL always = DENIED)
-- ============================================================================
CREATE OR REPLACE FUNCTION public._assert_staging_environment(p_action TEXT)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_cfg public.trimly_environment_config%ROWTYPE;
    v_session_env TEXT;
BEGIN
    -- Mutable session setting can only DENY (defense in depth), never ENABLE.
    v_session_env := lower(trim(COALESCE(current_setting('app.trimly_env', true), '')));
    IF v_session_env = 'production' THEN
        RAISE EXCEPTION 'SAFETY BLOCK: % denied (session marked production).', p_action;
    END IF;

    SELECT * INTO v_cfg
    FROM public.trimly_environment_config
    WHERE id = 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SAFETY BLOCK: % denied — public.trimly_environment_config is not configured (fail-closed).', p_action;
    END IF;

    IF v_cfg.project_ref IS NULL OR v_cfg.project_ref = 'wdmnmkhtavqgfgcnxpdd' THEN
        RAISE EXCEPTION 'SAFETY BLOCK: % strictly forbidden on PRODUCTION (wdmnmkhtavqgfgcnxpdd).', p_action;
    END IF;

    IF v_cfg.environment IS DISTINCT FROM 'staging'
       OR v_cfg.staging_tools_enabled IS DISTINCT FROM true
       OR v_cfg.project_ref IS DISTINCT FROM 'xqkpasezsdcjezwojpbc' THEN
        RAISE EXCEPTION 'SAFETY BLOCK: % requires verified staging project xqkpasezsdcjezwojpbc with staging_tools_enabled=true (got env=%, ref=%).',
            p_action,
            COALESCE(v_cfg.environment, 'NULL'),
            COALESCE(v_cfg.project_ref, 'NULL');
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_staging_environment(TEXT) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._assert_staging_super_admin(p_action TEXT)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_role public.user_role;
    v_scope TEXT;
    v_state TEXT;
    v_uid UUID;
    v_jwt_role TEXT;
BEGIN
    -- ALWAYS enforce fail-closed staging environment first (even for service_role!)
    PERFORM public._assert_staging_environment(p_action);

    v_jwt_role := COALESCE(auth.role(), '');
    IF v_jwt_role = 'service_role'
       OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
        RETURN;
    END IF;

    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Access denied: Authentication required for %.', p_action;
    END IF;

    SELECT p.role, p.admin_scope, p.account_state
    INTO v_role, v_scope, v_state
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF NOT FOUND
       OR v_role IS DISTINCT FROM 'admin'::public.user_role
       OR v_state IS DISTINCT FROM 'active'
       OR v_scope IS DISTINCT FROM 'super_admin' THEN
        RAISE EXCEPTION 'Access denied: Active Super Admin privileges required for %.', p_action;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_staging_super_admin(TEXT) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._assert_staging_service_role(p_action TEXT)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    PERFORM public._assert_staging_environment(p_action);

    IF COALESCE(auth.role(), '') <> 'service_role'
       AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
        RAISE EXCEPTION 'Access denied: Server-side service_role required for %.', p_action;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_staging_service_role(TEXT) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 3. Staging Seed Batch Metadata & Authoritative Record Manifest
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staging_seed_batches (
    batch_id TEXT PRIMARY KEY CHECK (batch_id ~ '^[A-Z0-9_-]{3,64}$'),
    staging_project_ref TEXT NOT NULL
        CHECK (staging_project_ref = 'xqkpasezsdcjezwojpbc'),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending',
            'running',
            'completed',
            'verified',
            'interrupted',
            'resetting',
            'reset_pending_auth_cleanup',
            'reset_failed',
            'reset'
        )),
    target_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    inserted_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_verification JSONB,
    last_error TEXT,
    auth_cleanup_pending_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
    auth_cleanup_completed_at TIMESTAMPTZ,
    reset_audit JSONB,
    locked_by TEXT,
    locked_at TIMESTAMPTZ,
    operation_id UUID,
    lease_expires_at TIMESTAMPTZ,
    heartbeat_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ,
    reset_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.staging_seed_records (
    batch_id TEXT NOT NULL REFERENCES public.staging_seed_batches(batch_id) ON DELETE CASCADE,
    staging_project_ref TEXT NOT NULL
        CHECK (staging_project_ref = 'xqkpasezsdcjezwojpbc'),
    entity_type TEXT NOT NULL CHECK (entity_type IN (
        'user',
        'shop',
        'holiday',
        'professional_profile',
        'barber',
        'shop_staff',
        'employment_history',
        'service',
        'appointment',
        'queue_entry',
        'shop_review',
        'customer_wallet',
        'wallet_credit_grant',
        'wallet_ledger_entry',
        'attendance_session'
    )),
    record_id UUID NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    PRIMARY KEY (batch_id, entity_type, record_id)
);

CREATE INDEX IF NOT EXISTS idx_staging_seed_records_lookup
    ON public.staging_seed_records(entity_type, record_id);

CREATE INDEX IF NOT EXISTS idx_staging_seed_records_batch_entity
    ON public.staging_seed_records(batch_id, entity_type);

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
        EXISTS (
            SELECT 1 FROM public.trimly_environment_config cfg
            WHERE cfg.id = 1
              AND cfg.environment = 'staging'
              AND cfg.staging_tools_enabled = true
              AND cfg.project_ref = 'xqkpasezsdcjezwojpbc'
        )
        AND COALESCE(lower(trim(current_setting('app.trimly_env', true))), '') <> 'production'
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'::public.user_role
              AND p.account_state = 'active'
              AND p.admin_scope = 'super_admin'
        )
    );

DROP POLICY IF EXISTS staging_seed_records_super_admin_read ON public.staging_seed_records;
CREATE POLICY staging_seed_records_super_admin_read
    ON public.staging_seed_records
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.trimly_environment_config cfg
            WHERE cfg.id = 1
              AND cfg.environment = 'staging'
              AND cfg.staging_tools_enabled = true
              AND cfg.project_ref = 'xqkpasezsdcjezwojpbc'
        )
        AND COALESCE(lower(trim(current_setting('app.trimly_env', true))), '') <> 'production'
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'::public.user_role
              AND p.account_state = 'active'
              AND p.admin_scope = 'super_admin'
        )
    );

-- ============================================================================
-- 4. Narrowly Scoped Profile Role Protection (Zero Global Weakening!)
--    Original restrictions for customers, staff, owners, restricted admins,
--    anon, NULL auth results, and production remain 100% preserved.
-- ============================================================================
CREATE OR REPLACE FUNCTION public._is_trusted_staging_role_provisioner()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF COALESCE(current_setting('trimly.staging_role_provision', true), '') <> 'on' THEN
        RETURN false;
    END IF;
    IF COALESCE(auth.role(), '') <> 'service_role'
       AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
        RETURN false;
    END IF;
    IF COALESCE(lower(trim(current_setting('app.trimly_env', true))), '') = 'production' THEN
        RETURN false;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.trimly_environment_config cfg
        WHERE cfg.id = 1
          AND cfg.environment = 'staging'
          AND cfg.staging_tools_enabled = true
          AND cfg.project_ref = 'xqkpasezsdcjezwojpbc'
    );
END;
$$;

REVOKE ALL ON FUNCTION public._is_trusted_staging_role_provisioner() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_authorized BOOLEAN;
BEGIN
    -- Handle NULL authorization results explicitly as DENIED
    v_authorized := COALESCE(public.is_admin(), false)
        OR COALESCE(public._is_trusted_staging_role_provisioner(), false);

    IF TG_OP = 'INSERT' THEN
        IF NEW.role IS DISTINCT FROM 'customer'::public.user_role AND NOT v_authorized THEN
            NEW.role := 'customer'::public.user_role;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.role IS DISTINCT FROM OLD.role AND NOT v_authorized THEN
            RAISE EXCEPTION 'Unauthorized: Only platform administrators can change account roles.';
        END IF;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;

-- Dedicated server-side staging role provisioning RPC
CREATE OR REPLACE FUNCTION public.staging_provision_test_profile_role(
    p_batch_id TEXT,
    p_user_id UUID,
    p_role public.user_role,
    p_admin_scope TEXT DEFAULT NULL,
    p_full_name TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_gender TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_email TEXT;
    v_batch_status TEXT;
BEGIN
    PERFORM public._assert_staging_service_role('staging_provision_test_profile_role');

    SELECT b.status INTO v_batch_status
    FROM public.staging_seed_batches b
    WHERE b.batch_id = v_batch
      AND b.staging_project_ref = 'xqkpasezsdcjezwojpbc';

    IF NOT FOUND OR v_batch_status NOT IN ('running', 'interrupted') THEN
        RAISE EXCEPTION 'Batch % must exist in running/interrupted state before provisioning roles.', v_batch;
    END IF;

    SELECT lower(u.email) INTO v_email
    FROM auth.users u
    WHERE u.id = p_user_id;

    IF v_email IS NULL OR v_email NOT LIKE '%@staging.trimly.test' THEN
        RAISE EXCEPTION 'Refusing role provisioning: target user is not a verified @staging.trimly.test account.';
    END IF;

    -- Validate admin_scope strictly — NEVER default unknown roles to super_admin
    IF p_role = 'admin'::public.user_role THEN
        IF p_admin_scope IS NULL OR p_admin_scope NOT IN (
            'super_admin',
            'operations_admin',
            'finance_admin',
            'support_admin',
            'account_admin',
            'analytics_admin'
        ) THEN
            RAISE EXCEPTION 'Invalid or missing admin_scope for admin account: %', COALESCE(p_admin_scope, 'NULL');
        END IF;
    ELSIF p_admin_scope IS NOT NULL THEN
        RAISE EXCEPTION 'Non-admin role (%) cannot carry admin_scope (%).', p_role, p_admin_scope;
    END IF;

    IF p_gender IS NOT NULL AND p_gender NOT IN ('male', 'female', 'prefer_not_to_say') THEN
        RAISE EXCEPTION 'Invalid gender value: %', p_gender;
    END IF;

    -- Enable trusted flag strictly within this statement frame and reset immediately
    PERFORM set_config('trimly.staging_role_provision', 'on', true);
    BEGIN
        INSERT INTO public.profiles (id, role, admin_scope, full_name, phone, gender, account_state)
        VALUES (
            p_user_id,
            p_role,
            CASE WHEN p_role = 'admin'::public.user_role THEN p_admin_scope ELSE NULL END,
            COALESCE(NULLIF(trim(p_full_name), ''), split_part(v_email, '@', 1)),
            p_phone,
            p_gender,
            'active'
        )
        ON CONFLICT (id) DO UPDATE SET
            role = EXCLUDED.role,
            admin_scope = EXCLUDED.admin_scope,
            full_name = EXCLUDED.full_name,
            phone = EXCLUDED.phone,
            gender = EXCLUDED.gender,
            account_state = 'active',
            updated_at = timezone('utc'::text, now());
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('trimly.staging_role_provision', 'off', true);
        RAISE;
    END;
    PERFORM set_config('trimly.staging_role_provision', 'off', true);

    INSERT INTO public.staging_seed_records (batch_id, staging_project_ref, entity_type, record_id, metadata)
    VALUES (
        v_batch,
        'xqkpasezsdcjezwojpbc',
        'user',
        p_user_id,
        jsonb_build_object('role', p_role, 'admin_scope', p_admin_scope)
    )
    ON CONFLICT (batch_id, entity_type, record_id) DO UPDATE SET
        metadata = EXCLUDED.metadata;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        NULL,
        'STAGING_TEST_ACCOUNT_PROVISIONED',
        'profiles',
        p_user_id::text,
        jsonb_build_object(
            'batch_id', v_batch,
            'role', p_role,
            'admin_scope', p_admin_scope,
            'project_ref', 'xqkpasezsdcjezwojpbc'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'user_id', p_user_id,
        'role', p_role,
        'admin_scope', p_admin_scope
    );
END;
$$;

REVOKE ALL ON FUNCTION public.staging_provision_test_profile_role(TEXT, UUID, public.user_role, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staging_provision_test_profile_role(TEXT, UUID, public.user_role, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ============================================================================
-- 5. Batch-Specific Testing Center Summary RPC (Manifest-Authoritative!)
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
    v_batch_id TEXT := trim(COALESCE(p_batch_id, ''));
    v_batch public.staging_seed_batches%ROWTYPE;
    v_has_batch BOOLEAN := false;
    v_user_ids UUID[] := '{}'::uuid[];
    v_shop_ids UUID[] := '{}'::uuid[];
    v_service_ids UUID[] := '{}'::uuid[];
    v_appt_ids UUID[] := '{}'::uuid[];
    v_queue_ids UUID[] := '{}'::uuid[];
    v_review_ids UUID[] := '{}'::uuid[];
    v_grant_ids UUID[] := '{}'::uuid[];
    v_holiday_ids UUID[] := '{}'::uuid[];
    v_attendance_ids UUID[] := '{}'::uuid[];
    v_customers INTEGER := 0;
    v_owners INTEGER := 0;
    v_staff INTEGER := 0;
    v_admins INTEGER := 0;
    v_admin_roles JSONB := '{}'::jsonb;
    v_live_users INTEGER := 0;
    v_live_salons INTEGER := 0;
    v_live_services INTEGER := 0;
    v_live_appts INTEGER := 0;
    v_live_queues INTEGER := 0;
    v_live_reviews INTEGER := 0;
    v_live_credits INTEGER := 0;
    v_live_holidays INTEGER := 0;
    v_live_attendance INTEGER := 0;
    v_perms_count INTEGER := 0;
BEGIN
    PERFORM public._assert_staging_super_admin('get_staging_testing_center_summary');

    IF v_batch_id !~ '^[A-Z0-9_-]{3,64}$' THEN
        RETURN jsonb_build_object(
            'batch_id', v_batch_id,
            'batch_status', 'invalid_batch_id',
            'exists', false,
            'counts', jsonb_build_object(
                'total_testing_accounts', 0, 'test_salons', 0, 'customers', 0, 'owners', 0,
                'staff', 0, 'admins', 0, 'services', 0, 'appointments', 0, 'queue_entries', 0,
                'total_bookings', 0, 'reviews', 0, 'wallet_credits', 0, 'holidays', 0,
                'attendance_records', 0, 'admin_role_permissions', 0
            ),
            'admin_role_breakdown', '{}'::jsonb,
            'platform_totals', jsonb_build_object()
        );
    END IF;

    SELECT * INTO v_batch
    FROM public.staging_seed_batches b
    WHERE b.batch_id = v_batch_id;
    v_has_batch := FOUND;

    IF v_has_batch THEN
        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_user_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'user';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_shop_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'shop';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_service_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'service';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_appt_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'appointment';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_queue_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'queue_entry';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_review_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'shop_review';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_grant_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'wallet_credit_grant';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_holiday_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'holiday';

        SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_attendance_ids
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch_id AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'attendance_session';

        SELECT COUNT(*)::int INTO v_live_users FROM auth.users u WHERE u.id = ANY(v_user_ids);

        SELECT
            COUNT(*) FILTER (WHERE p.role = 'customer'::public.user_role)::int,
            COUNT(*) FILTER (WHERE p.role = 'owner'::public.user_role)::int,
            COUNT(*) FILTER (WHERE p.role = 'staff'::public.user_role)::int,
            COUNT(*) FILTER (WHERE p.role = 'admin'::public.user_role)::int
        INTO v_customers, v_owners, v_staff, v_admins
        FROM public.profiles p
        WHERE p.id = ANY(v_user_ids);

        SELECT COALESCE(jsonb_object_agg(scope_key, cnt), '{}'::jsonb)
        INTO v_admin_roles
        FROM (
            SELECT COALESCE(p.admin_scope, 'unassigned') AS scope_key, COUNT(*)::int AS cnt
            FROM public.profiles p
            WHERE p.id = ANY(v_user_ids) AND p.role = 'admin'::public.user_role
            GROUP BY COALESCE(p.admin_scope, 'unassigned')
        ) sub;

        SELECT COUNT(*)::int INTO v_live_salons FROM public.shops s WHERE s.id = ANY(v_shop_ids);
        SELECT COUNT(*)::int INTO v_live_services FROM public.services s WHERE s.id = ANY(v_service_ids);
        SELECT COUNT(*)::int INTO v_live_appts FROM public.appointments a WHERE a.id = ANY(v_appt_ids);
        SELECT COUNT(*)::int INTO v_live_queues FROM public.queue_entries q WHERE q.id = ANY(v_queue_ids);
        SELECT COUNT(*)::int INTO v_live_reviews FROM public.shop_reviews r WHERE r.id = ANY(v_review_ids);
        SELECT COUNT(*)::int INTO v_live_credits FROM public.wallet_credit_grants g WHERE g.id = ANY(v_grant_ids);
        SELECT COUNT(*)::int INTO v_live_holidays FROM public.shop_holidays h WHERE h.id = ANY(v_holiday_ids);
        SELECT COUNT(*)::int INTO v_live_attendance FROM public.staff_attendance_sessions a WHERE a.id = ANY(v_attendance_ids);
    END IF;

    SELECT COUNT(*)::int INTO v_perms_count FROM public.admin_role_permissions;

    RETURN jsonb_build_object(
        'batch_id', v_batch_id,
        'exists', v_has_batch,
        'batch_status', CASE WHEN v_has_batch THEN v_batch.status ELSE 'not_found' END,
        'staging_project_ref', CASE WHEN v_has_batch THEN v_batch.staging_project_ref ELSE NULL END,
        'last_started_at', CASE WHEN v_has_batch THEN v_batch.started_at ELSE NULL END,
        'last_completed_at', CASE WHEN v_has_batch THEN v_batch.completed_at ELSE NULL END,
        'last_verified_at', CASE WHEN v_has_batch THEN v_batch.verified_at ELSE NULL END,
        'last_reset_at', CASE WHEN v_has_batch THEN v_batch.reset_at ELSE NULL END,
        'last_error', CASE WHEN v_has_batch THEN v_batch.last_error ELSE NULL END,
        'last_verification', CASE WHEN v_has_batch THEN v_batch.last_verification ELSE NULL END,
        'auth_cleanup_pending_count', CASE WHEN v_has_batch THEN COALESCE(array_length(v_batch.auth_cleanup_pending_ids, 1), 0) ELSE 0 END,
        'counts', jsonb_build_object(
            'total_testing_accounts', v_live_users,
            'test_salons', v_live_salons,
            'customers', v_customers,
            'owners', v_owners,
            'staff', v_staff,
            'admins', v_admins,
            'services', v_live_services,
            'appointments', v_live_appts,
            'queue_entries', v_live_queues,
            'total_bookings', v_live_appts + v_live_queues,
            'reviews', v_live_reviews,
            'wallet_credits', v_live_credits,
            'holidays', v_live_holidays,
            'attendance_records', v_live_attendance,
            'admin_role_permissions', v_perms_count
        ),
        'admin_role_breakdown', v_admin_roles,
        'platform_totals', jsonb_build_object(
            'all_profiles', (SELECT COUNT(*)::int FROM public.profiles),
            'all_shops', (SELECT COUNT(*)::int FROM public.shops),
            'all_appointments', (SELECT COUNT(*)::int FROM public.appointments),
            'all_queue_entries', (SELECT COUNT(*)::int FROM public.queue_entries),
            'all_wallet_credit_grants', (SELECT COUNT(*)::int FROM public.wallet_credit_grants)
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_staging_testing_center_summary(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staging_testing_center_summary(TEXT) TO authenticated, service_role;

-- ============================================================================
-- 6. Conflict Inspection Helper (Shared by Preview & Reset)
-- ============================================================================
CREATE OR REPLACE FUNCTION public._detect_staging_batch_conflicts(p_batch_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_ids UUID[] := '{}'::uuid[];
    v_shop_ids UUID[] := '{}'::uuid[];
    v_service_ids UUID[] := '{}'::uuid[];
    v_barber_ids UUID[] := '{}'::uuid[];
    v_appt_ids UUID[] := '{}'::uuid[];
    v_queue_ids UUID[] := '{}'::uuid[];
    v_review_ids UUID[] := '{}'::uuid[];
    v_wallet_ids UUID[] := '{}'::uuid[];
    v_grant_ids UUID[] := '{}'::uuid[];
    v_ledger_ids UUID[] := '{}'::uuid[];
    v_holiday_ids UUID[] := '{}'::uuid[];
    v_emp_ids UUID[] := '{}'::uuid[];
    v_att_ids UUID[] := '{}'::uuid[];
    v_staff_ids UUID[] := '{}'::uuid[];
    v_conflicts JSONB := '[]'::jsonb;
    v_c INTEGER;
BEGIN
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_user_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'user';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_shop_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'shop';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_service_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'service';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_barber_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'barber';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_appt_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'appointment';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_queue_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'queue_entry';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_review_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'shop_review';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_wallet_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'customer_wallet';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_grant_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'wallet_credit_grant';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_ledger_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'wallet_ledger_entry';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_holiday_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'holiday';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_emp_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'employment_history';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_att_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'attendance_session';
    SELECT COALESCE(array_agg(record_id), '{}'::uuid[]) INTO v_staff_ids FROM public.staging_seed_records WHERE batch_id = p_batch_id AND entity_type = 'shop_staff';

    -- Unrelated bookings / queue / reviews referencing batch shops or services or barbers
    SELECT COUNT(*)::int INTO v_c FROM public.appointments a
    WHERE (a.shop_id = ANY(v_shop_ids) OR a.selected_stylist_id = ANY(v_barber_ids) OR a.customer_id = ANY(v_user_ids))
      AND NOT (a.id = ANY(v_appt_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'appointments', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.queue_entries q
    WHERE (q.shop_id = ANY(v_shop_ids) OR q.service_id = ANY(v_service_ids) OR q.barber_id = ANY(v_barber_ids) OR q.customer_id = ANY(v_user_ids))
      AND NOT (q.id = ANY(v_queue_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'queue_entries', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.shop_reviews r
    WHERE (r.shop_id = ANY(v_shop_ids) OR r.queue_id = ANY(v_queue_ids) OR r.customer_id = ANY(v_user_ids))
      AND NOT (r.id = ANY(v_review_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'shop_reviews', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.stylist_reviews r
    WHERE r.shop_id = ANY(v_shop_ids) OR r.barber_id = ANY(v_barber_ids) OR r.queue_id = ANY(v_queue_ids) OR r.appointment_id = ANY(v_appt_ids) OR r.customer_id = ANY(v_user_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'stylist_reviews', 'count', v_c); END IF;

    -- Real financial / payment / wallet records referencing batch wallets or shops
    SELECT COUNT(*)::int INTO v_c FROM public.wallet_ledger_entries l
    WHERE (l.wallet_id = ANY(v_wallet_ids) OR l.customer_id = ANY(v_user_ids) OR l.shop_id = ANY(v_shop_ids))
      AND NOT (l.id = ANY(v_ledger_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'wallet_ledger_entries', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.wallet_credit_grants g
    WHERE (g.wallet_id = ANY(v_wallet_ids) OR g.customer_id = ANY(v_user_ids))
      AND NOT (g.id = ANY(v_grant_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'wallet_credit_grants', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.wallet_refunds f
    WHERE f.wallet_id = ANY(v_wallet_ids) OR f.original_ledger_id = ANY(v_ledger_ids) OR f.customer_id = ANY(v_user_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'wallet_refunds', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.wallet_reservations res
    WHERE res.wallet_id = ANY(v_wallet_ids) OR res.customer_id = ANY(v_user_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'wallet_reservations', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.wallet_topups t
    WHERE t.wallet_id = ANY(v_wallet_ids) OR t.customer_id = ANY(v_user_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'wallet_topups', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.wallet_adjustments adj
    WHERE adj.wallet_id = ANY(v_wallet_ids) OR adj.ledger_entry_id = ANY(v_ledger_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'wallet_adjustments', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.wallet_disputes d
    WHERE d.wallet_id = ANY(v_wallet_ids) OR d.ledger_entry_id = ANY(v_ledger_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'wallet_disputes', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.payment_orders po
    WHERE po.shop_id = ANY(v_shop_ids) OR po.customer_id = ANY(v_user_ids) OR po.appointment_id = ANY(v_appt_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'payment_orders', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.financial_ledger fl WHERE fl.shop_id = ANY(v_shop_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'financial_ledger', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.fee_records fr WHERE fr.shop_id = ANY(v_shop_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'fee_records', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.payments p WHERE p.shop_id = ANY(v_shop_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'payments', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.staff_breaks sb
    WHERE sb.shop_id = ANY(v_shop_ids) OR sb.barber_id = ANY(v_barber_ids) OR sb.user_id = ANY(v_user_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'staff_breaks', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.staff_services ss
    WHERE ss.shop_id = ANY(v_shop_ids) OR ss.barber_id = ANY(v_barber_ids) OR ss.service_id = ANY(v_service_ids);
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'staff_services', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.shop_holidays h
    WHERE h.shop_id = ANY(v_shop_ids) AND NOT (h.id = ANY(v_holiday_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'shop_holidays', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.staff_employment_history eh
    WHERE (eh.shop_id = ANY(v_shop_ids) OR eh.barber_id = ANY(v_barber_ids) OR eh.user_id = ANY(v_user_ids))
      AND NOT (eh.id = ANY(v_emp_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'staff_employment_history', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.staff_attendance_sessions att
    WHERE (att.shop_id = ANY(v_shop_ids) OR att.barber_id = ANY(v_barber_ids) OR att.user_id = ANY(v_user_ids))
      AND NOT (att.id = ANY(v_att_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'staff_attendance_sessions', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.shop_staff ss
    WHERE (ss.shop_id = ANY(v_shop_ids) OR ss.user_id = ANY(v_user_ids))
      AND NOT (ss.id = ANY(v_staff_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'shop_staff', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.shops s
    WHERE s.owner_id = ANY(v_user_ids) AND NOT (s.id = ANY(v_shop_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'shops_owned_outside_batch', 'count', v_c); END IF;

    SELECT COUNT(*)::int INTO v_c FROM public.customer_wallets w
    WHERE w.customer_id = ANY(v_user_ids) AND NOT (w.id = ANY(v_wallet_ids));
    IF v_c > 0 THEN v_conflicts := v_conflicts || jsonb_build_object('table', 'customer_wallets_outside_batch', 'count', v_c); END IF;

    RETURN v_conflicts;
END;
$$;

REVOKE ALL ON FUNCTION public._detect_staging_batch_conflicts(TEXT) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 7. Reset Preview RPC (Read-Only, Reports Exact Manifest Counts & Conflicts)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.preview_staging_seed_batch_reset(p_batch_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_status TEXT;
    v_counts JSONB;
    v_conflicts JSONB;
    v_user_ids UUID[];
    v_remaining_super_admins INTEGER;
BEGIN
    PERFORM public._assert_staging_super_admin('preview_staging_seed_batch_reset');

    SELECT b.status INTO v_status
    FROM public.staging_seed_batches b
    WHERE b.batch_id = v_batch
      AND b.staging_project_ref = 'xqkpasezsdcjezwojpbc';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown staging batch ID: %', COALESCE(p_batch_id, 'NULL');
    END IF;

    SELECT COALESCE(jsonb_object_agg(entity_type, cnt), '{}'::jsonb)
    INTO v_counts
    FROM (
        SELECT r.entity_type, COUNT(*)::int AS cnt
        FROM public.staging_seed_records r
        WHERE r.batch_id = v_batch AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc'
        GROUP BY r.entity_type
    ) sub;

    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_user_ids
    FROM public.staging_seed_records r
    WHERE r.batch_id = v_batch AND r.entity_type = 'user';

    SELECT COUNT(*)::int INTO v_remaining_super_admins
    FROM public.profiles p
    WHERE p.role = 'admin'::public.user_role
      AND p.account_state = 'active'
      AND p.admin_scope = 'super_admin'
      AND NOT (p.id = ANY(v_user_ids));

    v_conflicts := public._detect_staging_batch_conflicts(v_batch);

    RETURN jsonb_build_object(
        'batch_id', v_batch,
        'status', v_status,
        'manifest_counts', v_counts,
        'conflicts', v_conflicts,
        'can_reset', jsonb_array_length(v_conflicts) = 0,
        'remaining_super_admins_after_reset', v_remaining_super_admins,
        'would_remove_last_super_admin', v_remaining_super_admins < 1
    );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_staging_seed_batch_reset(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_staging_seed_batch_reset(TEXT) TO authenticated, service_role;

-- ============================================================================
-- 8. Advisory-Locked Manifest-Only Transactional Reset RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reset_staging_seed_batch(
    p_batch_id TEXT,
    p_confirm TEXT,
    p_allow_remove_last_super_admin BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_batch_row public.staging_seed_batches%ROWTYPE;
    v_conflicts JSONB;
    v_user_ids UUID[];
    v_shop_ids UUID[];
    v_service_ids UUID[];
    v_barber_ids UUID[];
    v_staff_ids UUID[];
    v_emp_ids UUID[];
    v_prof_ids UUID[];
    v_holiday_ids UUID[];
    v_appt_ids UUID[];
    v_queue_ids UUID[];
    v_review_ids UUID[];
    v_wallet_ids UUID[];
    v_grant_ids UUID[];
    v_ledger_ids UUID[];
    v_att_ids UUID[];
    v_remaining_super_admins INTEGER;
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

    -- Block concurrent seed or reset operations atomically
    IF NOT pg_try_advisory_xact_lock(hashtext('trimly_staging_batch:' || v_batch)) THEN
        RAISE EXCEPTION 'Concurrent operation in progress for batch %. Please wait and retry.', v_batch;
    END IF;

    SELECT * INTO v_batch_row
    FROM public.staging_seed_batches b
    WHERE b.batch_id = v_batch
      AND b.staging_project_ref = 'xqkpasezsdcjezwojpbc'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown staging batch ID: %', v_batch;
    END IF;

    IF v_batch_row.status = 'resetting'
       OR (v_batch_row.status = 'running' AND v_batch_row.lease_expires_at IS NOT NULL AND v_batch_row.lease_expires_at > timezone('utc'::text, now())) THEN
        RAISE EXCEPTION 'Cannot reset batch % while active operation (%) holds lease until %.',
            v_batch,
            COALESCE(v_batch_row.operation_id::text, 'none'),
            COALESCE(v_batch_row.lease_expires_at::text, 'unknown');
    END IF;

    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_user_ids
    FROM public.staging_seed_records r
    WHERE r.batch_id = v_batch AND r.staging_project_ref = 'xqkpasezsdcjezwojpbc' AND r.entity_type = 'user';

    -- If already awaiting auth cleanup, return remaining pending auth IDs idempotently
    IF v_batch_row.status IN ('reset_pending_auth_cleanup', 'reset_failed')
       AND COALESCE(array_length(v_batch_row.auth_cleanup_pending_ids, 1), 0) > 0 THEN
        RETURN jsonb_build_object(
            'success', true,
            'batch_id', v_batch,
            'status', 'reset_pending_auth_cleanup',
            'resumed_auth_cleanup_only', true,
            'auth_cleanup_pending_ids', to_jsonb(v_batch_row.auth_cleanup_pending_ids),
            'deleted', '{}'::jsonb
        );
    END IF;

    -- Conflict check: abort cleanly if ANY non-batch child record depends on batch records
    v_conflicts := public._detect_staging_batch_conflicts(v_batch);
    IF jsonb_array_length(v_conflicts) > 0 THEN
        RAISE EXCEPTION 'Reset aborted due to unrelated dependent records: %', v_conflicts::text;
    END IF;

    -- Last usable staging Super Admin guard
    SELECT COUNT(*)::int INTO v_remaining_super_admins
    FROM public.profiles p
    WHERE p.role = 'admin'::public.user_role
      AND p.account_state = 'active'
      AND p.admin_scope = 'super_admin'
      AND NOT (p.id = ANY(v_user_ids));

    IF v_remaining_super_admins < 1 AND COALESCE(p_allow_remove_last_super_admin, false) = false THEN
        RAISE EXCEPTION 'SAFETY BLOCK: Resetting batch % would remove the last active staging Super Admin. Create a recovery Super Admin first or explicitly confirm recovery override.', v_batch;
    END IF;

    -- Collect exact manifest UUIDs ONLY (zero LIKE / name / comment / metadata matching)
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_shop_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'shop';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_service_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'service';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_barber_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'barber';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_staff_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'shop_staff';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_emp_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'employment_history';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_prof_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'professional_profile';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_holiday_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'holiday';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_appt_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'appointment';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_queue_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'queue_entry';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_review_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'shop_review';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_wallet_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'customer_wallet';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_grant_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'wallet_credit_grant';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_ledger_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'wallet_ledger_entry';
    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[]) INTO v_att_ids FROM public.staging_seed_records r WHERE r.batch_id = v_batch AND r.entity_type = 'attendance_session';

    UPDATE public.staging_seed_batches
    SET status = 'resetting', last_error = NULL, updated_at = timezone('utc'::text, now())
    WHERE batch_id = v_batch;

    -- FK-safe manifest-only child-first deletion
    DELETE FROM public.review_revisions WHERE review_id = ANY(v_review_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('review_revisions', v_cnt);

    DELETE FROM public.shop_reviews WHERE id = ANY(v_review_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('shop_reviews', v_cnt);

    DELETE FROM public.wallet_ledger_entries WHERE id = ANY(v_ledger_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('wallet_ledger_entries', v_cnt);

    DELETE FROM public.wallet_credit_grants WHERE id = ANY(v_grant_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('wallet_credit_grants', v_cnt);

    DELETE FROM public.customer_wallets WHERE id = ANY(v_wallet_ids) AND environment = 'sandbox';
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('customer_wallets', v_cnt);

    DELETE FROM public.staff_attendance_sessions WHERE id = ANY(v_att_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('staff_attendance_sessions', v_cnt);

    DELETE FROM public.appointments WHERE id = ANY(v_appt_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('appointments', v_cnt);

    DELETE FROM public.queue_entries WHERE id = ANY(v_queue_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('queue_entries', v_cnt);

    DELETE FROM public.shop_holidays WHERE id = ANY(v_holiday_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('shop_holidays', v_cnt);

    DELETE FROM public.staff_employment_history WHERE id = ANY(v_emp_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('employment_history', v_cnt);

    DELETE FROM public.barbers WHERE id = ANY(v_barber_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('barbers', v_cnt);

    DELETE FROM public.shop_staff WHERE id = ANY(v_staff_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('shop_staff', v_cnt);

    DELETE FROM public.services WHERE id = ANY(v_service_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('services', v_cnt);

    DELETE FROM public.shops WHERE id = ANY(v_shop_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('shops', v_cnt);

    DELETE FROM public.professional_profiles WHERE id = ANY(v_prof_ids);
    GET DIAGNOSTICS v_cnt = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('professional_profiles', v_cnt);

    -- Remove non-user manifest entries ONLY; preserve entity_type='user' until Auth cleanup completes!
    DELETE FROM public.staging_seed_records
    WHERE batch_id = v_batch AND entity_type <> 'user';

    UPDATE public.staging_seed_batches
    SET status = CASE WHEN COALESCE(array_length(v_user_ids, 1), 0) > 0 THEN 'reset_pending_auth_cleanup' ELSE 'reset' END,
        auth_cleanup_pending_ids = v_user_ids,
        auth_cleanup_completed_at = CASE WHEN COALESCE(array_length(v_user_ids, 1), 0) > 0 THEN NULL ELSE timezone('utc'::text, now()) END,
        reset_at = timezone('utc'::text, now()),
        reset_audit = jsonb_build_object(
            'actor_id', auth.uid(),
            'actor_role', COALESCE(auth.role(), session_user),
            'deleted', v_deleted,
            'pending_auth_count', COALESCE(array_length(v_user_ids, 1), 0),
            'at', timezone('utc'::text, now())
        ),
        updated_at = timezone('utc'::text, now())
    WHERE batch_id = v_batch;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        auth.uid(),
        'STAGING_BATCH_RESET_EXECUTED',
        'staging_seed_batches',
        v_batch,
        jsonb_build_object(
            'deleted', v_deleted,
            'pending_auth_count', COALESCE(array_length(v_user_ids, 1), 0),
            'project_ref', 'xqkpasezsdcjezwojpbc'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'batch_id', v_batch,
        'status', CASE WHEN COALESCE(array_length(v_user_ids, 1), 0) > 0 THEN 'reset_pending_auth_cleanup' ELSE 'reset' END,
        'resumed_auth_cleanup_only', false,
        'auth_cleanup_pending_ids', to_jsonb(v_user_ids),
        'shop_count_targeted', COALESCE(array_length(v_shop_ids, 1), 0),
        'user_count_targeted', COALESCE(array_length(v_user_ids, 1), 0),
        'deleted', v_deleted
    );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_staging_seed_batch(TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_staging_seed_batch(TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

-- ============================================================================
-- 9. Resumable Auth Cleanup Completion RPC (Server-Side service_role Only)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staging_complete_auth_cleanup(
    p_batch_id TEXT,
    p_deleted_user_ids UUID[],
    p_failed_user_ids UUID[] DEFAULT '{}'::uuid[],
    p_error TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_deleted_ids UUID[] := COALESCE(p_deleted_user_ids, '{}'::uuid[]);
    v_failed_ids UUID[] := COALESCE(p_failed_user_ids, '{}'::uuid[]);
    v_remaining UUID[];
BEGIN
    PERFORM public._assert_staging_service_role('staging_complete_auth_cleanup');

    IF NOT pg_try_advisory_xact_lock(hashtext('trimly_staging_batch:' || v_batch)) THEN
        RAISE EXCEPTION 'Concurrent operation in progress for batch %.', v_batch;
    END IF;

    -- Remove manifest records strictly for confirmed deleted auth users in THIS batch
    DELETE FROM public.staging_seed_records
    WHERE batch_id = v_batch
      AND entity_type = 'user'
      AND record_id = ANY(v_deleted_ids);

    SELECT COALESCE(array_agg(r.record_id), '{}'::uuid[])
    INTO v_remaining
    FROM public.staging_seed_records r
    WHERE r.batch_id = v_batch AND r.entity_type = 'user';

    UPDATE public.staging_seed_batches
    SET auth_cleanup_pending_ids = v_remaining,
        status = CASE WHEN COALESCE(array_length(v_remaining, 1), 0) = 0 THEN 'reset' ELSE 'reset_failed' END,
        auth_cleanup_completed_at = CASE WHEN COALESCE(array_length(v_remaining, 1), 0) = 0 THEN timezone('utc'::text, now()) ELSE NULL END,
        last_error = CASE WHEN COALESCE(array_length(v_remaining, 1), 0) = 0 THEN NULL ELSE left(COALESCE(p_error, 'Partial auth cleanup failure'), 500) END,
        updated_at = timezone('utc'::text, now())
    WHERE batch_id = v_batch;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        NULL,
        CASE WHEN COALESCE(array_length(v_remaining, 1), 0) = 0
            THEN 'STAGING_BATCH_AUTH_CLEANUP_COMPLETED'
            ELSE 'STAGING_BATCH_AUTH_CLEANUP_PARTIAL'
        END,
        'staging_seed_batches',
        v_batch,
        jsonb_build_object(
            'deleted_count', COALESCE(array_length(v_deleted_ids, 1), 0),
            'failed_count', COALESCE(array_length(v_failed_ids, 1), 0),
            'remaining_count', COALESCE(array_length(v_remaining, 1), 0)
        )
    );

    RETURN jsonb_build_object(
        'success', COALESCE(array_length(v_remaining, 1), 0) = 0,
        'batch_id', v_batch,
        'remaining_auth_ids', to_jsonb(v_remaining),
        'status', CASE WHEN COALESCE(array_length(v_remaining, 1), 0) = 0 THEN 'reset' ELSE 'reset_failed' END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.staging_complete_auth_cleanup(TEXT, UUID[], UUID[], TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staging_complete_auth_cleanup(TEXT, UUID[], UUID[], TEXT) TO service_role;

-- ============================================================================
-- 10. Persistent Operation Lease Lifecycle RPCs (Blocks Stale / Concurrent Workers)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staging_acquire_seed_batch(
    p_batch_id TEXT,
    p_target_counts JSONB,
    p_actor TEXT DEFAULT 'seed-staging-cli',
    p_operation_id UUID DEFAULT NULL,
    p_lease_seconds INTEGER DEFAULT 300
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_op_id UUID := COALESCE(p_operation_id, gen_random_uuid());
    v_lease_sec INTEGER := GREATEST(30, LEAST(1800, COALESCE(p_lease_seconds, 300)));
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_expires TIMESTAMPTZ := v_now + make_interval(secs => v_lease_sec);
    v_existing public.staging_seed_batches%ROWTYPE;
    v_recovered BOOLEAN := false;
BEGIN
    PERFORM public._assert_staging_service_role('staging_acquire_seed_batch');

    IF v_batch !~ '^[A-Z0-9_-]{3,64}$' THEN
        RAISE EXCEPTION 'Invalid staging batch ID: %', COALESCE(p_batch_id, 'NULL');
    END IF;

    IF NOT pg_try_advisory_xact_lock(hashtext('trimly_staging_batch:' || v_batch)) THEN
        RAISE EXCEPTION 'Concurrent seed/reset operation in progress for batch %.', v_batch;
    END IF;

    SELECT * INTO v_existing FROM public.staging_seed_batches WHERE batch_id = v_batch FOR UPDATE;
    IF FOUND THEN
        IF v_existing.status IN ('reset_pending_auth_cleanup', 'reset_failed') THEN
            RAISE EXCEPTION 'Cannot seed batch % while status is "%". Complete reset auth cleanup first.', v_batch, v_existing.status;
        END IF;
        IF v_existing.status = 'resetting' THEN
            RAISE EXCEPTION 'Cannot seed batch % while reset is in progress.', v_batch;
        END IF;
        IF v_existing.status = 'running'
           AND v_existing.lease_expires_at IS NOT NULL
           AND v_existing.lease_expires_at > v_now
           AND v_existing.operation_id IS DISTINCT FROM v_op_id THEN
            RAISE EXCEPTION 'Active seed operation (%) already owns batch % until %.',
                v_existing.operation_id, v_batch, v_existing.lease_expires_at;
        END IF;
        IF v_existing.status = 'running'
           AND (v_existing.lease_expires_at IS NULL OR v_existing.lease_expires_at <= v_now) THEN
            v_recovered := true;
            INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
            VALUES (
                NULL,
                'STAGING_BATCH_LEASE_RECOVERED',
                'staging_seed_batches',
                v_batch,
                jsonb_build_object(
                    'previous_operation_id', v_existing.operation_id,
                    'previous_lease_expires_at', v_existing.lease_expires_at,
                    'new_operation_id', v_op_id,
                    'project_ref', 'xqkpasezsdcjezwojpbc'
                )
            );
        END IF;
    END IF;

    INSERT INTO public.staging_seed_batches (
        batch_id, staging_project_ref, status, target_counts,
        locked_by, locked_at, operation_id, lease_expires_at, heartbeat_at,
        started_at, last_error, updated_at
    )
    VALUES (
        v_batch, 'xqkpasezsdcjezwojpbc', 'running', COALESCE(p_target_counts, '{}'::jsonb),
        left(COALESCE(p_actor, 'seed-staging-cli'), 120), v_now, v_op_id, v_expires, v_now,
        v_now, NULL, v_now
    )
    ON CONFLICT (batch_id) DO UPDATE SET
        status = 'running',
        target_counts = COALESCE(EXCLUDED.target_counts, public.staging_seed_batches.target_counts),
        locked_by = EXCLUDED.locked_by,
        locked_at = v_now,
        operation_id = v_op_id,
        lease_expires_at = v_expires,
        heartbeat_at = v_now,
        started_at = v_now,
        last_error = NULL,
        updated_at = v_now;

    RETURN jsonb_build_object(
        'success', true,
        'batch_id', v_batch,
        'operation_id', v_op_id,
        'lease_expires_at', v_expires,
        'recovered_expired_lease', v_recovered,
        'status', 'running'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.staging_acquire_seed_batch(TEXT, JSONB, TEXT, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staging_acquire_seed_batch(TEXT, JSONB, TEXT, UUID, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.staging_heartbeat_seed_batch(
    p_batch_id TEXT,
    p_operation_id UUID,
    p_progress JSONB DEFAULT NULL,
    p_lease_seconds INTEGER DEFAULT 300
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_lease_sec INTEGER := GREATEST(30, LEAST(1800, COALESCE(p_lease_seconds, 300)));
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_expires TIMESTAMPTZ := v_now + make_interval(secs => v_lease_sec);
    v_row public.staging_seed_batches%ROWTYPE;
BEGIN
    PERFORM public._assert_staging_service_role('staging_heartbeat_seed_batch');

    SELECT * INTO v_row FROM public.staging_seed_batches WHERE batch_id = v_batch FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown staging batch ID: %', v_batch;
    END IF;
    IF v_row.status <> 'running' OR v_row.operation_id IS DISTINCT FROM p_operation_id THEN
        RAISE EXCEPTION 'Stale worker rejected: operation % does not own running batch % (owner=%).',
            p_operation_id, v_batch, COALESCE(v_row.operation_id::text, 'none');
    END IF;

    UPDATE public.staging_seed_batches
    SET lease_expires_at = v_expires,
        heartbeat_at = v_now,
        inserted_counts = COALESCE(p_progress, inserted_counts),
        updated_at = v_now
    WHERE batch_id = v_batch;

    RETURN jsonb_build_object(
        'success', true,
        'batch_id', v_batch,
        'operation_id', p_operation_id,
        'lease_expires_at', v_expires
    );
END;
$$;

REVOKE ALL ON FUNCTION public.staging_heartbeat_seed_batch(TEXT, UUID, JSONB, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staging_heartbeat_seed_batch(TEXT, UUID, JSONB, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.staging_finalize_seed_batch(
    p_batch_id TEXT,
    p_operation_id UUID,
    p_status TEXT,
    p_progress JSONB DEFAULT NULL,
    p_error TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_row public.staging_seed_batches%ROWTYPE;
BEGIN
    PERFORM public._assert_staging_service_role('staging_finalize_seed_batch');

    IF p_status NOT IN ('completed', 'interrupted') THEN
        RAISE EXCEPTION 'Invalid finalize status: %', COALESCE(p_status, 'NULL');
    END IF;

    SELECT * INTO v_row FROM public.staging_seed_batches WHERE batch_id = v_batch FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown staging batch ID: %', v_batch;
    END IF;
    IF v_row.operation_id IS DISTINCT FROM p_operation_id THEN
        RAISE EXCEPTION 'Stale worker rejected: operation % does not own batch % (owner=%).',
            p_operation_id, v_batch, COALESCE(v_row.operation_id::text, 'none');
    END IF;

    UPDATE public.staging_seed_batches
    SET status = p_status,
        inserted_counts = COALESCE(p_progress, inserted_counts),
        completed_at = CASE WHEN p_status = 'completed' THEN v_now ELSE completed_at END,
        last_error = CASE WHEN p_status = 'interrupted' THEN left(COALESCE(p_error, 'Interrupted'), 500) ELSE NULL END,
        operation_id = NULL,
        lease_expires_at = NULL,
        heartbeat_at = v_now,
        updated_at = v_now
    WHERE batch_id = v_batch;

    RETURN jsonb_build_object('success', true, 'batch_id', v_batch, 'status', p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.staging_finalize_seed_batch(TEXT, UUID, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staging_finalize_seed_batch(TEXT, UUID, TEXT, JSONB, TEXT) TO service_role;

-- ============================================================================
-- 11. Staging-Only Time-Independent Queue Seeding (Zero Production Impact!)
--     Allows synthetic historical / closed-hours / midnight queue entries
--     ONLY via staging_insert_queue_entry() on verified staging with active lease.
--     Real bookings, production DBs, and direct inserts remain 100% protected.
-- ============================================================================
CREATE OR REPLACE FUNCTION public._is_trusted_staging_queue_seeder()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF COALESCE(current_setting('trimly.staging_queue_seed', true), '') <> 'on' THEN
        RETURN false;
    END IF;
    IF COALESCE(auth.role(), '') <> 'service_role'
       AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
        RETURN false;
    END IF;
    IF COALESCE(lower(trim(current_setting('app.trimly_env', true))), '') = 'production' THEN
        RETURN false;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.trimly_environment_config cfg
        WHERE cfg.id = 1
          AND cfg.environment = 'staging'
          AND cfg.staging_tools_enabled = true
          AND cfg.project_ref = 'xqkpasezsdcjezwojpbc'
    );
END;
$$;

REVOKE ALL ON FUNCTION public._is_trusted_staging_queue_seeder() FROM PUBLIC, anon, authenticated, service_role;

-- Patch fn_assign_queue_number with single fail-closed staging seeder branch
CREATE OR REPLACE FUNCTION public.fn_assign_queue_number() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_next_number INTEGER;
  v_shop_status public.shop_status;
  v_is_paused BOOLEAN;
  v_emergency_closed BOOLEAN;
  v_weekly_holidays INTEGER[];
  v_shop_tz TEXT;
  v_open_time TIME;
  v_close_time TIME;
  v_local_date DATE;
  v_is_appointment BOOLEAN := (COALESCE(NEW.booking_type, 'live_queue') = 'appointment' AND NEW.appointment_id IS NOT NULL);
BEGIN
  IF COALESCE(public._is_trusted_staging_queue_seeder(), false) THEN
    NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
  END IF;

  SELECT
    status,
    is_queue_paused,
    COALESCE(emergency_closed, false),
    COALESCE(weekly_holidays, '{}'),
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata'),
    opening_time,
    closing_time
  INTO
    v_shop_status,
    v_is_paused,
    v_emergency_closed,
    v_weekly_holidays,
    v_shop_tz,
    v_open_time,
    v_close_time
  FROM public.shops
  WHERE id = NEW.shop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target barber shop does not exist.';
  END IF;
  IF v_shop_status != 'approved' THEN
    RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.';
  END IF;

  v_local_date := (timezone(v_shop_tz, now()))::DATE;

  IF NOT NEW.is_walkin AND NOT v_is_appointment THEN
    IF v_emergency_closed OR v_is_paused THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_weekly_holidays)
       OR EXISTS (
         SELECT 1 FROM public.shop_holidays
         WHERE shop_id = NEW.shop_id AND holiday_date = v_local_date
       ) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;
    IF NOT public.is_shop_currently_open(v_open_time, v_close_time, v_shop_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.services
    WHERE id = NEW.service_id
      AND shop_id = NEW.shop_id
      AND (is_active = true OR v_is_appointment)
  ) THEN
    RAISE EXCEPTION 'Service unavailable';
  END IF;

  IF NEW.barber_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers
    WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Unavailable barber';
  END IF;

  IF NEW.customer_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.queue_entries
    WHERE customer_id = NEW.customer_id
      AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) THEN
    RAISE EXCEPTION 'Already queued';
  END IF;

  NEW.queue_date := v_local_date;
  INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
    VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE
      SET last_number = public.shop_daily_counters.last_number + 1
    RETURNING last_number INTO v_next_number;

  NEW.queue_number := v_next_number;
  NEW.is_billable := false;
  NEW.completed_at := NULL;
  NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
  NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now()));
  NEW.updated_at := timezone('utc'::text, now());

  IF v_is_appointment THEN
    NEW.status := COALESCE(NEW.status, 'called');
    NEW.called_at := COALESCE(NEW.called_at, timezone('utc'::text, now()));
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSIF NEW.is_walkin = true THEN
    NEW.status := 'waiting';
    NEW.called_at := NULL;
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSE
    NEW.status := 'waiting';
    NEW.called_at := NULL;
    NEW.checked_in_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- Patch guard_transaction INSERT only with single fail-closed staging seeder branch
CREATE OR REPLACE FUNCTION public.guard_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cap INTEGER;
  o public.payment_orders;
  price INTEGER;
  disc INTEGER;
  v_enabled BOOLEAN;
  v_online_enabled BOOLEAN;
  v_walkin_enabled BOOLEAN;
  v_online_paise INTEGER;
  v_walkin_paise INTEGER;
  v_is_appointment BOOLEAN := (COALESCE(NEW.booking_type, 'live_queue') = 'appointment' AND NEW.appointment_id IS NOT NULL);
  v_appt_paid BOOLEAN := false;
BEGIN
  IF tg_op = 'INSERT' AND COALESCE(public._is_trusted_staging_queue_seeder(), false) THEN
    NEW.refund_paise := 0;
    NEW.collected_paise := 0;
    NEW.payment_status := COALESCE(NEW.payment_status, 'unpaid');
    NEW.fee_paise := 0;
    NEW.fee_collected := false;
    RETURN NEW;
  END IF;

  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM public.shops WHERE id = new.shop_id FOR UPDATE;
    IF NOT v_is_appointment AND cap IS NOT NULL AND (
      SELECT count(*) FROM public.queue_entries
      WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')
    ) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;

    SELECT round(s.price * 100)::integer,
           LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc
      FROM public.services s
      WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND (s.is_active OR v_is_appointment);

    IF new.total_price_paise IS NOT NULL AND new.original_price_paise IS NOT NULL THEN
      new.discount_paise := LEAST(new.original_price_paise, COALESCE(new.discount_paise, 0));
    ELSE
      new.original_price_paise := price;
      new.discount_paise := disc;
    END IF;

    new.refund_paise := 0;
    new.collected_paise := 0;
    new.payment_status := 'unpaid';
    new.service_started_at := NULL;
    new.created_at := now();

    IF v_is_appointment THEN
      SELECT (payment_status = 'paid') INTO v_appt_paid
      FROM public.appointments
      WHERE id = new.appointment_id;

      new.fee_paise := 0;
      new.fee_collected := COALESCE(v_appt_paid, false);
    ELSE
      SELECT COALESCE(fees_enabled, false), online_fee_enabled, walkin_fee_enabled, online_paise, walkin_paise
        INTO STRICT v_enabled, v_online_enabled, v_walkin_enabled, v_online_paise, v_walkin_paise
        FROM public.platform_settings WHERE id = 1;

      IF new.is_walkin THEN
        new.fee_paise := CASE WHEN v_enabled AND v_walkin_enabled THEN v_walkin_paise ELSE 0 END;
      ELSE
        new.fee_paise := CASE WHEN v_enabled AND v_online_enabled THEN v_online_paise ELSE 0 END;
        SELECT * INTO o FROM public.payment_orders
          WHERE payment_id IS NOT NULL AND status = 'paid' AND queue_id IS NULL
            AND customer_id = new.customer_id AND shop_id = new.shop_id
            AND service_id = new.service_id AND barber_id IS NOT DISTINCT FROM new.barber_id
          FOR UPDATE;
        IF FOUND THEN
          new.original_price_paise := o.price_paise;
          new.discount_paise := LEAST(o.price_paise, COALESCE(new.discount_paise, disc));
          new.fee_paise := o.amount_paise;
          new.fee_collected := true;
        ELSIF new.fee_paise <> 0 THEN
          RAISE EXCEPTION 'Verified checkout required';
        END IF;
      END IF;
    END IF;
  ELSE
    IF old.status::text IN ('completed', 'cancelled', 'no_show') AND new.status::text <> old.status::text THEN
      RAISE EXCEPTION 'Ticket already closed';
    END IF;
    IF old.status::text = 'in_service' AND (new.status::text IN ('waiting', 'called', 'skipped') OR new.barber_id IS DISTINCT FROM old.barber_id) THEN
      RAISE EXCEPTION 'Invalid service transition';
    END IF;
    IF new.status::text = 'called' AND old.status::text IN ('waiting', 'skipped') THEN
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'in_service' AND old.status::text IN ('waiting', 'called') THEN
      new.service_started_at := COALESCE(new.service_started_at, now());
    END IF;
    IF new.fee_collected IS DISTINCT FROM old.fee_collected AND NOT (new.fee_collected AND old.is_walkin) THEN
      RAISE EXCEPTION 'Fee state locked';
    END IF;
    IF (new.original_price_paise, new.discount_paise, new.fee_paise, new.refund_paise, new.payment_status)
       IS DISTINCT FROM (old.original_price_paise, old.discount_paise, old.fee_paise, old.refund_paise, old.payment_status)
       AND NOT (v_is_appointment AND new.payment_status = 'paid' AND old.payment_status = 'unpaid') THEN
      RAISE EXCEPTION 'Amounts locked';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Dedicated staging-only RPC to insert/update synthetic queue entries at any hour
CREATE OR REPLACE FUNCTION public.staging_insert_queue_entry(
    p_batch_id TEXT,
    p_operation_id UUID,
    p_entry JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch TEXT := trim(COALESCE(p_batch_id, ''));
    v_row public.staging_seed_batches%ROWTYPE;
    v_id UUID := (p_entry->>'id')::uuid;
    v_shop_id UUID := (p_entry->>'shop_id')::uuid;
    v_customer_id UUID := NULLIF(p_entry->>'customer_id', '')::uuid;
    v_service_id UUID := (p_entry->>'service_id')::uuid;
    v_barber_id UUID := NULLIF(p_entry->>'barber_id', '')::uuid;
    v_price_paise INTEGER := COALESCE((p_entry->>'total_price_paise')::integer, 0);
BEGIN
    PERFORM public._assert_staging_service_role('staging_insert_queue_entry');

    SELECT * INTO v_row FROM public.staging_seed_batches WHERE batch_id = v_batch;
    IF NOT FOUND OR v_row.status <> 'running' OR v_row.operation_id IS DISTINCT FROM p_operation_id THEN
        RAISE EXCEPTION 'Active lease required for staging_insert_queue_entry (batch=%).', v_batch;
    END IF;

    -- Verify every referenced FK belongs to THIS batch manifest
    IF NOT EXISTS (SELECT 1 FROM public.staging_seed_records WHERE batch_id = v_batch AND entity_type = 'shop' AND record_id = v_shop_id) THEN
        RAISE EXCEPTION 'Shop % is not registered in batch % manifest.', v_shop_id, v_batch;
    END IF;
    IF v_customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.staging_seed_records WHERE batch_id = v_batch AND entity_type = 'user' AND record_id = v_customer_id) THEN
        RAISE EXCEPTION 'Customer % is not registered in batch % manifest.', v_customer_id, v_batch;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.staging_seed_records WHERE batch_id = v_batch AND entity_type = 'service' AND record_id = v_service_id) THEN
        RAISE EXCEPTION 'Service % is not registered in batch % manifest.', v_service_id, v_batch;
    END IF;

    PERFORM set_config('trimly.staging_queue_seed', 'on', true);
    BEGIN
        INSERT INTO public.queue_entries (
            id, shop_id, customer_id, barber_id, service_id,
            queue_number, queue_date, status,
            checked_in_at, called_at, completed_at,
            is_walkin, is_billable, platform_fee_inr,
            original_price_paise, discount_paise, total_price_paise,
            total_duration_minutes, booking_type, customer_notes,
            created_at, updated_at
        )
        VALUES (
            v_id,
            v_shop_id,
            v_customer_id,
            v_barber_id,
            v_service_id,
            COALESCE((p_entry->>'queue_number')::integer, 1),
            (p_entry->>'queue_date')::date,
            (p_entry->>'status')::public.queue_status,
            NULLIF(p_entry->>'checked_in_at', '')::timestamptz,
            NULLIF(p_entry->>'called_at', '')::timestamptz,
            NULLIF(p_entry->>'completed_at', '')::timestamptz,
            COALESCE((p_entry->>'is_walkin')::boolean, false),
            false,
            0,
            v_price_paise,
            0,
            v_price_paise,
            NULLIF(p_entry->>'total_duration_minutes', '')::integer,
            COALESCE(NULLIF(p_entry->>'booking_type', ''), 'live_queue'),
            p_entry->>'customer_notes',
            COALESCE(NULLIF(p_entry->>'created_at', '')::timestamptz, timezone('utc'::text, now())),
            COALESCE(NULLIF(p_entry->>'updated_at', '')::timestamptz, timezone('utc'::text, now()))
        )
        ON CONFLICT (id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('trimly.staging_queue_seed', 'off', true);
        RAISE;
    END;
    PERFORM set_config('trimly.staging_queue_seed', 'off', true);

    INSERT INTO public.staging_seed_records (batch_id, staging_project_ref, entity_type, record_id)
    VALUES (v_batch, 'xqkpasezsdcjezwojpbc', 'queue_entry', v_id)
    ON CONFLICT (batch_id, entity_type, record_id) DO NOTHING;

    RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.staging_insert_queue_entry(TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staging_insert_queue_entry(TEXT, UUID, JSONB) TO service_role;

NOTIFY pgrst, 'reload schema';
