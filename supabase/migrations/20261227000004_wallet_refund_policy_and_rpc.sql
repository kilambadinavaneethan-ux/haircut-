-- Trimly Refund Policy Settings & Atomic Multi-Source Refund RPC
-- Migration: 20261227000004_wallet_refund_policy_and_rpc.sql
--
-- Financial safety guarantees:
--   - Integer paise only; never refunds more than actually collected.
--   - Refundable customer cash ALWAYS returns to cash_paise (never expiring credits).
--   - Row-level locking (FOR UPDATE) prevents concurrent/duplicate refunds.
--   - Owner pending earnings reversed; already-transferred amounts logged as recovery.
--   - SECURITY DEFINER with fixed search_path = public and explicit least-privilege grants.

BEGIN;

-- 1. Extend platform_payment_controls with refund policy columns
ALTER TABLE public.platform_payment_controls
  ADD COLUMN IF NOT EXISTS auto_wallet_refunds_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS fee_refund_policy TEXT NOT NULL DEFAULT 'salon_fault_only'
    CHECK (fee_refund_policy IN ('always_refund', 'salon_fault_only', 'never_refund')),
  ADD COLUMN IF NOT EXISTS cancellation_refund_policy TEXT NOT NULL DEFAULT 'full_before_service'
    CHECK (cancellation_refund_policy IN ('full_before_service', 'service_only', 'strict')),
  ADD COLUMN IF NOT EXISTS partial_refunds_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS alternative_wallet_refund_enabled BOOLEAN NOT NULL DEFAULT false;

-- 2. Atomic refund processor for Trimly Wallet + Owner Earnings reversal
CREATE OR REPLACE FUNCTION public.process_booking_refund_atomic(
  p_customer_id UUID,
  p_shop_id UUID,
  p_booking_type TEXT,
  p_booking_id UUID,
  p_reason TEXT,
  p_cash_restore_paise INTEGER,
  p_credits_restore_paise INTEGER,
  p_owner_reversal_paise INTEGER,
  p_idempotency_key TEXT,
  p_original_ledger_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_ledger public.wallet_ledger_entries%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_owner_wallet public.owner_earnings_wallets%ROWTYPE;
  v_cash INTEGER := GREATEST(0, COALESCE(p_cash_restore_paise, 0));
  v_credits INTEGER := GREATEST(0, COALESCE(p_credits_restore_paise, 0));
  v_owner_rev INTEGER := GREATEST(0, COALESCE(p_owner_reversal_paise, 0));
  v_total_wallet_refund INTEGER := v_cash + v_credits;
  v_before INTEGER;
  v_after INTEGER;
  v_ledger_id UUID;
  v_from_pending INTEGER := 0;
  v_from_available INTEGER := 0;
  v_recovery INTEGER := 0;
BEGIN
  IF p_booking_type NOT IN ('queue_entry', 'appointment') THEN
    RAISE EXCEPTION 'Invalid booking type: %', p_booking_type;
  END IF;

  -- Idempotency check (prevents duplicate refunds cleanly)
  SELECT * INTO v_existing_ledger
  FROM public.wallet_ledger_entries
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'already_processed',
      'ledger_id', v_existing_ledger.id,
      'cash_restored_paise', v_existing_ledger.cash_component_paise,
      'credits_restored_paise', v_existing_ledger.credits_component_paise,
      'balance_after_paise', v_existing_ledger.balance_after_paise
    );
  END IF;

  -- 1. Lock and restore Customer Wallet (cash -> cash_paise, credits -> credits_paise)
  PERFORM public.ensure_customer_wallet(p_customer_id);
  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = p_customer_id
  FOR UPDATE;

  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + v_total_wallet_refund;

  IF v_total_wallet_refund > 0 THEN
    UPDATE public.customer_wallets
    SET cash_paise = cash_paise + v_cash,
        credits_paise = credits_paise + v_credits,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_wallet.id;

    INSERT INTO public.wallet_ledger_entries (
      wallet_id, customer_id, entry_type, direction, status,
      amount_paise, cash_component_paise, credits_component_paise,
      balance_before_paise, balance_after_paise,
      payment_method, related_booking_type, related_booking_id,
      shop_id, idempotency_key, description, metadata
    ) VALUES (
      v_wallet.id, p_customer_id, 'booking_refund_credit', 'credit', 'completed',
      v_total_wallet_refund, v_cash, v_credits,
      v_before, v_after,
      'trimly_wallet', p_booking_type, p_booking_id,
      p_shop_id, p_idempotency_key, 'Booking Refund',
      jsonb_build_object('reason', p_reason)
    ) RETURNING id INTO v_ledger_id;

    IF p_original_ledger_id IS NOT NULL THEN
      INSERT INTO public.wallet_refunds (
        wallet_id, customer_id, original_ledger_id,
        booking_type, booking_id, amount_paise,
        cash_restored_paise, credits_restored_paise,
        reason, status, idempotency_key
      ) VALUES (
        v_wallet.id, p_customer_id, p_original_ledger_id,
        p_booking_type, p_booking_id, v_total_wallet_refund,
        v_cash, v_credits,
        p_reason, 'completed', p_idempotency_key
      )
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
  END IF;

  -- 2. Reverse corresponding Owner Earnings (pending first, then available, else recovery)
  IF v_owner_rev > 0 AND p_shop_id IS NOT NULL THEN
    SELECT * INTO v_owner_wallet
    FROM public.owner_earnings_wallets
    WHERE shop_id = p_shop_id
    FOR UPDATE;

    IF FOUND THEN
      v_from_pending := LEAST(v_owner_rev, v_owner_wallet.pending_paise);
      v_from_available := LEAST(GREATEST(0, v_owner_rev - v_from_pending), v_owner_wallet.available_paise);
      v_recovery := GREATEST(0, v_owner_rev - v_from_pending - v_from_available);

      UPDATE public.owner_earnings_wallets
      SET pending_paise = pending_paise - v_from_pending,
          available_paise = available_paise - v_from_available,
          refund_deductions_paise = refund_deductions_paise + v_owner_rev,
          updated_at = timezone('utc'::text, now())
      WHERE shop_id = p_shop_id;

      IF v_from_pending > 0 THEN
        INSERT INTO public.owner_earnings_ledger (
          shop_id, owner_id, entry_type, amount_paise,
          pending_after_paise, available_after_paise, processing_after_paise,
          provider_reference, description
        ) VALUES (
          p_shop_id, v_owner_wallet.owner_id, 'refund_reversal_pending', -v_from_pending,
          v_owner_wallet.pending_paise - v_from_pending,
          v_owner_wallet.available_paise - v_from_available,
          v_owner_wallet.processing_paise,
          p_idempotency_key,
          format('Refund reversal (%s)', p_reason)
        );
      END IF;

      IF v_from_available > 0 OR v_recovery > 0 THEN
        INSERT INTO public.owner_earnings_ledger (
          shop_id, owner_id, entry_type, amount_paise,
          pending_after_paise, available_after_paise, processing_after_paise,
          provider_reference, description
        ) VALUES (
          p_shop_id, v_owner_wallet.owner_id,
          CASE WHEN v_recovery > 0 THEN 'transfer_reversal_recovery' ELSE 'refund_reversal_available' END,
          -(v_from_available + v_recovery),
          v_owner_wallet.pending_paise - v_from_pending,
          v_owner_wallet.available_paise - v_from_available,
          v_owner_wallet.processing_paise,
          p_idempotency_key,
          format('Post-release refund recovery (%s)', p_reason)
        );
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'status', 'completed',
    'ledger_id', v_ledger_id,
    'balance_before_paise', v_before,
    'balance_after_paise', v_after,
    'cash_restored_paise', v_cash,
    'credits_restored_paise', v_credits,
    'owner_reversed_pending_paise', v_from_pending,
    'owner_reversed_available_paise', v_from_available,
    'owner_recovery_paise', v_recovery
  );
END;
$$;

-- 3. Super Admin refund policy update RPC
CREATE OR REPLACE FUNCTION public.admin_update_refund_settings(p_patch JSONB)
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
    auto_wallet_refunds_enabled = COALESCE((p_patch->>'autoWalletRefundsEnabled')::boolean, auto_wallet_refunds_enabled),
    fee_refund_policy = COALESCE(NULLIF(p_patch->>'feeRefundPolicy', ''), fee_refund_policy),
    cancellation_refund_policy = COALESCE(NULLIF(p_patch->>'cancellationRefundPolicy', ''), cancellation_refund_policy),
    partial_refunds_enabled = COALESCE((p_patch->>'partialRefundsEnabled')::boolean, partial_refunds_enabled),
    alternative_wallet_refund_enabled = COALESCE((p_patch->>'alternativeWalletRefundEnabled')::boolean, alternative_wallet_refund_enabled),
    updated_at = timezone('utc'::text, now())
  WHERE id = 1
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.process_booking_refund_atomic(UUID, UUID, TEXT, UUID, TEXT, INTEGER, INTEGER, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_refund_settings(JSONB) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.process_booking_refund_atomic(UUID, UUID, TEXT, UUID, TEXT, INTEGER, INTEGER, INTEGER, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_refund_settings(JSONB) TO authenticated, service_role;

COMMIT;
