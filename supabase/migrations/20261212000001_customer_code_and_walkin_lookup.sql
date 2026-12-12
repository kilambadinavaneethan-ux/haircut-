-- QuickCut Platform - Short Customer IDs (QC-XXXXXX) & Walk-In Customer Lookup
-- Migration: 20261212000001_customer_code_and_walkin_lookup.sql

-- 1. Add customer_code column and supporting indexes on public.profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS customer_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_customer_code
    ON public.profiles (UPPER(customer_code))
    WHERE customer_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_customer_role
    ON public.profiles (role)
    WHERE role = 'customer'::user_role;

-- 2. Unique QC-XXXXXX generator for customer accounts
CREATE OR REPLACE FUNCTION public.generate_unique_customer_code()
RETURNS TEXT AS $$
DECLARE
    v_candidate TEXT;
    v_attempts INTEGER := 0;
BEGIN
    LOOP
        v_attempts := v_attempts + 1;
        v_candidate := 'QC-' || LPAD((FLOOR(random() * 900000) + 100000)::INTEGER::TEXT, 6, '0');
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE UPPER(p.customer_code) = v_candidate
        );
        IF v_attempts >= 50 THEN
            v_candidate := 'QC-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 6));
            EXIT WHEN NOT EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE UPPER(p.customer_code) = v_candidate
            );
        END IF;
    END LOOP;

    RETURN v_candidate;
END;
$$ LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.generate_unique_customer_code() FROM PUBLIC, anon, authenticated;

-- 3. Trigger to auto-assign customer_code to every customer profile
CREATE OR REPLACE FUNCTION public.fn_assign_customer_code()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.customer_code IS NOT NULL THEN
        NEW.customer_code := UPPER(TRIM(NEW.customer_code));
    END IF;

    IF NEW.role = 'customer'::user_role AND (NEW.customer_code IS NULL OR NEW.customer_code = '') THEN
        NEW.customer_code := public.generate_unique_customer_code();
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.fn_assign_customer_code() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_assign_customer_code ON public.profiles;
CREATE TRIGGER trg_assign_customer_code
BEFORE INSERT OR UPDATE OF role, customer_code ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.fn_assign_customer_code();

-- 4. Backfill existing customers with QC-XXXXXX codes
UPDATE public.profiles
SET customer_code = public.generate_unique_customer_code()
WHERE role = 'customer'::user_role
  AND (customer_code IS NULL OR TRIM(customer_code) = '');

-- 5. Preserve linked customer_id on walk-in queue entries in fn_assign_queue_number
CREATE OR REPLACE FUNCTION public.fn_assign_queue_number()
RETURNS TRIGGER AS $$
DECLARE
    v_next_number INTEGER;
    v_shop_status shop_status;
    v_is_paused BOOLEAN;
    v_shop_tz TEXT;
    v_local_date DATE;
BEGIN
    -- 2a. Fetch shop status, paused state, and local timezone
    SELECT status, is_queue_paused, COALESCE(timezone, 'Asia/Kolkata')
    INTO v_shop_status, v_is_paused, v_shop_tz
    FROM public.shops
    WHERE id = NEW.shop_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target barber shop does not exist.';
    END IF;

    IF v_shop_status != 'approved' THEN
        RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.';
    END IF;

    -- Reject non-walkin joins if queue is paused
    IF v_is_paused AND NEW.is_walkin = false THEN
        RAISE EXCEPTION 'This barber shop has temporarily paused incoming queue entries.';
    END IF;

    -- 2b. Verify service belongs to shop and is active
    IF NOT EXISTS (
        SELECT 1 FROM public.services
        WHERE id = NEW.service_id AND shop_id = NEW.shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected service does not belong to this shop or is inactive.';
    END IF;

    -- 2c. Verify barber belongs to shop and is active (if specified)
    IF NEW.barber_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.barbers
        WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
    END IF;

    -- 2d. Invariant: Only ONE active ticket per customer across the platform
    IF NEW.customer_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.queue_entries
        WHERE customer_id = NEW.customer_id
          AND status IN ('waiting', 'in_service')
          AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    ) THEN
        RAISE EXCEPTION 'Customer already holds an active queue ticket across the platform.';
    END IF;

    -- 2e. Set queue_date based on shop's local timezone (never implicit session timezone or UTC)
    v_local_date := (timezone(v_shop_tz, now()))::DATE;
    NEW.queue_date := v_local_date;

    -- 2f. Atomic queue number generation via shop_daily_counters upsert
    INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
    VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE
    SET last_number = public.shop_daily_counters.last_number + 1
    RETURNING last_number INTO v_next_number;

    NEW.queue_number := v_next_number;

    -- 2g. Guarantee initial queue entry states
    NEW.status := 'waiting';
    NEW.is_billable := false;
    NEW.called_at := NULL;
    NEW.completed_at := NULL;
    NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
    NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now()));
    NEW.updated_at := timezone('utc'::text, now());

    IF NEW.is_walkin = true THEN
        NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
    ELSE
        NEW.checked_in_at := NULL; -- Online customers MUST verify via QR check-in
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.fn_assign_queue_number() FROM PUBLIC, anon, authenticated;

-- 6. Secure customer lookup RPC for authorized shop owners and staff
CREATE OR REPLACE FUNCTION public.lookup_customer_by_code(
    p_shop_id UUID,
    p_query TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_query TEXT;
    v_upper TEXT;
    v_code_query TEXT;
    v_digits TEXT;
    v_results JSONB;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can search customers.';
    END IF;

    v_query := TRIM(COALESCE(p_query, ''));
    IF LENGTH(v_query) < 2 THEN
        RETURN '[]'::jsonb;
    END IF;

    v_upper := UPPER(v_query);
    v_code_query := CASE WHEN v_upper LIKE 'QC-%' THEN v_upper ELSE 'QC-' || v_upper END;
    v_digits := REGEXP_REPLACE(v_query, '[^0-9]', '', 'g');

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', m.id,
                'customer_code', m.customer_code,
                'full_name', m.full_name,
                'phone', m.phone,
                'has_active_ticket', m.has_active_ticket
            )
            ORDER BY m.exact_rank ASC, m.full_name ASC
        ),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            p.id,
            p.customer_code,
            p.full_name,
            p.phone,
            EXISTS (
                SELECT 1 FROM public.queue_entries qe
                WHERE qe.customer_id = p.id
                  AND qe.status IN ('waiting', 'in_service')
            ) AS has_active_ticket,
            CASE
                WHEN UPPER(p.customer_code) IN (v_upper, v_code_query) THEN 0
                WHEN UPPER(p.customer_code) LIKE v_upper || '%'
                     OR (LENGTH(v_digits) >= 3 AND UPPER(p.customer_code) LIKE 'QC-' || v_digits || '%') THEN 1
                ELSE 2
            END AS exact_rank
        FROM public.profiles p
        WHERE p.role = 'customer'::user_role
          AND p.customer_code IS NOT NULL
          AND (
              UPPER(p.customer_code) = v_upper
              OR UPPER(p.customer_code) = v_code_query
              OR (LENGTH(v_upper) >= 4 AND UPPER(p.customer_code) LIKE v_upper || '%')
              OR (LENGTH(v_digits) >= 3 AND UPPER(p.customer_code) LIKE 'QC-' || v_digits || '%')
              OR p.full_name ILIKE '%' || v_query || '%'
              OR (
                  LENGTH(v_digits) >= 4
                  AND REGEXP_REPLACE(COALESCE(p.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
              )
          )
        ORDER BY exact_rank ASC, p.full_name ASC
        LIMIT 8
    ) m;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) TO authenticated, service_role;

-- 7. Server-verified walk-in addition RPC (supports registered customer_id or unregistered guest name)
CREATE OR REPLACE FUNCTION public.add_walkin_customer(
    p_shop_id UUID,
    p_service_id UUID,
    p_guest_name TEXT DEFAULT NULL,
    p_customer_id UUID DEFAULT NULL,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_cust RECORD;
    v_final_name TEXT;
    v_final_phone TEXT := NULL;
    v_new_id UUID;
    v_queue_number INTEGER;
    v_saved_customer_id UUID;
    v_saved_name TEXT;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can add walk-in customers.';
    END IF;

    IF p_customer_id IS NOT NULL THEN
        SELECT id, full_name, phone, customer_code
        INTO v_cust
        FROM public.profiles
        WHERE id = p_customer_id
          AND role = 'customer'::user_role;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Customer account not found for the selected Customer ID.';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.queue_entries
            WHERE customer_id = p_customer_id
              AND status IN ('waiting', 'in_service')
        ) THEN
            RAISE EXCEPTION 'This customer already holds an active queue ticket.';
        END IF;

        v_final_name := COALESCE(NULLIF(TRIM(p_guest_name), ''), v_cust.full_name);
        v_final_phone := v_cust.phone;
    ELSE
        v_final_name := TRIM(COALESCE(p_guest_name, ''));
        IF v_final_name = '' THEN
            RAISE EXCEPTION 'Please enter a customer name or select a Customer ID.';
        END IF;
        IF v_final_name !~* '\(walk-in\)$' THEN
            v_final_name := v_final_name || ' (Walk-in)';
        END IF;
    END IF;

    INSERT INTO public.queue_entries (
        shop_id,
        customer_id,
        service_id,
        barber_id,
        guest_name,
        guest_phone,
        is_walkin,
        is_billable,
        checked_in_at,
        status
    )
    VALUES (
        p_shop_id,
        p_customer_id,
        p_service_id,
        p_barber_id,
        v_final_name,
        v_final_phone,
        true,
        false,
        timezone('utc'::text, now()),
        'waiting'
    )
    RETURNING id, queue_number, customer_id, guest_name
    INTO v_new_id, v_queue_number, v_saved_customer_id, v_saved_name;

    RETURN jsonb_build_object(
        'success', true,
        'id', v_new_id,
        'queue_number', v_queue_number,
        'customer_id', v_saved_customer_id,
        'guest_name', v_saved_name
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.add_walkin_customer(UUID, UUID, TEXT, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_walkin_customer(UUID, UUID, TEXT, UUID, UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
