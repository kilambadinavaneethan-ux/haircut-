-- QuickCut Platform - Editable Commission Settings, Monthly Statements, and Admin Role RPC
-- Migration: 20261129000001_platform_commission_and_admin_roles.sql
-- Self-contained and idempotent for Supabase SQL Editor or CLI migrations.

-- ============================================================================
-- 1. Columns & Indexes for Per-Service Commission Tracking & Statements
-- ============================================================================

ALTER TABLE public.queue_entries
    ADD COLUMN IF NOT EXISTS platform_fee_inr NUMERIC(10, 2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.fee_records
    ADD COLUMN IF NOT EXISTS admin_note TEXT;

ALTER TABLE public.fee_records
    ALTER COLUMN disputed_until SET DEFAULT (timezone('utc'::text, now()) + INTERVAL '7 days');

CREATE INDEX IF NOT EXISTS idx_queue_entries_shop_status_completed
    ON public.queue_entries(shop_id, status, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_queue_entries_completed_at
    ON public.queue_entries(completed_at DESC)
    WHERE status = 'completed';

CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
    ON public.audit_logs(action, created_at DESC);

-- ============================================================================
-- 2. Global Platform Commission Settings Table (Singleton Row id = 1)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    commission_type TEXT NOT NULL DEFAULT 'flat' CHECK (commission_type IN ('flat', 'percent')),
    commission_value NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (commission_value >= 0),
    reason TEXT,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_platform_commission_caps CHECK (
        (commission_type = 'flat' AND commission_value <= 100.00)
        OR (commission_type = 'percent' AND commission_value <= 25.00)
    )
);

INSERT INTO public.platform_settings (id, commission_type, commission_value, reason)
VALUES (1, 'flat', 0.00, 'Initial default rate')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_settings_select_policy" ON public.platform_settings;
CREATE POLICY "platform_settings_select_policy" ON public.platform_settings
    FOR SELECT USING (true);

REVOKE ALL ON public.platform_settings FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.platform_settings FROM anon, authenticated;
GRANT SELECT ON public.platform_settings TO anon, authenticated, service_role;

-- ============================================================================
-- 3. Authoritative Commission Calculator Helper (SQL parity with TypeScript)
-- ============================================================================

CREATE OR REPLACE FUNCTION public._calculate_commission_amount(
    p_service_price NUMERIC,
    p_commission_type TEXT,
    p_commission_value NUMERIC
)
RETURNS NUMERIC AS $$
DECLARE
    v_price NUMERIC(10, 2) := GREATEST(COALESCE(p_service_price, 0), 0);
    v_val NUMERIC(10, 2) := GREATEST(COALESCE(p_commission_value, 0), 0);
BEGIN
    IF v_val <= 0 THEN
        RETURN 0.00;
    END IF;

    IF p_commission_type = 'percent' THEN
        RETURN ROUND((v_price * v_val) / 100.0, 2);
    END IF;

    -- Default: flat Rs per service
    RETURN ROUND(v_val, 2);
END;
$$ LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public._calculate_commission_amount(NUMERIC, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._calculate_commission_amount(NUMERIC, TEXT, NUMERIC) TO anon, authenticated, service_role;

-- ============================================================================
-- 4. Queue Entry Completion & Protection (Snapshot Fee at Completion Only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_protect_queue_entry_updates()
RETURNS TRIGGER AS $$
DECLARE
    v_is_admin BOOLEAN;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_customer BOOLEAN;
    v_comm_type TEXT := 'flat';
    v_comm_value NUMERIC(10, 2) := 0.00;
    v_service_price NUMERIC(10, 2) := 0.00;
    v_fee NUMERIC(10, 2) := 0.00;
BEGIN
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(OLD.shop_id);
    v_is_owner := public.is_shop_owner(OLD.shop_id);
    v_is_customer := (auth.uid() = OLD.customer_id);

    -- Terminal state protection
    IF OLD.status IN ('completed', 'cancelled', 'no_show') AND NEW.status != OLD.status THEN
        IF NOT v_is_admin THEN
            RAISE EXCEPTION 'Ticket #% is in terminal state "%" and cannot be modified.', OLD.queue_number, OLD.status;
        END IF;
    END IF;

    -- Customer update restrictions: customers can ONLY cancel waiting tickets
    IF v_is_customer AND NOT (v_is_admin OR v_is_staff OR v_is_owner) THEN
        IF NEW.status != OLD.status THEN
            IF NOT (OLD.status = 'waiting' AND NEW.status = 'cancelled') THEN
                RAISE EXCEPTION 'Customers can only cancel a waiting queue ticket.';
            END IF;
        END IF;

        NEW.queue_number := OLD.queue_number;
        NEW.queue_date := OLD.queue_date;
        NEW.shop_id := OLD.shop_id;
        NEW.service_id := OLD.service_id;
        NEW.barber_id := OLD.barber_id;
        NEW.is_walkin := OLD.is_walkin;
        NEW.is_billable := OLD.is_billable;
        NEW.platform_fee_inr := OLD.platform_fee_inr;
        NEW.completed_at := OLD.completed_at;
        NEW.called_at := OLD.called_at;
        NEW.checked_in_at := OLD.checked_in_at;
        NEW.qr_code_token := OLD.qr_code_token;
    END IF;

    -- Lifecycle transition enforcement
    IF NEW.status != OLD.status AND NOT v_is_admin THEN
        IF OLD.status = 'waiting' AND NEW.status = 'completed' AND OLD.is_walkin = false THEN
            RAISE EXCEPTION 'Online ticket #% must be called in_service before completion.', OLD.queue_number;
        END IF;
    END IF;

    -- Automated trusted timestamps
    IF NEW.status = 'in_service' AND OLD.status != 'in_service' AND NEW.called_at IS NULL THEN
        NEW.called_at := timezone('utc'::text, now());
    END IF;

    IF NEW.status = 'completed' AND OLD.status != 'completed' AND NEW.completed_at IS NULL THEN
        NEW.completed_at := timezone('utc'::text, now());
    END IF;

    -- Commission snapshot: calculated only when transitioning into 'completed'
    -- Eligible only when app-booked (is_walkin = false, customer_id IS NOT NULL) and QR checked in.
    IF NEW.status = 'completed' AND OLD.status != 'completed' THEN
        IF COALESCE(NEW.is_walkin, false) = false
           AND NEW.checked_in_at IS NOT NULL
           AND NEW.customer_id IS NOT NULL THEN
            SELECT commission_type, commission_value
            INTO v_comm_type, v_comm_value
            FROM public.platform_settings
            WHERE id = 1;

            SELECT price INTO v_service_price
            FROM public.services
            WHERE id = NEW.service_id;

            v_fee := public._calculate_commission_amount(v_service_price, v_comm_type, v_comm_value);
            NEW.platform_fee_inr := v_fee;
            NEW.is_billable := (v_fee > 0);
        ELSE
            NEW.platform_fee_inr := 0.00;
            NEW.is_billable := false;
        END IF;
    ELSIF OLD.status = 'completed' AND NEW.status = 'completed' THEN
        -- Preserve historical fee snapshot on completed records
        IF NOT v_is_admin THEN
            NEW.platform_fee_inr := OLD.platform_fee_inr;
            NEW.is_billable := OLD.is_billable;
        END IF;
    ELSE
        NEW.platform_fee_inr := 0.00;
        NEW.is_billable := false;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_queue_entry_updates ON public.queue_entries;
CREATE TRIGGER trg_protect_queue_entry_updates
    BEFORE UPDATE ON public.queue_entries
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_protect_queue_entry_updates();

REVOKE ALL ON FUNCTION public.fn_protect_queue_entry_updates() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.complete_service_atomic(
    p_entry_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
    v_comm_type TEXT := 'flat';
    v_comm_value NUMERIC(10, 2) := 0.00;
    v_service_price NUMERIC(10, 2) := 0.00;
    v_fee NUMERIC(10, 2) := 0.00;
    v_is_billable BOOLEAN := false;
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
            'is_billable', v_entry.is_billable,
            'platform_fee_inr', v_entry.platform_fee_inr,
            'already_completed', true
        );
    END IF;

    IF v_entry.status NOT IN ('in_service', 'waiting') THEN
        RAISE EXCEPTION 'Cannot complete ticket #% with status "%".', v_entry.queue_number, v_entry.status;
    END IF;

    IF COALESCE(v_entry.is_walkin, false) = false
       AND v_entry.checked_in_at IS NOT NULL
       AND v_entry.customer_id IS NOT NULL THEN
        SELECT commission_type, commission_value
        INTO v_comm_type, v_comm_value
        FROM public.platform_settings
        WHERE id = 1;

        SELECT price INTO v_service_price
        FROM public.services
        WHERE id = v_entry.service_id;

        v_fee := public._calculate_commission_amount(v_service_price, v_comm_type, v_comm_value);
        v_is_billable := (v_fee > 0);
    END IF;

    UPDATE public.queue_entries
    SET status = 'completed',
        completed_at = timezone('utc'::text, now()),
        is_billable = v_is_billable,
        platform_fee_inr = v_fee,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'status', 'completed',
        'is_billable', v_is_billable,
        'platform_fee_inr', v_fee,
        'already_completed', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.complete_service_atomic(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_service_atomic(UUID) TO authenticated, service_role;

-- ============================================================================
-- 5. Platform Commission Settings RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_platform_settings()
RETURNS JSONB AS $$
DECLARE
    v_settings public.platform_settings%ROWTYPE;
    v_updated_by_name TEXT;
BEGIN
    SELECT * INTO v_settings
    FROM public.platform_settings
    WHERE id = 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'id', 1,
            'commission_type', 'flat',
            'commission_value', 0.00,
            'reason', 'Initial default rate',
            'updated_by', NULL,
            'updated_by_name', NULL,
            'updated_at', timezone('utc'::text, now())
        );
    END IF;

    IF v_settings.updated_by IS NOT NULL THEN
        SELECT full_name INTO v_updated_by_name
        FROM public.profiles
        WHERE id = v_settings.updated_by;
    END IF;

    RETURN jsonb_build_object(
        'id', v_settings.id,
        'commission_type', v_settings.commission_type,
        'commission_value', v_settings.commission_value,
        'reason', v_settings.reason,
        'updated_by', v_settings.updated_by,
        'updated_by_name', v_updated_by_name,
        'updated_at', v_settings.updated_at
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_platform_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_settings() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_platform_settings(
    p_commission_type TEXT,
    p_commission_value NUMERIC,
    p_reason TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_type TEXT := LOWER(TRIM(COALESCE(p_commission_type, '')));
    v_val NUMERIC(10, 2) := ROUND(COALESCE(p_commission_value, -1), 2);
    v_reason TEXT := TRIM(COALESCE(p_reason, ''));
    v_old_type TEXT := 'flat';
    v_old_val NUMERIC(10, 2) := 0.00;
    v_admin_name TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF v_user_id IS NULL THEN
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
            'message', 'Only platform administrators can update commission settings.'
        );
    END IF;

    IF v_type NOT IN ('flat', 'percent') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_TYPE',
            'message', 'Commission type must be flat or percent.'
        );
    END IF;

    IF v_val < 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_VALUE',
            'message', 'Commission value cannot be negative.'
        );
    END IF;

    IF v_type = 'flat' AND v_val > 100.00 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'VALUE_OUT_OF_RANGE',
            'message', 'Flat commission must be between Rs 0 and Rs 100.'
        );
    END IF;

    IF v_type = 'percent' AND v_val > 25.00 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'VALUE_OUT_OF_RANGE',
            'message', 'Percentage commission must be between 0% and 25%.'
        );
    END IF;

    IF LENGTH(v_reason) < 5 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'REASON_REQUIRED',
            'message', 'Reason for change must be at least 5 characters.'
        );
    END IF;

    SELECT commission_type, commission_value
    INTO v_old_type, v_old_val
    FROM public.platform_settings
    WHERE id = 1
    FOR UPDATE;

    INSERT INTO public.platform_settings (
        id, commission_type, commission_value, reason, updated_by, updated_at
    )
    VALUES (1, v_type, v_val, v_reason, v_user_id, v_now)
    ON CONFLICT (id) DO UPDATE
    SET commission_type = EXCLUDED.commission_type,
        commission_value = EXCLUDED.commission_value,
        reason = EXCLUDED.reason,
        updated_by = EXCLUDED.updated_by,
        updated_at = EXCLUDED.updated_at;

    SELECT full_name INTO v_admin_name
    FROM public.profiles
    WHERE id = v_user_id;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_user_id,
        'PLATFORM_COMMISSION_CHANGED',
        'platform_settings',
        '1',
        jsonb_build_object(
            'old_type', v_old_type,
            'old_value', v_old_val,
            'new_type', v_type,
            'new_value', v_val,
            'reason', v_reason,
            'updated_by_name', COALESCE(v_admin_name, 'Admin')
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'settings', jsonb_build_object(
            'id', 1,
            'commission_type', v_type,
            'commission_value', v_val,
            'reason', v_reason,
            'updated_by', v_user_id,
            'updated_by_name', v_admin_name,
            'updated_at', v_now
        )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.update_platform_settings(TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_platform_settings(TEXT, NUMERIC, TEXT) TO authenticated, service_role;

-- ============================================================================
-- 6. Commission Summary & Monthly Fee Statements RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_commission_summary(
    p_month TEXT DEFAULT NULL,
    p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_month TEXT := COALESCE(
        NULLIF(TRIM(COALESCE(p_month, '')), ''),
        to_char(timezone('Asia/Kolkata', now()), 'YYYY-MM')
    );
    v_total_commission NUMERIC(12, 2) := 0.00;
    v_billable_count INTEGER := 0;
    v_total_completed INTEGER := 0;
    v_collected NUMERIC(12, 2) := 0.00;
    v_pending NUMERIC(12, 2) := 0.00;
    v_waived NUMERIC(12, 2) := 0.00;
    v_disputed NUMERIC(12, 2) := 0.00;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF p_shop_id IS NULL THEN
        IF NOT public.is_admin() THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'UNAUTHORIZED',
                'message', 'Administrator privileges required.'
            );
        END IF;
    ELSE
        IF NOT (public.is_admin() OR public.is_shop_owner(p_shop_id)) THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'UNAUTHORIZED',
                'message', 'Unauthorized for this shop.'
            );
        END IF;
    END IF;

    IF v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_MONTH',
            'message', 'Month must be in YYYY-MM format.'
        );
    END IF;

    SELECT
        COALESCE(SUM(qe.platform_fee_inr), 0.00),
        COUNT(*) FILTER (WHERE qe.is_billable = true OR qe.platform_fee_inr > 0),
        COUNT(*)
    INTO v_total_commission, v_billable_count, v_total_completed
    FROM public.queue_entries qe
    JOIN public.shops s ON s.id = qe.shop_id
    WHERE qe.status = 'completed'
      AND qe.completed_at IS NOT NULL
      AND (p_shop_id IS NULL OR qe.shop_id = p_shop_id)
      AND to_char(timezone(COALESCE(s.timezone, 'Asia/Kolkata'), qe.completed_at), 'YYYY-MM') = v_month;

    SELECT
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0.00),
        COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0.00),
        COALESCE(SUM(amount) FILTER (WHERE status = 'waived'), 0.00),
        COALESCE(SUM(amount) FILTER (WHERE status = 'disputed'), 0.00)
    INTO v_collected, v_pending, v_waived, v_disputed
    FROM public.fee_records
    WHERE month = v_month
      AND (p_shop_id IS NULL OR shop_id = p_shop_id);

    RETURN jsonb_build_object(
        'success', true,
        'month', v_month,
        'total_commission', ROUND(v_total_commission, 2),
        'completed_billable_count', v_billable_count,
        'completed_total_count', v_total_completed,
        'collected_amount', ROUND(v_collected, 2),
        'pending_amount', ROUND(v_pending, 2),
        'waived_amount', ROUND(v_waived, 2),
        'disputed_amount', ROUND(v_disputed, 2)
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_commission_summary(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_commission_summary(TEXT, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.generate_fee_statements(
    p_month TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_month TEXT := TRIM(COALESCE(p_month, ''));
    v_shop RECORD;
    v_existing public.fee_records%ROWTYPE;
    v_rate NUMERIC(10, 2) := 0.00;
    v_generated INTEGER := 0;
    v_skipped INTEGER := 0;
BEGIN
    IF v_user_id IS NULL THEN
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
            'message', 'Only platform administrators can generate monthly statements.'
        );
    END IF;

    IF v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_MONTH',
            'message', 'Invalid month format. Expected YYYY-MM.'
        );
    END IF;

    SELECT CASE
        WHEN commission_type = 'flat' THEN commission_value
        ELSE 0.00
    END INTO v_rate
    FROM public.platform_settings
    WHERE id = 1;

    FOR v_shop IN
        SELECT
            s.id AS shop_id,
            COUNT(*) FILTER (WHERE qe.is_billable = true OR qe.platform_fee_inr > 0)::INTEGER AS billable_count,
            COALESCE(SUM(qe.platform_fee_inr), 0.00)::NUMERIC(10, 2) AS total_amount
        FROM public.shops s
        JOIN public.queue_entries qe ON qe.shop_id = s.id
        WHERE qe.status = 'completed'
          AND qe.completed_at IS NOT NULL
          AND to_char(timezone(COALESCE(s.timezone, 'Asia/Kolkata'), qe.completed_at), 'YYYY-MM') = v_month
        GROUP BY s.id
        HAVING COUNT(*) FILTER (WHERE qe.is_billable = true OR qe.platform_fee_inr > 0) > 0
            OR COALESCE(SUM(qe.platform_fee_inr), 0.00) > 0
    LOOP
        SELECT * INTO v_existing
        FROM public.fee_records
        WHERE shop_id = v_shop.shop_id AND month = v_month
        FOR UPDATE;

        IF FOUND AND v_existing.status IN ('paid', 'disputed', 'waived') THEN
            v_skipped := v_skipped + 1;
            CONTINUE;
        END IF;

        INSERT INTO public.fee_records (
            shop_id,
            month,
            billable_count,
            rate_per_service,
            amount,
            status,
            disputed_until
        )
        VALUES (
            v_shop.shop_id,
            v_month,
            v_shop.billable_count,
            COALESCE(v_rate, 0.00),
            v_shop.total_amount,
            'pending',
            timezone('utc'::text, now()) + INTERVAL '7 days'
        )
        ON CONFLICT (shop_id, month) DO UPDATE
        SET billable_count = EXCLUDED.billable_count,
            rate_per_service = EXCLUDED.rate_per_service,
            amount = EXCLUDED.amount,
            updated_at = timezone('utc'::text, now())
        WHERE public.fee_records.status NOT IN ('paid', 'disputed', 'waived');

        v_generated := v_generated + 1;
    END LOOP;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_user_id,
        'FEE_STATEMENTS_GENERATED',
        'fee_records',
        v_month,
        jsonb_build_object(
            'month', v_month,
            'generated_count', v_generated,
            'skipped_count', v_skipped
        ),
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object(
        'success', true,
        'month', v_month,
        'generated_count', v_generated,
        'skipped_count', v_skipped
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.generate_fee_statements(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_fee_statements(TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.adjust_fee_record(
    p_fee_record_id UUID,
    p_new_status TEXT,
    p_adjusted_amount NUMERIC DEFAULT NULL,
    p_admin_note TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_status TEXT := LOWER(TRIM(COALESCE(p_new_status, '')));
    v_note TEXT := NULLIF(TRIM(COALESCE(p_admin_note, '')), '');
    v_record public.fee_records%ROWTYPE;
    v_final_amount NUMERIC(10, 2);
BEGIN
    IF v_user_id IS NULL THEN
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
            'message', 'Only platform administrators can adjust statements.'
        );
    END IF;

    IF p_fee_record_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_RECORD',
            'message', 'Statement ID is required.'
        );
    END IF;

    IF v_status NOT IN ('pending', 'paid', 'waived', 'disputed') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_STATUS',
            'message', 'Invalid statement status.'
        );
    END IF;

    IF p_adjusted_amount IS NOT NULL THEN
        IF p_adjusted_amount < 0 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'INVALID_AMOUNT',
                'message', 'Adjusted amount cannot be negative.'
            );
        END IF;
        IF v_note IS NULL OR LENGTH(v_note) < 3 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'NOTE_REQUIRED',
                'message', 'A note (at least 3 characters) is required when adjusting the amount.'
            );
        END IF;
    END IF;

    SELECT * INTO v_record
    FROM public.fee_records
    WHERE id = p_fee_record_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'NOT_FOUND',
            'message', 'Fee statement not found.'
        );
    END IF;

    v_final_amount := COALESCE(ROUND(p_adjusted_amount, 2), v_record.amount);

    UPDATE public.fee_records
    SET status = v_status::fee_status,
        amount = v_final_amount,
        admin_note = COALESCE(v_note, admin_note),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_fee_record_id;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_user_id,
        'ADMIN_FEE_ADJUSTMENT',
        'fee_records',
        p_fee_record_id::text,
        jsonb_build_object(
            'shop_id', v_record.shop_id,
            'month', v_record.month,
            'old_status', v_record.status,
            'new_status', v_status,
            'old_amount', v_record.amount,
            'new_amount', v_final_amount,
            'note', v_note
        ),
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object(
        'success', true,
        'fee_record_id', p_fee_record_id,
        'status', v_status,
        'amount', v_final_amount,
        'admin_note', COALESCE(v_note, v_record.admin_note)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.adjust_fee_record(UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_fee_record(UUID, TEXT, NUMERIC, TEXT) TO authenticated, service_role;

-- ============================================================================
-- 7. Server-Authorized Admin Role Assignment RPC
-- ============================================================================

-- Remove legacy (UUID, user_role) overload from 20261023000002 so PostgREST resolves (UUID, TEXT) cleanly
DROP FUNCTION IF EXISTS public.admin_set_user_role(UUID, user_role);

CREATE OR REPLACE FUNCTION public.admin_set_user_role(
    p_user_id UUID,
    p_new_role TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_role TEXT := LOWER(TRIM(COALESCE(p_new_role, '')));
    v_profile public.profiles%ROWTYPE;
BEGIN
    IF v_caller_id IS NULL THEN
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
            'message', 'Only platform administrators can change account roles.'
        );
    END IF;

    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_USER',
            'message', 'Target user ID is required.'
        );
    END IF;

    IF v_role NOT IN ('customer', 'staff', 'owner', 'admin') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_ROLE',
            'message', 'Role must be customer, staff, owner, or admin.'
        );
    END IF;

    IF p_user_id = v_caller_id AND v_role != 'admin' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SELF_DEMOTION_BLOCKED',
            'message', 'You cannot remove your own admin role while signed in.'
        );
    END IF;

    SELECT * INTO v_profile
    FROM public.profiles
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'USER_NOT_FOUND',
            'message', 'Target user profile not found.'
        );
    END IF;

    UPDATE public.profiles
    SET role = v_role::user_role,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_user_id;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_caller_id,
        'PROFILE_ROLE_UPDATED',
        'profiles',
        p_user_id::text,
        jsonb_build_object(
            'user_name', v_profile.full_name,
            'old_role', v_profile.role,
            'new_role', v_role
        ),
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object(
        'success', true,
        'user_id', p_user_id,
        'old_role', v_profile.role,
        'new_role', v_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
