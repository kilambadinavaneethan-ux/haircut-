-- ============================================================================
-- Stage M (20261129000002): Advisor Hardening (RLS InitPlan, FK Indexes & Least-Privilege)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_compute_queue_entry_billable()
RETURNS TRIGGER AS $$
BEGIN
    NEW.is_billable := false;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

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

DROP POLICY IF EXISTS "shop_staff_select_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_select_policy" ON public.shop_staff
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR user_id = (SELECT auth.uid())
    OR public.is_shop_staff(shop_id)
);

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

DROP POLICY IF EXISTS "payments_select_policy" ON public.payments;
CREATE POLICY "payments_select_policy" ON public.payments
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR customer_id = (SELECT auth.uid())
);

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
FOR INSERT
TO authenticated
WITH CHECK (
    public.is_admin()
    OR (
        user_id = (SELECT auth.uid())
        AND (
            (
                entity_type <> 'shop_staff'::text
                AND EXISTS (
                    SELECT 1 FROM public.queue_entries qe
                    WHERE (qe.id)::text = audit_logs.entity_id
                      AND (public.is_shop_staff(qe.shop_id) OR public.is_shop_owner(qe.shop_id))
                )
            )
            OR (
                entity_type = 'shop_staff'::text
                AND EXISTS (
                    SELECT 1 FROM public.shop_staff ss
                    WHERE ((ss.user_id)::text = audit_logs.entity_id OR (ss.id)::text = audit_logs.entity_id)
                      AND public.is_shop_owner(ss.shop_id)
                      AND COALESCE(audit_logs.payload->>'shop_id', (ss.shop_id)::text) = (ss.shop_id)::text
                )
            )
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_barbers_user_id ON public.barbers(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_fee_record_id ON public.payments(fee_record_id);
CREATE INDEX IF NOT EXISTS idx_platform_settings_updated_by ON public.platform_settings(updated_by);
CREATE INDEX IF NOT EXISTS idx_profiles_referred_by_id ON public.profiles(referred_by_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_barber_id ON public.queue_entries(barber_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_service_id ON public.queue_entries(service_id);
CREATE INDEX IF NOT EXISTS idx_referrals_shop_id ON public.referrals(shop_id);
CREATE INDEX IF NOT EXISTS idx_staff_join_codes_created_by ON public.staff_join_codes(created_by);
CREATE INDEX IF NOT EXISTS idx_staff_join_codes_used_by ON public.staff_join_codes(used_by);

-- 7. Ensure schema permissions, re-enforce Stage B column privileges, and reload PostgREST
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;

-- Enforce Stage B least-privilege column restrictions on profiles
REVOKE UPDATE ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE UPDATE (role) ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE ALL ON public.profiles FROM anon;
GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone, avatar_url, updated_at) ON public.profiles TO authenticated;

-- Enforce least-privilege on Stage H & Stage J tables/functions (after blanket GRANT ALL above)
REVOKE ALL ON public.staff_join_codes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.staff_code_attempts FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_estimated_wait_time(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_estimated_wait_time(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_create_staff_join_code(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_create_staff_join_code(UUID, INTEGER, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_revoke_staff_join_code(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_revoke_staff_join_code(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_list_staff_join_codes(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_list_staff_join_codes(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_redeem_shop_join_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_shop_join_code(TEXT) TO authenticated, service_role;

-- Enforce least-privilege on Stage K referrals table & functions
REVOKE ALL ON public.referrals FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.referrals FROM authenticated;
GRANT SELECT ON public.referrals TO authenticated, service_role;

REVOKE ALL ON FUNCTION public._apply_referral_for(UUID, TEXT) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.apply_my_referral(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_my_referral(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.validate_referral_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_referral_code(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Enforce least-privilege on Stage L platform commission tables & functions
REVOKE ALL ON public.platform_settings FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.platform_settings FROM anon, authenticated;
GRANT SELECT ON public.platform_settings TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._calculate_commission_amount(NUMERIC, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._calculate_commission_amount(NUMERIC, TEXT, NUMERIC) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_protect_queue_entry_updates() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.complete_service_atomic(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_service_atomic(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_platform_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_settings() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_platform_settings(TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_platform_settings(TEXT, NUMERIC, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_commission_summary(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_commission_summary(TEXT, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_fee_statements(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_fee_statements(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.adjust_fee_record(UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_fee_record(UUID, TEXT, NUMERIC, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, TEXT) TO authenticated, service_role;

-- Enforce Stage M least-privilege grants for legacy trigger & authenticated-only RPCs
REVOKE ALL ON FUNCTION public.fn_compute_queue_entry_billable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_assign_queue_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_handle_shop_status_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_protect_fee_record_updates() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_protect_shop_updates() FROM PUBLIC, anon, authenticated;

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

-- Notify PostgREST to reload the schema cache immediately
NOTIFY pgrst, 'reload schema';

SELECT 'SUCCESS: QuickCut database setup completed successfully! PostgREST schema cache reloaded.' AS result;

