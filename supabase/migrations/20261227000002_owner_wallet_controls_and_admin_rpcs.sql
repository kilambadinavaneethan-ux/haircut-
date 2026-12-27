-- Trimly Shop Owner Wallet Extensions, Bank Metadata, Withdrawal Restrictions & Admin RPCs
-- Migration: 20261227000002_owner_wallet_controls_and_admin_rpcs.sql
--
-- Forward-only additive migration building directly on 20261227000001.
-- Zero duplicate tables, zero destructive operations, strict integer paise & RLS.

-- ============================================================================
-- 1. Extend salon_merchant_accounts & owner_earnings_wallets Additively
-- ============================================================================
ALTER TABLE public.salon_merchant_accounts
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS is_primary_account BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.owner_earnings_wallets
  ADD COLUMN IF NOT EXISTS on_hold_paise INTEGER NOT NULL DEFAULT 0 CHECK (on_hold_paise >= 0),
  ADD COLUMN IF NOT EXISTS withdrawal_restricted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS withdrawal_restriction_reason TEXT,
  ADD COLUMN IF NOT EXISTS restricted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS restricted_at TIMESTAMPTZ;

-- ============================================================================
-- 2. Owner Masked Bank Account Onboarding Request (Never Stores Raw Account #)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_update_bank_account_display(
  p_shop_id UUID,
  p_account_holder_name TEXT,
  p_bank_name TEXT,
  p_bank_last4 TEXT,
  p_ifsc_masked TEXT,
  p_settlement_schedule TEXT DEFAULT 'manual_request'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_owner_id UUID;
  v_schedule TEXT;
  v_row public.salon_merchant_accounts%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT owner_id INTO v_owner_id FROM public.shops WHERE id = p_shop_id;
  IF v_owner_id IS NULL OR v_owner_id <> v_uid THEN
    RAISE EXCEPTION 'Unauthorized: only the salon owner may update settlement details';
  END IF;

  IF length(trim(COALESCE(p_account_holder_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Enter a valid account holder name';
  END IF;
  IF length(trim(COALESCE(p_bank_last4, ''))) <> 4 OR p_bank_last4 !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Provide only the last 4 digits of the bank account';
  END IF;

  v_schedule := CASE
    WHEN p_settlement_schedule IN ('automatic', 'daily', 'weekly', 'manual_request', 'admin_approved')
      THEN p_settlement_schedule
    ELSE 'manual_request'
  END;

  INSERT INTO public.salon_merchant_accounts (
    shop_id, owner_id, provider, verification_status,
    account_holder_name, bank_name, bank_last4, ifsc_masked,
    settlement_schedule, is_primary_account, updated_at
  ) VALUES (
    p_shop_id, v_owner_id, 'razorpay_route', 'verification_pending',
    trim(p_account_holder_name), NULLIF(trim(COALESCE(p_bank_name, '')), ''),
    p_bank_last4, upper(NULLIF(trim(COALESCE(p_ifsc_masked, '')), '')),
    v_schedule, true, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    account_holder_name = EXCLUDED.account_holder_name,
    bank_name = EXCLUDED.bank_name,
    bank_last4 = EXCLUDED.bank_last4,
    ifsc_masked = EXCLUDED.ifsc_masked,
    settlement_schedule = EXCLUDED.settlement_schedule,
    verification_status = 'verification_pending',
    updated_at = timezone('utc'::text, now())
  RETURNING * INTO v_row;

  INSERT INTO public.payment_control_audit_logs (scope, shop_id, actor_id, previous_state, next_state, reason)
  VALUES (
    'salon', p_shop_id, v_uid, '{}'::jsonb,
    jsonb_build_object(
      'bank_last4', v_row.bank_last4,
      'bank_name', v_row.bank_name,
      'settlement_schedule', v_row.settlement_schedule,
      'verification_status', v_row.verification_status
    ),
    'Owner updated settlement bank account display details (re-verification required)'
  );

  RETURN to_jsonb(v_row);
END;
$$;

-- ============================================================================
-- 3. Admin Owner Wallets Overview RPC (Strictly Separate from Customer Wallets)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_get_owner_wallets_overview()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_totals JSONB;
  v_wallets JSONB;
  v_requests JSONB;
BEGIN
  IF NOT public.has_admin_permission('owner_wallet.view') THEN
    RAISE EXCEPTION 'owner_wallet.view permission required';
  END IF;

  SELECT jsonb_build_object(
    'total_wallets', COALESCE(count(*), 0),
    'total_liabilities_paise', COALESCE(sum(pending_paise + available_paise + processing_paise + on_hold_paise), 0),
    'total_available_paise', COALESCE(sum(available_paise), 0),
    'total_pending_paise', COALESCE(sum(pending_paise), 0),
    'total_processing_paise', COALESCE(sum(processing_paise), 0),
    'total_on_hold_paise', COALESCE(sum(on_hold_paise), 0),
    'total_settled_paise', COALESCE(sum(settled_total_paise), 0),
    'total_refund_deductions_paise', COALESCE(sum(refund_deductions_paise), 0),
    'total_disputed_paise', COALESCE(sum(disputed_paise), 0),
    'total_salon_collections_paise', COALESCE(sum(salon_collections_paise), 0),
    'total_settlement_requests', COALESCE((SELECT count(*) FROM public.owner_settlement_requests), 0),
    'failed_settlements_count', COALESCE((SELECT count(*) FROM public.owner_settlement_requests WHERE status = 'failed'), 0),
    'successful_settlements_count', COALESCE((SELECT count(*) FROM public.owner_settlement_requests WHERE status = 'completed'), 0)
  ) INTO v_totals
  FROM public.owner_earnings_wallets;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'shop_id', w.shop_id,
      'shop_name', s.name,
      'owner_id', w.owner_id,
      'owner_name', p.full_name,
      'pending_paise', w.pending_paise,
      'available_paise', w.available_paise,
      'processing_paise', w.processing_paise,
      'on_hold_paise', w.on_hold_paise,
      'settled_total_paise', w.settled_total_paise,
      'refund_deductions_paise', w.refund_deductions_paise,
      'disputed_paise', w.disputed_paise,
      'salon_collections_paise', w.salon_collections_paise,
      'withdrawal_restricted', w.withdrawal_restricted,
      'withdrawal_restriction_reason', w.withdrawal_restriction_reason,
      'merchant_status', COALESCE(m.verification_status, 'not_configured'),
      'bank_last4', m.bank_last4,
      'last_settlement_at', w.last_settlement_at
    ) ORDER BY (w.available_paise + w.pending_paise) DESC
  ), '[]'::jsonb) INTO v_wallets
  FROM public.owner_earnings_wallets w
  JOIN public.shops s ON s.id = w.shop_id
  LEFT JOIN public.profiles p ON p.id = w.owner_id
  LEFT JOIN public.salon_merchant_accounts m ON m.shop_id = w.shop_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'shop_id', r.shop_id,
      'shop_name', s.name,
      'owner_id', r.owner_id,
      'amount_paise', r.amount_paise,
      'status', r.status,
      'settlement_mode', r.settlement_mode,
      'provider_transfer_id', r.provider_transfer_id,
      'failure_reason', r.failure_reason,
      'created_at', r.created_at
    ) ORDER BY r.created_at DESC
  ), '[]'::jsonb) INTO v_requests
  FROM (
    SELECT * FROM public.owner_settlement_requests ORDER BY created_at DESC LIMIT 50
  ) r
  JOIN public.shops s ON s.id = r.shop_id;

  RETURN jsonb_build_object(
    'totals', v_totals,
    'wallets', v_wallets,
    'requests', v_requests
  );
END;
$$;

-- ============================================================================
-- 4. Admin Decide Owner Settlement (Atomic Approve / Reject with Safe Release)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_decide_owner_settlement(
  p_settlement_id UUID,
  p_approve BOOLEAN,
  p_reason TEXT,
  p_provider_ref TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.owner_settlement_requests%ROWTYPE;
  v_wallet public.owner_earnings_wallets%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission('settlements.approve') THEN
    RAISE EXCEPTION 'settlements.approve permission required';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Audit reason is required (minimum 3 characters)';
  END IF;

  SELECT * INTO STRICT v_req FROM public.owner_settlement_requests WHERE id = p_settlement_id FOR UPDATE;
  IF v_req.status NOT IN ('requested', 'pending_approval', 'processing') THEN
    RAISE EXCEPTION 'Settlement is already finalized (status=%)', v_req.status;
  END IF;

  SELECT * INTO STRICT v_wallet FROM public.owner_earnings_wallets WHERE shop_id = v_req.shop_id FOR UPDATE;

  IF p_approve THEN
    IF v_wallet.processing_paise < v_req.amount_paise THEN
      RAISE EXCEPTION 'Processing balance mismatch for approval';
    END IF;
    UPDATE public.owner_earnings_wallets
    SET processing_paise = processing_paise - v_req.amount_paise,
        settled_total_paise = settled_total_paise + v_req.amount_paise,
        last_settlement_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE shop_id = v_req.shop_id
    RETURNING * INTO v_wallet;

    UPDATE public.owner_settlement_requests
    SET status = 'completed',
        approved_by = v_uid,
        provider_transfer_id = COALESCE(NULLIF(trim(COALESCE(p_provider_ref, '')), ''), provider_transfer_id),
        completed_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_settlement_id;

    INSERT INTO public.owner_earnings_ledger (
      shop_id, owner_id, settlement_id, entry_type, amount_paise,
      pending_after_paise, available_after_paise, processing_after_paise,
      provider_reference, idempotency_key, description, created_by
    ) VALUES (
      v_req.shop_id, v_req.owner_id, v_req.id, 'settlement_completed', v_req.amount_paise,
      v_wallet.pending_paise, v_wallet.available_paise, v_wallet.processing_paise,
      p_provider_ref, 'settle_done:' || v_req.id::text,
      'Settlement approved and marked completed: ' || trim(p_reason), v_uid
    ) ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object('status', 'completed', 'settlement_id', v_req.id);
  ELSE
    UPDATE public.owner_earnings_wallets
    SET processing_paise = GREATEST(0, processing_paise - v_req.amount_paise),
        available_paise = available_paise + v_req.amount_paise,
        updated_at = timezone('utc'::text, now())
    WHERE shop_id = v_req.shop_id
    RETURNING * INTO v_wallet;

    UPDATE public.owner_settlement_requests
    SET status = 'cancelled',
        approved_by = v_uid,
        failure_reason = trim(p_reason),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_settlement_id;

    INSERT INTO public.owner_earnings_ledger (
      shop_id, owner_id, settlement_id, entry_type, amount_paise,
      pending_after_paise, available_after_paise, processing_after_paise,
      idempotency_key, description, created_by
    ) VALUES (
      v_req.shop_id, v_req.owner_id, v_req.id, 'settlement_failed_release', v_req.amount_paise,
      v_wallet.pending_paise, v_wallet.available_paise, v_wallet.processing_paise,
      'settle_rej:' || v_req.id::text,
      'Settlement rejected/released back to available: ' || trim(p_reason), v_uid
    ) ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object('status', 'cancelled', 'settlement_id', v_req.id);
  END IF;
END;
$$;

-- ============================================================================
-- 5. Admin Per-Salon Withdrawal Restriction (Audit Logged, Earnings Preserved)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_set_salon_withdrawal_restriction(
  p_shop_id UUID,
  p_restricted BOOLEAN,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_owner_id UUID;
  v_prev BOOLEAN;
BEGIN
  IF NOT public.has_admin_permission('settlements.approve') THEN
    RAISE EXCEPTION 'settlements.approve permission required';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'A written reason is required for withdrawal restriction changes';
  END IF;

  SELECT owner_id INTO STRICT v_owner_id FROM public.shops WHERE id = p_shop_id;
  INSERT INTO public.owner_earnings_wallets (shop_id, owner_id)
  VALUES (p_shop_id, v_owner_id) ON CONFLICT (shop_id) DO NOTHING;

  SELECT withdrawal_restricted INTO v_prev FROM public.owner_earnings_wallets WHERE shop_id = p_shop_id FOR UPDATE;

  UPDATE public.owner_earnings_wallets
  SET withdrawal_restricted = p_restricted,
      withdrawal_restriction_reason = CASE WHEN p_restricted THEN trim(p_reason) ELSE NULL END,
      restricted_by = CASE WHEN p_restricted THEN v_uid ELSE NULL END,
      restricted_at = CASE WHEN p_restricted THEN timezone('utc'::text, now()) ELSE NULL END,
      updated_at = timezone('utc'::text, now())
  WHERE shop_id = p_shop_id;

  INSERT INTO public.payment_control_audit_logs (scope, shop_id, actor_id, previous_state, next_state, reason)
  VALUES (
    'salon', p_shop_id, v_uid,
    jsonb_build_object('withdrawal_restricted', v_prev),
    jsonb_build_object('withdrawal_restricted', p_restricted),
    trim(p_reason)
  );

  RETURN jsonb_build_object('shop_id', p_shop_id, 'withdrawal_restricted', p_restricted);
END;
$$;

GRANT EXECUTE ON FUNCTION public.owner_update_bank_account_display(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_owner_wallets_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_decide_owner_settlement(UUID, BOOLEAN, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_salon_withdrawal_restriction(UUID, BOOLEAN, TEXT) TO authenticated;
