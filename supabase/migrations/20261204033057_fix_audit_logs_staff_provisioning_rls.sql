-- QuickCut Platform - Fix audit_logs INSERT RLS Policy for Owner Staff Provisioning
-- Migration: 20261204033057_fix_audit_logs_staff_provisioning_rls.sql
-- Fixes:
--   Allows verified shop owners to insert audit_logs entries with entity_type = 'shop_staff'
--   when provisioning staff accounts for shops they own, while keeping queue_entries and admin
--   constraints intact.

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

NOTIFY pgrst, 'reload schema';
