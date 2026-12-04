-- ==========================================================================
-- SECTION 6.5: COMPLETE REMOVAL OF PLATFORM FEE (Migration 20261024000001)
-- QuickCut operates with ZERO platform fees (â‚¹0 per service, â‚¹0 monthly subscription, â‚¹0 commission).
-- Barber shop owners and customers are never charged any platform fee.
-- ============================================================================

DROP TRIGGER IF EXISTS trg_compute_queue_entry_billable ON public.queue_entries;
DROP TRIGGER IF EXISTS trg_protect_fee_record_updates ON public.fee_records;

CREATE OR REPLACE FUNCTION public.fn_compute_queue_entry_billable()
RETURNS TRIGGER AS $$
BEGIN
    NEW.is_billable := false;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.complete_service_atomic(
    p_entry_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry not found.';
    END IF;

    v_shop_id := v_entry.shop_id;

    IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
        RAISE EXCEPTION 'Unauthorized to complete service for this shop.';
    END IF;

    IF v_entry.status = 'completed' THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'status', 'completed',
            'is_billable', false,
            'platform_fee_inr', 0.00,
            'already_completed', true
        );
    END IF;

    IF v_entry.status NOT IN ('in_service', 'waiting') THEN
        RAISE EXCEPTION 'Cannot complete ticket #% with status "%".', v_entry.queue_number, v_entry.status;
    END IF;

    UPDATE public.queue_entries
    SET status = 'completed',
        completed_at = timezone('utc'::text, now()),
        is_billable = false,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'status', 'completed',
        'is_billable', false,
        'platform_fee_inr', 0.00,
        'already_completed', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.generate_monthly_fee_record(
    p_shop_id UUID, 
    p_month TEXT
)
RETURNS UUID AS $$
BEGIN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.process_fee_payment(
    p_fee_record_id UUID,
    p_payment_method TEXT DEFAULT 'UPI',
    p_transaction_ref TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
BEGIN
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Platform fee is â‚¹0. No fee payment is required.',
        'status', 'zero_fee'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.dispute_fee_record(
    p_fee_record_id UUID,
    p_reason TEXT
)
RETURNS JSONB AS $$
BEGIN
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Platform fee system is deactivated. No fees to dispute.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.admin_adjust_fee_record(
    p_fee_record_id UUID,
    p_new_status fee_status,
    p_adjusted_amount NUMERIC(10, 2),
    p_admin_note TEXT
)
RETURNS JSONB AS $$
BEGIN
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Platform fee system is deactivated.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

ALTER TABLE public.fee_records ALTER COLUMN rate_per_service SET DEFAULT 0.00;

DO $$
BEGIN
    -- Only run legacy zero-fee cleanup if Stage L (platform_settings) has not been applied yet
    IF to_regclass('public.platform_settings') IS NULL THEN
        UPDATE public.fee_records
        SET amount = 0.00,
            rate_per_service = 0.00,
            status = 'waived',
            updated_at = timezone('utc'::text, now())
        WHERE status IN ('pending', 'disputed');

        UPDATE public.queue_entries
        SET is_billable = false
        WHERE is_billable = true;

        DELETE FROM public.notifications
        WHERE type = 'billing' OR title ILIKE '%fee%' OR message ILIKE '%billable%' OR message ILIKE '%platform fee%';
    END IF;
END $$;

-- ============================================================================
-- SECTION 6.6: QUEUE AGGREGATES, MULTI-BARBER WAIT TIME & SECURITY HARDENING (Migration 20261024000002)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_shops_queue_summary()
RETURNS TABLE (
    shop_id UUID,
    waiting_count BIGINT,
    in_service_count BIGINT,
    active_barbers_count BIGINT,
    estimated_wait_minutes BIGINT
) AS $$
BEGIN
    RETURN QUERY
    WITH active_barbers_per_shop AS (
        SELECT b.shop_id AS b_shop_id, COUNT(b.id)::BIGINT AS barber_count
        FROM public.barbers b
        WHERE b.is_active = true
        GROUP BY b.shop_id
    ),
    queue_counts AS (
        SELECT 
            qe.shop_id AS q_shop_id,
            COUNT(CASE WHEN qe.status = 'waiting' THEN 1 END)::BIGINT AS waiting_cnt,
            COUNT(CASE WHEN qe.status = 'in_service' THEN 1 END)::BIGINT AS in_service_cnt,
            COALESCE(SUM(s.avg_minutes), 0)::BIGINT AS total_duration
        FROM public.queue_entries qe
        JOIN public.services s ON qe.service_id = s.id
        WHERE qe.status IN ('waiting', 'in_service')
        GROUP BY qe.shop_id
    )
    SELECT 
        sh.id AS shop_id,
        COALESCE(qc.waiting_cnt, 0)::BIGINT AS waiting_count,
        COALESCE(qc.in_service_cnt, 0)::BIGINT AS in_service_count,
        GREATEST(COALESCE(ab.barber_count, 1), 1)::BIGINT AS active_barbers_count,
        (CEIL(COALESCE(qc.total_duration, 0)::NUMERIC / GREATEST(COALESCE(ab.barber_count, 1), 1)))::BIGINT AS estimated_wait_minutes
    FROM public.shops sh
    LEFT JOIN queue_counts qc ON sh.id = qc.q_shop_id
    LEFT JOIN active_barbers_per_shop ab ON sh.id = ab.b_shop_id
    WHERE sh.status = 'approved';
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_shops_queue_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shops_queue_summary() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_shop_id UUID;
    v_created_at TIMESTAMPTZ;
    v_status queue_status;
    v_active_barbers INTEGER := 1;
    v_total_wait_minutes INTEGER := 0;
    v_people_ahead INTEGER := 0;
    v_estimated_minutes INTEGER := 0;
BEGIN
    SELECT shop_id, created_at, status
    INTO v_shop_id, v_created_at, v_status
    FROM public.queue_entries
    WHERE id = target_queue_entry_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'status', 'not_found',
            'is_estimate', true
        );
    END IF;

    IF v_status != 'waiting' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'status', v_status,
            'is_estimate', true
        );
    END IF;

    SELECT GREATEST(COUNT(*), 1)
    INTO v_active_barbers
    FROM public.barbers
    WHERE shop_id = v_shop_id AND is_active = true;

    SELECT 
        COALESCE(SUM(s.avg_minutes), 0),
        COUNT(qe.id)
    INTO v_total_wait_minutes, v_people_ahead
    FROM public.queue_entries qe
    JOIN public.services s ON qe.service_id = s.id
    WHERE qe.shop_id = v_shop_id
      AND (
          (qe.status = 'waiting' AND qe.created_at < v_created_at)
          OR (qe.status = 'in_service')
      );

    v_estimated_minutes := CEIL(v_total_wait_minutes::NUMERIC / v_active_barbers);

    RETURN jsonb_build_object(
        'estimated_minutes', v_estimated_minutes,
        'people_ahead', v_people_ahead,
        'active_barbers', v_active_barbers,
        'status', 'waiting',
        'is_estimate', true,
        'disclaimer', 'Estimated wait time is dynamically calculated based on queue progress and active barbers.'
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_estimated_wait_time(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_estimated_wait_time(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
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

    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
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

REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.start_service_atomic(
    p_entry_id UUID,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
    v_existing_active_count INTEGER := 0;
    v_barber_count INTEGER := 0;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry not found.';
    END IF;

    v_shop_id := v_entry.shop_id;

    IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
        RAISE EXCEPTION 'Unauthorized to start service for this shop.';
    END IF;

    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'Cannot start service: Ticket #% is already "%".', v_entry.queue_number, v_entry.status;
    END IF;

    SELECT COUNT(*) INTO v_barber_count FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true;

    IF p_barber_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.barbers 
            WHERE id = p_barber_id AND shop_id = v_shop_id AND is_active = true
        ) THEN
            RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
        END IF;

        SELECT COUNT(*) INTO v_existing_active_count
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND barber_id = p_barber_id
          AND status = 'in_service';
        
        IF v_existing_active_count > 0 THEN
            RAISE EXCEPTION 'This barber already has an active client in service.';
        END IF;
    ELSE
        SELECT COUNT(*) INTO v_existing_active_count
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND status = 'in_service';

        IF v_existing_active_count >= GREATEST(v_barber_count, 1) THEN
            RAISE EXCEPTION 'All chairs in this shop are currently occupied with active clients.';
        END IF;
    END IF;

    UPDATE public.queue_entries
    SET status = 'in_service',
        called_at = timezone('utc'::text, now()),
        barber_id = COALESCE(p_barber_id, barber_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'status', 'in_service',
        'queue_number', v_entry.queue_number
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.start_service_atomic(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_service_atomic(UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_policy" ON public.audit_logs
FOR INSERT WITH CHECK (
    public.is_admin()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_shop_status ON public.support_tickets(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON public.audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_queue_entries_wait_calc ON public.queue_entries(shop_id, status, created_at);

-- ============================================================================
-- SECTION 6.7: QR HARDENING, QUEUE JOIN DEFENSE-IN-DEPTH & PRIVACY ISOLATION
-- (Migration 20261024000003)
-- ============================================================================

-- 1. SEC-09: Defense-in-Depth Validation in join_queue() RPC
CREATE OR REPLACE FUNCTION public.join_queue(
    p_shop_id UUID,
    p_service_id UUID,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_new_id UUID;
    v_queue_number INTEGER;
    v_qr_token UUID;
    v_shop_status shop_status;
    v_is_paused BOOLEAN;
    v_shop_tz TEXT;
BEGIN
    -- 1a. Authentication validation
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required to join queue.';
    END IF;

    -- 1b. Customer profile existence check
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'Customer profile does not exist. Please complete profile setup.';
    END IF;

    -- 1c. Shop existence, approval status & queue paused state
    SELECT status, is_queue_paused, COALESCE(timezone, 'Asia/Kolkata')
    INTO v_shop_status, v_is_paused, v_shop_tz
    FROM public.shops
    WHERE id = p_shop_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target barber shop does not exist.';
    END IF;

    IF v_shop_status != 'approved' THEN
        RAISE EXCEPTION 'Cannot join queue: Barber shop is not active or approved.';
    END IF;

    IF v_is_paused THEN
        RAISE EXCEPTION 'This barber shop has temporarily paused incoming queue entries.';
    END IF;

    -- 1d. Service belongs to selected shop and is active
    IF NOT EXISTS (
        SELECT 1 FROM public.services 
        WHERE id = p_service_id AND shop_id = p_shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected service does not belong to this shop or is inactive.';
    END IF;

    -- 1e. Barber belongs to selected shop and is active (if specified)
    IF p_barber_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.barbers 
        WHERE id = p_barber_id AND shop_id = p_shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
    END IF;

    -- 1f. Invariant: Only ONE active ticket per customer globally
    IF EXISTS (
        SELECT 1 FROM public.queue_entries
        WHERE customer_id = auth.uid()
          AND status IN ('waiting', 'in_service')
    ) THEN
        RAISE EXCEPTION 'Customer already holds an active queue ticket across the platform.';
    END IF;

    -- 1g. Atomic insert (queue number and QR token generated by server)
    INSERT INTO public.queue_entries (
        shop_id,
        customer_id,
        service_id,
        barber_id,
        is_walkin,
        status
    )
    VALUES (
        p_shop_id,
        auth.uid(),
        p_service_id,
        p_barber_id,
        false,
        'waiting'
    )
    RETURNING id, queue_number, qr_code_token INTO v_new_id, v_queue_number, v_qr_token;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', v_new_id,
        'queue_number', v_queue_number,
        'qr_token', v_qr_token
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.join_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_queue(UUID, UUID, UUID) TO authenticated, service_role;

-- 2. SEC-08: Cryptographic QR Check-in Hardening (verify_qr_checkin)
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

    -- Caller authorization check
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_admin OR v_is_staff OR v_is_owner) THEN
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

-- 3. SEC-10: Complete Customer Data Isolation (queue_entries_select_policy)
DROP POLICY IF EXISTS "queue_entries_select_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_select_policy" ON public.queue_entries
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR customer_id = auth.uid()
);

-- 4. SEC-11: Multi-Barber Waiting Time Calculation Enhancement (Discrete Multi-Server Simulation)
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
    
    -- Discrete server channel arrays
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
    -- 1. Load target queue entry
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

    -- 2. Fetch active barbers for this shop
    SELECT array_agg(id)
    INTO v_barber_ids
    FROM public.barbers
    WHERE shop_id = v_shop_id AND is_active = true;

    v_num_channels := COALESCE(array_length(v_barber_ids, 1), 0);
    v_active_barber_count := v_num_channels;

    -- Edge case: Zero active barbers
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

    -- 3. Initialize server channel timelines to 0 minutes
    FOR i IN 1..v_num_channels LOOP
        v_timelines[i] := 0;
    END LOOP;

    -- 4. Step 1: Initialize barber availability from active in-service entries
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

    -- 5. Step 2: Process waiting entries ahead in deterministic FIFO order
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

    -- 6. Step 3: Determine target wait time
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

REVOKE ALL ON FUNCTION public.get_estimated_wait_time(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_estimated_wait_time(UUID) TO anon, authenticated, service_role;

