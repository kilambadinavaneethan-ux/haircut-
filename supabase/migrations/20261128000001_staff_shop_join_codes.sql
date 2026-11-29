-- QuickCut Platform - Owner One-Time Shop Join Codes for Staff Switching
-- Migration: 20261128000001_staff_shop_join_codes.sql
-- Self-contained and idempotent for Supabase SQL Editor or CLI migrations.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. Tables (RLS enabled, no direct policies; RPC-only access)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.staff_join_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL UNIQUE,
    label TEXT,
    staff_role TEXT NOT NULL DEFAULT 'barber',
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_staff_join_codes_shop_created
    ON public.staff_join_codes(shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_staff_join_codes_active
    ON public.staff_join_codes(shop_id, expires_at)
    WHERE used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE public.staff_join_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_join_codes FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.staff_code_attempts (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    failed_count INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.staff_code_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_code_attempts FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 2. Owner RPC: Create One-Time Staff Join Code
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_create_staff_join_code(
    p_shop_id UUID,
    p_valid_minutes INTEGER DEFAULT 1440,
    p_label TEXT DEFAULT NULL,
    p_staff_role TEXT DEFAULT 'barber'
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_shop_status shop_status;
    v_active_count INTEGER := 0;
    v_label TEXT := NULLIF(TRIM(COALESCE(p_label, '')), '');
    v_staff_role TEXT := COALESCE(NULLIF(TRIM(COALESCE(p_staff_role, '')), ''), 'barber');
    v_alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    v_alphabet_len CONSTANT INTEGER := 31;
    v_raw_code TEXT;
    v_formatted_code TEXT;
    v_code_hash TEXT;
    v_bytes BYTEA;
    v_idx INTEGER;
    v_byte INTEGER;
    v_attempt INTEGER := 0;
    v_expires_at TIMESTAMPTZ;
    v_code_id UUID;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF p_shop_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_SHOP',
            'message', 'Shop ID is required.'
        );
    END IF;

    IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only the shop owner or an administrator can create shop switch codes.'
        );
    END IF;

    SELECT status
    INTO v_shop_status
    FROM public.shops
    WHERE id = p_shop_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SHOP_NOT_FOUND',
            'message', 'Shop not found.'
        );
    END IF;

    IF v_shop_status != 'approved' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SHOP_NOT_APPROVED',
            'message', 'Only approved shops can generate staff switch codes.'
        );
    END IF;

    IF p_valid_minutes IS NULL OR p_valid_minutes < 5 OR p_valid_minutes > 10080 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_DURATION',
            'message', 'Code validity must be between 5 minutes and 7 days.'
        );
    END IF;

    IF v_staff_role NOT IN ('barber', 'senior_barber', 'manager', 'receptionist') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_ROLE',
            'message', 'Unsupported staff role.'
        );
    END IF;

    IF v_label IS NOT NULL AND length(v_label) > 80 THEN
        v_label := substr(v_label, 1, 80);
    END IF;

    SELECT COUNT(*)
    INTO v_active_count
    FROM public.staff_join_codes
    WHERE shop_id = p_shop_id
      AND used_at IS NULL
      AND revoked_at IS NULL
      AND expires_at > v_now;

    IF v_active_count >= 10 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'MAX_ACTIVE_CODES',
            'message', 'Maximum of 10 active codes reached for this shop. Revoke an unused code first.'
        );
    END IF;

    -- Generate 8 unbiased characters from the 31-character alphabet using pgcrypto gen_random_bytes
    LOOP
        v_attempt := v_attempt + 1;
        v_raw_code := '';

        WHILE length(v_raw_code) < 8 LOOP
            v_bytes := gen_random_bytes(16);
            FOR v_idx IN 0..15 LOOP
                EXIT WHEN length(v_raw_code) >= 8;
                v_byte := get_byte(v_bytes, v_idx);
                -- Reject values >= 248 (31 * 8) to eliminate modulo bias
                IF v_byte < 248 THEN
                    v_raw_code := v_raw_code || substr(v_alphabet, (v_byte % v_alphabet_len) + 1, 1);
                END IF;
            END LOOP;
        END LOOP;

        v_code_hash := encode(digest(v_raw_code, 'sha256'), 'hex');
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public.staff_join_codes WHERE code_hash = v_code_hash
        );

        IF v_attempt >= 5 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'GENERATION_FAILED',
                'message', 'Could not generate a unique code. Please try again.'
            );
        END IF;
    END LOOP;

    v_expires_at := v_now + make_interval(mins => p_valid_minutes);
    v_formatted_code := substr(v_raw_code, 1, 4) || '-' || substr(v_raw_code, 5, 4);

    INSERT INTO public.staff_join_codes (
        shop_id,
        created_by,
        code_hash,
        label,
        staff_role,
        expires_at
    )
    VALUES (
        p_shop_id,
        v_user_id,
        v_code_hash,
        v_label,
        v_staff_role,
        v_expires_at
    )
    RETURNING id INTO v_code_id;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        entity_type,
        entity_id,
        payload
    )
    VALUES (
        v_user_id,
        'STAFF_JOIN_CODE_CREATED',
        'staff_join_codes',
        v_code_id::text,
        jsonb_build_object(
            'shop_id', p_shop_id,
            'staff_role', v_staff_role,
            'valid_minutes', p_valid_minutes,
            'expires_at', v_expires_at,
            'has_label', v_label IS NOT NULL
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'id', v_code_id,
        'code', v_formatted_code,
        'expires_at', v_expires_at,
        'label', v_label,
        'staff_role', v_staff_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- ============================================================================
-- 3. Owner RPC: Revoke Unused Staff Join Code
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_revoke_staff_join_code(
    p_code_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_code_row public.staff_join_codes%ROWTYPE;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    SELECT *
    INTO v_code_row
    FROM public.staff_join_codes
    WHERE id = p_code_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'NOT_FOUND',
            'message', 'Join code not found.'
        );
    END IF;

    IF NOT (public.is_shop_owner(v_code_row.shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only the shop owner or an administrator can revoke this code.'
        );
    END IF;

    IF v_code_row.used_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'ALREADY_USED',
            'message', 'Used codes cannot be revoked.'
        );
    END IF;

    IF v_code_row.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'ALREADY_REVOKED',
            'message', 'This code has already been revoked.'
        );
    END IF;

    UPDATE public.staff_join_codes
    SET revoked_at = v_now
    WHERE id = p_code_id;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        entity_type,
        entity_id,
        payload
    )
    VALUES (
        v_user_id,
        'STAFF_JOIN_CODE_REVOKED',
        'staff_join_codes',
        p_code_id::text,
        jsonb_build_object(
            'shop_id', v_code_row.shop_id,
            'staff_role', v_code_row.staff_role
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'id', p_code_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- ============================================================================
-- 4. Owner RPC: List Staff Join Codes (never returns hashes)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_list_staff_join_codes(
    p_shop_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_codes JSONB;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.',
            'codes', '[]'::jsonb
        );
    END IF;

    IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only the shop owner or an administrator can view join codes.',
            'codes', '[]'::jsonb
        );
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', c.id,
                'label', c.label,
                'staff_role', c.staff_role,
                'created_at', c.created_at,
                'expires_at', c.expires_at,
                'status', CASE
                    WHEN c.used_at IS NOT NULL THEN 'used'
                    WHEN c.revoked_at IS NOT NULL THEN 'revoked'
                    WHEN c.expires_at <= v_now THEN 'expired'
                    ELSE 'active'
                END,
                'used_by_name', p.full_name,
                'used_at', c.used_at
            )
            ORDER BY c.created_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_codes
    FROM public.staff_join_codes c
    LEFT JOIN public.profiles p ON p.id = c.used_by
    WHERE c.shop_id = p_shop_id;

    RETURN jsonb_build_object(
        'success', true,
        'codes', v_codes
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- ============================================================================
-- 5. Staff RPC: Redeem One-Time Shop Switch Code
-- ============================================================================

CREATE OR REPLACE FUNCTION public.staff_redeem_shop_join_code(
    p_code TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_attempt public.staff_code_attempts%ROWTYPE;
    v_new_failed INTEGER;
    v_locked_until TIMESTAMPTZ;
    v_normalized TEXT;
    v_code_hash TEXT;
    v_code_row public.staff_join_codes%ROWTYPE;
    v_new_shop RECORD;
    v_old_shop_id UUID;
    v_has_in_service BOOLEAN := false;
    v_staff_name TEXT;
    v_existing_barber_id UUID;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Please sign in before redeeming a shop switch code.'
        );
    END IF;

    -- Ensure attempt tracking row exists and lock it for this user
    INSERT INTO public.staff_code_attempts (user_id, failed_count, locked_until, updated_at)
    VALUES (v_user_id, 0, NULL, v_now)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT *
    INTO v_attempt
    FROM public.staff_code_attempts
    WHERE user_id = v_user_id
    FOR UPDATE;

    IF v_attempt.locked_until IS NOT NULL THEN
        IF v_attempt.locked_until > v_now THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'LOCKED',
                'message', 'Too many invalid attempts. Please try again in 15 minutes.',
                'locked_until', v_attempt.locked_until
            );
        ELSE
            -- Lock expired: reset counter before processing new attempt
            v_attempt.failed_count := 0;
            v_attempt.locked_until := NULL;
            UPDATE public.staff_code_attempts
            SET failed_count = 0, locked_until = NULL, updated_at = v_now
            WHERE user_id = v_user_id;
        END IF;
    END IF;

    v_normalized := UPPER(REGEXP_REPLACE(COALESCE(p_code, ''), '[-\s]+', '', 'g'));

    IF length(v_normalized) != 8 THEN
        v_new_failed := COALESCE(v_attempt.failed_count, 0) + 1;
        v_locked_until := CASE
            WHEN v_new_failed >= 5 THEN v_now + INTERVAL '15 minutes'
            ELSE NULL
        END;

        UPDATE public.staff_code_attempts
        SET failed_count = v_new_failed,
            locked_until = v_locked_until,
            updated_at = v_now
        WHERE user_id = v_user_id;

        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_CODE',
            'message', 'Invalid, expired, or already used code.'
        );
    END IF;

    v_code_hash := encode(digest(v_normalized, 'sha256'), 'hex');

    SELECT *
    INTO v_code_row
    FROM public.staff_join_codes
    WHERE code_hash = v_code_hash
    FOR UPDATE;

    IF NOT FOUND
       OR v_code_row.used_at IS NOT NULL
       OR v_code_row.revoked_at IS NOT NULL
       OR v_code_row.expires_at <= v_now
    THEN
        v_new_failed := COALESCE(v_attempt.failed_count, 0) + 1;
        v_locked_until := CASE
            WHEN v_new_failed >= 5 THEN v_now + INTERVAL '15 minutes'
            ELSE NULL
        END;

        UPDATE public.staff_code_attempts
        SET failed_count = v_new_failed,
            locked_until = v_locked_until,
            updated_at = v_now
        WHERE user_id = v_user_id;

        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_CODE',
            'message', 'Invalid, expired, or already used code.'
        );
    END IF;

    -- Verify target shop is still approved (code is NOT consumed on failure)
    SELECT id, name, status
    INTO v_new_shop
    FROM public.shops
    WHERE id = v_code_row.shop_id;

    IF NOT FOUND OR v_new_shop.status != 'approved' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SHOP_NOT_AVAILABLE',
            'message', 'This shop is not currently available for switching.'
        );
    END IF;

    -- Reject if already staff of this shop (code is NOT consumed)
    IF EXISTS (
        SELECT 1
        FROM public.shop_staff
        WHERE shop_id = v_code_row.shop_id
          AND user_id = v_user_id
    ) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'ALREADY_IN_SHOP',
            'message', 'You are already a staff member of this shop.'
        );
    END IF;

    -- Block switch while an in_service customer is assigned to this user's barber chair
    SELECT EXISTS (
        SELECT 1
        FROM public.queue_entries qe
        JOIN public.barbers b ON b.id = qe.barber_id
        WHERE b.user_id = v_user_id
          AND qe.status = 'in_service'
    ) INTO v_has_in_service;

    IF v_has_in_service THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'IN_SERVICE',
            'message', 'Finish your current customer first'
        );
    END IF;

    -- Capture old shop ID for audit logging
    SELECT shop_id
    INTO v_old_shop_id
    FROM public.shop_staff
    WHERE user_id = v_user_id
      AND shop_id != v_code_row.shop_id
    ORDER BY created_at DESC
    LIMIT 1;

    -- Move staff membership atomically (one shop per staff user; never touch profiles.role)
    DELETE FROM public.shop_staff
    WHERE user_id = v_user_id
      AND shop_id != v_code_row.shop_id;

    INSERT INTO public.shop_staff (shop_id, user_id, role)
    VALUES (v_code_row.shop_id, v_user_id, v_code_row.staff_role)
    ON CONFLICT (shop_id, user_id) DO UPDATE
    SET role = EXCLUDED.role;

    -- Deactivate old barber chair(s) in other shops
    UPDATE public.barbers
    SET is_active = false
    WHERE user_id = v_user_id
      AND shop_id != v_code_row.shop_id
      AND is_active = true;

    -- Reactivate existing chair in new shop or create one
    SELECT full_name
    INTO v_staff_name
    FROM public.profiles
    WHERE id = v_user_id;
    v_staff_name := COALESCE(NULLIF(TRIM(COALESCE(v_staff_name, '')), ''), 'Barber');

    SELECT id
    INTO v_existing_barber_id
    FROM public.barbers
    WHERE shop_id = v_code_row.shop_id
      AND user_id = v_user_id
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_existing_barber_id IS NOT NULL THEN
        UPDATE public.barbers
        SET is_active = true,
            name = COALESCE(NULLIF(TRIM(COALESCE(name, '')), ''), v_staff_name)
        WHERE id = v_existing_barber_id;
    ELSE
        INSERT INTO public.barbers (shop_id, user_id, name, is_active)
        VALUES (v_code_row.shop_id, v_user_id, v_staff_name, true);
    END IF;

    -- Mark code consumed and reset failed attempts
    UPDATE public.staff_join_codes
    SET used_at = v_now,
        used_by = v_user_id
    WHERE id = v_code_row.id;

    UPDATE public.staff_code_attempts
    SET failed_count = 0,
        locked_until = NULL,
        updated_at = v_now
    WHERE user_id = v_user_id;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        entity_type,
        entity_id,
        payload
    )
    VALUES (
        v_user_id,
        'STAFF_SHOP_SWITCH',
        'shop_staff',
        v_code_row.shop_id::text,
        jsonb_build_object(
            'old_shop_id', v_old_shop_id,
            'new_shop_id', v_code_row.shop_id,
            'code_id', v_code_row.id,
            'staff_role', v_code_row.staff_role
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'shop_id', v_code_row.shop_id,
        'shop_name', v_new_shop.name,
        'staff_role', v_code_row.staff_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- ============================================================================
-- 6. Least-Privilege Function Permissions
-- ============================================================================

REVOKE ALL ON FUNCTION public.owner_create_staff_join_code(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_create_staff_join_code(UUID, INTEGER, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_revoke_staff_join_code(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_revoke_staff_join_code(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_list_staff_join_codes(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_list_staff_join_codes(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_redeem_shop_join_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_shop_join_code(TEXT) TO authenticated, service_role;
