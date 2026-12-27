-- Trimly Wallet Notification Currency Formatting Fix
-- Migration: 20261227000006_fix_wallet_notification_currency_format.sql
--
-- Root cause:
--   20261223000002_razorpay_webhook_hub_and_reconciliation.sql line 530 used:
--     (v_topup.amount_paise / 100.0)::text
--   In PostgreSQL, dividing INTEGER by NUMERIC literal 100.0 produces NUMERIC with
--   16 trailing decimal places ("100.0000000000000000").
--
-- Fix:
--   1. Introduce pure integer-math helper public.format_inr_paise(INTEGER) using
--      Indian lakh/crore grouping and exact 2 decimal places (zero floats).
--   2. Preserve the EXACT existing credit_wallet_topup_atomic signature, defaults,
--      service_role authorization guard, order/amount validation, and idempotency,
--      changing ONLY the notification format call to public.format_inr_paise().
--
-- Does NOT modify wallet balances, ledger entries, or historical financial records.

BEGIN;

CREATE OR REPLACE FUNCTION public.format_inr_paise(p_paise INTEGER)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
DECLARE
  v_neg BOOLEAN := p_paise < 0;
  v_abs BIGINT := abs(p_paise::BIGINT);
  v_rupees BIGINT := v_abs / 100;
  v_rem INTEGER := (v_abs % 100)::INTEGER;
  v_str TEXT := v_rupees::TEXT;
  v_len INTEGER := length(v_str);
  v_head TEXT;
  v_grouped TEXT;
BEGIN
  IF v_len <= 3 THEN
    v_grouped := v_str;
  ELSE
    v_head := regexp_replace(substr(v_str, 1, v_len - 3), '(\d)(?=(\d\d)+$)', '\1,', 'g');
    v_grouped := v_head || ',' || substr(v_str, v_len - 2, 3);
  END IF;

  RETURN (CASE WHEN v_neg THEN '-' ELSE '' END)
    || '₹' || v_grouped || '.' || lpad(v_rem::TEXT, 2, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.format_inr_paise(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.format_inr_paise(INTEGER) TO authenticated, service_role;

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
      format('%s added to your Trimly Wallet.', public.format_inr_paise(v_topup.amount_paise)),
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

COMMIT;
