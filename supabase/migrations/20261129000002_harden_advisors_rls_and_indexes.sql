-- QuickCut Platform - Supabase Security & Performance Advisor Hardening
-- Migration: 20261129000002_harden_advisors_rls_and_indexes.sql
-- Fixes:
--   1. Legacy function search_path (fn_compute_queue_entry_billable)
--   2. Explicit deny-all RLS policies for internal server-only tables
--   3. RLS InitPlan performance optimization ((SELECT auth.uid())) across 20 policies
--   4. Covering indexes for 9 unindexed foreign keys
--   5. Least-privilege EXECUTE grants on trigger & authenticated-only SECURITY DEFINER functions

-- ============================================================================
-- 1. Fix mutable search_path on legacy trigger function
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_compute_queue_entry_billable()
RETURNS TRIGGER AS $$
BEGIN
    NEW.is_billable := false;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

-- ============================================================================
-- 2. Explicit deny-all RLS policies for internal RPC-only tables
-- ============================================================================

DROP POLICY IF EXISTS "shop_daily_counters_deny_all" ON public.shop_daily_counters;
CREATE POLICY "shop_daily_counters_deny_all" ON public.shop_daily_counters
    FOR ALL TO anon, authenticated
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS "staff_join_codes_deny_all" ON public.staff_join_codes;
CREATE POLICY "staff_join_codes_deny_all" ON public.staff_join_codes
    FOR ALL TO anon, authenticated
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS "staff_code_attempts_deny_all" ON public.staff_code_attempts;
CREATE POLICY "staff_code_attempts_deny_all" ON public.staff_code_attempts
    FOR ALL TO anon, authenticated
    USING (false)
    WITH CHECK (false);

-- ============================================================================
-- 3. Optimize RLS Policies to avoid per-row auth.uid() re-evaluation
-- ============================================================================

-- 3a. profiles (3 policies)
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
FOR SELECT USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
    OR EXISTS (
        SELECT 1 FROM public.queue_entries qe
        WHERE qe.customer_id = profiles.id
        AND (public.is_shop_owner(qe.shop_id) OR public.is_shop_staff(qe.shop_id))
    )
    OR EXISTS (
        SELECT 1 FROM public.shop_staff ss
        WHERE ss.user_id = profiles.id
        AND (public.is_shop_owner(ss.shop_id) OR public.is_shop_staff(ss.shop_id))
    )
);

DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (id = (SELECT auth.uid()) AND role = 'customer'::user_role)
);

DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
FOR UPDATE USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
) WITH CHECK (
    id = (SELECT auth.uid())
    OR public.is_admin()
);

-- 3b. shops (4 policies)
DROP POLICY IF EXISTS "shops_select_policy" ON public.shops;
CREATE POLICY "shops_select_policy" ON public.shops
FOR SELECT USING (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
    OR public.is_shop_staff(id)
    OR status = 'approved'::shop_status
);

DROP POLICY IF EXISTS "shops_insert_policy" ON public.shops;
CREATE POLICY "shops_insert_policy" ON public.shops
FOR INSERT WITH CHECK (
    public.is_admin()
    OR ((SELECT auth.uid()) = owner_id AND status = 'pending'::shop_status)
);

DROP POLICY IF EXISTS "shops_update_policy" ON public.shops;
CREATE POLICY "shops_update_policy" ON public.shops
FOR UPDATE USING (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
    OR public.is_shop_staff(id)
) WITH CHECK (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
    OR public.is_shop_staff(id)
);

DROP POLICY IF EXISTS "shops_delete_policy" ON public.shops;
CREATE POLICY "shops_delete_policy" ON public.shops
FOR DELETE USING (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
);

-- 3c. shop_staff (1 policy)
DROP POLICY IF EXISTS "shop_staff_select_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_select_policy" ON public.shop_staff
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR user_id = (SELECT auth.uid())
    OR public.is_shop_staff(shop_id)
);

-- 3d. queue_entries (3 policies)
DROP POLICY IF EXISTS "queue_entries_select_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_select_policy" ON public.queue_entries
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR customer_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "queue_entries_insert_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_insert_policy" ON public.queue_entries
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
        customer_id = (SELECT auth.uid())
        AND is_walkin = false
        AND EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id = queue_entries.shop_id AND s.status = 'approved'::shop_status
        )
    )
    OR (
        (public.is_shop_owner(shop_id) OR public.is_shop_staff(shop_id))
        AND is_walkin = true
        AND customer_id IS NULL
    )
);

DROP POLICY IF EXISTS "queue_entries_update_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_update_policy" ON public.queue_entries
FOR UPDATE USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (customer_id = (SELECT auth.uid()) AND status = 'waiting'::queue_status)
) WITH CHECK (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (customer_id = (SELECT auth.uid()) AND status IN ('waiting'::queue_status, 'cancelled'::queue_status))
);

-- 3e. payments (1 policy)
DROP POLICY IF EXISTS "payments_select_policy" ON public.payments;
CREATE POLICY "payments_select_policy" ON public.payments
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR customer_id = (SELECT auth.uid())
);

-- 3f. notifications (3 policies)
DROP POLICY IF EXISTS "notifications_select_policy" ON public.notifications;
CREATE POLICY "notifications_select_policy" ON public.notifications
FOR SELECT USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "notifications_update_policy" ON public.notifications;
CREATE POLICY "notifications_update_policy" ON public.notifications
FOR UPDATE USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
) WITH CHECK (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "notifications_delete_policy" ON public.notifications;
CREATE POLICY "notifications_delete_policy" ON public.notifications
FOR DELETE USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

-- 3g. support_tickets (3 policies)
DROP POLICY IF EXISTS "support_tickets_select_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_select_policy" ON public.support_tickets
FOR SELECT USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
    OR (shop_id IS NOT NULL AND public.is_shop_owner(shop_id))
);

DROP POLICY IF EXISTS "support_tickets_insert_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_insert_policy" ON public.support_tickets
FOR INSERT WITH CHECK (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "support_tickets_update_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_update_policy" ON public.support_tickets
FOR UPDATE USING (
    public.is_admin()
    OR (user_id = (SELECT auth.uid()) AND status = 'open'::ticket_status)
);

-- 3h. audit_logs (2 policies)
DROP POLICY IF EXISTS "audit_logs_select_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_select_policy" ON public.audit_logs
FOR SELECT USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
    OR (
        entity_type = 'shops'::text
        AND EXISTS (
            SELECT 1 FROM public.shops
            WHERE (shops.id)::text = audit_logs.entity_id
              AND shops.owner_id = (SELECT auth.uid())
        )
    )
);

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_policy" ON public.audit_logs
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
        user_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1 FROM public.queue_entries qe
            WHERE (qe.id)::text = audit_logs.entity_id
              AND (public.is_shop_staff(qe.shop_id) OR public.is_shop_owner(qe.shop_id))
        )
    )
);

-- ============================================================================
-- 4. Covering Indexes for Foreign Keys
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_barbers_user_id ON public.barbers(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_fee_record_id ON public.payments(fee_record_id);
CREATE INDEX IF NOT EXISTS idx_platform_settings_updated_by ON public.platform_settings(updated_by);
CREATE INDEX IF NOT EXISTS idx_profiles_referred_by_id ON public.profiles(referred_by_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_barber_id ON public.queue_entries(barber_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_service_id ON public.queue_entries(service_id);
CREATE INDEX IF NOT EXISTS idx_referrals_shop_id ON public.referrals(shop_id);
CREATE INDEX IF NOT EXISTS idx_staff_join_codes_created_by ON public.staff_join_codes(created_by);
CREATE INDEX IF NOT EXISTS idx_staff_join_codes_used_by ON public.staff_join_codes(used_by);

-- ============================================================================
-- 5. Least-Privilege EXECUTE Grants for SECURITY DEFINER Functions
-- ============================================================================

-- Trigger / internal functions: never directly callable via REST API
REVOKE ALL ON FUNCTION public.fn_compute_queue_entry_billable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_assign_queue_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_handle_shop_status_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_protect_fee_record_updates() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_protect_shop_updates() FROM PUBLIC, anon, authenticated;

-- Authenticated-only RPCs: block anon calls
REVOKE ALL ON FUNCTION public.admin_adjust_fee_record(UUID, fee_status, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_fee_record(UUID, fee_status, NUMERIC, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dispute_fee_record(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dispute_fee_record(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_monthly_fee_record(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_fee_record(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.process_fee_payment(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_fee_payment(UUID, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_queue(UUID, UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.start_service_atomic(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_service_atomic(UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_platform_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_settings() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
