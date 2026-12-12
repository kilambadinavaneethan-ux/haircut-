-- QuickCut Platform - Customer Privacy Settings (Hide Name & Phone from Owner/Staff)
-- Migration: 20261212000002_customer_privacy_settings.sql

-- 1. Add privacy preference columns on public.profiles
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS hide_name_from_shop BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS hide_phone_from_shop BOOLEAN NOT NULL DEFAULT false;

-- 2. Allow authenticated users to update their own privacy flags (alongside profile fields)
REVOKE UPDATE ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE UPDATE (role) ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE ALL ON public.profiles FROM anon;
GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone, avatar_url, hide_name_from_shop, hide_phone_from_shop, updated_at)
    ON public.profiles TO authenticated;

-- 3. Tighten direct profiles SELECT policy so shop owners/staff cannot bypass privacy masking
--    via direct REST reads on public.profiles; queue & walk-in reads go through masked RPCs.
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
FOR SELECT USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
    OR EXISTS (
        SELECT 1 FROM public.shop_staff ss
        WHERE ss.user_id = profiles.id
          AND (public.is_shop_owner(ss.shop_id) OR public.is_shop_staff(ss.shop_id))
    )
);

-- 4. Update lookup_customer_by_code() to respect customer privacy flags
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
                'full_name', m.display_name,
                'phone', m.display_phone,
                'hide_name_from_shop', m.hide_name_from_shop,
                'hide_phone_from_shop', m.hide_phone_from_shop,
                'has_active_ticket', m.has_active_ticket
            )
            ORDER BY m.exact_rank ASC, m.display_name ASC, m.customer_code ASC
        ),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            p.id,
            p.customer_code,
            p.hide_name_from_shop,
            p.hide_phone_from_shop,
            CASE WHEN p.hide_name_from_shop THEN 'Private Customer' ELSE p.full_name END AS display_name,
            CASE WHEN p.hide_phone_from_shop THEN NULL ELSE p.phone END AS display_phone,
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
              OR (NOT p.hide_name_from_shop AND p.full_name ILIKE '%' || v_query || '%')
              OR (
                  NOT p.hide_phone_from_shop
                  AND LENGTH(v_digits) >= 4
                  AND REGEXP_REPLACE(COALESCE(p.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
              )
          )
        ORDER BY exact_rank ASC,
                 (CASE WHEN p.hide_name_from_shop THEN 'Private Customer' ELSE p.full_name END) ASC,
                 p.customer_code ASC
        LIMIT 8
    ) m;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) TO authenticated, service_role;

-- 5. Update add_walkin_customer() to avoid storing hidden customer name/phone on queue_entries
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
        SELECT id, full_name, phone, customer_code, hide_name_from_shop, hide_phone_from_shop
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

        v_final_name := CASE
            WHEN v_cust.hide_name_from_shop THEN 'Private Customer'
            ELSE COALESCE(NULLIF(TRIM(p_guest_name), ''), v_cust.full_name)
        END;
        v_final_phone := CASE
            WHEN v_cust.hide_phone_from_shop THEN NULL
            ELSE v_cust.phone
        END;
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

-- 6. Privacy-aware shop queue reader RPC for authorized shop owners and staff
CREATE OR REPLACE FUNCTION public.get_shop_queue_entries(
    p_shop_id UUID,
    p_statuses TEXT[] DEFAULT NULL,
    p_since TIMESTAMPTZ DEFAULT NULL,
    p_order_desc BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_is_admin BOOLEAN;
    v_results JSONB;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    v_is_admin := public.is_admin();

    IF p_shop_id IS NULL OR NOT (
        v_is_admin
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can view shop queue entries.';
    END IF;

    SELECT COALESCE(
        jsonb_agg(row_data.payload ORDER BY row_data.sort_desc_ts DESC, row_data.sort_asc_num ASC, row_data.sort_asc_ts ASC),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            CASE WHEN p_order_desc THEN COALESCE(qe.completed_at, qe.created_at) ELSE NULL::timestamptz END AS sort_desc_ts,
            CASE WHEN NOT p_order_desc THEN qe.queue_number ELSE 0 END AS sort_asc_num,
            CASE WHEN NOT p_order_desc THEN qe.created_at ELSE NULL::timestamptz END AS sort_asc_ts,
            jsonb_build_object(
                'id', qe.id,
                'shop_id', qe.shop_id,
                'customer_id', qe.customer_id,
                'barber_id', qe.barber_id,
                'service_id', qe.service_id,
                'guest_name', CASE
                    WHEN c.id IS NOT NULL AND c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                    ELSE qe.guest_name
                END,
                'guest_phone', CASE
                    WHEN c.id IS NOT NULL AND c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                    ELSE qe.guest_phone
                END,
                'queue_number', qe.queue_number,
                'status', qe.status,
                'qr_code_token', qe.qr_code_token,
                'checked_in_at', qe.checked_in_at,
                'called_at', qe.called_at,
                'completed_at', qe.completed_at,
                'is_walkin', qe.is_walkin,
                'is_billable', qe.is_billable,
                'platform_fee_inr', qe.platform_fee_inr,
                'queue_date', qe.queue_date,
                'created_at', qe.created_at,
                'updated_at', qe.updated_at,
                'service', CASE WHEN s.id IS NULL THEN NULL ELSE to_jsonb(s) END,
                'barber', CASE WHEN b.id IS NULL THEN NULL ELSE to_jsonb(b) END,
                'customer', CASE
                    WHEN c.id IS NULL THEN NULL
                    ELSE jsonb_build_object(
                        'id', c.id,
                        'role', c.role,
                        'full_name', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                            ELSE c.full_name
                        END,
                        'phone', CASE
                            WHEN c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.phone
                        END,
                        'avatar_url', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.avatar_url
                        END,
                        'customer_code', c.customer_code,
                        'hide_name_from_shop', c.hide_name_from_shop,
                        'hide_phone_from_shop', c.hide_phone_from_shop,
                        'created_at', c.created_at,
                        'updated_at', c.updated_at
                    )
                END
            ) AS payload
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON s.id = qe.service_id
        LEFT JOIN public.barbers b ON b.id = qe.barber_id
        LEFT JOIN public.profiles c ON c.id = qe.customer_id
        WHERE qe.shop_id = p_shop_id
          AND (p_statuses IS NULL OR qe.status::text = ANY(p_statuses))
          AND (
              p_since IS NULL
              OR qe.completed_at >= p_since
              OR (qe.completed_at IS NULL AND qe.created_at >= p_since)
          )
    ) row_data;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
