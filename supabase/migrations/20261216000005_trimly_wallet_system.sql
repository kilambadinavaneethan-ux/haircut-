-- Trimly Wallet System, Gift Cards, Promotional Credits & Admin Reconciliation
-- Migration: 20261216000005_trimly_wallet_system.sql
-- Backward-compatible additive migration; preserves all existing tables, data, and ₹0 free mode.

-- 1. Singleton Wallet Settings
CREATE TABLE IF NOT EXISTS public.wallet_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  operating_mode TEXT NOT NULL DEFAULT 'free' CHECK (operating_mode IN ('free', 'sandbox', 'live')),
  recharge_enabled BOOLEAN NOT NULL DEFAULT false,
  gift_cards_enabled BOOLEAN NOT NULL DEFAULT false,
  referral_rewards_enabled BOOLEAN NOT NULL DEFAULT false,
  referrer_reward_paise INTEGER NOT NULL DEFAULT 0 CHECK (referrer_reward_paise >= 0),
  referee_reward_paise INTEGER NOT NULL DEFAULT 0 CHECK (referee_reward_paise >= 0),
  reward_expiry_days INTEGER NOT NULL DEFAULT 30 CHECK (reward_expiry_days >= 1),
  max_reward_paise_per_user INTEGER NOT NULL DEFAULT 50000 CHECK (max_reward_paise_per_user >= 0),
  min_topup_paise INTEGER NOT NULL DEFAULT 5000 CHECK (min_topup_paise >= 100),
  max_topup_paise INTEGER NOT NULL DEFAULT 500000 CHECK (max_topup_paise >= min_topup_paise),
  max_wallet_balance_paise INTEGER NOT NULL DEFAULT 2000000 CHECK (max_wallet_balance_paise >= max_topup_paise),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.wallet_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. Customer Wallets (one per customer per environment)
CREATE TABLE IF NOT EXISTS public.customer_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  environment TEXT NOT NULL DEFAULT 'live' CHECK (environment IN ('sandbox', 'live')),
  cash_paise INTEGER NOT NULL DEFAULT 0 CHECK (cash_paise >= 0),
  credits_paise INTEGER NOT NULL DEFAULT 0 CHECK (credits_paise >= 0),
  gift_card_paise INTEGER NOT NULL DEFAULT 0 CHECK (gift_card_paise >= 0),
  frozen_paise INTEGER NOT NULL DEFAULT 0 CHECK (frozen_paise >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_customer_wallet_env UNIQUE (customer_id, environment)
);

CREATE INDEX IF NOT EXISTS idx_customer_wallets_customer ON public.customer_wallets(customer_id);

-- 3. Immutable Wallet Ledger Entries (Source of Truth)
CREATE TABLE IF NOT EXISTS public.wallet_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'topup_credit',
    'booking_fee_debit',
    'booking_refund_credit',
    'referral_reward_credit',
    'promo_credit',
    'gift_card_redeem',
    'credit_expired',
    'admin_adjustment',
    'reversal'
  )),
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed', 'reversed')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  cash_component_paise INTEGER NOT NULL DEFAULT 0 CHECK (cash_component_paise >= 0),
  credits_component_paise INTEGER NOT NULL DEFAULT 0 CHECK (credits_component_paise >= 0),
  gift_card_component_paise INTEGER NOT NULL DEFAULT 0 CHECK (gift_card_component_paise >= 0),
  balance_before_paise INTEGER NOT NULL CHECK (balance_before_paise >= 0),
  balance_after_paise INTEGER NOT NULL CHECK (balance_after_paise >= 0),
  payment_method TEXT,
  related_booking_type TEXT CHECK (related_booking_type IN ('queue_entry', 'appointment')),
  related_booking_id UUID,
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  payment_reference TEXT,
  idempotency_key TEXT NOT NULL,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_wallet_ledger_idempotency UNIQUE (idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_customer_created
  ON public.wallet_ledger_entries(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_booking
  ON public.wallet_ledger_entries(related_booking_id) WHERE related_booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_payment_ref
  ON public.wallet_ledger_entries(payment_reference) WHERE payment_reference IS NOT NULL;

-- 4. Wallet Top-Ups (Server-authoritative Razorpay Recharge Orders)
CREATE TABLE IF NOT EXISTS public.wallet_topups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'live')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  payment_method TEXT,
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'pending', 'captured', 'failed', 'cancelled', 'refunded')),
  idempotency_key TEXT NOT NULL UNIQUE,
  failure_reason TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_wallet_topups_customer ON public.wallet_topups(customer_id, created_at DESC);

-- 5. Wallet Reservations (Atomic booking fee hold/finalise/release)
CREATE TABLE IF NOT EXISTS public.wallet_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('queue_entry', 'appointment')),
  booking_id UUID NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  cash_component_paise INTEGER NOT NULL DEFAULT 0,
  credits_component_paise INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'finalised', 'released')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_wallet_res_booking UNIQUE (booking_type, booking_id)
);

-- 6. Wallet Refunds
CREATE TABLE IF NOT EXISTS public.wallet_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  original_ledger_id UUID NOT NULL REFERENCES public.wallet_ledger_entries(id) ON DELETE RESTRICT,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('queue_entry', 'appointment')),
  booking_id UUID NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  cash_restored_paise INTEGER NOT NULL DEFAULT 0 CHECK (cash_restored_paise >= 0),
  credits_restored_paise INTEGER NOT NULL DEFAULT 0 CHECK (credits_restored_paise >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'rejected')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_wallet_refund_original UNIQUE (original_ledger_id)
);

-- 7. Promotional Credit Grants (with expiry tracking)
CREATE TABLE IF NOT EXISTS public.wallet_credit_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  source_type TEXT NOT NULL CHECK (source_type IN ('referral_referrer', 'referral_referee', 'promo', 'goodwill')),
  source_ref_id TEXT,
  initial_paise INTEGER NOT NULL CHECK (initial_paise > 0),
  remaining_paise INTEGER NOT NULL CHECK (remaining_paise >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  expired_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_credit_grant_source UNIQUE (customer_id, source_type, source_ref_id)
);

CREATE INDEX IF NOT EXISTS idx_wallet_credit_grants_active
  ON public.wallet_credit_grants(customer_id, expires_at) WHERE remaining_paise > 0 AND expired_at IS NULL;

-- 8. Gift Cards (Paid liability kept separate from promotional credits)
CREATE TABLE IF NOT EXISTS public.wallet_gift_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT NOT NULL UNIQUE,
  last4 TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  purchaser_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_name TEXT,
  recipient_contact TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending_payment', 'active', 'redeemed', 'expired', 'cancelled')),
  redeemed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 9. Webhook Events (Idempotent Razorpay webhook deduplication)
CREATE TABLE IF NOT EXISTS public.wallet_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'razorpay',
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 10. Wallet Audit Logs
CREATE TABLE IF NOT EXISTS public.wallet_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Enable RLS on all wallet tables
ALTER TABLE public.wallet_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_topups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_credit_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_gift_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_audit_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies (read-only for owning customer; mutations only via SECURITY DEFINER RPCs / Edge Functions)
DROP POLICY IF EXISTS wallet_settings_read ON public.wallet_settings;
CREATE POLICY wallet_settings_read ON public.wallet_settings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS customer_wallets_select_own ON public.customer_wallets;
CREATE POLICY customer_wallets_select_own ON public.customer_wallets
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_ledger_select_own ON public.wallet_ledger_entries;
CREATE POLICY wallet_ledger_select_own ON public.wallet_ledger_entries
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_topups_select_own ON public.wallet_topups;
CREATE POLICY wallet_topups_select_own ON public.wallet_topups
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_reservations_select_own ON public.wallet_reservations;
CREATE POLICY wallet_reservations_select_own ON public.wallet_reservations
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_refunds_select_own ON public.wallet_refunds;
CREATE POLICY wallet_refunds_select_own ON public.wallet_refunds
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_credit_grants_select_own ON public.wallet_credit_grants;
CREATE POLICY wallet_credit_grants_select_own ON public.wallet_credit_grants
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_gift_cards_select_own ON public.wallet_gift_cards;
CREATE POLICY wallet_gift_cards_select_own ON public.wallet_gift_cards
  FOR SELECT TO authenticated USING (
    (SELECT auth.uid()) = purchaser_id OR (SELECT auth.uid()) = redeemed_by
  );

-- Explicit GRANTS (read-only for authenticated; no direct INSERT/UPDATE/DELETE)
GRANT SELECT ON public.wallet_settings TO authenticated;
GRANT SELECT ON public.customer_wallets TO authenticated;
GRANT SELECT ON public.wallet_ledger_entries TO authenticated;
GRANT SELECT ON public.wallet_topups TO authenticated;
GRANT SELECT ON public.wallet_reservations TO authenticated;
GRANT SELECT ON public.wallet_refunds TO authenticated;
GRANT SELECT ON public.wallet_credit_grants TO authenticated;
GRANT SELECT ON public.wallet_gift_cards TO authenticated;

-- Helper: Ensure Wallet Exists (zero balance by default)
CREATE OR REPLACE FUNCTION public.ensure_customer_wallet()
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (v_uid, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = v_uid AND environment = v_env;

  RETURN jsonb_build_object(
    'wallet', to_jsonb(v_wallet),
    'settings', to_jsonb(v_settings)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_customer_wallet() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_customer_wallet() TO authenticated;

-- Atomic Booking Fee Payment Using Wallet (Credits-first, Cash-second)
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

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'Wallet is not active';
  END IF;

  -- Free mode / zero fee: no deduction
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

  -- Priority 1: Promotional Trimly Credits (oldest expiring grant first)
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

REVOKE ALL ON FUNCTION public.pay_booking_fee_with_wallet(TEXT, UUID, INTEGER, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pay_booking_fee_with_wallet(TEXT, UUID, INTEGER, UUID, TEXT) TO authenticated;

-- Atomic Booking Fee Refund (Restores exact cash & credits allocation, prevents duplicates)
CREATE OR REPLACE FUNCTION public.refund_wallet_booking_fee(
  p_booking_type TEXT,
  p_booking_id UUID,
  p_reason TEXT DEFAULT 'Booking cancelled',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_orig public.wallet_ledger_entries%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_idem TEXT;
  v_before INTEGER;
  v_after INTEGER;
  v_refund_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_orig
  FROM public.wallet_ledger_entries
  WHERE related_booking_type = p_booking_type
    AND related_booking_id = p_booking_id
    AND entry_type = 'booking_fee_debit'
    AND status = 'completed'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'No wallet fee debit found for booking');
  END IF;

  IF v_orig.customer_id <> v_uid AND NOT EXISTS (
    SELECT 1 FROM public.admin_users au WHERE au.user_id = v_uid AND au.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized refund request';
  END IF;

  IF EXISTS (SELECT 1 FROM public.wallet_refunds WHERE original_ledger_id = v_orig.id) THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'message', 'Already refunded');
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'refund:' || v_orig.id::TEXT);

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_orig.wallet_id FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + v_orig.amount_paise;

  UPDATE public.customer_wallets
  SET cash_paise = cash_paise + v_orig.cash_component_paise,
      credits_paise = credits_paise + v_orig.credits_component_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_refunds (
    wallet_id, customer_id, original_ledger_id, booking_type, booking_id,
    amount_paise, cash_restored_paise, credits_restored_paise, reason, idempotency_key
  ) VALUES (
    v_wallet.id, v_orig.customer_id, v_orig.id, p_booking_type, p_booking_id,
    v_orig.amount_paise, v_orig.cash_component_paise, v_orig.credits_component_paise,
    COALESCE(NULLIF(trim(p_reason), ''), 'Booking cancelled'), v_idem
  ) RETURNING id INTO v_refund_id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    related_booking_type, related_booking_id, shop_id,
    idempotency_key, description
  ) VALUES (
    v_wallet.id, v_orig.customer_id, 'booking_refund_credit', 'credit', 'completed',
    v_orig.amount_paise, v_orig.cash_component_paise, v_orig.credits_component_paise,
    v_before, v_after, 'trimly_wallet',
    p_booking_type, p_booking_id, v_orig.shop_id,
    v_idem, 'Booking Refund'
  );

  RETURN jsonb_build_object(
    'success', true,
    'refund_id', v_refund_id,
    'amount_paise', v_orig.amount_paise,
    'cash_restored_paise', v_orig.cash_component_paise,
    'credits_restored_paise', v_orig.credits_component_paise,
    'balance_after_paise', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) TO authenticated;

-- Atomic Gift Card Redemption (Single-use, separate gift card accounting)
CREATE OR REPLACE FUNCTION public.redeem_wallet_gift_card(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_hash TEXT;
  v_card public.wallet_gift_cards%ROWTYPE;
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_code IS NULL OR length(trim(p_code)) < 6 THEN
    RAISE EXCEPTION 'Invalid gift card code';
  END IF;

  v_hash := encode(digest(upper(trim(p_code)), 'sha256'), 'hex');

  SELECT * INTO v_card
  FROM public.wallet_gift_cards
  WHERE code_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gift card not found';
  END IF;
  IF v_card.status = 'redeemed' THEN
    RAISE EXCEPTION 'Gift card has already been redeemed';
  END IF;
  IF v_card.status <> 'active' THEN
    RAISE EXCEPTION 'Gift card is not active';
  END IF;
  IF v_card.expires_at IS NOT NULL AND v_card.expires_at <= timezone('utc'::text, now()) THEN
    RAISE EXCEPTION 'Gift card has expired';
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

  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + v_card.amount_paise;

  UPDATE public.wallet_gift_cards
  SET status = 'redeemed',
      redeemed_by = v_uid,
      redeemed_at = timezone('utc'::text, now())
  WHERE id = v_card.id;

  UPDATE public.customer_wallets
  SET cash_paise = cash_paise + v_card.amount_paise,
      gift_card_paise = gift_card_paise + v_card.amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, gift_card_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    payment_reference, idempotency_key, description
  ) VALUES (
    v_wallet.id, v_uid, 'gift_card_redeem', 'credit', 'completed',
    v_card.amount_paise, v_card.amount_paise, v_card.amount_paise,
    v_before, v_after, 'gift_card',
    'GC-' || v_card.last4, 'giftcard:' || v_card.id::TEXT, 'Gift Card Redeemed'
  );

  RETURN jsonb_build_object(
    'success', true,
    'amount_paise', v_card.amount_paise,
    'balance_after_paise', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_wallet_gift_card(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_wallet_gift_card(TEXT) TO authenticated;

-- Admin Wallet Summary & Search (RBAC-gated)
CREATE OR REPLACE FUNCTION public.get_admin_wallet_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role INTO v_role
  FROM public.admin_users
  WHERE user_id = v_uid AND is_active = true;

  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin', 'support_admin', 'analytics_admin') THEN
    RAISE EXCEPTION 'Unauthorized admin wallet access';
  END IF;

  RETURN jsonb_build_object(
    'total_wallets', (SELECT COUNT(*) FROM public.customer_wallets),
    'total_cash_outstanding_paise', (SELECT COALESCE(SUM(cash_paise), 0) FROM public.customer_wallets),
    'total_credits_outstanding_paise', (SELECT COALESCE(SUM(credits_paise), 0) FROM public.customer_wallets),
    'total_gift_card_liability_paise', (SELECT COALESCE(SUM(gift_card_paise), 0) FROM public.customer_wallets),
    'verified_recharges_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_ledger_entries WHERE entry_type = 'topup_credit' AND status = 'completed'),
    'wallet_fee_deductions_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_ledger_entries WHERE entry_type = 'booking_fee_debit' AND status = 'completed'),
    'wallet_refunds_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_refunds WHERE status = 'completed'),
    'pending_topups_count', (SELECT COUNT(*) FROM public.wallet_topups WHERE status IN ('created', 'pending')),
    'failed_topups_count', (SELECT COUNT(*) FROM public.wallet_topups WHERE status = 'failed'),
    'settings', (SELECT to_jsonb(ws) FROM public.wallet_settings ws WHERE ws.id = 1)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_wallet_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_wallet_summary() TO authenticated;

CREATE OR REPLACE FUNCTION public.search_admin_wallet_transactions(
  p_query TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_q TEXT := '%' || lower(trim(COALESCE(p_query, ''))) || '%';
  v_rows JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role INTO v_role
  FROM public.admin_users
  WHERE user_id = v_uid AND is_active = true;

  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin', 'support_admin') THEN
    RAISE EXCEPTION 'Unauthorized admin transaction search';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      e.id,
      e.customer_id,
      p.customer_code,
      p.full_name,
      e.entry_type,
      e.direction,
      e.status,
      e.amount_paise,
      e.cash_component_paise,
      e.credits_component_paise,
      e.payment_method,
      e.related_booking_id,
      e.payment_reference,
      e.description,
      e.created_at
    FROM public.wallet_ledger_entries e
    LEFT JOIN public.profiles p ON p.id = e.customer_id
    WHERE v_q = '%%'
       OR lower(e.id::TEXT) LIKE v_q
       OR lower(COALESCE(p.customer_code, '')) LIKE v_q
       OR lower(COALESCE(e.related_booking_id::TEXT, '')) LIKE v_q
       OR lower(COALESCE(e.payment_reference, '')) LIKE v_q
       OR lower(COALESCE(p.full_name, '')) LIKE v_q
    ORDER BY e.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) TO authenticated;
