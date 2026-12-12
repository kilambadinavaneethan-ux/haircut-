-- QuickCut Platform - Admin Account Deletion RPC
-- Migration: 20261212000004_admin_delete_user_account.sql

CREATE OR REPLACE FUNCTION public.admin_delete_user_account(
    p_user_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_target RECORD;
    v_admin_count INTEGER;
    v_owned_shop_ids UUID[];
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only platform administrators can delete user accounts.'
        );
    END IF;

    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_USER',
            'message', 'Target user ID is required.'
        );
    END IF;

    IF p_user_id = v_caller THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SELF_DELETE_FORBIDDEN',
            'message', 'You cannot delete your own active administrator account.'
        );
    END IF;

    SELECT id, role, full_name
    INTO v_target
    FROM public.profiles
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'NOT_FOUND',
            'message', 'Target user profile was not found.'
        );
    END IF;

    IF v_target.role = 'admin'::user_role THEN
        SELECT COUNT(*) INTO v_admin_count
        FROM public.profiles
        WHERE role = 'admin'::user_role;

        IF COALESCE(v_admin_count, 0) <= 1 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'LAST_ADMIN_PROTECTED',
                'message', 'Cannot delete the only remaining platform administrator.'
            );
        END IF;
    END IF;

    -- 1. Remove any barber chair records linked to this user account
    DELETE FROM public.barbers WHERE user_id = p_user_id;

    -- 2. If user owns shops, clear queue_entries first so services FK (ON DELETE RESTRICT)
    --    does not block shop deletion during owner account cleanup.
    SELECT ARRAY_AGG(id)
    INTO v_owned_shop_ids
    FROM public.shops
    WHERE owner_id = p_user_id;

    IF v_owned_shop_ids IS NOT NULL AND array_length(v_owned_shop_ids, 1) > 0 THEN
        DELETE FROM public.queue_entries WHERE shop_id = ANY(v_owned_shop_ids);
        DELETE FROM public.shops WHERE id = ANY(v_owned_shop_ids);
    END IF;

    -- 3. Delete Auth user (cascades sessions, identities, and public.profiles)
    DELETE FROM auth.users WHERE id = p_user_id;

    -- Defensive cleanup in case a profile row existed without an auth.users record
    DELETE FROM public.profiles WHERE id = p_user_id;

    -- 4. Record audit log entry
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_caller,
        'ACCOUNT_DELETED_BY_ADMIN',
        'profiles',
        p_user_id::text,
        jsonb_build_object(
            'deleted_user_id', p_user_id,
            'deleted_name', v_target.full_name,
            'deleted_role', v_target.role
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'deleted_user_id', p_user_id,
        'full_name', v_target.full_name,
        'role', v_target.role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.admin_delete_user_account(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user_account(UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
