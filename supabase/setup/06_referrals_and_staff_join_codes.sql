-- ============================================================================
-- Stage I (20261115000001): Referral System and Staff Details
-- ============================================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referred_by_code TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referred_by_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.barbers ADD COLUMN IF NOT EXISTS referral_code TEXT;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS referral_code TEXT;

CREATE TABLE IF NOT EXISTS public.referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referral_code TEXT NOT NULL,
    referrer_type TEXT NOT NULL,
    referrer_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
    shop_id UUID REFERENCES public.shops(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    customer_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_referrals_code ON public.referrals(referral_code);
CREATE INDEX IF NOT EXISTS idx_referrals_customer ON public.referrals(customer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals(referrer_user_id);
CREATE INDEX IF NOT EXISTS idx_referrals_barber ON public.referrals(barber_id);
CREATE INDEX IF NOT EXISTS idx_barbers_code ON public.barbers(referral_code);
CREATE INDEX IF NOT EXISTS idx_shops_code ON public.shops(referral_code);
CREATE INDEX IF NOT EXISTS idx_profiles_code ON public.profiles(referral_code);

UPDATE public.shops
SET referral_code = UPPER(SPLIT_PART(REGEXP_REPLACE(name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026'
WHERE referral_code IS NULL;

UPDATE public.barbers
SET referral_code = 'STF-' || UPPER(SPLIT_PART(REGEXP_REPLACE(name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1))
WHERE referral_code IS NULL;

UPDATE public.profiles
SET referral_code = CASE
  WHEN role = 'owner' THEN 'OWNER-' || UPPER(SPLIT_PART(REGEXP_REPLACE(full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1))
  WHEN role = 'staff' THEN 'STF-' || UPPER(SPLIT_PART(REGEXP_REPLACE(full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1))
  ELSE 'CUST-' || UPPER(SUBSTRING(id::text, 1, 6))
END
WHERE referral_code IS NULL;

CREATE OR REPLACE FUNCTION public.validate_referral_code(p_code TEXT)
RETURNS JSONB AS $$
DECLARE
    v_clean_code TEXT;
    v_barber RECORD;
    v_shop RECORD;
    v_profile RECORD;
BEGIN
    IF p_code IS NULL OR TRIM(p_code) = '' THEN
        RETURN jsonb_build_object('valid', false, 'message', 'Empty referral code.');
    END IF;

    v_clean_code := UPPER(TRIM(p_code));

    SELECT b.id as barber_id, b.name as barber_name, b.user_id, s.id as shop_id, s.name as shop_name, b.referral_code
    INTO v_barber
    FROM public.barbers b
    JOIN public.shops s ON s.id = b.shop_id
    WHERE UPPER(COALESCE(b.referral_code, '')) = v_clean_code
       OR UPPER('STF-' || SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026' = v_clean_code
       OR UPPER('BARBER-' || SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
    LIMIT 1;

    IF v_barber.barber_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'valid', true,
            'referrer_type', 'staff',
            'referrer_name', v_barber.barber_name,
            'shop_name', v_barber.shop_name,
            'shop_id', v_barber.shop_id,
            'barber_id', v_barber.barber_id,
            'referrer_user_id', v_barber.user_id,
            'referral_code', COALESCE(v_barber.referral_code, v_clean_code)
        );
    END IF;

    SELECT s.id as shop_id, s.name as shop_name, s.owner_id, p.full_name as owner_name, s.referral_code
    INTO v_shop
    FROM public.shops s
    LEFT JOIN public.profiles p ON p.id = s.owner_id
    WHERE UPPER(COALESCE(s.referral_code, '')) = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026' = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
       OR UPPER(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9]', '', 'g')) = v_clean_code
       OR UPPER(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9]', '', 'g')) || '2026' = v_clean_code
       OR (p.full_name IS NOT NULL AND UPPER('OWNER-' || SPLIT_PART(REGEXP_REPLACE(p.full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code)
       OR (p.full_name IS NOT NULL AND UPPER(SPLIT_PART(REGEXP_REPLACE(p.full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026' = v_clean_code)
       OR (p.full_name IS NOT NULL AND UPPER(SPLIT_PART(REGEXP_REPLACE(p.full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code)
    LIMIT 1;

    IF v_shop.shop_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'valid', true,
            'referrer_type', 'owner',
            'referrer_name', COALESCE(v_shop.owner_name, v_shop.shop_name),
            'shop_name', v_shop.shop_name,
            'shop_id', v_shop.shop_id,
            'barber_id', null,
            'referrer_user_id', v_shop.owner_id,
            'referral_code', COALESCE(v_shop.referral_code, v_clean_code)
        );
    END IF;

    SELECT p.id, p.full_name, p.role, p.referral_code
    INTO v_profile
    FROM public.profiles p
    WHERE UPPER(COALESCE(p.referral_code, '')) = v_clean_code
    LIMIT 1;

    IF v_profile.id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'valid', true,
            'referrer_type', v_profile.role,
            'referrer_name', v_profile.full_name,
            'shop_name', null,
            'shop_id', null,
            'barber_id', null,
            'referrer_user_id', v_profile.id,
            'referral_code', v_profile.referral_code
        );
    END IF;

    RETURN jsonb_build_object('valid', false, 'message', 'Referral code not found. Please verify with your barber or shop owner.');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.apply_customer_referral(
    p_customer_id UUID,
    p_code TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_val JSONB;
BEGIN
    v_val := public.validate_referral_code(p_code);
    IF NOT (v_val->>'valid')::boolean THEN
        RETURN v_val;
    END IF;

    UPDATE public.profiles
    SET referred_by_code = v_val->>'referral_code',
        referred_by_id = (v_val->>'referrer_user_id')::uuid
    WHERE id = p_customer_id;

    INSERT INTO public.referrals (
        referral_code,
        referrer_type,
        referrer_user_id,
        barber_id,
        shop_id,
        customer_id,
        customer_name
    )
    SELECT
        v_val->>'referral_code',
        v_val->>'referrer_type',
        (v_val->>'referrer_user_id')::uuid,
        (v_val->>'barber_id')::uuid,
        (v_val->>'shop_id')::uuid,
        p_customer_id,
        (SELECT full_name FROM public.profiles WHERE id = p_customer_id);

    RETURN jsonb_build_object('success', true, 'info', v_val);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read referrals" ON public.referrals;
CREATE POLICY "Allow read referrals" ON public.referrals FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "Allow insert referrals" ON public.referrals;
CREATE POLICY "Allow insert referrals" ON public.referrals FOR INSERT TO authenticated, anon WITH CHECK (true);

-- ============================================================================
-- Stage J (20261128000001): Owner One-Time Shop Join Codes for Staff Switching
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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

CREATE TABLE IF NOT EXISTS public.staff_code_attempts (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    failed_count INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.staff_code_attempts ENABLE ROW LEVEL SECURITY;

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
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    IF p_shop_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_SHOP', 'message', 'Shop ID is required.');
    END IF;

    IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Only the shop owner or an administrator can create shop switch codes.');
    END IF;

    SELECT status INTO v_shop_status FROM public.shops WHERE id = p_shop_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Shop not found.');
    END IF;

    IF v_shop_status != 'approved' THEN
        RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_APPROVED', 'message', 'Only approved shops can generate staff switch codes.');
    END IF;

    IF p_valid_minutes IS NULL OR p_valid_minutes < 5 OR p_valid_minutes > 10080 THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_DURATION', 'message', 'Code validity must be between 5 minutes and 7 days.');
    END IF;

    IF v_staff_role NOT IN ('barber', 'senior_barber', 'manager', 'receptionist') THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_ROLE', 'message', 'Unsupported staff role.');
    END IF;

    IF v_label IS NOT NULL AND length(v_label) > 80 THEN
        v_label := substr(v_label, 1, 80);
    END IF;

    SELECT COUNT(*)
    INTO v_active_count
    FROM public.staff_join_codes
    WHERE shop_id = p_shop_id AND used_at IS NULL AND revoked_at IS NULL AND expires_at > v_now;

    IF v_active_count >= 10 THEN
        RETURN jsonb_build_object('success', false, 'error', 'MAX_ACTIVE_CODES', 'message', 'Maximum of 10 active codes reached for this shop. Revoke an unused code first.');
    END IF;

    LOOP
        v_attempt := v_attempt + 1;
        v_raw_code := '';

        WHILE length(v_raw_code) < 8 LOOP
            v_bytes := gen_random_bytes(16);
            FOR v_idx IN 0..15 LOOP
                EXIT WHEN length(v_raw_code) >= 8;
                v_byte := get_byte(v_bytes, v_idx);
                IF v_byte < 248 THEN
                    v_raw_code := v_raw_code || substr(v_alphabet, (v_byte % v_alphabet_len) + 1, 1);
                END IF;
            END LOOP;
        END LOOP;

        v_code_hash := encode(digest(v_raw_code, 'sha256'), 'hex');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.staff_join_codes WHERE code_hash = v_code_hash);

        IF v_attempt >= 5 THEN
            RETURN jsonb_build_object('success', false, 'error', 'GENERATION_FAILED', 'message', 'Could not generate a unique code. Please try again.');
        END IF;
    END LOOP;

    v_expires_at := v_now + make_interval(mins => p_valid_minutes);
    v_formatted_code := substr(v_raw_code, 1, 4) || '-' || substr(v_raw_code, 5, 4);

    INSERT INTO public.staff_join_codes (shop_id, created_by, code_hash, label, staff_role, expires_at)
    VALUES (p_shop_id, v_user_id, v_code_hash, v_label, v_staff_role, v_expires_at)
    RETURNING id INTO v_code_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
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
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    SELECT * INTO v_code_row FROM public.staff_join_codes WHERE id = p_code_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Join code not found.');
    END IF;

    IF NOT (public.is_shop_owner(v_code_row.shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Only the shop owner or an administrator can revoke this code.');
    END IF;

    IF v_code_row.used_at IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'ALREADY_USED', 'message', 'Used codes cannot be revoked.');
    END IF;

    IF v_code_row.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'ALREADY_REVOKED', 'message', 'This code has already been revoked.');
    END IF;

    UPDATE public.staff_join_codes SET revoked_at = v_now WHERE id = p_code_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_user_id,
        'STAFF_JOIN_CODE_REVOKED',
        'staff_join_codes',
        p_code_id::text,
        jsonb_build_object('shop_id', v_code_row.shop_id, 'staff_role', v_code_row.staff_role)
    );

    RETURN jsonb_build_object('success', true, 'id', p_code_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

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
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.', 'codes', '[]'::jsonb);
    END IF;

    IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Only the shop owner or an administrator can view join codes.', 'codes', '[]'::jsonb);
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

    RETURN jsonb_build_object('success', true, 'codes', v_codes);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions, pg_temp;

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
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in before redeeming a shop switch code.');
    END IF;

    INSERT INTO public.staff_code_attempts (user_id, failed_count, locked_until, updated_at)
    VALUES (v_user_id, 0, NULL, v_now)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_attempt FROM public.staff_code_attempts WHERE user_id = v_user_id FOR UPDATE;

    IF v_attempt.locked_until IS NOT NULL THEN
        IF v_attempt.locked_until > v_now THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'LOCKED',
                'message', 'Too many invalid attempts. Please try again in 15 minutes.',
                'locked_until', v_attempt.locked_until
            );
        ELSE
            v_attempt.failed_count := 0;
            v_attempt.locked_until := NULL;
            UPDATE public.staff_code_attempts SET failed_count = 0, locked_until = NULL, updated_at = v_now WHERE user_id = v_user_id;
        END IF;
    END IF;

    v_normalized := UPPER(REGEXP_REPLACE(COALESCE(p_code, ''), '[-\s]+', '', 'g'));

    IF length(v_normalized) != 8 THEN
        v_new_failed := COALESCE(v_attempt.failed_count, 0) + 1;
        v_locked_until := CASE WHEN v_new_failed >= 5 THEN v_now + INTERVAL '15 minutes' ELSE NULL END;
        UPDATE public.staff_code_attempts SET failed_count = v_new_failed, locked_until = v_locked_until, updated_at = v_now WHERE user_id = v_user_id;
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_CODE', 'message', 'Invalid, expired, or already used code.');
    END IF;

    v_code_hash := encode(digest(v_normalized, 'sha256'), 'hex');
    SELECT * INTO v_code_row FROM public.staff_join_codes WHERE code_hash = v_code_hash FOR UPDATE;

    IF NOT FOUND OR v_code_row.used_at IS NOT NULL OR v_code_row.revoked_at IS NOT NULL OR v_code_row.expires_at <= v_now THEN
        v_new_failed := COALESCE(v_attempt.failed_count, 0) + 1;
        v_locked_until := CASE WHEN v_new_failed >= 5 THEN v_now + INTERVAL '15 minutes' ELSE NULL END;
        UPDATE public.staff_code_attempts SET failed_count = v_new_failed, locked_until = v_locked_until, updated_at = v_now WHERE user_id = v_user_id;
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_CODE', 'message', 'Invalid, expired, or already used code.');
    END IF;

    SELECT id, name, status INTO v_new_shop FROM public.shops WHERE id = v_code_row.shop_id;
    IF NOT FOUND OR v_new_shop.status != 'approved' THEN
        RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_AVAILABLE', 'message', 'This shop is not currently available for switching.');
    END IF;

    IF EXISTS (SELECT 1 FROM public.shop_staff WHERE shop_id = v_code_row.shop_id AND user_id = v_user_id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'ALREADY_IN_SHOP', 'message', 'You are already a staff member of this shop.');
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.queue_entries qe
        JOIN public.barbers b ON b.id = qe.barber_id
        WHERE b.user_id = v_user_id AND qe.status = 'in_service'
    ) INTO v_has_in_service;

    IF v_has_in_service THEN
        RETURN jsonb_build_object('success', false, 'error', 'IN_SERVICE', 'message', 'Finish your current customer first');
    END IF;

    SELECT shop_id INTO v_old_shop_id
    FROM public.shop_staff
    WHERE user_id = v_user_id AND shop_id != v_code_row.shop_id
    ORDER BY created_at DESC LIMIT 1;

    DELETE FROM public.shop_staff WHERE user_id = v_user_id AND shop_id != v_code_row.shop_id;

    INSERT INTO public.shop_staff (shop_id, user_id, role)
    VALUES (v_code_row.shop_id, v_user_id, v_code_row.staff_role)
    ON CONFLICT (shop_id, user_id) DO UPDATE SET role = EXCLUDED.role;

    UPDATE public.barbers SET is_active = false
    WHERE user_id = v_user_id AND shop_id != v_code_row.shop_id AND is_active = true;

    SELECT full_name INTO v_staff_name FROM public.profiles WHERE id = v_user_id;
    v_staff_name := COALESCE(NULLIF(TRIM(COALESCE(v_staff_name, '')), ''), 'Barber');

    SELECT id INTO v_existing_barber_id
    FROM public.barbers
    WHERE shop_id = v_code_row.shop_id AND user_id = v_user_id
    ORDER BY created_at ASC LIMIT 1;

    IF v_existing_barber_id IS NOT NULL THEN
        UPDATE public.barbers
        SET is_active = true, name = COALESCE(NULLIF(TRIM(COALESCE(name, '')), ''), v_staff_name)
        WHERE id = v_existing_barber_id;
    ELSE
        INSERT INTO public.barbers (shop_id, user_id, name, is_active)
        VALUES (v_code_row.shop_id, v_user_id, v_staff_name, true);
    END IF;

    UPDATE public.staff_join_codes SET used_at = v_now, used_by = v_user_id WHERE id = v_code_row.id;
    UPDATE public.staff_code_attempts SET failed_count = 0, locked_until = NULL, updated_at = v_now WHERE user_id = v_user_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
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
-- Stage K (20261128000002): Lock Down Referral System & RLS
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

DROP POLICY IF EXISTS "Allow read referrals" ON public.referrals;
DROP POLICY IF EXISTS "Allow insert referrals" ON public.referrals;
DROP POLICY IF EXISTS "referrals_select_policy" ON public.referrals;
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
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_INPUT', 'message', 'Customer ID and referral code are required.');
    END IF;

    SELECT id, full_name, referred_by_code
    INTO v_profile
    FROM public.profiles
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'PROFILE_NOT_FOUND', 'message', 'Customer profile not found.');
    END IF;

    IF v_profile.referred_by_code IS NOT NULL AND TRIM(v_profile.referred_by_code) != '' THEN
        RETURN jsonb_build_object('success', true, 'already_applied', true, 'referral_code', v_profile.referred_by_code);
    END IF;

    SELECT referral_code INTO v_existing_ref_code FROM public.referrals WHERE customer_id = p_user_id LIMIT 1;
    IF FOUND THEN
        RETURN jsonb_build_object('success', true, 'already_applied', true, 'referral_code', v_existing_ref_code);
    END IF;

    v_val := public.validate_referral_code(v_clean_code);
    IF NOT COALESCE((v_val->>'valid')::boolean, false) THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_CODE', 'message', COALESCE(v_val->>'message', 'Referral code not found.'));
    END IF;

    v_ref_code := COALESCE(NULLIF(TRIM(v_val->>'referral_code'), ''), UPPER(v_clean_code));
    v_referrer_user_id := NULLIF(v_val->>'referrer_user_id', '')::uuid;
    v_barber_id := NULLIF(v_val->>'barber_id', '')::uuid;
    v_shop_id := NULLIF(v_val->>'shop_id', '')::uuid;
    v_referrer_type := COALESCE(NULLIF(v_val->>'referrer_type', ''), 'staff');

    IF v_referrer_user_id = p_user_id THEN
        v_is_self_referral := true;
    ELSIF v_barber_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = v_barber_id AND b.user_id = p_user_id) THEN
        v_is_self_referral := true;
    ELSIF v_shop_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = v_shop_id AND s.owner_id = p_user_id) THEN
        v_is_self_referral := true;
    END IF;

    IF v_is_self_referral THEN
        RETURN jsonb_build_object('success', false, 'error', 'SELF_REFERRAL', 'message', 'You cannot apply your own referral code.');
    END IF;

    UPDATE public.profiles
    SET referred_by_code = v_ref_code,
        referred_by_id = v_referrer_user_id,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_user_id;

    INSERT INTO public.referrals (referral_code, referrer_type, referrer_user_id, barber_id, shop_id, customer_id, customer_name)
    VALUES (v_ref_code, v_referrer_type, v_referrer_user_id, v_barber_id, v_shop_id, p_user_id, v_profile.full_name)
    ON CONFLICT (customer_id) WHERE customer_id IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object('success', true, 'already_applied', false, 'referral_code', v_ref_code, 'info', v_val);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.apply_my_referral(p_code TEXT)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;
    RETURN public._apply_referral_for(v_user_id, p_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP FUNCTION IF EXISTS public.apply_customer_referral(UUID, TEXT);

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
        'customer'::user_role,
        v_name,
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        updated_at = timezone('utc'::text, now());

    v_referral_code := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'referral_code', '')), '');
    IF v_referral_code IS NOT NULL THEN
        BEGIN
            PERFORM public._apply_referral_for(NEW.id, v_referral_code);
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

