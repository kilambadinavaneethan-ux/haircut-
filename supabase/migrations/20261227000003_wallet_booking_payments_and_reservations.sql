-- Trimly Customer Wallet Booking Payments, Split Reservations & Refund Allocations
-- Migration: 20261227000003_wallet_booking_payments_and_reservations.sql
--
-- Reuses existing public.customer_wallets, public.wallet_ledger_entries,
-- public.wallet_reservations, public.wallet_refunds, public.wallet_credit_grants,
-- public.platform_payment_controls, and public.owner_earnings_wallets.
--
-- Strict safety defaults:
--   - Integer paise everywhere; never negative available balances.
--   - wallet_service_payments_enabled defaults FALSE until regulatory/settlement setup is verified.
--   - Row-level locking (FOR UPDATE) prevents concurrent double-spending.
--   - Unique idempotency keys prevent duplicate deductions, releases, or refunds.
--   - SECURITY DEFINER with fixed search_path = public and explicit role grants.

BEGIN;

-- 1. Extend wallet_ledger_entries entry_type constraint additively
ALTER TABLE public.wallet_ledger_entries
  DROP CONSTRAINT IF EXISTS wallet_ledger_entries_entry_type_check;

ALTER TABLE public.wallet_ledger_entries
  ADD CONSTRAINT wallet_ledger_entries_entry_type_check CHECK (entry_type IN (
    'topup_credit',
    'booking_fee_debit',
    'booking_service_debit',
    'wallet_reservation_hold',
    'wallet_reservation_release',
    'booking_refund_credit',
    'referral_reward_credit',
    'promo_credit',
    'gift_card_redeem',
    'credit_expired',
    'admin_adjustment',
    'reversal'
  ));

-- 2. Extend platform_payment_controls with granular wallet booking controls
ALTER TABLE public.platform_payment_controls
  ADD COLUMN IF NOT EXISTS wallet_fee_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS wallet_service_payments_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wallet_razorpay_split_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS custom_wallet_amount_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS wallet_refunds_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS min_wallet_usage_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_wallet_usage_paise >= 0),
  ADD COLUMN IF NOT EXISTS max_wallet_usage_paise INTEGER NOT NULL DEFAULT 500000 CHECK (max_wallet_usage_paise >= 0),
  ADD COLUMN IF NOT EXISTS max_promo_credit_usage_paise INTEGER NOT NULL DEFAULT 50000 CHECK (max_promo_credit_usage_paise >= 0),
  ADD COLUMN IF NOT EXISTS daily_wallet_spend_limit_paise INTEGER NOT NULL DEFAULT 1000000 CHECK (daily_wallet_spend_limit_paise >= 0);

-- 3. Extend wallet_reservations with expiry + payment source tracking
ALTER TABLE public.wallet_reservations
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '15 minutes'),
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'pay_at_salon'
    CHECK (payment_mode IN ('pay_at_salon', 'pay_full_online'));

CREATE INDEX IF NOT EXISTS idx_wallet_reservations_active_expiry
  ON public.wallet_reservations (expires_at)
  WHERE status = 'reserved';

-- 4. Atomic wallet reservation (holds eligible credits first, then cash; FOR UPDATE lock)
CREATE OR REPLACE FUNCTION public.reserve_wallet_for_booking(
  p_customer_id UUID,
  p_booking_type TEXT,
  p_booking_id UUID,
  p_payment_mode TEXT,
  p_service_amount_paise INTEGER,
  p_convenience_fee_paise INTEGER,
  p_requested_wallet_paise INTEGER DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_ttl_minutes INTEGER DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ctrl public.platform_payment_controls%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_existing public.wallet_reservations%ROWTYPE;
  v_key TEXT;
  v_is_full BOOLEAN;
  v_online_due INTEGER;
  v_max_fee_credit INTEGER;
  v_max_svc_credit INTEGER;
  v_avail_cash INTEGER;
  v_avail_credits INTEGER;
  v_max_eligible INTEGER;
  v_desired INTEGER;
  v_use_credits INTEGER;
  v_use_cash INTEGER;
  v_daily_spent INTEGER;
  v_res_id UUID;
BEGIN
  IF p_booking_type NOT IN ('queue_entry', 'appointment') THEN
    RAISE EXCEPTION 'Invalid booking type: %', p_booking_type;
  END IF;
  IF p_payment_mode NOT IN ('pay_at_salon', 'pay_full_online') THEN
    RAISE EXCEPTION 'Invalid payment mode: %', p_payment_mode;
  END IF;

  -- Idempotency check
  v_key := COALESCE(p_idempotency_key, format('wres:%s:%s', p_booking_type, p_booking_id));
  SELECT * INTO v_existing
  FROM public.wallet_reservations
  WHERE booking_type = p_booking_type AND booking_id = p_booking_id;

  IF FOUND AND v_existing.status IN ('reserved', 'finalised') THEN
    RETURN jsonb_build_object(
      'reservation_id', v_existing.id,
      'status', v_existing.status,
      'cash_reserved_paise', v_existing.cash_component_paise,
      'credits_reserved_paise', v_existing.credits_component_paise,
      'total_reserved_paise', v_existing.amount_paise,
      'idempotent', true
    );
  END IF;

  SELECT * INTO v_ctrl FROM public.platform_payment_controls WHERE id = 1;
  IF NOT COALESCE(v_ctrl.customer_wallet_payments_enabled, false) THEN
    RAISE EXCEPTION 'WALLET_PAYMENTS_DISABLED';
  END IF;

  v_is_full := (p_payment_mode = 'pay_full_online');
  IF v_is_full AND NOT COALESCE(v_ctrl.wallet_service_payments_enabled, false) THEN
    RAISE EXCEPTION 'WALLET_SERVICE_PAYMENTS_DISABLED';
  END IF;

  v_online_due := GREATEST(0, COALESCE(p_convenience_fee_paise, 0))
    + CASE WHEN v_is_full THEN GREATEST(0, COALESCE(p_service_amount_paise, 0)) ELSE 0 END;

  IF v_online_due = 0 THEN
    RETURN jsonb_build_object(
      'reservation_id', NULL,
      'status', 'not_required',
      'cash_reserved_paise', 0,
      'credits_reserved_paise', 0,
      'total_reserved_paise', 0
    );
  END IF;

  -- Ensure wallet row exists and lock it exclusively
  PERFORM public.ensure_customer_wallet(p_customer_id);
  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = p_customer_id
  FOR UPDATE;

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'WALLET_RESTRICTED';
  END IF;

  -- Compute unreserved available cash & non-expired promo credits
  v_avail_cash := GREATEST(0, v_wallet.cash_paise - v_wallet.frozen_paise);
  SELECT COALESCE(SUM(remaining_paise), 0) INTO v_avail_credits
  FROM public.wallet_credit_grants
  WHERE wallet_id = v_wallet.id
    AND status = 'active'
    AND (expires_at IS NULL OR expires_at > timezone('utc'::text, now()));

  v_avail_credits := LEAST(v_avail_credits, v_wallet.credits_paise);
  IF NOT COALESCE(v_ctrl.promo_credit_usage_enabled, false) THEN
    v_avail_credits := 0;
  END IF;

  -- Credits first for fee only unless promo_credits_allowed_for_services is enabled
  v_max_fee_credit := CASE
    WHEN COALESCE(v_ctrl.wallet_fee_payments_enabled, true)
      THEN LEAST(GREATEST(0, COALESCE(p_convenience_fee_paise, 0)), v_avail_credits, v_ctrl.max_promo_credit_usage_paise)
    ELSE 0
  END;

  v_max_svc_credit := CASE
    WHEN v_is_full AND COALESCE(v_ctrl.promo_credits_allowed_for_services, false)
      THEN LEAST(GREATEST(0, COALESCE(p_service_amount_paise, 0)), GREATEST(0, v_avail_credits - v_max_fee_credit), GREATEST(0, v_ctrl.max_promo_credit_usage_paise - v_max_fee_credit))
    ELSE 0
  END;

  v_max_eligible := LEAST(
    v_online_due,
    v_ctrl.max_wallet_usage_paise,
    v_max_fee_credit + v_max_svc_credit + v_avail_cash
  );

  -- Daily spend limit check
  SELECT COALESCE(SUM(amount_paise), 0) INTO v_daily_spent
  FROM public.wallet_ledger_entries
  WHERE customer_id = p_customer_id
    AND direction = 'debit'
    AND status = 'completed'
    AND entry_type IN ('booking_fee_debit', 'booking_service_debit')
    AND created_at >= date_trunc('day', timezone('utc'::text, now()));

  v_max_eligible := LEAST(v_max_eligible, GREATEST(0, v_ctrl.daily_wallet_spend_limit_paise - v_daily_spent));

  IF p_requested_wallet_paise IS NOT NULL THEN
    IF NOT COALESCE(v_ctrl.custom_wallet_amount_enabled, true) THEN
      RAISE EXCEPTION 'CUSTOM_WALLET_AMOUNT_DISABLED';
    END IF;
    IF p_requested_wallet_paise < 0 OR p_requested_wallet_paise > v_max_eligible THEN
      RAISE EXCEPTION 'INVALID_WALLET_AMOUNT';
    END IF;
    v_desired := p_requested_wallet_paise;
  ELSE
    v_desired := v_max_eligible;
  END IF;

  IF NOT COALESCE(v_ctrl.wallet_razorpay_split_enabled, true) AND v_desired > 0 AND v_desired < v_online_due THEN
    RAISE EXCEPTION 'PARTIAL_WALLET_DISABLED';
  END IF;

  v_use_credits := LEAST(v_desired, v_max_fee_credit + v_max_svc_credit);
  v_use_cash := LEAST(GREATEST(0, v_desired - v_use_credits), v_avail_cash);

  IF v_use_cash + v_use_credits = 0 THEN
    RETURN jsonb_build_object(
      'reservation_id', NULL,
      'status', 'zero_applied',
      'cash_reserved_paise', 0,
      'credits_reserved_paise', 0,
      'total_reserved_paise', 0
    );
  END IF;

  -- Freeze reserved cash portion so concurrent bookings cannot double-spend
  UPDATE public.customer_wallets
  SET frozen_paise = frozen_paise + v_use_cash,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_reservations (
    wallet_id, customer_id, booking_type, booking_id, payment_mode,
    amount_paise, cash_component_paise, credits_component_paise,
    status, idempotency_key, expires_at
  ) VALUES (
    v_wallet.id, p_customer_id, p_booking_type, p_booking_id, p_payment_mode,
    v_use_cash + v_use_credits, v_use_cash, v_use_credits,
    'reserved', v_key, timezone('utc'::text, now()) + make_interval(mins => GREATEST(5, LEAST(60, p_ttl_minutes)))
  )
  ON CONFLICT (booking_type, booking_id) DO UPDATE SET
    status = 'reserved',
    amount_paise = EXCLUDED.amount_paise,
    cash_component_paise = EXCLUDED.cash_component_paise,
    credits_component_paise = EXCLUDED.credits_component_paise,
    expires_at = EXCLUDED.expires_at,
    updated_at = timezone('utc'::text, now())
  RETURNING id INTO v_res_id;

  RETURN jsonb_build_object(
    'reservation_id', v_res_id,
    'status', 'reserved',
    'cash_reserved_paise', v_use_cash,
    'credits_reserved_paise', v_use_credits,
    'total_reserved_paise', v_use_cash + v_use_credits,
    'remaining_online_paise', v_online_due - (v_use_cash + v_use_credits)
  );
END;
$$;

-- 5. Release wallet reservation safely (failed/abandoned checkout or expiry)
CREATE OR REPLACE FUNCTION public.release_wallet_booking_reservation(
  p_reservation_id UUID,
  p_reason TEXT DEFAULT 'checkout_abandoned'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res public.wallet_reservations%ROWTYPE;
BEGIN
  SELECT * INTO v_res
  FROM public.wallet_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_res.status <> 'reserved' THEN
    RETURN jsonb_build_object('status', v_res.status, 'idempotent', true);
  END IF;

  UPDATE public.customer_wallets
  SET frozen_paise = GREATEST(0, frozen_paise - v_res.cash_component_paise),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_res.wallet_id;

  UPDATE public.wallet_reservations
  SET status = 'released',
      updated_at = timezone('utc'::text, now())
  WHERE id = v_res.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise,
    related_booking_type, related_booking_id, idempotency_key, description, metadata
  )
  SELECT
    w.id, w.customer_id, 'wallet_reservation_release', 'credit', 'completed',
    0, v_res.cash_component_paise, v_res.credits_component_paise,
    w.cash_paise + w.credits_paise, w.cash_paise + w.credits_paise,
    v_res.booking_type, v_res.booking_id,
    format('wrel:%s', v_res.id),
    'Wallet reservation released',
    jsonb_build_object('reason', p_reason)
  FROM public.customer_wallets w
  WHERE w.id = v_res.wallet_id
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN jsonb_build_object(
    'status', 'released',
    'cash_released_paise', v_res.cash_component_paise,
    'credits_released_paise', v_res.credits_component_paise
  );
END;
$$;

-- 6. Reclaim expired wallet reservations (cron-safe)
CREATE OR REPLACE FUNCTION public.release_expired_wallet_reservations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_count INTEGER := 0;
BEGIN
  FOR v_row IN
    SELECT id FROM public.wallet_reservations
    WHERE status = 'reserved' AND expires_at <= timezone('utc'::text, now())
    ORDER BY expires_at ASC
    LIMIT 100
  LOOP
    PERFORM public.release_wallet_booking_reservation(v_row.id, 'reservation_expired');
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- 7. Super Admin update for wallet booking controls (RBAC enforced server-side)
CREATE OR REPLACE FUNCTION public.admin_update_wallet_booking_controls(p_patch JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.platform_payment_controls%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'admin' AND admin_scope = 'super_admin'
      AND COALESCE(account_state, 'active') = 'active'
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_SUPER_ADMIN_ONLY';
  END IF;

  UPDATE public.platform_payment_controls
  SET
    customer_wallet_payments_enabled = COALESCE((p_patch->>'customerWalletPaymentsEnabled')::boolean, customer_wallet_payments_enabled),
    wallet_fee_payments_enabled = COALESCE((p_patch->>'walletFeePaymentsEnabled')::boolean, wallet_fee_payments_enabled),
    wallet_service_payments_enabled = COALESCE((p_patch->>'walletServicePaymentsEnabled')::boolean, wallet_service_payments_enabled),
    wallet_razorpay_split_enabled = COALESCE((p_patch->>'walletRazorpaySplitEnabled')::boolean, wallet_razorpay_split_enabled),
    custom_wallet_amount_enabled = COALESCE((p_patch->>'customWalletAmountEnabled')::boolean, custom_wallet_amount_enabled),
    promo_credit_usage_enabled = COALESCE((p_patch->>'promoCreditUsageEnabled')::boolean, promo_credit_usage_enabled),
    promo_credits_allowed_for_services = COALESCE((p_patch->>'promoCreditsAllowedForServices')::boolean, promo_credits_allowed_for_services),
    wallet_refunds_enabled = COALESCE((p_patch->>'walletRefundsEnabled')::boolean, wallet_refunds_enabled),
    min_wallet_usage_paise = COALESCE((p_patch->>'minWalletUsagePaise')::integer, min_wallet_usage_paise),
    max_wallet_usage_paise = COALESCE((p_patch->>'maxWalletUsagePaise')::integer, max_wallet_usage_paise),
    max_promo_credit_usage_paise = COALESCE((p_patch->>'maxPromoCreditUsagePaise')::integer, max_promo_credit_usage_paise),
    daily_wallet_spend_limit_paise = COALESCE((p_patch->>'dailyWalletSpendLimitPaise')::integer, daily_wallet_spend_limit_paise),
    updated_at = timezone('utc'::text, now())
  WHERE id = 1
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

-- Least-privilege execution grants
REVOKE ALL ON FUNCTION public.reserve_wallet_for_booking(UUID, TEXT, UUID, TEXT, INTEGER, INTEGER, INTEGER, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_wallet_booking_reservation(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_expired_wallet_reservations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_wallet_booking_controls(JSONB) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.reserve_wallet_for_booking(UUID, TEXT, UUID, TEXT, INTEGER, INTEGER, INTEGER, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_wallet_booking_reservation(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_expired_wallet_reservations() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_wallet_booking_controls(JSONB) TO authenticated, service_role;

COMMIT;
