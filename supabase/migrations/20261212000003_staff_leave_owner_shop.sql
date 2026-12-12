-- QuickCut Platform - Staff Leave Owner Shop (Preserve Staff Accounts)
-- Migration: 20261212000003_staff_leave_owner_shop.sql

-- 1. Owner releases a staff member / barber station from their shop without deleting the staff account
CREATE OR REPLACE FUNCTION public.owner_release_staff_from_shop(
    p_shop_id UUID,
    p_barber_id UUID DEFAULT NULL,
    p_staff_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_barber_id UUID := p_barber_id;
    v_staff_user_id UUID := NULL;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only the shop owner or a platform admin can remove a staff member from this shop.';
    END IF;

    IF p_barber_id IS NOT NULL THEN
        SELECT id, user_id
        INTO v_barber_id, v_staff_user_id
        FROM public.barbers
        WHERE id = p_barber_id
          AND shop_id = p_shop_id;
    END IF;

    IF p_staff_id IS NOT NULL AND v_staff_user_id IS NULL THEN
        SELECT user_id
        INTO v_staff_user_id
        FROM public.shop_staff
        WHERE id = p_staff_id
          AND shop_id = p_shop_id;
    END IF;

    IF v_barber_id IS NULL AND v_staff_user_id IS NULL AND p_staff_id IS NULL THEN
        RAISE EXCEPTION 'Staff or barber record not found in this shop.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.queue_entries qe
        WHERE qe.shop_id = p_shop_id
          AND qe.status = 'in_service'
          AND (
              (v_barber_id IS NOT NULL AND qe.barber_id = v_barber_id)
              OR (
                  v_staff_user_id IS NOT NULL
                  AND qe.barber_id IN (
                      SELECT b.id FROM public.barbers b
                      WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
                  )
              )
          )
    ) THEN
        RAISE EXCEPTION 'Finish the active in-chair customer before this staff member leaves the shop.';
    END IF;

    IF p_staff_id IS NOT NULL THEN
        DELETE FROM public.shop_staff
        WHERE id = p_staff_id
          AND shop_id = p_shop_id;
    END IF;

    IF v_staff_user_id IS NOT NULL THEN
        DELETE FROM public.shop_staff
        WHERE shop_id = p_shop_id
          AND user_id = v_staff_user_id;

        DELETE FROM public.barbers
        WHERE shop_id = p_shop_id
          AND user_id = v_staff_user_id;
    END IF;

    IF v_barber_id IS NOT NULL THEN
        DELETE FROM public.barbers
        WHERE id = v_barber_id
          AND shop_id = p_shop_id;
    END IF;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_caller,
        'STAFF_LEFT_OWNER_SHOP',
        'shop_staff',
        COALESCE(v_staff_user_id, v_barber_id, p_staff_id)::text,
        jsonb_build_object(
            'shop_id', p_shop_id,
            'barber_id', v_barber_id,
            'staff_user_id', v_staff_user_id,
            'initiated_by', 'owner',
            'account_preserved', true
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'shop_id', p_shop_id,
        'barber_id', v_barber_id,
        'staff_user_id', v_staff_user_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID) TO authenticated, service_role;

-- 2. Staff member leaves their current owner shop without deleting their account
CREATE OR REPLACE FUNCTION public.staff_leave_shop(
    p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID;
    v_shop_id UUID := p_shop_id;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF v_shop_id IS NULL THEN
        SELECT shop_id
        INTO v_shop_id
        FROM public.shop_staff
        WHERE user_id = v_user_id
        ORDER BY created_at DESC
        LIMIT 1;
    END IF;

    IF v_shop_id IS NULL THEN
        SELECT shop_id
        INTO v_shop_id
        FROM public.barbers
        WHERE user_id = v_user_id
        ORDER BY created_at DESC
        LIMIT 1;
    END IF;

    IF v_shop_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'shop_id', NULL,
            'message', 'You are not currently assigned to any shop.'
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.queue_entries qe
        JOIN public.barbers b ON b.id = qe.barber_id
        WHERE qe.shop_id = v_shop_id
          AND b.shop_id = v_shop_id
          AND b.user_id = v_user_id
          AND qe.status = 'in_service'
    ) THEN
        RAISE EXCEPTION 'Finish your current customer first before leaving the shop.';
    END IF;

    DELETE FROM public.shop_staff
    WHERE shop_id = v_shop_id
      AND user_id = v_user_id;

    DELETE FROM public.barbers
    WHERE shop_id = v_shop_id
      AND user_id = v_user_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_user_id,
        'STAFF_LEFT_OWNER_SHOP',
        'shop_staff',
        v_shop_id::text,
        jsonb_build_object(
            'shop_id', v_shop_id,
            'staff_user_id', v_user_id,
            'initiated_by', 'staff',
            'account_preserved', true
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'shop_id', v_shop_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.staff_leave_shop(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_leave_shop(UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
