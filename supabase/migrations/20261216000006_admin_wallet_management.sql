-- Trimly Admin Wallet Management, Restrictions, Campaigns, Adjustments & Reconciliation
-- Migration: 20261216000006_admin_wallet_management.sql
-- Extends 20261216000005_trimly_wallet_system.sql without duplicating existing tables.

-- 1. Extend wallet_settings with full Admin controls
ALTER TABLE public.wallet_settings
  ADD COLUMN IF NOT EXISTS wallet_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS wallet_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS promo_credits_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_refunds_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS daily_recharge_limit_paise INTEGER NOT NULL DEFAULT 200000,
  ADD COLUMN IF NOT EXISTS max_credits_per_customer_paise INTEGER NOT NULL DEFAULT 100000,
  ADD COLUMN IF NOT EXISTS max_credits_per_booking_paise INTEGER NOT NULL DEFAULT 5000,
  ADD COLUMN IF NOT EXISTS referral_max_per_customer INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS referral_monthly_limit_paise INTEGER NOT NULL DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS referral_campaign_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referral_campaign_end TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS gift_card_denominations INTEGER[] NOT NULL DEFAULT ARRAY[5000, 10000, 20000, 50000];

-- 2. Extend customer_wallets with granular restriction state
ALTER TABLE public.customer_wallets
  ADD COLUMN IF NOT EXISTS restriction_type TEXT NOT NULL DEFAULT 'none'
    CHECK (restriction_type IN ('none', 'block_spend', 'block_recharge', 'block_both')),
  ADD COLUMN IF NOT EXISTS restricted_reason TEXT,
  ADD COLUMN IF NOT EXISTS restricted_notes TEXT,
  ADD COLUMN IF NOT EXISTS restricted_review_at TIMESTAMPTZ;

-- 3. Wallet Restrictions History
CREATE TABLE IF NOT EXISTS public.wallet_restrictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('freeze', 'unfreeze')),
  restriction_type TEXT NOT NULL CHECK (restriction_type IN ('none', 'block_spend', 'block_recharge', 'block_both')),
  reason TEXT NOT NULL,
  admin_notes TEXT,
  review_at TIMESTAMPTZ,
  actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 4. Promotional Campaigns
CREATE TABLE IF NOT EXISTS public.wallet_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  reason TEXT NOT NULL,
  amount_per_customer_paise INTEGER NOT NULL CHECK (amount_per_customer_paise > 0),
  max_budget_paise INTEGER NOT NULL CHECK (max_budget_paise >= amount_per_customer_paise),
  issued_total_paise INTEGER NOT NULL DEFAULT 0 CHECK (issued_total_paise >= 0),
  expiry_days INTEGER NOT NULL DEFAULT 30 CHECK (expiry_days >= 1),
  eligibility_notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending_approval', 'active', 'paused', 'completed')),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 5. Controlled Financial Adjustments (Dual-Control: requester != approver)
CREATE TABLE IF NOT EXISTS public.wallet_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reason TEXT NOT NULL,
  supporting_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  requested_role TEXT NOT NULL,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_role TEXT,
  decision_notes TEXT,
  decided_at TIMESTAMPTZ,
  ledger_entry_id UUID REFERENCES public.wallet_ledger_entries(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_no_self_approval CHECK (approved_by IS NULL OR approved_by <> requested_by)
);

-- 6. Wallet Disputes
CREATE TABLE IF NOT EXISTS public.wallet_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  ledger_entry_id UUID REFERENCES public.wallet_ledger_entries(id) ON DELETE SET NULL,
  support_ticket_id UUID REFERENCES public.support_tickets(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'rejected')),
  raised_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 7. Wallet Reconciliation Records
CREATE TABLE IF NOT EXISTS public.wallet_reconciliation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_type TEXT NOT NULL CHECK (issue_type IN (
    'verified_payment_uncredited',
    'duplicate_reference',
    'pending_payment_review',
    'failed_credit',
    'refund_mismatch',
    'ledger_balance_mismatch',
    'unreleased_reservation'
  )),
  wallet_id UUID REFERENCES public.customer_wallets(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reference_id TEXT,
  expected_paise INTEGER NOT NULL DEFAULT 0,
  actual_paise INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  first_detected_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_checked_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT
);

-- Enable RLS (admin-only via SECURITY DEFINER RPCs; no direct client mutations)
ALTER TABLE public.wallet_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_reconciliation_records ENABLE ROW LEVEL SECURITY;

-- Enforce wallet restriction inside pay_booking_fee_with_wallet
CREATE OR REPLACE FUNCTION public.pay_booking_fee_with_wallet(
  p_booking_type TEXT,
  p_booking_id UUID,
  p_fee_paise INTEGER,
  p_shop_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_idem TEXT;
  v_existing public.wallet_ledger_entries%ROWTYPE;
  v_before INTEGER;
  v_credits_used INTEGER := 0;
  v_cash_used INTEGER := 0;
  v_after INTEGER;
  v_grant RECORD;
  v_rem INTEGER;
  v_take INTEGER;
  v_ledger_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_booking_type NOT IN ('queue_entry', 'appointment') THEN
    RAISE EXCEPTION 'Invalid booking type';
  END IF;
  IF p_fee_paise IS NULL OR p_fee_paise < 0 THEN
    RAISE EXCEPTION 'Invalid fee amount';
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'booking-fee:' || p_booking_type || ':' || p_booking_id::TEXT);

  SELECT * INTO v_existing FROM public.wallet_ledger_entries WHERE idempotency_key = v_idem;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'ledger', to_jsonb(v_existing));
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (v_uid, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = v_uid AND environment = v_env
  FOR UPDATE;

  IF v_wallet.status <> 'active' OR v_wallet.restriction_type IN ('block_spend', 'block_both') THEN
    RAISE EXCEPTION 'Your wallet is temporarily restricted. Please contact Trimly Support.';
  END IF;

  IF p_fee_paise = 0 OR v_settings.operating_mode = 'free' THEN
    RETURN jsonb_build_object(
      'success', true,
      'free_mode', true,
      'deducted_paise', 0,
      'cash_component_paise', 0,
      'credits_component_paise', 0
    );
  END IF;

  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  IF v_before < p_fee_paise THEN
    RAISE EXCEPTION 'Insufficient wallet balance.';
  END IF;

  v_credits_used := LEAST(v_wallet.credits_paise, p_fee_paise);
  v_cash_used := p_fee_paise - v_credits_used;
  v_rem := v_credits_used;

  IF v_rem > 0 THEN
    FOR v_grant IN
      SELECT id, remaining_paise
      FROM public.wallet_credit_grants
      WHERE wallet_id = v_wallet.id
        AND remaining_paise > 0
        AND expired_at IS NULL
        AND expires_at > timezone('utc'::text, now())
      ORDER BY expires_at ASC, created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_rem <= 0;
      v_take := LEAST(v_grant.remaining_paise, v_rem);
      UPDATE public.wallet_credit_grants
      SET remaining_paise = remaining_paise - v_take
      WHERE id = v_grant.id;
      v_rem := v_rem - v_take;
    END LOOP;
  END IF;

  v_after := v_before - p_fee_paise;

  UPDATE public.customer_wallets
  SET credits_paise = credits_paise - v_credits_used,
      cash_paise = cash_paise - v_cash_used,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    related_booking_type, related_booking_id, shop_id,
    idempotency_key, description
  ) VALUES (
    v_wallet.id, v_uid, 'booking_fee_debit', 'debit', 'completed',
    p_fee_paise, v_cash_used, v_credits_used,
    v_before, v_after, 'trimly_wallet',
    p_booking_type, p_booking_id, p_shop_id,
    v_idem, 'Booking Convenience Fee'
  ) RETURNING id INTO v_ledger_id;

  RETURN jsonb_build_object(
    'success', true,
    'ledger_id', v_ledger_id,
    'deducted_paise', p_fee_paise,
    'cash_component_paise', v_cash_used,
    'credits_component_paise', v_credits_used,
    'balance_after_paise', v_after
  );
END;
$$;

-- Admin: Freeze / Unfreeze Wallet
CREATE OR REPLACE FUNCTION public.admin_freeze_unfreeze_wallet(
  p_customer_id UUID,
  p_action TEXT,
  p_restriction_type TEXT,
  p_reason TEXT,
  p_notes TEXT DEFAULT NULL,
  p_review_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_next_status TEXT;
  v_next_rest TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin') THEN
    RAISE EXCEPTION 'Insufficient permissions to modify wallet restrictions';
  END IF;
  IF p_action NOT IN ('freeze', 'unfreeze') THEN
    RAISE EXCEPTION 'Invalid restriction action';
  END IF;
  IF trim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Restriction reason is required';
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer wallet not found'; END IF;

  v_next_status := CASE WHEN p_action = 'freeze' THEN 'frozen' ELSE 'active' END;
  v_next_rest := CASE WHEN p_action = 'freeze' THEN COALESCE(NULLIF(p_restriction_type, 'none'), 'block_both') ELSE 'none' END;

  UPDATE public.customer_wallets
  SET status = v_next_status,
      restriction_type = v_next_rest,
      restricted_reason = CASE WHEN p_action = 'freeze' THEN p_reason ELSE NULL END,
      restricted_notes = p_notes,
      restricted_review_at = CASE WHEN p_action = 'freeze' THEN p_review_at ELSE NULL END,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_restrictions (
    wallet_id, customer_id, action, restriction_type, reason, admin_notes, review_at, actor_id, actor_role
  ) VALUES (
    v_wallet.id, p_customer_id, p_action, v_next_rest, p_reason, p_notes, p_review_at, v_uid, v_role
  );

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid,
    CASE WHEN p_action = 'freeze' THEN 'wallet_frozen' ELSE 'wallet_unfrozen' END,
    p_customer_id,
    jsonb_build_object('role', v_role, 'restriction_type', v_next_rest, 'reason', p_reason, 'notes', p_notes)
  );

  RETURN jsonb_build_object('success', true, 'status', v_next_status, 'restriction_type', v_next_rest);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO authenticated;

-- Admin: Issue Promotional Credits to Individual Customer (Super Admin only)
CREATE OR REPLACE FUNCTION public.admin_issue_promo_credits(
  p_customer_id UUID,
  p_amount_paise INTEGER,
  p_campaign_name TEXT,
  p_reason TEXT,
  p_expiry_days INTEGER DEFAULT 30,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_expires TIMESTAMPTZ;
  v_idem TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can directly issue promotional credits';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Credit amount must be positive';
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (p_customer_id, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id AND environment = v_env FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + p_amount_paise;
  v_expires := timezone('utc'::text, now()) + make_interval(days => GREATEST(COALESCE(p_expiry_days, 30), 1));
  v_idem := 'promo:' || p_customer_id::TEXT || ':' || gen_random_uuid()::TEXT;

  INSERT INTO public.wallet_credit_grants (
    wallet_id, customer_id, source_type, source_ref_id, initial_paise, remaining_paise, expires_at
  ) VALUES (
    v_wallet.id, p_customer_id, 'promo', p_campaign_name, p_amount_paise, p_amount_paise, v_expires
  );

  UPDATE public.customer_wallets
  SET credits_paise = credits_paise + p_amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    idempotency_key, description, metadata
  ) VALUES (
    v_wallet.id, p_customer_id, 'promo_credit', 'credit', 'completed',
    p_amount_paise, 0, p_amount_paise,
    v_before, v_after, 'promo_campaign',
    v_idem, COALESCE(NULLIF(trim(p_campaign_name), ''), 'Promotional Credit'),
    jsonb_build_object('reason', p_reason, 'notes', p_notes, 'issued_by', v_uid)
  );

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'promo_credits_issued', p_customer_id,
    jsonb_build_object('role', v_role, 'amount_paise', p_amount_paise, 'campaign', p_campaign_name, 'reason', p_reason)
  );

  RETURN jsonb_build_object('success', true, 'balance_after_paise', v_after);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) TO authenticated;

-- Admin: Request & Approve Financial Adjustment (Dual Control: no self-approval!)
CREATE OR REPLACE FUNCTION public.admin_request_wallet_adjustment(
  p_customer_id UUID,
  p_direction TEXT,
  p_amount_paise INTEGER,
  p_reason TEXT,
  p_reference TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_adj_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin') THEN
    RAISE EXCEPTION 'Insufficient permissions to request financial adjustment';
  END IF;
  IF p_direction NOT IN ('credit', 'debit') OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Invalid adjustment amount or direction';
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer wallet not found'; END IF;

  INSERT INTO public.wallet_adjustments (
    wallet_id, customer_id, direction, amount_paise, reason, supporting_reference, requested_by, requested_role
  ) VALUES (
    v_wallet.id, p_customer_id, p_direction, p_amount_paise, p_reason, p_reference, v_uid, v_role
  ) RETURNING id INTO v_adj_id;

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'adjustment_requested', p_customer_id,
    jsonb_build_object('adjustment_id', v_adj_id, 'direction', p_direction, 'amount_paise', p_amount_paise, 'reason', p_reason)
  );

  RETURN jsonb_build_object('success', true, 'adjustment_id', v_adj_id, 'status', 'pending');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_decide_wallet_adjustment(
  p_adjustment_id UUID,
  p_decision TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_adj public.wallet_adjustments%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_ledger_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can approve or reject financial adjustments';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT * INTO v_adj FROM public.wallet_adjustments WHERE id = p_adjustment_id FOR UPDATE;
  IF NOT FOUND OR v_adj.status <> 'pending' THEN
    RAISE EXCEPTION 'Adjustment not found or already decided';
  END IF;
  IF v_adj.requested_by = v_uid THEN
    RAISE EXCEPTION 'Self-approval is prohibited for financial adjustments';
  END IF;

  IF p_decision = 'rejected' THEN
    UPDATE public.wallet_adjustments
    SET status = 'rejected', approved_by = v_uid, approved_role = v_role,
        decision_notes = p_notes, decided_at = timezone('utc'::text, now())
    WHERE id = v_adj.id;
    RETURN jsonb_build_object('success', true, 'status', 'rejected');
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_adj.wallet_id FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  IF v_adj.direction = 'debit' AND v_wallet.cash_paise < v_adj.amount_paise THEN
    RAISE EXCEPTION 'Insufficient cash balance for debit adjustment';
  END IF;
  v_after := CASE WHEN v_adj.direction = 'credit' THEN v_before + v_adj.amount_paise ELSE v_before - v_adj.amount_paise END;

  UPDATE public.customer_wallets
  SET cash_paise = CASE WHEN v_adj.direction = 'credit' THEN cash_paise + v_adj.amount_paise ELSE cash_paise - v_adj.amount_paise END,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    payment_reference, idempotency_key, description
  ) VALUES (
    v_wallet.id, v_adj.customer_id, 'admin_adjustment', v_adj.direction, 'completed',
    v_adj.amount_paise, v_adj.amount_paise, 0,
    v_before, v_after, 'admin_adjustment',
    v_adj.supporting_reference, 'adj:' || v_adj.id::TEXT, 'Authorised Adjustment: ' || v_adj.reason
  ) RETURNING id INTO v_ledger_id;

  UPDATE public.wallet_adjustments
  SET status = 'approved', approved_by = v_uid, approved_role = v_role,
      decision_notes = p_notes, decided_at = timezone('utc'::text, now()),
      ledger_entry_id = v_ledger_id
  WHERE id = v_adj.id;

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'adjustment_approved', v_adj.customer_id,
    jsonb_build_object('adjustment_id', v_adj.id, 'ledger_id', v_ledger_id, 'amount_paise', v_adj.amount_paise)
  );

  RETURN jsonb_build_object('success', true, 'status', 'approved', 'ledger_id', v_ledger_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) TO authenticated;

-- Admin: Update Wallet Settings (Super Admin only)
CREATE OR REPLACE FUNCTION public.admin_update_wallet_settings(p_patch JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_updated public.wallet_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can update wallet settings';
  END IF;

  UPDATE public.wallet_settings
  SET operating_mode = COALESCE(NULLIF(p_patch->>'operating_mode', ''), operating_mode),
      wallet_enabled = COALESCE((p_patch->>'wallet_enabled')::BOOLEAN, wallet_enabled),
      wallet_payments_enabled = COALESCE((p_patch->>'wallet_payments_enabled')::BOOLEAN, wallet_payments_enabled),
      recharge_enabled = COALESCE((p_patch->>'recharge_enabled')::BOOLEAN, recharge_enabled),
      promo_credits_enabled = COALESCE((p_patch->>'promo_credits_enabled')::BOOLEAN, promo_credits_enabled),
      gift_cards_enabled = COALESCE((p_patch->>'gift_cards_enabled')::BOOLEAN, gift_cards_enabled),
      referral_rewards_enabled = COALESCE((p_patch->>'referral_rewards_enabled')::BOOLEAN, referral_rewards_enabled),
      auto_refunds_enabled = COALESCE((p_patch->>'auto_refunds_enabled')::BOOLEAN, auto_refunds_enabled),
      maintenance_mode = COALESCE((p_patch->>'maintenance_mode')::BOOLEAN, maintenance_mode),
      min_topup_paise = COALESCE((p_patch->>'min_topup_paise')::INTEGER, min_topup_paise),
      max_topup_paise = COALESCE((p_patch->>'max_topup_paise')::INTEGER, max_topup_paise),
      max_wallet_balance_paise = COALESCE((p_patch->>'max_wallet_balance_paise')::INTEGER, max_wallet_balance_paise),
      daily_recharge_limit_paise = COALESCE((p_patch->>'daily_recharge_limit_paise')::INTEGER, daily_recharge_limit_paise),
      referrer_reward_paise = COALESCE((p_patch->>'referrer_reward_paise')::INTEGER, referrer_reward_paise),
      referee_reward_paise = COALESCE((p_patch->>'referee_reward_paise')::INTEGER, referee_reward_paise),
      reward_expiry_days = COALESCE((p_patch->>'reward_expiry_days')::INTEGER, reward_expiry_days),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1
  RETURNING * INTO v_updated;

  INSERT INTO public.wallet_audit_logs (actor_id, action, details)
  VALUES (v_uid, 'wallet_settings_updated', p_patch);

  RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_wallet_settings(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_wallet_settings(JSONB) TO authenticated;
