-- ============================================================================
-- SECTION 6.8: CUSTOMER PAYMENTS SUPPORT & STAFF AUDIT HARDENING
-- (Migration 20261024000004)
-- ============================================================================

ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS queue_entry_id UUID REFERENCES public.queue_entries(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_queue_entry ON public.payments(queue_entry_id);

DROP POLICY IF EXISTS "payments_select_policy" ON public.payments;
CREATE POLICY "payments_select_policy" ON public.payments
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR customer_id = auth.uid()
);

CREATE OR REPLACE FUNCTION public.log_staff_audit_event(
    p_action TEXT,
    p_entity_id TEXT,
    p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID;
    v_is_staff BOOLEAN := false;
    v_is_owner BOOLEAN := false;
    v_is_admin BOOLEAN := false;
    v_shop_id UUID;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required for audit logging.';
    END IF;

    v_is_admin := public.is_admin();

    -- Verify caller is authorized staff or owner for the target queue entry or shop
    IF NOT v_is_admin THEN
        BEGIN
            SELECT shop_id INTO v_shop_id
            FROM public.queue_entries
            WHERE id = p_entity_id::uuid;

            IF FOUND THEN
                v_is_staff := public.is_shop_staff(v_shop_id);
                v_is_owner := public.is_shop_owner(v_shop_id);
            ELSE
                -- Check if entity_id is directly a shop_id
                v_is_staff := public.is_shop_staff(p_entity_id::uuid);
                v_is_owner := public.is_shop_owner(p_entity_id::uuid);
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_is_staff := false;
            v_is_owner := false;
        END;

        IF NOT (v_is_staff OR v_is_owner) THEN
            RAISE EXCEPTION 'Unauthorized: Caller is not staff or owner for this entity.';
        END IF;
    END IF;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        entity_type,
        entity_id,
        payload,
        created_at
    )
    VALUES (
        v_user_id,
        p_action,
        'queue_entries',
        p_entity_id,
        p_payload,
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) TO authenticated, service_role;

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_policy" ON public.audit_logs
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.queue_entries qe
            WHERE qe.id::text = audit_logs.entity_id
              AND (public.is_shop_staff(qe.shop_id) OR public.is_shop_owner(qe.shop_id))
        )
    )
);

-- ============================================================================
-- SECTION 6.9: QR ERROR SANITIZATION & STORAGE BUCKET SECURITY
-- (Migration 20261024000005)
-- ============================================================================

-- 1. SEC-15 / Phase D: Sanitized verify_qr_checkin() RPC (No Customer Self-Check-in)
CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_tz TEXT;
    v_current_local_date DATE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
    v_is_service_role BOOLEAN;
    v_token_clean TEXT;
    v_json_payload JSONB;
    v_token_matched BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    -- Fetch shop timezone and local calendar date
    SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_shop_tz
    FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;

    -- Strict Authorisation Model:
    -- ONLY authorized shop staff, verified shop owner, platform administrator,
    -- or trusted service role may perform check-in.
    -- Customers (including the ticket holder) are NEVER authorized to verify themselves.
    v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;

    -- Expiration check: Ticket must be for current local date and within 24 hours
    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
        RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;

    -- Idempotent check: If already checked in, return success safely
    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    -- Status guard: Entry must be in waiting status
    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer in waiting status.';
    END IF;

    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN
        RAISE EXCEPTION 'Check-in token cannot be empty.';
    END IF;

    -- Cryptographic QR verification:
    -- Check if token is JSON payload from generateQueueQRPayload
    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    -- Check direct cryptographic random token match (UUID)
    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    -- Strictly reject queue number, partial match, or shop ID as proof of authenticity
    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    -- Record verified arrival check-in using trusted server database time
    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

-- 2. SEC-16: Storage Bucket Security & RLS Policies
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN

        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'avatars',
            'avatars',
            true,
            5242880,
            ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
        )
        ON CONFLICT (id) DO UPDATE SET
            public = true,
            file_size_limit = 5242880,
            allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'shop-assets',
            'shop-assets',
            true,
            5242880,
            ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
        )
        ON CONFLICT (id) DO UPDATE SET
            public = true,
            file_size_limit = 5242880,
            allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

        DROP POLICY IF EXISTS "avatars_public_select_policy" ON storage.objects;
        CREATE POLICY "avatars_public_select_policy" ON storage.objects
        FOR SELECT USING (bucket_id = 'avatars');

        DROP POLICY IF EXISTS "avatars_user_insert_policy" ON storage.objects;
        CREATE POLICY "avatars_user_insert_policy" ON storage.objects
        FOR INSERT WITH CHECK (
            bucket_id = 'avatars'
            AND (
                public.is_admin()
                OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
            )
        );

        DROP POLICY IF EXISTS "avatars_user_update_policy" ON storage.objects;
        CREATE POLICY "avatars_user_update_policy" ON storage.objects
        FOR UPDATE USING (
            bucket_id = 'avatars'
            AND (
                public.is_admin()
                OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
            )
        );

        DROP POLICY IF EXISTS "avatars_user_delete_policy" ON storage.objects;
        CREATE POLICY "avatars_user_delete_policy" ON storage.objects
        FOR DELETE USING (
            bucket_id = 'avatars'
            AND (
                public.is_admin()
                OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
            )
        );

        DROP POLICY IF EXISTS "shop_assets_public_select_policy" ON storage.objects;
        CREATE POLICY "shop_assets_public_select_policy" ON storage.objects
        FOR SELECT USING (bucket_id = 'shop-assets');

        DROP POLICY IF EXISTS "shop_assets_owner_insert_policy" ON storage.objects;
        CREATE POLICY "shop_assets_owner_insert_policy" ON storage.objects
        FOR INSERT WITH CHECK (
            bucket_id = 'shop-assets'
            AND (
                public.is_admin()
                OR (
                    auth.uid() IS NOT NULL
                    AND EXISTS (
                        SELECT 1 FROM public.shops
                        WHERE id::text = (storage.foldername(name))[1]
                          AND owner_id = auth.uid()
                    )
                )
            )
        );

        DROP POLICY IF EXISTS "shop_assets_owner_update_policy" ON storage.objects;
        CREATE POLICY "shop_assets_owner_update_policy" ON storage.objects
        FOR UPDATE USING (
            bucket_id = 'shop-assets'
            AND (
                public.is_admin()
                OR (
                    auth.uid() IS NOT NULL
                    AND EXISTS (
                        SELECT 1 FROM public.shops
                        WHERE id::text = (storage.foldername(name))[1]
                          AND owner_id = auth.uid()
                    )
                )
            )
        );

        DROP POLICY IF EXISTS "shop_assets_owner_delete_policy" ON storage.objects;
        CREATE POLICY "shop_assets_owner_delete_policy" ON storage.objects
        FOR DELETE USING (
            bucket_id = 'shop-assets'
            AND (
                public.is_admin()
                OR (
                    auth.uid() IS NOT NULL
                    AND EXISTS (
                        SELECT 1 FROM public.shops
                        WHERE id::text = (storage.foldername(name))[1]
                          AND owner_id = auth.uid()
                    )
                )
            )
        );

    END IF;
END $$;

-- ============================================================================
-- Stage H (20261024000007): Prevent Customer Self-Check-in & Discrete Multi-Server Sim
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_tz TEXT;
    v_current_local_date DATE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
    v_is_service_role BOOLEAN;
    v_token_clean TEXT;
    v_json_payload JSONB;
    v_token_matched BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_shop_tz
    FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;

    v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;

    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
        RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;

    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer in waiting status.';
    END IF;

    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN
        RAISE EXCEPTION 'Check-in token cannot be empty.';
    END IF;

    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_shop_id UUID;
    v_target_barber_id UUID;
    v_created_at TIMESTAMPTZ;
    v_status queue_status;
    v_active_barber_count INTEGER := 0;
    v_people_ahead INTEGER := 0;
    v_estimated_minutes INTEGER := 0;
    v_barber_ids UUID[];
    v_timelines INTEGER[];
    v_num_channels INTEGER := 0;
    v_rec RECORD;
    v_rem INTEGER;
    v_idx INTEGER;
    v_min_idx INTEGER;
    v_min_val INTEGER;
    v_target_channel_found BOOLEAN := false;
BEGIN
    SELECT shop_id, barber_id, created_at, status
    INTO v_shop_id, v_target_barber_id, v_created_at, v_status
    FROM public.queue_entries
    WHERE id = target_queue_entry_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', 'not_found',
            'is_estimate', true,
            'disclaimer', 'Queue entry not found.'
        );
    END IF;

    IF v_status != 'waiting' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', v_status,
            'is_estimate', true,
            'disclaimer', 'Entry is no longer waiting in line.'
        );
    END IF;

    SELECT array_agg(id)
    INTO v_barber_ids
    FROM public.barbers
    WHERE shop_id = v_shop_id AND is_active = true;

    v_num_channels := COALESCE(array_length(v_barber_ids, 1), 0);
    v_active_barber_count := v_num_channels;

    IF v_active_barber_count = 0 THEN
        SELECT COUNT(*)
        INTO v_people_ahead
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND status = 'waiting'
          AND (created_at < v_created_at OR (created_at = v_created_at AND id < target_queue_entry_id));

        RETURN jsonb_build_object(
            'estimated_minutes', -1,
            'people_ahead', v_people_ahead,
            'active_barbers', 0,
            'status', 'no_active_barbers',
            'is_estimate', true,
            'disclaimer', 'No active barbers are currently available at this shop.'
        );
    END IF;

    FOR i IN 1..v_num_channels LOOP
        v_timelines[i] := 0;
    END LOOP;

    FOR v_rec IN
        SELECT
            qe.id,
            qe.barber_id,
            qe.called_at,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status = 'in_service'
    LOOP
        v_rem := GREATEST(1, v_rec.avg_duration - FLOOR(GREATEST(0, EXTRACT(EPOCH FROM (now() - COALESCE(v_rec.called_at, v_rec.created_at))) / 60))::INTEGER);
        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rem;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rem;
        END IF;
    END LOOP;

    FOR v_rec IN
        SELECT
            qe.id,
            qe.barber_id,
            qe.queue_number,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status = 'waiting'
          AND (qe.created_at < v_created_at OR (qe.created_at = v_created_at AND qe.id < target_queue_entry_id))
        ORDER BY qe.created_at ASC, qe.queue_number ASC, qe.id ASC
    LOOP
        v_people_ahead := v_people_ahead + 1;
        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rec.avg_duration;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rec.avg_duration;
        END IF;
    END LOOP;

    IF v_target_barber_id IS NOT NULL THEN
        FOR i IN 1..v_num_channels LOOP
            IF v_barber_ids[i] = v_target_barber_id THEN
                v_estimated_minutes := v_timelines[i];
                v_target_channel_found := true;
                EXIT;
            END IF;
        END LOOP;

        IF NOT v_target_channel_found THEN
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                END IF;
            END LOOP;
            v_estimated_minutes := v_min_val;
        END IF;
    ELSE
        v_min_val := v_timelines[1];
        FOR i IN 2..v_num_channels LOOP
            IF v_timelines[i] < v_min_val THEN
                v_min_val := v_timelines[i];
            END IF;
        END LOOP;
        v_estimated_minutes := v_min_val;
    END IF;

    RETURN jsonb_build_object(
        'estimated_minutes', GREATEST(0, v_estimated_minutes),
        'people_ahead', v_people_ahead,
        'active_barbers', v_active_barber_count,
        'status', 'waiting',
        'is_estimate', true,
        'disclaimer', 'Estimated wait is approximate and dynamically calculated based on queue progress and active barbers.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

