-- Trimly Razorpay Webhook Hub, Atomic Wallet Credits, Reconciliation & RBAC
-- Migration: 20261223000002_razorpay_webhook_hub_and_reconciliation.sql
--
-- Forward-only additive migration (68th migration). Preserves all existing tables,
-- data, RLS policies, foreign keys, wallet ledger integrity, and role permissions.
-- Reuses: payment_webhook_events, wallet_webhook_events, wallet_topups,
--         customer_wallets, wallet_ledger_entries, wallet_refunds, payment_orders,
--         financial_ledger, notifications, audit_logs, admin_role_permissions.

-- ============================================================================
-- 1. Admin RBAC Permissions for Webhook Control Center
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'webhooks.view'),
  ('super_admin', 'webhooks.retry'),
  ('super_admin', 'webhooks.reconcile'),
  ('super_admin', 'webhooks.configure'),
  ('finance_admin', 'webhooks.view'),
  ('finance_admin', 'webhooks.retry'),
  ('finance_admin', 'webhooks.reconcile'),
  ('support_admin', 'webhooks.view'),
  ('analytics_admin', 'webhooks.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. Singleton Webhook & Payment Control Settings (Signature Check Always ON)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.webhook_control_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  online_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  wallet_recharge_enabled BOOLEAN NOT NULL DEFAULT false,
  convenience_fee_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_reconciliation_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_retry_enabled BOOLEAN NOT NULL DEFAULT true,
  payment_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  admin_failure_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  max_retry_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_retry_attempts BETWEEN 1 AND 10),
  retry_backoff_minutes INTEGER[] NOT NULL DEFAULT ARRAY[1, 5, 15, 30, 60],
  retention_days INTEGER NOT NULL DEFAULT 90 CHECK (retention_days BETWEEN 30 AND 365),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.webhook_control_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.webhook_control_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.webhook_control_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.webhook_control_settings TO authenticated;
GRANT ALL ON TABLE public.webhook_control_settings TO service_role;

DROP POLICY IF EXISTS webhook_settings_admin_read ON public.webhook_control_settings;
CREATE POLICY webhook_settings_admin_read
  ON public.webhook_control_settings
  FOR SELECT TO authenticated
  USING (public.has_admin_permission('webhooks.view'));

-- ============================================================================
-- 3. Extend Existing Webhook Event Tables Additively
-- ============================================================================
ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'checkout' CHECK (source IN ('checkout', 'wallet_topup')),
  ADD COLUMN IF NOT EXISTS payment_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS refund_id TEXT,
  ADD COLUMN IF NOT EXISTS dispute_id TEXT,
  ADD COLUMN IF NOT EXISTS amount_paise INTEGER CHECK (amount_paise IS NULL OR amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'staging' CHECK (environment IN ('development', 'staging', 'production')),
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'processed'
    CHECK (processing_status IN (
      'received',
      'processing',
      'processed',
      'failed',
      'retry_pending',
      'duplicate',
      'ignored',
      'reconciliation_required'
    )),
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_failed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_retry_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS processing_duration_ms INTEGER CHECK (processing_duration_ms IS NULL OR processing_duration_ms >= 0),
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_pwe_status_retry
  ON public.payment_webhook_events(processing_status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_pwe_received_desc
  ON public.payment_webhook_events(received_at DESC);
CREATE INDEX IF NOT EXISTS idx_pwe_payment_id
  ON public.payment_webhook_events(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pwe_rzp_order_id
  ON public.payment_webhook_events(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

ALTER TABLE public.wallet_webhook_events
  ADD COLUMN IF NOT EXISTS payment_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS refund_id TEXT,
  ADD COLUMN IF NOT EXISTS dispute_id TEXT,
  ADD COLUMN IF NOT EXISTS amount_paise INTEGER CHECK (amount_paise IS NULL OR amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'staging' CHECK (environment IN ('development', 'staging', 'production')),
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'processed'
    CHECK (processing_status IN (
      'received',
      'processing',
      'processed',
      'failed',
      'retry_pending',
      'duplicate',
      'ignored',
      'reconciliation_required'
    )),
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_failed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_retry_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS processing_duration_ms INTEGER CHECK (processing_duration_ms IS NULL OR processing_duration_ms >= 0),
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_wwe_status_retry
  ON public.wallet_webhook_events(processing_status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_wwe_received_desc
  ON public.wallet_webhook_events(received_at DESC);
CREATE INDEX IF NOT EXISTS idx_wwe_payment_id
  ON public.wallet_webhook_events(payment_id) WHERE payment_id IS NOT NULL;

-- ============================================================================
-- 4. Disputes & Reconciliation Audit Tables (RLS Enabled)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payment_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id TEXT NOT NULL UNIQUE,
  payment_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'checkout' CHECK (source IN ('checkout', 'wallet_topup')),
  status TEXT NOT NULL CHECK (status IN ('open', 'under_review', 'won', 'lost', 'closed')),
  amount_paise INTEGER CHECK (amount_paise IS NULL OR amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  reason_code TEXT,
  environment TEXT NOT NULL DEFAULT 'staging' CHECK (environment IN ('development', 'staging', 'production')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.payment_reconciliation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_source TEXT NOT NULL DEFAULT 'scheduled' CHECK (trigger_source IN ('scheduled', 'manual', 'webhook')),
  status TEXT NOT NULL CHECK (status IN ('healthy', 'discrepancies_found', 'failed')),
  discrepancy_count INTEGER NOT NULL DEFAULT 0 CHECK (discrepancy_count >= 0),
  discrepancies JSONB NOT NULL DEFAULT '[]'::jsonb,
  checked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.payment_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_disputes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payment_reconciliation_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.payment_disputes TO authenticated;
GRANT SELECT ON TABLE public.payment_reconciliation_runs TO authenticated;
GRANT ALL ON TABLE public.payment_disputes TO service_role;
GRANT ALL ON TABLE public.payment_reconciliation_runs TO service_role;

DROP POLICY IF EXISTS payment_disputes_admin_read ON public.payment_disputes;
CREATE POLICY payment_disputes_admin_read ON public.payment_disputes
  FOR SELECT TO authenticated
  USING (public.has_admin_permission('webhooks.view') OR public.has_admin_permission('payments.view'));

DROP POLICY IF EXISTS payment_recon_admin_read ON public.payment_reconciliation_runs;
CREATE POLICY payment_recon_admin_read ON public.payment_reconciliation_runs
  FOR SELECT TO authenticated
  USING (public.has_admin_permission('webhooks.view') OR public.has_admin_permission('health.view'));

-- ============================================================================
-- 5. Atomic Webhook Claim & Completion RPCs (Service Role Only)
--    Distinguishes true duplicate vs concurrent vs recoverable failure!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.claim_webhook_event(
  p_source TEXT,
  p_event_id TEXT,
  p_event_type TEXT,
  p_payment_id TEXT DEFAULT NULL,
  p_order_id UUID DEFAULT NULL,
  p_razorpay_order_id TEXT DEFAULT NULL,
  p_refund_id TEXT DEFAULT NULL,
  p_dispute_id TEXT DEFAULT NULL,
  p_amount_paise INTEGER DEFAULT NULL,
  p_currency TEXT DEFAULT 'INR',
  p_environment TEXT DEFAULT 'staging',
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_env TEXT := CASE WHEN p_environment IN ('development', 'staging', 'production') THEN p_environment ELSE 'staging' END;
  v_existing_status TEXT;
  v_existing_updated TIMESTAMPTZ;
  v_existing_retries INTEGER;
  v_inserted BOOLEAN := false;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'service_role required for claim_webhook_event';
  END IF;

  IF p_event_id IS NULL OR length(trim(p_event_id)) = 0 THEN
    RAISE EXCEPTION 'Missing provider event_id';
  END IF;

  IF p_source = 'wallet_topup' THEN
    INSERT INTO public.wallet_webhook_events (
      provider, event_id, event_type, payment_id, razorpay_order_id,
      refund_id, dispute_id, amount_paise, currency, environment,
      processing_status, payload, received_at, updated_at
    )
    VALUES (
      'razorpay', trim(p_event_id), COALESCE(NULLIF(trim(p_event_type), ''), 'unknown'),
      p_payment_id, p_razorpay_order_id, p_refund_id, p_dispute_id,
      p_amount_paise, COALESCE(upper(trim(p_currency)), 'INR'), v_env,
      'processing', COALESCE(p_payload, '{}'::jsonb), v_now, v_now
    )
    ON CONFLICT (event_id) DO NOTHING;

    GET DIAGNOSTICS v_existing_retries = ROW_COUNT;
    v_inserted := (v_existing_retries > 0);
    IF v_inserted THEN
      RETURN jsonb_build_object('claim', 'claimed', 'retry_count', 0, 'event_id', trim(p_event_id));
    END IF;

    SELECT w.processing_status, w.updated_at, w.retry_count
    INTO v_existing_status, v_existing_updated, v_existing_retries
    FROM public.wallet_webhook_events w
    WHERE w.event_id = trim(p_event_id)
    FOR UPDATE;

    IF v_existing_status IN ('processed', 'ignored', 'duplicate') THEN
      RETURN jsonb_build_object('claim', 'duplicate', 'status', v_existing_status, 'event_id', trim(p_event_id));
    END IF;

    IF v_existing_status = 'processing' AND v_existing_updated > (v_now - interval '2 minutes') THEN
      RETURN jsonb_build_object('claim', 'in_progress', 'status', v_existing_status, 'event_id', trim(p_event_id));
    END IF;

    -- Recover failed, retry_pending, received, or stale (>2m) processing event
    UPDATE public.wallet_webhook_events
    SET processing_status = 'processing',
        last_retry_at = v_now,
        updated_at = v_now
    WHERE event_id = trim(p_event_id);

    RETURN jsonb_build_object('claim', 'claimed', 'retry_count', COALESCE(v_existing_retries, 0), 'recovered', true, 'event_id', trim(p_event_id));
  ELSE
    INSERT INTO public.payment_webhook_events (
      id, source, event_type, order_id, payment_id, razorpay_order_id,
      refund_id, dispute_id, amount_paise, currency, environment,
      processing_status, payload, received_at, processed_at, updated_at
    )
    VALUES (
      trim(p_event_id), 'checkout', COALESCE(NULLIF(trim(p_event_type), ''), 'unknown'),
      p_order_id, p_payment_id, p_razorpay_order_id, p_refund_id, p_dispute_id,
      p_amount_paise, COALESCE(upper(trim(p_currency)), 'INR'), v_env,
      'processing', COALESCE(p_payload, '{}'::jsonb), v_now, v_now, v_now
    )
    ON CONFLICT (id) DO NOTHING;

    GET DIAGNOSTICS v_existing_retries = ROW_COUNT;
    v_inserted := (v_existing_retries > 0);
    IF v_inserted THEN
      RETURN jsonb_build_object('claim', 'claimed', 'retry_count', 0, 'event_id', trim(p_event_id));
    END IF;

    SELECT e.processing_status, e.updated_at, e.retry_count
    INTO v_existing_status, v_existing_updated, v_existing_retries
    FROM public.payment_webhook_events e
    WHERE e.id = trim(p_event_id)
    FOR UPDATE;

    IF v_existing_status IN ('processed', 'ignored', 'duplicate') THEN
      RETURN jsonb_build_object('claim', 'duplicate', 'status', v_existing_status, 'event_id', trim(p_event_id));
    END IF;

    IF v_existing_status = 'processing' AND v_existing_updated > (v_now - interval '2 minutes') THEN
      RETURN jsonb_build_object('claim', 'in_progress', 'status', v_existing_status, 'event_id', trim(p_event_id));
    END IF;

    UPDATE public.payment_webhook_events
    SET processing_status = 'processing',
        last_retry_at = v_now,
        updated_at = v_now
    WHERE id = trim(p_event_id);

    RETURN jsonb_build_object('claim', 'claimed', 'retry_count', COALESCE(v_existing_retries, 0), 'recovered', true, 'event_id', trim(p_event_id));
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_webhook_event(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, JSONB) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_webhook_event(
  p_source TEXT,
  p_event_id TEXT,
  p_status TEXT,
  p_duration_ms INTEGER DEFAULT NULL,
  p_error TEXT DEFAULT NULL,
  p_schedule_retry BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_cfg public.webhook_control_settings%ROWTYPE;
  v_retries INTEGER := 0;
  v_backoff_min INTEGER := 5;
  v_final_status TEXT := p_status;
  v_next_retry TIMESTAMPTZ := NULL;
  v_clean_err TEXT := CASE WHEN p_error IS NULL THEN NULL ELSE left(p_error, 400) END;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'service_role required for complete_webhook_event';
  END IF;

  SELECT * INTO v_cfg FROM public.webhook_control_settings WHERE id = 1;

  IF p_source = 'wallet_topup' THEN
    SELECT retry_count INTO v_retries FROM public.wallet_webhook_events WHERE event_id = trim(p_event_id) FOR UPDATE;
  ELSE
    SELECT retry_count INTO v_retries FROM public.payment_webhook_events WHERE id = trim(p_event_id) FOR UPDATE;
  END IF;

  IF p_status = 'failed' AND p_schedule_retry AND COALESCE(v_cfg.auto_retry_enabled, true) THEN
    v_retries := COALESCE(v_retries, 0) + 1;
    IF v_retries <= COALESCE(v_cfg.max_retry_attempts, 5) THEN
      v_final_status := 'retry_pending';
      v_backoff_min := COALESCE(
        v_cfg.retry_backoff_minutes[LEAST(v_retries, array_length(v_cfg.retry_backoff_minutes, 1))],
        60
      );
      v_next_retry := v_now + make_interval(mins => v_backoff_min);
    ELSE
      v_final_status := 'reconciliation_required';
      v_next_retry := NULL;
    END IF;
  END IF;

  IF p_source = 'wallet_topup' THEN
    UPDATE public.wallet_webhook_events
    SET processing_status = v_final_status,
        retry_count = v_retries,
        next_retry_at = v_next_retry,
        first_failed_at = CASE WHEN v_final_status IN ('failed', 'retry_pending', 'reconciliation_required') THEN COALESCE(first_failed_at, v_now) ELSE first_failed_at END,
        processing_duration_ms = COALESCE(p_duration_ms, processing_duration_ms),
        error_message = CASE WHEN v_final_status IN ('processed', 'ignored', 'duplicate') THEN NULL ELSE v_clean_err END,
        processed_at = CASE WHEN v_final_status IN ('processed', 'ignored', 'duplicate') THEN v_now ELSE processed_at END,
        updated_at = v_now
    WHERE event_id = trim(p_event_id);
  ELSE
    UPDATE public.payment_webhook_events
    SET processing_status = v_final_status,
        retry_count = v_retries,
        next_retry_at = v_next_retry,
        first_failed_at = CASE WHEN v_final_status IN ('failed', 'retry_pending', 'reconciliation_required') THEN COALESCE(first_failed_at, v_now) ELSE first_failed_at END,
        processing_duration_ms = COALESCE(p_duration_ms, processing_duration_ms),
        error_message = CASE WHEN v_final_status IN ('processed', 'ignored', 'duplicate') THEN NULL ELSE v_clean_err END,
        processed_at = CASE WHEN v_final_status IN ('processed', 'ignored', 'duplicate') THEN v_now ELSE processed_at END,
        updated_at = v_now
    WHERE id = trim(p_event_id);
  END IF;

  IF v_final_status = 'reconciliation_required' AND COALESCE(v_cfg.admin_failure_alerts_enabled, true) THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
      NULL,
      'WEBHOOK_RETRIES_EXHAUSTED',
      CASE WHEN p_source = 'wallet_topup' THEN 'wallet_webhook_events' ELSE 'payment_webhook_events' END,
      trim(p_event_id),
      jsonb_build_object('retries', v_retries, 'error', v_clean_err)
    );
  END IF;

  RETURN jsonb_build_object(
    'event_id', trim(p_event_id),
    'status', v_final_status,
    'retry_count', v_retries,
    'next_retry_at', v_next_retry
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_webhook_event(TEXT, TEXT, TEXT, INTEGER, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_webhook_event(TEXT, TEXT, TEXT, INTEGER, TEXT, BOOLEAN) TO service_role;

-- ============================================================================
-- 6. Atomic Wallet Top-Up Credit & Refund RPCs (Single Transaction + FOR UPDATE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.credit_wallet_topup_atomic(
  p_topup_id UUID,
  p_payment_id TEXT,
  p_amount_paise INTEGER,
  p_currency TEXT DEFAULT 'INR',
  p_payment_method TEXT DEFAULT 'razorpay',
  p_razorpay_order_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_topup public.wallet_topups%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_idem TEXT;
  v_notify BOOLEAN := true;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'service_role required for credit_wallet_topup_atomic';
  END IF;

  SELECT * INTO v_topup FROM public.wallet_topups WHERE id = p_topup_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Top-up order not found';
  END IF;

  -- Strictly validate order ID, payment ID, currency, and exact amount in paise
  IF p_payment_id IS NULL OR length(trim(p_payment_id)) = 0 THEN
    RAISE EXCEPTION 'Missing payment_id';
  END IF;
  IF upper(COALESCE(p_currency, '')) <> 'INR' THEN
    RAISE EXCEPTION 'Currency mismatch: expected INR, got %', COALESCE(p_currency, 'NULL');
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 OR p_amount_paise <> v_topup.amount_paise THEN
    RAISE EXCEPTION 'Amount mismatch: expected %, got %', v_topup.amount_paise, COALESCE(p_amount_paise, -1);
  END IF;
  IF p_razorpay_order_id IS NOT NULL AND v_topup.razorpay_order_id IS DISTINCT FROM p_razorpay_order_id THEN
    RAISE EXCEPTION 'Order ID mismatch for top-up %', p_topup_id;
  END IF;

  -- Idempotency check: already captured with same payment
  IF v_topup.status = 'captured' THEN
    SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_topup.wallet_id;
    RETURN jsonb_build_object(
      'already_captured', true,
      'topup_id', v_topup.id,
      'cash_balance_paise', COALESCE(v_wallet.cash_paise, 0),
      'balance_after_paise', COALESCE(v_wallet.cash_paise, 0) + COALESCE(v_wallet.credits_paise, 0) + COALESCE(v_wallet.gift_card_paise, 0)
    );
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_topup.wallet_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found for top-up %', p_topup_id;
  END IF;

  v_idem := 'topup:' || v_topup.id::text;
  IF EXISTS (SELECT 1 FROM public.wallet_ledger_entries WHERE idempotency_key = v_idem) THEN
    UPDATE public.wallet_topups
    SET status = 'captured',
        razorpay_payment_id = COALESCE(razorpay_payment_id, p_payment_id),
        verified_at = COALESCE(verified_at, v_now),
        updated_at = v_now
    WHERE id = v_topup.id;

    RETURN jsonb_build_object(
      'already_captured', true,
      'topup_id', v_topup.id,
      'cash_balance_paise', v_wallet.cash_paise,
      'balance_after_paise', v_wallet.cash_paise + v_wallet.credits_paise + v_wallet.gift_card_paise
    );
  END IF;

  v_before := v_wallet.cash_paise + v_wallet.credits_paise + v_wallet.gift_card_paise;
  v_after := v_before + v_topup.amount_paise;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise, gift_card_component_paise,
    balance_before_paise, balance_after_paise,
    payment_method, payment_reference, idempotency_key, description, metadata
  )
  VALUES (
    v_wallet.id, v_topup.customer_id, 'topup_credit', 'credit', 'completed',
    v_topup.amount_paise, v_topup.amount_paise, 0, 0,
    v_before, v_after,
    COALESCE(NULLIF(trim(p_payment_method), ''), v_topup.payment_method, 'razorpay'),
    p_payment_id, v_idem, 'Wallet Recharge (Deposited Cash)',
    jsonb_build_object('topup_id', v_topup.id, 'razorpay_order_id', v_topup.razorpay_order_id, 'is_platform_revenue', false)
  );

  UPDATE public.customer_wallets
  SET cash_paise = cash_paise + v_topup.amount_paise,
      updated_at = v_now
  WHERE id = v_wallet.id;

  UPDATE public.wallet_topups
  SET status = 'captured',
      razorpay_payment_id = p_payment_id,
      payment_method = COALESCE(NULLIF(trim(p_payment_method), ''), payment_method),
      verified_at = v_now,
      updated_at = v_now
  WHERE id = v_topup.id;

  SELECT COALESCE(payment_notifications_enabled, true) INTO v_notify
  FROM public.webhook_control_settings WHERE id = 1;

  IF v_notify THEN
    INSERT INTO public.notifications (user_id, title, message, type, metadata)
    VALUES (
      v_topup.customer_id,
      'Trimly Wallet Credited',
      format('₹%s added to your Trimly Wallet.', (v_topup.amount_paise / 100.0)::text),
      'wallet_update',
      jsonb_build_object('event_key', 'wallet_topup:' || v_topup.id::text || ':captured', 'topup_id', v_topup.id, 'screen', 'wallet')
    )
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'already_captured', false,
    'topup_id', v_topup.id,
    'cash_balance_paise', v_wallet.cash_paise + v_topup.amount_paise,
    'balance_after_paise', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_topup_atomic(UUID, TEXT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_topup_atomic(UUID, TEXT, INTEGER, TEXT, TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.record_wallet_topup_refund_atomic(
  p_payment_id TEXT,
  p_refund_id TEXT,
  p_amount_paise INTEGER,
  p_refund_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_topup public.wallet_topups%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_prior_refunded INTEGER := 0;
  v_idem TEXT;
  v_before INTEGER;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'service_role required for record_wallet_topup_refund_atomic';
  END IF;

  SELECT * INTO v_topup FROM public.wallet_topups WHERE razorpay_payment_id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'topup_not_found');
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Invalid refund amount: %', COALESCE(p_amount_paise, -1);
  END IF;

  v_idem := 'topup_refund:' || trim(p_refund_id);
  IF EXISTS (SELECT 1 FROM public.wallet_ledger_entries WHERE idempotency_key = v_idem) THEN
    RETURN jsonb_build_object('matched', true, 'duplicate', true, 'refund_id', p_refund_id);
  END IF;

  SELECT COALESCE(SUM(amount_paise), 0)::int INTO v_prior_refunded
  FROM public.wallet_ledger_entries
  WHERE payment_reference = p_payment_id
    AND entry_type = 'reversal'
    AND direction = 'debit'
    AND status = 'completed';

  IF v_prior_refunded + p_amount_paise > v_topup.amount_paise THEN
    RAISE EXCEPTION 'Refund exceeds captured top-up amount (prior=%, new=%, captured=%)',
      v_prior_refunded, p_amount_paise, v_topup.amount_paise;
  END IF;

  IF p_refund_status = 'processed' THEN
    SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_topup.wallet_id FOR UPDATE;
    IF v_wallet.cash_paise < p_amount_paise THEN
      -- Cannot make wallet negative automatically — flag for Finance Admin reconciliation!
      RETURN jsonb_build_object(
        'matched', true,
        'reconciliation_required', true,
        'reason', 'insufficient_cash_balance_for_auto_reversal'
      );
    END IF;
    v_before := v_wallet.cash_paise + v_wallet.credits_paise + v_wallet.gift_card_paise;

    INSERT INTO public.wallet_ledger_entries (
      wallet_id, customer_id, entry_type, direction, status,
      amount_paise, cash_component_paise, credits_component_paise, gift_card_component_paise,
      balance_before_paise, balance_after_paise,
      payment_method, payment_reference, idempotency_key, description, metadata
    )
    VALUES (
      v_wallet.id, v_topup.customer_id, 'reversal', 'debit', 'completed',
      p_amount_paise, p_amount_paise, 0, 0,
      v_before, v_before - p_amount_paise,
      'razorpay_refund', p_payment_id, v_idem, 'Wallet Recharge Refund',
      jsonb_build_object('refund_id', p_refund_id, 'topup_id', v_topup.id)
    );

    UPDATE public.customer_wallets
    SET cash_paise = cash_paise - p_amount_paise, updated_at = v_now
    WHERE id = v_wallet.id;

    IF v_prior_refunded + p_amount_paise = v_topup.amount_paise THEN
      UPDATE public.wallet_topups SET status = 'refunded', updated_at = v_now WHERE id = v_topup.id;
    END IF;
  END IF;

  RETURN jsonb_build_object('matched', true, 'processed', p_refund_status = 'processed', 'refund_id', p_refund_id);
END;
$$;

REVOKE ALL ON FUNCTION public.record_wallet_topup_refund_atomic(TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_wallet_topup_refund_atomic(TEXT, TEXT, INTEGER, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.record_payment_dispute_event(
  p_dispute_id TEXT,
  p_payment_id TEXT,
  p_source TEXT,
  p_event_type TEXT,
  p_amount_paise INTEGER DEFAULT NULL,
  p_reason_code TEXT DEFAULT NULL,
  p_environment TEXT DEFAULT 'staging'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'service_role required for record_payment_dispute_event';
  END IF;

  v_status := CASE p_event_type
    WHEN 'payment.dispute.won' THEN 'won'
    WHEN 'payment.dispute.lost' THEN 'lost'
    WHEN 'payment.dispute.closed' THEN 'closed'
    WHEN 'payment.dispute.under_review' THEN 'under_review'
    ELSE 'open'
  END;

  INSERT INTO public.payment_disputes (
    dispute_id, payment_id, source, status, amount_paise, reason_code, environment, updated_at
  )
  VALUES (
    trim(p_dispute_id), trim(p_payment_id), p_source, v_status,
    p_amount_paise, p_reason_code, p_environment, timezone('utc'::text, now())
  )
  ON CONFLICT (dispute_id) DO UPDATE SET
    status = EXCLUDED.status,
    reason_code = COALESCE(EXCLUDED.reason_code, public.payment_disputes.reason_code),
    updated_at = timezone('utc'::text, now());

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    NULL,
    'PAYMENT_DISPUTE_' || upper(v_status),
    'payment_disputes',
    trim(p_dispute_id),
    jsonb_build_object('payment_id', p_payment_id, 'source', p_source, 'amount_paise', p_amount_paise)
  );

  RETURN jsonb_build_object('dispute_id', trim(p_dispute_id), 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.record_payment_dispute_event(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_dispute_event(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) TO service_role;

-- ============================================================================
-- 7. Admin Webhook Control Center RPCs (Strict Backend RBAC!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_admin_webhook_overview(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_since TIMESTAMPTZ := timezone('utc'::text, now()) - make_interval(days => GREATEST(1, LEAST(365, COALESCE(p_days, 30))));
  v_settings public.webhook_control_settings%ROWTYPE;
  v_total INTEGER := 0;
  v_processed INTEGER := 0;
  v_failed INTEGER := 0;
  v_duplicate INTEGER := 0;
  v_pending INTEGER := 0;
  v_recon_req INTEGER := 0;
  v_avg_ms NUMERIC := 0;
  v_last_received TIMESTAMPTZ;
  v_last_processed TIMESTAMPTZ;
  v_oldest_pending TIMESTAMPTZ;
  v_last_recon TIMESTAMPTZ;
  v_open_disputes INTEGER := 0;
  v_unresolved_recon INTEGER := 0;
  v_health TEXT;
BEGIN
  IF NOT public.has_admin_permission('webhooks.view') THEN
    RAISE EXCEPTION 'Access denied: webhook overview permission required.';
  END IF;

  SELECT * INTO v_settings FROM public.webhook_control_settings WHERE id = 1;

  WITH unified AS (
    SELECT processing_status, received_at, processed_at, processing_duration_ms
    FROM public.payment_webhook_events
    WHERE received_at >= v_since
    UNION ALL
    SELECT processing_status, received_at, processed_at, processing_duration_ms
    FROM public.wallet_webhook_events
    WHERE received_at >= v_since
  )
  SELECT
    COUNT(*)::int,
    COUNT(*) FILTER (WHERE processing_status = 'processed')::int,
    COUNT(*) FILTER (WHERE processing_status = 'failed')::int,
    COUNT(*) FILTER (WHERE processing_status = 'duplicate')::int,
    COUNT(*) FILTER (WHERE processing_status IN ('received', 'processing', 'retry_pending'))::int,
    COUNT(*) FILTER (WHERE processing_status = 'reconciliation_required')::int,
    COALESCE(ROUND(AVG(processing_duration_ms) FILTER (WHERE processing_duration_ms IS NOT NULL)), 0),
    MAX(received_at),
    MAX(processed_at) FILTER (WHERE processing_status = 'processed'),
    MIN(received_at) FILTER (WHERE processing_status IN ('received', 'processing', 'retry_pending'))
  INTO v_total, v_processed, v_failed, v_duplicate, v_pending, v_recon_req, v_avg_ms, v_last_received, v_last_processed, v_oldest_pending
  FROM unified;

  SELECT MAX(created_at), COALESCE((SELECT discrepancy_count FROM public.payment_reconciliation_runs ORDER BY created_at DESC LIMIT 1), 0)
  INTO v_last_recon, v_unresolved_recon
  FROM public.payment_reconciliation_runs;

  SELECT COUNT(*)::int INTO v_open_disputes FROM public.payment_disputes WHERE status IN ('open', 'under_review');

  -- Honest System Health: quiet period (0 events) is GREY (no traffic), NEVER a fake outage!
  v_health := CASE
    WHEN v_failed > 0 OR v_recon_req > 0 OR v_open_disputes > 0 THEN 'RED'
    WHEN v_pending > 0 AND v_oldest_pending < timezone('utc'::text, now()) - interval '15 minutes' THEN 'YELLOW'
    WHEN v_total = 0 THEN 'GREY'
    ELSE 'GREEN'
  END;

  RETURN jsonb_build_object(
    'health_status', v_health,
    'period_days', GREATEST(1, LEAST(365, COALESCE(p_days, 30))),
    'total_events', v_total,
    'processed_events', v_processed,
    'failed_events', v_failed,
    'duplicate_events', v_duplicate,
    'pending_events', v_pending,
    'reconciliation_required_events', v_recon_req,
    'unresolved_reconciliation_count', v_unresolved_recon,
    'open_disputes', v_open_disputes,
    'avg_processing_ms', v_avg_ms,
    'success_rate_percent', CASE WHEN v_total > 0 THEN ROUND(((v_processed + v_duplicate)::numeric / v_total) * 100, 1) ELSE NULL END,
    'last_received_at', v_last_received,
    'last_processed_at', v_last_processed,
    'oldest_pending_at', v_oldest_pending,
    'last_reconciliation_at', v_last_recon,
    'settings', to_jsonb(v_settings)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_webhook_overview(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_webhook_overview(INTEGER) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_admin_webhook_events(
  p_status TEXT DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_days INTEGER DEFAULT 30,
  p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_since TIMESTAMPTZ := timezone('utc'::text, now()) - make_interval(days => GREATEST(1, LEAST(365, COALESCE(p_days, 30))));
  v_search TEXT := NULLIF(lower(trim(COALESCE(p_search, ''))), '');
  v_rows JSONB;
BEGIN
  IF NOT public.has_admin_permission('webhooks.view') THEN
    RAISE EXCEPTION 'Access denied: webhooks.view permission required.';
  END IF;

  WITH unified AS (
    SELECT
      id AS event_id,
      'checkout'::text AS source,
      event_type,
      payment_id,
      razorpay_order_id,
      amount_paise,
      currency,
      environment,
      processing_status,
      retry_count,
      next_retry_at,
      first_failed_at,
      last_retry_at,
      processing_duration_ms,
      error_message,
      received_at,
      processed_at
    FROM public.payment_webhook_events
    WHERE received_at >= v_since
    UNION ALL
    SELECT
      event_id,
      'wallet_topup'::text AS source,
      event_type,
      payment_id,
      razorpay_order_id,
      amount_paise,
      currency,
      environment,
      processing_status,
      retry_count,
      next_retry_at,
      first_failed_at,
      last_retry_at,
      processing_duration_ms,
      error_message,
      received_at,
      processed_at
    FROM public.wallet_webhook_events
    WHERE received_at >= v_since
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.received_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT * FROM unified u
    WHERE (p_status IS NULL OR p_status = 'all' OR u.processing_status = p_status)
      AND (
        v_search IS NULL
        OR lower(COALESCE(u.event_id, '')) LIKE '%' || v_search || '%'
        OR lower(COALESCE(u.payment_id, '')) LIKE '%' || v_search || '%'
        OR lower(COALESCE(u.razorpay_order_id, '')) LIKE '%' || v_search || '%'
      )
    ORDER BY u.received_at DESC
    LIMIT LEAST(200, GREATEST(1, COALESCE(p_limit, 50)))
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_admin_webhook_events(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_admin_webhook_events(TEXT, TEXT, INTEGER, INTEGER) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_request_webhook_retry(
  p_source TEXT,
  p_event_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF NOT public.has_admin_permission('webhooks.retry') THEN
    RAISE EXCEPTION 'Access denied: webhooks.retry permission required.';
  END IF;

  IF p_source = 'wallet_topup' THEN
    UPDATE public.wallet_webhook_events
    SET processing_status = 'retry_pending',
        next_retry_at = v_now,
        last_retry_at = v_now,
        updated_at = v_now
    WHERE event_id = trim(p_event_id)
      AND processing_status IN ('failed', 'reconciliation_required', 'retry_pending');
  ELSE
    UPDATE public.payment_webhook_events
    SET processing_status = 'retry_pending',
        next_retry_at = v_now,
        last_retry_at = v_now,
        updated_at = v_now
    WHERE id = trim(p_event_id)
      AND processing_status IN ('failed', 'reconciliation_required', 'retry_pending');
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Webhook event not found or not retryable: %', p_event_id;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'ADMIN_WEBHOOK_RETRY_REQUESTED',
    CASE WHEN p_source = 'wallet_topup' THEN 'wallet_webhook_events' ELSE 'payment_webhook_events' END,
    trim(p_event_id),
    jsonb_build_object('source', p_source)
  );

  RETURN jsonb_build_object('success', true, 'event_id', trim(p_event_id), 'status', 'retry_pending');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_request_webhook_retry(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_request_webhook_retry(TEXT, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_update_webhook_settings(
  p_patch JSONB,
  p_reason TEXT DEFAULT 'Admin configuration update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prev public.webhook_control_settings%ROWTYPE;
  v_next public.webhook_control_settings%ROWTYPE;
  v_scope TEXT;
BEGIN
  IF NOT public.has_admin_permission('webhooks.configure') THEN
    RAISE EXCEPTION 'Access denied: Super Admin webhooks.configure permission required.';
  END IF;

  SELECT admin_scope INTO v_scope FROM public.profiles WHERE id = auth.uid();
  SELECT * INTO v_prev FROM public.webhook_control_settings WHERE id = 1 FOR UPDATE;

  UPDATE public.webhook_control_settings
  SET online_payments_enabled = COALESCE((p_patch->>'online_payments_enabled')::boolean, online_payments_enabled),
      wallet_recharge_enabled = COALESCE((p_patch->>'wallet_recharge_enabled')::boolean, wallet_recharge_enabled),
      convenience_fee_payments_enabled = COALESCE((p_patch->>'convenience_fee_payments_enabled')::boolean, convenience_fee_payments_enabled),
      auto_reconciliation_enabled = COALESCE((p_patch->>'auto_reconciliation_enabled')::boolean, auto_reconciliation_enabled),
      auto_retry_enabled = COALESCE((p_patch->>'auto_retry_enabled')::boolean, auto_retry_enabled),
      payment_notifications_enabled = COALESCE((p_patch->>'payment_notifications_enabled')::boolean, payment_notifications_enabled),
      admin_failure_alerts_enabled = COALESCE((p_patch->>'admin_failure_alerts_enabled')::boolean, admin_failure_alerts_enabled),
      maintenance_mode = COALESCE((p_patch->>'maintenance_mode')::boolean, maintenance_mode),
      max_retry_attempts = COALESCE((p_patch->>'max_retry_attempts')::integer, max_retry_attempts),
      retention_days = COALESCE((p_patch->>'retention_days')::integer, retention_days),
      updated_by = auth.uid(),
      updated_at = timezone('utc'::text, now())
  WHERE id = 1
  RETURNING * INTO v_next;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'WEBHOOK_SETTINGS_UPDATED',
    'webhook_control_settings',
    '1',
    jsonb_build_object(
      'admin_role', v_scope,
      'reason', left(COALESCE(NULLIF(trim(p_reason), ''), 'Admin update'), 240),
      'previous', to_jsonb(v_prev),
      'next', to_jsonb(v_next)
    )
  );

  RETURN to_jsonb(v_next);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_webhook_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_webhook_settings(JSONB, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.run_payment_reconciliation_audit(p_trigger TEXT DEFAULT 'manual')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_disc JSONB := '[]'::jsonb;
  v_cnt INTEGER;
  v_run_id UUID;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin'))
     AND NOT public.has_admin_permission('webhooks.reconcile') THEN
    RAISE EXCEPTION 'Access denied: webhooks.reconcile permission required.';
  END IF;

  -- 1. Captured wallet top-ups missing ledger credit
  SELECT COUNT(*)::int INTO v_cnt
  FROM public.wallet_topups t
  WHERE t.status = 'captured'
    AND NOT EXISTS (SELECT 1 FROM public.wallet_ledger_entries l WHERE l.idempotency_key = 'topup:' || t.id::text);
  IF v_cnt > 0 THEN
    v_disc := v_disc || jsonb_build_object('type', 'captured_topup_missing_ledger', 'count', v_cnt, 'severity', 'critical');
  END IF;

  -- 2. Stale pending payment orders (> 15 min)
  SELECT COUNT(*)::int INTO v_cnt
  FROM public.payment_orders po
  WHERE po.status = 'pending' AND po.created_at < timezone('utc'::text, now()) - interval '15 minutes';
  IF v_cnt > 0 THEN
    v_disc := v_disc || jsonb_build_object('type', 'stale_pending_orders', 'count', v_cnt, 'severity', 'warning');
  END IF;

  -- 3. Events stuck in failed / reconciliation_required
  SELECT COUNT(*)::int INTO v_cnt
  FROM (
    SELECT id FROM public.payment_webhook_events WHERE processing_status IN ('failed', 'reconciliation_required')
    UNION ALL
    SELECT event_id FROM public.wallet_webhook_events WHERE processing_status IN ('failed', 'reconciliation_required')
  ) f;
  IF v_cnt > 0 THEN
    v_disc := v_disc || jsonb_build_object('type', 'failed_or_exhausted_webhooks', 'count', v_cnt, 'severity', 'critical');
  END IF;

  -- 4. Duplicate payment_reference credits in wallet ledger
  SELECT COUNT(*)::int INTO v_cnt
  FROM (
    SELECT payment_reference FROM public.wallet_ledger_entries
    WHERE entry_type = 'topup_credit' AND payment_reference IS NOT NULL
    GROUP BY payment_reference HAVING COUNT(*) > 1
  ) dup;
  IF v_cnt > 0 THEN
    v_disc := v_disc || jsonb_build_object('type', 'duplicate_topup_credits', 'count', v_cnt, 'severity', 'critical');
  END IF;

  -- 5. Open payment disputes
  SELECT COUNT(*)::int INTO v_cnt FROM public.payment_disputes WHERE status IN ('open', 'under_review');
  IF v_cnt > 0 THEN
    v_disc := v_disc || jsonb_build_object('type', 'open_disputes', 'count', v_cnt, 'severity', 'warning');
  END IF;

  INSERT INTO public.payment_reconciliation_runs (trigger_source, status, discrepancy_count, discrepancies, checked_by)
  VALUES (
    CASE WHEN p_trigger IN ('scheduled', 'manual', 'webhook') THEN p_trigger ELSE 'manual' END,
    CASE WHEN jsonb_array_length(v_disc) = 0 THEN 'healthy' ELSE 'discrepancies_found' END,
    jsonb_array_length(v_disc),
    v_disc,
    auth.uid()
  )
  RETURNING id INTO v_run_id;

  RETURN jsonb_build_object(
    'run_id', v_run_id,
    'status', CASE WHEN jsonb_array_length(v_disc) = 0 THEN 'healthy' ELSE 'discrepancies_found' END,
    'discrepancy_count', jsonb_array_length(v_disc),
    'discrepancies', v_disc
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_payment_reconciliation_audit(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_payment_reconciliation_audit(TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
