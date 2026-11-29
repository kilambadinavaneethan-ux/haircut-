-- QuickCut Platform - Lock Down Referral System & RLS
-- Migration: 20261128000002_lock_down_referrals.sql
-- Self-contained and idempotent for Supabase SQL Editor or CLI migrations.

-- ============================================================================
-- 1. Deduplicate existing referrals (keep earliest per customer_id) & enforce uniqueness
-- ============================================================================

DO $$
DECLARE
    v_deleted_count INTEGER := 0;
BEGIN
    WITH ranked AS (
        SELECT
            id,
            ROW_NUMBER() OVER (
                PARTITION BY customer_id
                ORDER BY created_at ASC, id ASC
            ) AS rn
        FROM public.referrals
        WHERE customer_id IS NOT NULL
    )
    DELETE FROM public.referrals r
    USING ranked rk
    WHERE r.id = rk.id
      AND rk.rn > 1;

    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Deleted % duplicate referral row(s).', v_deleted_count;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_referrals_customer_id
    ON public.referrals(customer_id)
    WHERE customer_id IS NOT NULL;

-- ============================================================================
-- 2. Replace open referrals RLS policies with strict SELECT-only access
-- ============================================================================

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read referrals" ON public.referrals;
DROP POLICY IF EXISTS "Allow insert referrals" ON public.referrals;
DROP POLICY IF EXISTS "referrals_select_policy" ON public.referrals;

REVOKE ALL ON public.referrals FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.referrals FROM authenticated;
GRANT SELECT ON public.referrals TO authenticated, service_role;

CREATE POLICY "referrals_select_policy" ON public.referrals
FOR SELECT
TO authenticated
USING (
    public.is_admin()
    OR referrer_user_id = (SELECT auth.uid())
    OR customer_id = (SELECT auth.uid())
    OR (shop_id IS NOT NULL AND public.is_shop_owner(shop_id))
    OR (
        barber_id IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM public.barbers b
            WHERE b.id = referrals.barber_id
              AND b.user_id = (SELECT auth.uid())
        )
    )
);

-- ============================================================================
-- 3. Internal referral application helper (not directly callable by clients)
-- ============================================================================

CREATE OR REPLACE FUNCTION public._apply_referral_for(
    p_user_id UUID,
    p_code TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_clean_code TEXT := NULLIF(TRIM(COALESCE(p_code, '')), '');
    v_profile RECORD;
    v_existing_ref_code TEXT;
    v_val JSONB;
    v_ref_code TEXT;
    v_referrer_user_id UUID;
    v_barber_id UUID;
    v_shop_id UUID;
    v_referrer_type TEXT;
    v_is_self_referral BOOLEAN := false;
BEGIN
    IF p_user_id IS NULL OR v_clean_code IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_INPUT',
            'message', 'Customer ID and referral code are required.'
        );
    END IF;

    SELECT id, full_name, referred_by_code
    INTO v_profile
    FROM public.profiles
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'PROFILE_NOT_FOUND',
            'message', 'Customer profile not found.'
        );
    END IF;

    -- Idempotent: if already referred, do nothing and create no new row
    IF v_profile.referred_by_code IS NOT NULL AND TRIM(v_profile.referred_by_code) != '' THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_applied', true,
            'referral_code', v_profile.referred_by_code
        );
    END IF;

    SELECT referral_code
    INTO v_existing_ref_code
    FROM public.referrals
    WHERE customer_id = p_user_id
    LIMIT 1;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_applied', true,
            'referral_code', v_existing_ref_code
        );
    END IF;

    v_val := public.validate_referral_code(v_clean_code);
    IF NOT COALESCE((v_val->>'valid')::boolean, false) THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_CODE',
            'message', COALESCE(v_val->>'message', 'Referral code not found.')
        );
    END IF;

    v_ref_code := COALESCE(NULLIF(TRIM(v_val->>'referral_code'), ''), UPPER(v_clean_code));
    v_referrer_user_id := NULLIF(v_val->>'referrer_user_id', '')::uuid;
    v_barber_id := NULLIF(v_val->>'barber_id', '')::uuid;
    v_shop_id := NULLIF(v_val->>'shop_id', '')::uuid;
    v_referrer_type := COALESCE(NULLIF(v_val->>'referrer_type', ''), 'staff');

    IF v_referrer_user_id = p_user_id THEN
        v_is_self_referral := true;
    ELSIF v_barber_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.barbers b WHERE b.id = v_barber_id AND b.user_id = p_user_id
    ) THEN
        v_is_self_referral := true;
    ELSIF v_shop_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.shops s WHERE s.id = v_shop_id AND s.owner_id = p_user_id
    ) THEN
        v_is_self_referral := true;
    END IF;

    IF v_is_self_referral THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SELF_REFERRAL',
            'message', 'You cannot apply your own referral code.'
        );
    END IF;

    UPDATE public.profiles
    SET referred_by_code = v_ref_code,
        referred_by_id = v_referrer_user_id,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_user_id;

    INSERT INTO public.referrals (
        referral_code,
        referrer_type,
        referrer_user_id,
        barber_id,
        shop_id,
        customer_id,
        customer_name
    )
    VALUES (
        v_ref_code,
        v_referrer_type,
        v_referrer_user_id,
        v_barber_id,
        v_shop_id,
        p_user_id,
        v_profile.full_name
    )
    ON CONFLICT (customer_id) WHERE customer_id IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object(
        'success', true,
        'already_applied', false,
        'referral_code', v_ref_code,
        'info', v_val
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public._apply_referral_for(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 4. Authenticated RPC: apply_my_referral(p_code) & drop insecure legacy RPC
-- ============================================================================

CREATE OR REPLACE FUNCTION public.apply_my_referral(
    p_code TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    RETURN public._apply_referral_for(v_user_id, p_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.apply_my_referral(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_my_referral(TEXT) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.apply_customer_referral(UUID, TEXT);

-- Keep validate_referral_code callable by anon + authenticated for live signup check
REVOKE ALL ON FUNCTION public.validate_referral_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_referral_code(TEXT) TO anon, authenticated, service_role;

-- ============================================================================
-- 5. Update handle_new_user() to safely apply signup metadata referral_code
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT;
    v_referral_code TEXT;
BEGIN
    v_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
    );

    INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
    VALUES (
        NEW.id,
        'customer'::user_role, -- Strict default role
        v_name,
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        updated_at = timezone('utc'::text, now());
        -- Note: role is strictly NOT modified on conflict

    v_referral_code := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'referral_code', '')), '');
    IF v_referral_code IS NOT NULL THEN
        BEGIN
            PERFORM public._apply_referral_for(NEW.id, v_referral_code);
        EXCEPTION WHEN OTHERS THEN
            -- Never let a bad referral block signup
            NULL;
        END;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
