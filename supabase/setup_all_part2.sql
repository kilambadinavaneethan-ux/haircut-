-- CONSOLIDATED PLATFORM SETUP SNAPSHOT — PART 2 OF 2 (20261216000001 through 20261222000004).
-- Run AFTER supabase/setup_all_part1.sql has completed cleanly.

-- ============================================================================
-- Migration: 20261216000001_admin_record_settlement.sql
-- ============================================================================
ALTER TABLE public.financial_ledger
  ADD COLUMN IF NOT EXISTS payment_method TEXT CHECK (payment_method IN ('upi', 'bank_transfer', 'cash', 'gateway')),
  ADD COLUMN IF NOT EXISTS reference_number TEXT,
  ADD COLUMN IF NOT EXISTS payment_date DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT CHECK (length(notes) <= 500),
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS financial_ledger_unique_settlement_ref
  ON public.financial_ledger (shop_id, reference_number)
  WHERE kind = 'settlement' AND reference_number IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_record_settlement(
  p_shop_id UUID,
  p_amount_paise INTEGER,
  p_method TEXT,
  p_reference TEXT,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT NULL,
  p_allow_adjustment BOOLEAN DEFAULT FALSE
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_balance INTEGER;
  v_clean_ref TEXT := NULLIF(TRIM(p_reference), '');
  v_entry_id UUID;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Settlement amount must be greater than zero';
  END IF;

  IF p_method NOT IN ('upi', 'bank_transfer', 'cash', 'gateway') THEN
    RAISE EXCEPTION 'Unsupported payment method';
  END IF;

  IF v_clean_ref IS NULL THEN
    RAISE EXCEPTION 'Transaction reference is required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.financial_ledger
    WHERE shop_id = p_shop_id AND kind = 'settlement' AND reference_number = v_clean_ref
  ) THEN
    RAISE EXCEPTION 'Duplicate settlement reference for this salon';
  END IF;

  v_balance := COALESCE((
    SELECT SUM(amount_paise)
    FROM public.financial_ledger
    WHERE shop_id = p_shop_id AND kind IN ('walkin', 'settlement', 'reversal')
  ), 0);

  IF NOT p_allow_adjustment AND p_amount_paise > v_balance THEN
    RAISE EXCEPTION 'Settlement amount (%) exceeds verified outstanding balance (%)', p_amount_paise, v_balance;
  END IF;

  INSERT INTO public.financial_ledger (
    shop_id,
    kind,
    amount_paise,
    payment_method,
    reference_number,
    payment_date,
    notes,
    verified_by,
    verified_at
  ) VALUES (
    p_shop_id,
    'settlement',
    -p_amount_paise,
    p_method,
    v_clean_ref,
    COALESCE(p_payment_date, CURRENT_DATE),
    NULLIF(TRIM(p_notes), ''),
    v_admin_id,
    NOW()
  )
  RETURNING id INTO v_entry_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_admin_id,
    'ADMIN_SETTLEMENT_RECORDED',
    'financial_ledger',
    v_entry_id::TEXT,
    jsonb_build_object(
      'shop_id', p_shop_id,
      'amount_paise', p_amount_paise,
      'method', p_method,
      'reference', v_clean_ref,
      'payment_date', COALESCE(p_payment_date, CURRENT_DATE)
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'entry_id', v_entry_id,
    'previous_balance_paise', v_balance,
    'new_balance_paise', v_balance - p_amount_paise
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_settlement(UUID, INTEGER, TEXT, TEXT, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_settlement(UUID, INTEGER, TEXT, TEXT, DATE, TEXT, BOOLEAN) TO authenticated;

-- ============================================================================
-- Migration: 20261216000002_admin_provision_gender_and_staff.sql
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.mark_password_changed()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.profiles
  SET must_change_password = FALSE, updated_at = NOW()
  WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.mark_password_changed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_password_changed() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_assign_staff_to_shop(
  p_user_id UUID,
  p_shop_id UUID,
  p_designation TEXT DEFAULT 'barber'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_role TEXT := COALESCE(NULLIF(TRIM(LOWER(p_designation)), ''), 'barber');
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE id = p_shop_id) THEN
    RAISE EXCEPTION 'Selected salon does not exist';
  END IF;

  INSERT INTO public.shop_staff (shop_id, user_id, role)
  VALUES (p_shop_id, p_user_id, v_clean_role)
  ON CONFLICT (shop_id, user_id) DO UPDATE
    SET role = EXCLUDED.role;

  RETURN jsonb_build_object('success', TRUE, 'shop_id', p_shop_id, 'role', v_clean_role);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_assign_staff_to_shop(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_staff_to_shop(UUID, UUID, TEXT) TO authenticated;

-- ============================================================================
-- Migration: 20261216000003_admin_rbac_six_roles.sql
-- ============================================================================
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_admin_scope_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_admin_scope_check
  CHECK (
    admin_scope IN (
      'super_admin',
      'operations_admin',
      'finance_admin',
      'support_admin',
      'account_admin',
      'analytics_admin',
      'verification_admin',
      'regional_manager'
    )
  );

CREATE TABLE IF NOT EXISTS public.admin_role_permissions (
  admin_scope TEXT NOT NULL,
  permission TEXT NOT NULL,
  PRIMARY KEY (admin_scope, permission)
);

INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'shops.view'), ('super_admin', 'shops.approve'), ('super_admin', 'shops.suspend'),
  ('super_admin', 'queues.manage'), ('super_admin', 'accounts.view'), ('super_admin', 'accounts.create'),
  ('super_admin', 'accounts.suspend'), ('super_admin', 'admins.manage'), ('super_admin', 'payments.view'),
  ('super_admin', 'settlements.verify'), ('super_admin', 'refunds.process'), ('super_admin', 'fees.configure'),
  ('super_admin', 'support.manage'), ('super_admin', 'analytics.view'), ('super_admin', 'locations.view'),
  ('super_admin', 'audit.view'), ('super_admin', 'platform.manage'),
  ('operations_admin', 'shops.view'), ('operations_admin', 'shops.approve'),
  ('operations_admin', 'shops.suspend'), ('operations_admin', 'queues.manage'),
  ('finance_admin', 'payments.view'), ('finance_admin', 'settlements.verify'), ('finance_admin', 'refunds.process'),
  ('support_admin', 'support.manage'), ('support_admin', 'accounts.view'),
  ('support_admin', 'payments.view'), ('support_admin', 'audit.view'),
  ('account_admin', 'accounts.view'), ('account_admin', 'accounts.create'),
  ('account_admin', 'accounts.suspend'), ('account_admin', 'audit.view'),
  ('analytics_admin', 'analytics.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

ALTER TABLE public.admin_role_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_role_permissions FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.admin_role_permissions TO authenticated;
DROP POLICY IF EXISTS admin_role_permissions_read ON public.admin_role_permissions;
CREATE POLICY admin_role_permissions_read ON public.admin_role_permissions
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.has_admin_permission(p_permission TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT;
  v_role TEXT;
  v_state TEXT;
BEGIN
  SELECT role, admin_scope, account_state
  INTO v_role, v_scope, v_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_role IS DISTINCT FROM 'admin' OR v_state IS DISTINCT FROM 'active' THEN
    RETURN FALSE;
  END IF;

  IF v_scope IN ('verification_admin', 'regional_manager') THEN
    v_scope := 'operations_admin';
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.admin_role_permissions
    WHERE admin_scope = v_scope AND permission = p_permission
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_admin_permission(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_admin_permission(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_admin_scope(p_user_id UUID, p_scope TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_scope TEXT;
  v_target public.profiles%ROWTYPE;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  SELECT admin_scope INTO v_caller_scope FROM public.profiles WHERE id = auth.uid();
  IF v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin scope required to change administrative roles';
  END IF;

  IF p_scope NOT IN (
    'super_admin',
    'operations_admin',
    'finance_admin',
    'support_admin',
    'account_admin',
    'analytics_admin'
  ) THEN
    RAISE EXCEPTION 'Invalid admin role: %', p_scope;
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_target.role <> 'admin' THEN
    RAISE EXCEPTION 'Target account is not an administrator';
  END IF;

  IF v_target.id = auth.uid() AND p_scope <> 'super_admin' THEN
    RAISE EXCEPTION 'Cannot demote your own Super Admin role';
  END IF;

  IF v_target.admin_scope = 'super_admin' AND p_scope <> 'super_admin' THEN
    PERFORM pg_advisory_xact_lock(19870221);
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE role = 'admin' AND account_state = 'active' AND admin_scope = 'super_admin' AND id <> v_target.id
    ) THEN
      RAISE EXCEPTION 'Cannot demote the last active Super Admin';
    END IF;
  END IF;

  UPDATE public.profiles
  SET admin_scope = p_scope, updated_at = NOW()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'ADMIN_SCOPE_UPDATED',
    'profiles',
    p_user_id::TEXT,
    jsonb_build_object(
      'previous_scope', v_target.admin_scope,
      'new_scope', p_scope
    )
  );

  RETURN jsonb_build_object('success', TRUE, 'user_id', p_user_id, 'admin_scope', p_scope);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.bootstrap_super_admin(p_admin_uuid UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.profiles
  SET role = 'admin', admin_scope = 'super_admin', account_state = 'active', updated_at = NOW()
  WHERE id = p_admin_uuid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile % not found', p_admin_uuid;
  END IF;

  RETURN jsonb_build_object('success', TRUE, 'super_admin_id', p_admin_uuid);
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_super_admin(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_super_admin(UUID) TO service_role;

-- ============================================================================
-- Migration: 20261216000004_fix_service_categories_tamil_utf8.sql
-- ============================================================================
INSERT INTO public.service_categories (name, name_tamil, description, audience, icon, display_order)
VALUES
  ('Men Haircut & Styling', 'ஆண்கள் முடி வெட்டு & ஸ்டைலிங்', 'Classic, fade, layer, kids cuts & styling', 'men', 'cut-outline', 10),
  ('Beard & Shave', 'தாடி & ஷேவிங்', 'Trimming, shaping, clean & premium shaves', 'men', 'man-outline', 20),
  ('Men Hair Care', 'ஆண்கள் முடி பராமரிப்பு', 'Wash, hair spa, colouring & head massage', 'men', 'water-outline', 30),
  ('Men Skin Care', 'ஆண்கள் சரும பராமரிப்பு', 'Facial, cleanup, face massage & de-tan', 'men', 'sunny-outline', 40),
  ('Groom & Men Packages', 'மணமகன் & ஆண்கள் தொகுப்பு', 'Combo grooming & groom packages', 'men', 'gift-outline', 50),
  ('Women Haircut & Styling', 'பெண்கள் முடி வெட்டு & ஸ்டைலிங்', 'Trimming, layer, step, bob, blow dry & styling', 'women', 'woman-outline', 60),
  ('Women Hair Care', 'பெண்கள் முடி பராமரிப்பு', 'Wash, spa, highlight, smoothing, keratin', 'women', 'sparkles-outline', 70),
  ('Beauty & Threading', 'அழகு & த்ரெடிங்', 'Eyebrow/face threading, facial, de-tan & makeup', 'women', 'flower-outline', 80),
  ('Waxing', 'வாக்சிங்', 'Hand, leg & salon-configured waxing', 'women', 'body-outline', 90),
  ('Nail Care', 'நகம் பராமரிப்பு', 'Manicure, pedicure, nail art & extensions', 'women', 'color-palette-outline', 100),
  ('Bridal & Occasion', 'மணப்பெண் அலங்காரம்', 'Bridal, engagement, reception makeup & saree draping', 'women', 'ribbon-outline', 110),
  ('Common & Unisex Services', 'அனைவருக்குமான சேவைகள்', 'Common hair care, spa & family packages', 'all', 'people-outline', 120)
ON CONFLICT (audience, name) DO UPDATE
SET name_tamil = EXCLUDED.name_tamil,
    updated_at = timezone('utc'::text, now())
WHERE public.service_categories.name_tamil IS NULL
   OR public.service_categories.name_tamil LIKE '%à®%'
   OR public.service_categories.name_tamil LIKE '%Ã%';


-- ============================================================================
-- Migration: 20261216000005_trimly_wallet_system.sql
-- ============================================================================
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

-- ============================================================================
-- Migration: 20261216000006_admin_wallet_management.sql
-- ============================================================================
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

-- ============================================================================
-- Migration: 20261216000007_customer_favourites_stylists_alerts.sql
-- ============================================================================
-- ============================================================================
-- Migration: 20261216000007_customer_favourites_stylists_alerts.sql
-- Purpose: Extend customer favourites to support saved stylists and optional
--          availability alerts while preserving existing customer_favourites.
-- ============================================================================

-- 1. Saved Stylists (separate from salons, with unique constraint & RLS)
CREATE TABLE IF NOT EXISTS public.customer_favourite_stylists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_favourite_stylist UNIQUE (customer_id, barber_id)
);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_stylists_customer
  ON public.customer_favourite_stylists (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_stylists_barber
  ON public.customer_favourite_stylists (barber_id);

ALTER TABLE public.customer_favourite_stylists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourite_stylists FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.customer_favourite_stylists TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_stylists'
      AND policyname = 'active_customer_favourite_stylists'
  ) THEN
    CREATE POLICY active_customer_favourite_stylists
      ON public.customer_favourite_stylists
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING ((SELECT public.account_active()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_stylists'
      AND policyname = 'own_customer_favourite_stylists'
  ) THEN
    CREATE POLICY own_customer_favourite_stylists
      ON public.customer_favourite_stylists
      FOR ALL
      TO authenticated
      USING (customer_id = auth.uid())
      WITH CHECK (customer_id = auth.uid());
  END IF;
END $$;

-- 2. Optional Availability Alerts for Favourite Salons & Stylists
CREATE TABLE IF NOT EXISTS public.customer_favourite_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('salon', 'stylist')),
  target_id UUID NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  alert_on_open BOOLEAN NOT NULL DEFAULT false,
  alert_on_queue_reopen BOOLEAN NOT NULL DEFAULT false,
  alert_on_short_wait BOOLEAN NOT NULL DEFAULT false,
  alert_on_stylist_available BOOLEAN NOT NULL DEFAULT false,
  alert_on_slot_available BOOLEAN NOT NULL DEFAULT false,
  last_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_favourite_alert UNIQUE (customer_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_alerts_customer
  ON public.customer_favourite_alerts (customer_id, target_type);

ALTER TABLE public.customer_favourite_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourite_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_favourite_alerts TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_alerts'
      AND policyname = 'active_customer_favourite_alerts'
  ) THEN
    CREATE POLICY active_customer_favourite_alerts
      ON public.customer_favourite_alerts
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING ((SELECT public.account_active()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_alerts'
      AND policyname = 'own_customer_favourite_alerts'
  ) THEN
    CREATE POLICY own_customer_favourite_alerts
      ON public.customer_favourite_alerts
      FOR ALL
      TO authenticated
      USING (customer_id = auth.uid())
      WITH CHECK (customer_id = auth.uid());
  END IF;
END $$;

-- ============================================================================
-- Migration: 20261217000001_salon_logo_management.sql
-- ============================================================================
-- ============================================================================
-- Migration: 20261217000001_salon_logo_management.sql
-- Purpose: Complete Salon Logo Management System (one approved logo + at most
--          one pending replacement per salon, <= 10,000 bytes, <= 256x256,
--          private 'salon-logos' bucket, admin moderation, audit & notifications).
-- ============================================================================

-- 1. Additive columns on public.shops (preserving all existing salon records)
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS logo_path TEXT,
  ADD COLUMN IF NOT EXISTS pending_logo_path TEXT,
  ADD COLUMN IF NOT EXISTS logo_status TEXT NOT NULL DEFAULT 'none'
    CHECK (logo_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS logo_size_bytes INTEGER
    CHECK (logo_size_bytes IS NULL OR (logo_size_bytes > 0 AND logo_size_bytes <= 10000)),
  ADD COLUMN IF NOT EXISTS logo_width INTEGER
    CHECK (logo_width IS NULL OR (logo_width > 0 AND logo_width <= 256)),
  ADD COLUMN IF NOT EXISTS logo_height INTEGER
    CHECK (logo_height IS NULL OR (logo_height > 0 AND logo_height <= 256)),
  ADD COLUMN IF NOT EXISTS pending_logo_size_bytes INTEGER
    CHECK (pending_logo_size_bytes IS NULL OR (pending_logo_size_bytes > 0 AND pending_logo_size_bytes <= 10000)),
  ADD COLUMN IF NOT EXISTS pending_logo_width INTEGER
    CHECK (pending_logo_width IS NULL OR (pending_logo_width > 0 AND pending_logo_width <= 256)),
  ADD COLUMN IF NOT EXISTS pending_logo_height INTEGER
    CHECK (pending_logo_height IS NULL OR (pending_logo_height > 0 AND pending_logo_height <= 256)),
  ADD COLUMN IF NOT EXISTS logo_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS logo_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS logo_reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS logo_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS logo_rejection_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_shops_logo_status
  ON public.shops (logo_status)
  WHERE logo_status IN ('pending', 'rejected');

-- 2. Private Storage Bucket: salon-logos (max 10,000 bytes, WebP/JPEG/PNG only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'salon-logos',
      'salon-logos',
      false,
      10000,
      ARRAY['image/webp', 'image/jpeg', 'image/png']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = 10000,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

    DROP POLICY IF EXISTS "salon_logos_admin_select" ON storage.objects;
    CREATE POLICY "salon_logos_admin_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'salon-logos' AND public.is_admin());

    DROP POLICY IF EXISTS "salon_logos_owner_select" ON storage.objects;
    CREATE POLICY "salon_logos_owner_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'salon-logos'
        AND EXISTS (
          SELECT 1 FROM public.shops s
          WHERE s.id::text = (storage.foldername(name))[1]
            AND s.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS "salon_logos_owner_insert" ON storage.objects;
    CREATE POLICY "salon_logos_owner_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'salon-logos'
        AND (
          public.is_admin()
          OR EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id::text = (storage.foldername(name))[1]
              AND s.owner_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "salon_logos_admin_delete" ON storage.objects;
    CREATE POLICY "salon_logos_admin_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'salon-logos'
        AND (
          public.is_admin()
          OR (
            EXISTS (
              SELECT 1 FROM public.shops s
              WHERE s.id::text = (storage.foldername(name))[1]
                AND s.owner_id = auth.uid()
                AND COALESCE(s.logo_path, '') <> name
            )
          )
        )
      );
  END IF;
END $$;

-- 3. Prevent owners or staff from self-approving logos via direct table updates
CREATE OR REPLACE FUNCTION public.fn_protect_shop_logo_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (
    OLD.logo_status IS DISTINCT FROM NEW.logo_status
    OR OLD.logo_path IS DISTINCT FROM NEW.logo_path
    OR OLD.logo_reviewed_by IS DISTINCT FROM NEW.logo_reviewed_by
    OR OLD.logo_reviewed_at IS DISTINCT FROM NEW.logo_reviewed_at
    OR OLD.logo_rejection_reason IS DISTINCT FROM NEW.logo_rejection_reason
  ) THEN
    IF NOT (
      public.is_admin()
      OR COALESCE(current_setting('trimly.logo_rpc_bypass', true), '') = 'on'
    ) THEN
      RAISE EXCEPTION 'Unauthorized: Salon logo moderation fields can only be updated through verified server operations.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_logo_fields ON public.shops;
CREATE TRIGGER trg_protect_shop_logo_fields
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_shop_logo_fields();

-- 4. Owner RPC: Submit or Replace Pending Salon Logo (keeps existing approved logo_path)
CREATE OR REPLACE FUNCTION public.owner_submit_salon_logo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a salon logo.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Logo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > 10000 THEN
    RAISE EXCEPTION 'Logo file size must be between 1 and 10,000 bytes.';
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 256 OR p_height > 256 THEN
    RAISE EXCEPTION 'Logo dimensions must be at most 256x256 pixels.';
  END IF;

  v_old_pending := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_logo_path = trim(p_pending_path),
      pending_logo_size_bytes = p_size_bytes,
      pending_logo_width = p_width,
      pending_logo_height = p_height,
      logo_status = 'pending',
      logo_uploaded_by = v_uid,
      logo_updated_at = now(),
      logo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_logo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'logo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 5. Owner RPC: Remove Salon Logo (clears active & pending references)
CREATE OR REPLACE FUNCTION public.owner_remove_salon_logo(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the salon owner can remove this salon logo.';
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET logo_path = NULL,
      logo_url = NULL,
      pending_logo_path = NULL,
      logo_status = 'none',
      logo_size_bytes = NULL,
      logo_width = NULL,
      logo_height = NULL,
      pending_logo_size_bytes = NULL,
      pending_logo_width = NULL,
      pending_logo_height = NULL,
      logo_rejection_reason = NULL,
      logo_updated_at = now(),
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_REMOVED',
    'shops',
    p_shop_id::text,
    jsonb_build_object('removed_logo_path', v_shop.logo_path, 'removed_pending_path', v_shop.pending_logo_path)
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'removed_logo_path', v_shop.logo_path,
    'removed_pending_path', v_shop.pending_logo_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_remove_salon_logo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_remove_salon_logo(UUID) TO authenticated;

-- 6. Admin RPC: Approve, Reject, or Remove Salon Logo
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_logo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_logo_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only authorized administrators can moderate salon logos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_logo_path := v_shop.logo_path;
  v_old_pending_path := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_logo_path IS NULL THEN
      RAISE EXCEPTION 'No pending logo found to approve.';
    END IF;

    UPDATE public.shops
    SET logo_path = v_shop.pending_logo_path,
        logo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), logo_url),
        logo_size_bytes = COALESCE(v_shop.pending_logo_size_bytes, logo_size_bytes),
        logo_width = COALESCE(v_shop.pending_logo_width, logo_width),
        logo_height = COALESCE(v_shop.pending_logo_height, logo_height),
        pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'approved',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = NULL,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Approved';
    v_notify_msg := format('Your logo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = CASE WHEN v_shop.logo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Rejected';
    v_notify_msg := format('Your logo submission for %s was rejected: %s', v_shop.name, v_reason);
  ELSE
    -- remove inappropriate logo
    UPDATE public.shops
    SET logo_path = NULL,
        logo_url = NULL,
        pending_logo_path = NULL,
        logo_size_bytes = NULL,
        logo_width = NULL,
        logo_height = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'rejected',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Removed';
    v_notify_msg := format('The logo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_logo_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_LOGO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_LOGO_REJECTED'
      ELSE 'SALON_LOGO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_logo_path', v_old_logo_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_logo_path IS NOT NULL AND v_old_logo_path <> v_old_pending_path THEN jsonb_build_array(v_old_logo_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN (
        SELECT jsonb_agg(p) FROM (VALUES (v_old_logo_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      )
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- Notify PostgREST to reload the schema cache immediately
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- Migration: 20261217000002_trimly_trust_rewards_and_performance.sql
-- ============================================================================

-- Trimly Trust, Analysis, Feedback Rewards & Professional Performance System
-- Migration: 20261217000002_trimly_trust_rewards_and_performance.sql
-- Additive, non-destructive migration preserving all existing data, wallets, reviews, and RBAC.

-- ============================================================================
-- 1. ADMIN RBAC EXTENSIONS (Review Admin, Read-Only Analyst & Trust Permissions)
-- ============================================================================
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_admin_scope_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_admin_scope_check
  CHECK (
    admin_scope IN (
      'super_admin',
      'operations_admin',
      'finance_admin',
      'support_admin',
      'account_admin',
      'analytics_admin',
      'review_admin',
      'read_only_analyst',
      'verification_admin',
      'regional_manager'
    )
  );

INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'trust.view'),
  ('super_admin', 'reviews.moderate'),
  ('super_admin', 'rewards.configure'),
  ('super_admin', 'rewards.adjust'),
  ('super_admin', 'scoring.configure'),
  ('super_admin', 'fraud.manage'),
  ('finance_admin', 'trust.view'),
  ('finance_admin', 'rewards.configure'),
  ('finance_admin', 'rewards.adjust'),
  ('support_admin', 'trust.view'),
  ('analytics_admin', 'trust.view'),
  ('review_admin', 'trust.view'),
  ('review_admin', 'reviews.moderate'),
  ('review_admin', 'fraud.manage'),
  ('review_admin', 'audit.view'),
  ('read_only_analyst', 'trust.view'),
  ('read_only_analyst', 'analytics.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_set_admin_scope(p_user_id UUID, p_scope TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_scope TEXT;
  v_target public.profiles%ROWTYPE;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  SELECT admin_scope INTO v_caller_scope FROM public.profiles WHERE id = auth.uid();
  IF v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin scope required to change administrative roles';
  END IF;

  IF p_scope NOT IN (
    'super_admin',
    'operations_admin',
    'finance_admin',
    'support_admin',
    'account_admin',
    'analytics_admin',
    'review_admin',
    'read_only_analyst'
  ) THEN
    RAISE EXCEPTION 'Invalid admin role: %', p_scope;
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_target.role <> 'admin' THEN
    RAISE EXCEPTION 'Target administrator not found';
  END IF;

  UPDATE public.profiles SET admin_scope = p_scope, updated_at = now() WHERE id = p_user_id;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'ADMIN_SCOPE_UPDATED', 'profiles', p_user_id::text, jsonb_build_object('new_scope', p_scope));

  RETURN jsonb_build_object('ok', true, 'user_id', p_user_id, 'admin_scope', p_scope);
END;
$$;

-- ============================================================================
-- 2. PERMANENT STAFF PROFESSIONAL PROFILES & EMPLOYMENT HISTORY
-- ============================================================================
CREATE SEQUENCE IF NOT EXISTS public.professional_code_seq START WITH 100250 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.professional_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_code TEXT NOT NULL UNIQUE DEFAULT ('TR-ST-' || nextval('public.professional_code_seq')::text),
  headline TEXT,
  bio TEXT,
  skills TEXT[] NOT NULL DEFAULT '{}',
  verified_since TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  is_discoverable BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_professional_profiles_code ON public.professional_profiles(professional_code);

CREATE TABLE IF NOT EXISTS public.staff_employment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'barber',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  left_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'transferred')),
  verification_source TEXT NOT NULL DEFAULT 'shop_staff',
  verified_completed_services INTEGER NOT NULL DEFAULT 0,
  unique_customers_served INTEGER NOT NULL DEFAULT 0,
  repeat_customer_ratio NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  rating_during_employment NUMERIC(3,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_staff_emp_prof ON public.staff_employment_history(professional_id, joined_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_emp_shop ON public.staff_employment_history(shop_id, status);

CREATE TABLE IF NOT EXISTS public.professional_profile_access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '14 days'),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  responded_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_prof_access_prof ON public.professional_profile_access_requests(professional_id, status);
CREATE INDEX IF NOT EXISTS idx_prof_access_owner ON public.professional_profile_access_requests(owner_id, status);

-- Backfill professional_profiles for existing staff & linked barbers
INSERT INTO public.professional_profiles (user_id, verified_since)
SELECT DISTINCT p.id, COALESCE(p.created_at, now())
FROM public.profiles p
WHERE p.role = 'staff'
   OR EXISTS (SELECT 1 FROM public.shop_staff ss WHERE ss.user_id = p.id)
   OR EXISTS (SELECT 1 FROM public.barbers b WHERE b.user_id = p.id)
ON CONFLICT (user_id) DO NOTHING;

-- Backfill active employment history from shop_staff
INSERT INTO public.staff_employment_history (
  professional_id, user_id, shop_id, barber_id, role, joined_at, status, verification_source
)
SELECT
  pp.id,
  ss.user_id,
  ss.shop_id,
  (SELECT b.id FROM public.barbers b WHERE b.shop_id = ss.shop_id AND b.user_id = ss.user_id LIMIT 1),
  COALESCE(ss.role, 'barber'),
  COALESCE(ss.created_at, now()),
  'active',
  'shop_staff_backfill'
FROM public.shop_staff ss
JOIN public.professional_profiles pp ON pp.user_id = ss.user_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.staff_employment_history seh
  WHERE seh.professional_id = pp.id AND seh.shop_id = ss.shop_id AND seh.status = 'active'
);

-- ============================================================================
-- 3. ONE CUSTOMER, ONE SALON, ONE REVIEW & VERIFIED FEEDBACK TABLES
-- ============================================================================
ALTER TABLE public.shop_reviews
  ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edit_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS owner_reply TEXT,
  ADD COLUMN IF NOT EXISTS owner_replied_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS owner_replied_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS service_audience TEXT NOT NULL DEFAULT 'common' CHECK (service_audience IN ('men', 'women', 'unisex', 'common')),
  ADD COLUMN IF NOT EXISTS fraud_risk TEXT NOT NULL DEFAULT 'low' CHECK (fraud_risk IN ('low', 'medium', 'high', 'critical')),
  ADD COLUMN IF NOT EXISTS fraud_reasons TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_verified_visit BOOLEAN NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_shop_reviews_id') THEN
    ALTER TABLE public.shop_reviews ADD CONSTRAINT uq_shop_reviews_id UNIQUE (id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.review_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  queue_id UUID REFERENCES public.queue_entries(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_rating INTEGER NOT NULL CHECK (previous_rating BETWEEN 1 AND 5),
  previous_comment TEXT,
  previous_categories JSONB DEFAULT '{}'::jsonb,
  previous_tags TEXT[] DEFAULT '{}',
  edit_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_review_revisions_review ON public.review_revisions(review_id, created_at DESC);

-- Non-destructively deduplicate any existing (customer_id, shop_id) reviews before adding UNIQUE constraint
DO $$
DECLARE
  v_dup RECORD;
  v_keep_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_shop_reviews_customer_shop') THEN
    FOR v_dup IN
      SELECT customer_id, shop_id
      FROM public.shop_reviews
      GROUP BY customer_id, shop_id
      HAVING COUNT(*) > 1
    LOOP
      SELECT id INTO v_keep_id
      FROM public.shop_reviews
      WHERE customer_id = v_dup.customer_id AND shop_id = v_dup.shop_id
      ORDER BY COALESCE(updated_at, created_at) DESC, created_at DESC
      LIMIT 1;

      INSERT INTO public.review_revisions (
        review_id, queue_id, appointment_id, shop_id, customer_id,
        previous_rating, previous_comment, edit_reason, created_at
      )
      SELECT
        v_keep_id, queue_id, appointment_id, shop_id, customer_id,
        rating, comment, 'Migrated duplicate historical review', created_at
      FROM public.shop_reviews
      WHERE customer_id = v_dup.customer_id
        AND shop_id = v_dup.shop_id
        AND id <> v_keep_id;

      DELETE FROM public.shop_reviews
      WHERE customer_id = v_dup.customer_id
        AND shop_id = v_dup.shop_id
        AND id <> v_keep_id;
    END LOOP;

    ALTER TABLE public.shop_reviews
      ADD CONSTRAINT uq_shop_reviews_customer_shop UNIQUE (customer_id, shop_id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.review_category_ratings (
  review_id UUID PRIMARY KEY REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  service_quality SMALLINT CHECK (service_quality BETWEEN 1 AND 5),
  hygiene SMALLINT CHECK (hygiene BETWEEN 1 AND 5),
  staff_behaviour SMALLINT CHECK (staff_behaviour BETWEEN 1 AND 5),
  value_for_money SMALLINT CHECK (value_for_money BETWEEN 1 AND 5),
  waiting_experience SMALLINT CHECK (waiting_experience BETWEEN 1 AND 5),
  price_correct TEXT CHECK (price_correct IN ('yes', 'no', 'na')),
  wait_reasonable TEXT CHECK (wait_reasonable IN ('yes', 'no', 'na')),
  visit_again TEXT CHECK (visit_again IN ('yes', 'no', 'na')),
  would_recommend TEXT CHECK (would_recommend IN ('yes', 'no', 'na')),
  info_accurate TEXT CHECK (info_accurate IN ('yes', 'no', 'na')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_feedback_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  polarity TEXT NOT NULL CHECK (polarity IN ('positive', 'negative')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_review_tag UNIQUE (review_id, tag)
);

CREATE TABLE IF NOT EXISTS public.review_verification_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  queue_id UUID REFERENCES public.queue_entries(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  service_audience TEXT NOT NULL DEFAULT 'common',
  completed_at TIMESTAMPTZ NOT NULL,
  promised_wait_minutes INTEGER,
  actual_wait_minutes INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_review_evidence_review ON public.review_verification_evidence(review_id);

-- Stylist Reviews: One active review per (customer_id, professional_id)
ALTER TABLE public.stylist_reviews
  ADD COLUMN IF NOT EXISTS professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS service_quality SMALLINT CHECK (service_quality BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS communication SMALLINT CHECK (communication BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS hygiene SMALLINT CHECK (hygiene BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS professional_behaviour SMALLINT CHECK (professional_behaviour BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS overall_satisfaction SMALLINT CHECK (overall_satisfaction BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS skill_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Link existing stylist_reviews to professional_profiles where barber has user_id
UPDATE public.stylist_reviews sr
SET professional_id = pp.id
FROM public.barbers b
JOIN public.professional_profiles pp ON pp.user_id = b.user_id
WHERE sr.barber_id = b.id
  AND sr.professional_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_stylist_review_customer_professional
  ON public.stylist_reviews(customer_id, professional_id)
  WHERE professional_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.review_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reporter_role TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_review_report_once UNIQUE (review_id, reporter_id)
);

CREATE TABLE IF NOT EXISTS public.review_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  appellant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  decision_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_fraud_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  signals TEXT[] NOT NULL DEFAULT '{}',
  auto_held_reward BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cleared', 'confirmed_fraud')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_moderation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  moderator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  reason TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 4. TRIMLY REWARD CREDITS, EARNING RULES, CONVERSION & BUDGETS
-- ============================================================================
ALTER TABLE public.wallet_settings
  ADD COLUMN IF NOT EXISTS feedback_rewards_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS credits_redemption_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.reward_policy_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL UNIQUE,
  credits_per_inr INTEGER NOT NULL DEFAULT 10 CHECK (credits_per_inr >= 1),
  min_redemption_credits INTEGER NOT NULL DEFAULT 10 CHECK (min_redemption_credits >= 1),
  max_credits_per_booking INTEGER NOT NULL DEFAULT 50 CHECK (max_credits_per_booking >= 1),
  max_discount_pct INTEGER NOT NULL DEFAULT 25 CHECK (max_discount_pct BETWEEN 1 AND 100),
  max_daily_redemption_credits INTEGER NOT NULL DEFAULT 100 CHECK (max_daily_redemption_credits >= 1),
  max_monthly_redemption_credits INTEGER NOT NULL DEFAULT 500 CHECK (max_monthly_redemption_credits >= 1),
  min_booking_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_booking_paise >= 0),
  credit_validity_days INTEGER NOT NULL DEFAULT 90 CHECK (credit_validity_days >= 1),
  expiry_reminder_days INTEGER NOT NULL DEFAULT 7 CHECK (expiry_reminder_days >= 1),
  funding_mode TEXT NOT NULL DEFAULT 'platform_funded' CHECK (funding_mode IN ('platform_funded', 'owner_funded', 'shared', 'convenience_fee_only')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.reward_policy_versions (version_number, credits_per_inr, min_redemption_credits, max_credits_per_booking, credit_validity_days, is_active)
VALUES (1, 10, 10, 50, 90, true)
ON CONFLICT (version_number) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reward_earning_rules (
  rule_key TEXT PRIMARY KEY CHECK (rule_key IN (
    'first_verified_review',
    'first_completed_booking',
    'registration_bonus',
    'referral_reward',
    'birthday_reward',
    'repeat_loyalty',
    'promo_campaign',
    'special_event',
    'manual_goodwill'
  )),
  label TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT false,
  reward_credits INTEGER NOT NULL DEFAULT 0 CHECK (reward_credits >= 0),
  min_service_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_service_paise >= 0),
  min_account_age_days INTEGER NOT NULL DEFAULT 0 CHECK (min_account_age_days >= 0),
  required_verified_visits INTEGER NOT NULL DEFAULT 1 CHECK (required_verified_visits >= 0),
  max_per_account_daily INTEGER NOT NULL DEFAULT 2 CHECK (max_per_account_daily >= 0),
  max_per_account_weekly INTEGER NOT NULL DEFAULT 5 CHECK (max_per_account_weekly >= 0),
  max_per_account_monthly INTEGER NOT NULL DEFAULT 10 CHECK (max_per_account_monthly >= 0),
  max_per_salon INTEGER NOT NULL DEFAULT 1 CHECK (max_per_salon >= 0),
  max_lifetime_per_account INTEGER,
  max_platform_daily INTEGER NOT NULL DEFAULT 5000 CHECK (max_platform_daily >= 0),
  max_platform_monthly INTEGER NOT NULL DEFAULT 100000 CHECK (max_platform_monthly >= 0),
  holding_hours INTEGER NOT NULL DEFAULT 24 CHECK (holding_hours >= 0),
  expiry_days INTEGER NOT NULL DEFAULT 90 CHECK (expiry_days >= 1),
  campaign_start TIMESTAMPTZ,
  campaign_end TIMESTAMPTZ,
  applicable_cities TEXT[] NOT NULL DEFAULT '{}',
  applicable_shop_ids UUID[] NOT NULL DEFAULT '{}',
  applicable_categories TEXT[] NOT NULL DEFAULT '{}',
  require_fraud_check BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.reward_earning_rules (
  rule_key, label, enabled, reward_credits, max_per_account_daily, max_per_account_monthly, max_per_salon, holding_hours, expiry_days
) VALUES
  ('first_verified_review', 'First Verified Salon Review', true, 10, 2, 10, 1, 24, 90),
  ('first_completed_booking', 'First Completed Booking', false, 15, 1, 1, 1, 0, 90),
  ('registration_bonus', 'Customer Registration Bonus', false, 10, 1, 1, 1, 0, 60),
  ('referral_reward', 'Referral Rewards', false, 20, 2, 10, 1, 24, 90),
  ('birthday_reward', 'Birthday Rewards', false, 25, 1, 1, 1, 0, 30),
  ('repeat_loyalty', 'Repeat Customer Loyalty', false, 10, 1, 4, 2, 0, 90),
  ('promo_campaign', 'Promotional Campaign Rewards', false, 10, 1, 5, 1, 0, 60),
  ('special_event', 'Special Event Rewards', false, 15, 1, 3, 1, 0, 45),
  ('manual_goodwill', 'Manual Goodwill Credits', false, 0, 5, 20, 5, 0, 90)
ON CONFLICT (rule_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reward_budget_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  daily_budget_credits INTEGER NOT NULL DEFAULT 10000 CHECK (daily_budget_credits >= 0),
  weekly_budget_credits INTEGER NOT NULL DEFAULT 50000 CHECK (weekly_budget_credits >= 0),
  monthly_budget_credits INTEGER NOT NULL DEFAULT 200000 CHECK (monthly_budget_credits >= 0),
  max_outstanding_liability_paise INTEGER NOT NULL DEFAULT 5000000 CHECK (max_outstanding_liability_paise >= 0),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.reward_budget_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reward_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  rule_key TEXT NOT NULL REFERENCES public.reward_earning_rules(rule_key),
  credits_amount INTEGER NOT NULL CHECK (credits_amount > 0),
  max_budget_credits INTEGER NOT NULL CHECK (max_budget_credits > 0),
  spent_credits INTEGER NOT NULL DEFAULT 0 CHECK (spent_credits >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'completed')),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  target_cities TEXT[] NOT NULL DEFAULT '{}',
  target_shop_ids UUID[] NOT NULL DEFAULT '{}',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  reward_type TEXT NOT NULL DEFAULT 'first_verified_review',
  credits_awarded INTEGER NOT NULL DEFAULT 0 CHECK (credits_awarded >= 0),
  inr_value_paise INTEGER NOT NULL DEFAULT 0 CHECK (inr_value_paise >= 0),
  policy_version_id UUID REFERENCES public.reward_policy_versions(id),
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'issued', 'held', 'rejected', 'reversed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  hold_until TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_lifetime_first_review_reward UNIQUE (customer_id, shop_id, reward_type)
);

CREATE INDEX IF NOT EXISTS idx_review_reward_claims_status ON public.review_reward_claims(status, created_at DESC);

ALTER TABLE public.wallet_credit_grants
  DROP CONSTRAINT IF EXISTS wallet_credit_grants_source_type_check;

ALTER TABLE public.wallet_credit_grants
  ADD CONSTRAINT wallet_credit_grants_source_type_check
  CHECK (source_type IN ('referral_referrer', 'referral_referee', 'promo', 'goodwill', 'feedback_reward', 'loyalty', 'campaign', 'birthday', 'registration', 'special_event'));

ALTER TABLE public.wallet_credit_grants
  ADD COLUMN IF NOT EXISTS credits_initial INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credits_remaining INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS policy_version_id UUID REFERENCES public.reward_policy_versions(id),
  ADD COLUMN IF NOT EXISTS credits_per_inr INTEGER NOT NULL DEFAULT 10;

ALTER TABLE public.wallet_reservations
  ADD COLUMN IF NOT EXISTS credits_used INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS funding_mode TEXT DEFAULT 'platform_funded',
  ADD COLUMN IF NOT EXISTS reimbursement_paise INTEGER NOT NULL DEFAULT 0;

-- ============================================================================
-- 5. SCORING CONFIGURATION, QUALITY SCORES & BADGES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scoring_configuration_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  salon_weights JSONB NOT NULL DEFAULT '{
    "service_quality": 25,
    "hygiene": 15,
    "staff_behaviour": 10,
    "value_for_money": 10,
    "price_transparency": 10,
    "waiting_accuracy": 10,
    "booking_reliability": 10,
    "repeat_customer_ratio": 5,
    "recommendation_rate": 5
  }'::jsonb,
  staff_weights JSONB NOT NULL DEFAULT '{
    "service_quality": 35,
    "overall_satisfaction": 20,
    "behaviour": 15,
    "hygiene": 10,
    "repeat_customer_ratio": 10,
    "punctuality": 5,
    "reliability": 5
  }'::jsonb,
  bayesian_confidence_m INTEGER NOT NULL DEFAULT 20 CHECK (bayesian_confidence_m >= 1),
  analysis_period_days INTEGER NOT NULL DEFAULT 90 CHECK (analysis_period_days BETWEEN 7 AND 365),
  min_reviews_preliminary INTEGER NOT NULL DEFAULT 10,
  min_reviews_published INTEGER NOT NULL DEFAULT 25,
  min_reviews_badges INTEGER NOT NULL DEFAULT 50,
  wait_tolerance_minutes INTEGER NOT NULL DEFAULT 10,
  comparison_radius_km INTEGER NOT NULL DEFAULT 5,
  loyalty_thresholds JSONB NOT NULL DEFAULT '{"returning": 2, "loyal": 5, "highly_loyal": 10}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.scoring_configuration_versions (version_number, status, published_at)
VALUES (1, 'published', now())
ON CONFLICT (version_number) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_quality_scores (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  trimly_score NUMERIC(5,2),
  classification TEXT NOT NULL DEFAULT 'New Salon',
  star_average NUMERIC(3,2),
  bayesian_rating NUMERIC(3,2),
  verified_review_count INTEGER NOT NULL DEFAULT 0,
  unique_customers INTEGER NOT NULL DEFAULT 0,
  completed_visits INTEGER NOT NULL DEFAULT 0,
  repeat_customers INTEGER NOT NULL DEFAULT 0,
  repeat_customer_ratio NUMERIC(5,2),
  returning_customer_share NUMERIC(5,2),
  avg_wait_minutes NUMERIC(6,2),
  avg_service_minutes NUMERIC(6,2),
  booking_reliability_pct NUMERIC(5,2),
  price_transparency_pct NUMERIC(5,2),
  waiting_accuracy_pct NUMERIC(5,2),
  recommendation_pct NUMERIC(5,2),
  service_quality_pct NUMERIC(5,2),
  hygiene_pct NUMERIC(5,2),
  staff_behaviour_pct NUMERIC(5,2),
  value_for_money_pct NUMERIC(5,2),
  retention_30d_pct NUMERIC(5,2),
  retention_60d_pct NUMERIC(5,2),
  retention_90d_pct NUMERIC(5,2),
  config_version_id UUID REFERENCES public.scoring_configuration_versions(id),
  period_days INTEGER NOT NULL DEFAULT 90,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.salon_score_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  trimly_score NUMERIC(5,2),
  star_average NUMERIC(3,2),
  repeat_customer_ratio NUMERIC(5,2),
  verified_review_count INTEGER NOT NULL DEFAULT 0,
  config_version_id UUID REFERENCES public.scoring_configuration_versions(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_salon_score_history_shop ON public.salon_score_history(shop_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.professional_performance_scores (
  professional_id UUID PRIMARY KEY REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  professional_score NUMERIC(5,2),
  star_average NUMERIC(3,2),
  verified_review_count INTEGER NOT NULL DEFAULT 0,
  completed_visits INTEGER NOT NULL DEFAULT 0,
  completed_services INTEGER NOT NULL DEFAULT 0,
  unique_customers INTEGER NOT NULL DEFAULT 0,
  repeat_customers INTEGER NOT NULL DEFAULT 0,
  repeat_customer_ratio NUMERIC(5,2),
  service_quality_pct NUMERIC(5,2),
  overall_satisfaction_pct NUMERIC(5,2),
  behaviour_pct NUMERIC(5,2),
  hygiene_pct NUMERIC(5,2),
  punctuality_pct NUMERIC(5,2),
  reliability_pct NUMERIC(5,2),
  avg_service_minutes NUMERIC(6,2),
  recommendation_pct NUMERIC(5,2),
  skill_ratings JSONB NOT NULL DEFAULT '{}'::jsonb,
  config_version_id UUID REFERENCES public.scoring_configuration_versions(id),
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.badge_configuration (
  badge_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  min_score NUMERIC(5,2),
  min_rating NUMERIC(3,2),
  min_reviews INTEGER NOT NULL DEFAULT 0,
  min_metric_pct NUMERIC(5,2),
  priority INTEGER NOT NULL DEFAULT 10,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.badge_configuration (badge_key, label, description, min_score, min_rating, min_reviews, min_metric_pct, priority) VALUES
  ('business_verified', 'Trimly Business Verified', 'Verified by Trimly administration', NULL, NULL, 0, NULL, 1),
  ('outstanding_salon', 'Outstanding Salon', 'Trimly Score 95% or above with 25+ reviews', 95, NULL, 25, NULL, 2),
  ('top_rated', 'Top Rated', '4.5+ star rating with 50+ verified reviews', NULL, 4.5, 50, NULL, 3),
  ('hygiene_champion', 'Hygiene Champion', '95%+ verified hygiene rating', NULL, NULL, 10, 95, 4),
  ('customer_favourite', 'Customer Favourite', 'High repeat customer ratio', NULL, NULL, 15, 50, 5),
  ('transparent_pricing', 'Transparent Pricing', '95%+ accurate price confirmations', NULL, NULL, 10, 95, 6),
  ('on_time_salon', 'On-Time Salon', '90%+ waiting-time accuracy', NULL, NULL, 10, 90, 7),
  ('highly_recommended', 'Highly Recommended', '90%+ customer recommendation rate', NULL, NULL, 10, 90, 8),
  ('new_salon', 'New Salon', 'Recently joined Trimly', NULL, NULL, 0, NULL, 9)
ON CONFLICT (badge_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_badges (
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  badge_key TEXT NOT NULL REFERENCES public.badge_configuration(badge_key) ON DELETE CASCADE,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (shop_id, badge_key)
);

-- ============================================================================
-- 6. RLS POLICIES & GRANTS FOR NEW TABLES
-- ============================================================================
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'professional_profiles',
    'staff_employment_history',
    'professional_profile_access_requests',
    'review_revisions',
    'review_category_ratings',
    'review_feedback_tags',
    'review_verification_evidence',
    'review_reports',
    'review_appeals',
    'review_fraud_flags',
    'review_moderation_logs',
    'reward_policy_versions',
    'reward_earning_rules',
    'reward_budget_settings',
    'reward_campaigns',
    'review_reward_claims',
    'scoring_configuration_versions',
    'salon_quality_scores',
    'salon_score_history',
    'professional_performance_scores',
    'badge_configuration',
    'salon_badges'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('trust.view')
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = staff_employment_history.professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

DROP POLICY IF EXISTS prof_access_read ON public.professional_profile_access_requests;
CREATE POLICY prof_access_read ON public.professional_profile_access_requests
  FOR SELECT TO authenticated USING (
    owner_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.professional_profiles pp WHERE pp.id = professional_id AND pp.user_id = auth.uid())
    OR public.has_admin_permission('trust.view')
  );

DROP POLICY IF EXISTS review_cat_read ON public.review_category_ratings;
CREATE POLICY review_cat_read ON public.review_category_ratings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS review_tags_read ON public.review_feedback_tags;
CREATE POLICY review_tags_read ON public.review_feedback_tags
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS review_rev_read ON public.review_revisions;
CREATE POLICY review_rev_read ON public.review_revisions
  FOR SELECT TO authenticated USING (
    customer_id = auth.uid() OR public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_evid_read ON public.review_verification_evidence;
CREATE POLICY review_evid_read ON public.review_verification_evidence
  FOR SELECT TO authenticated USING (
    customer_id = auth.uid() OR public.is_shop_owner(shop_id) OR public.is_admin()
  );

DROP POLICY IF EXISTS review_reports_read ON public.review_reports;
CREATE POLICY review_reports_read ON public.review_reports
  FOR SELECT TO authenticated USING (
    reporter_id = auth.uid() OR public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_appeals_read ON public.review_appeals;
CREATE POLICY review_appeals_read ON public.review_appeals
  FOR SELECT TO authenticated USING (
    appellant_id = auth.uid() OR public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_fraud_read ON public.review_fraud_flags;
CREATE POLICY review_fraud_read ON public.review_fraud_flags
  FOR SELECT TO authenticated USING (
    public.has_admin_permission('fraud.manage') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_mod_logs_read ON public.review_moderation_logs;
CREATE POLICY review_mod_logs_read ON public.review_moderation_logs
  FOR SELECT TO authenticated USING (
    public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS reward_policy_read ON public.reward_policy_versions;
CREATE POLICY reward_policy_read ON public.reward_policy_versions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS reward_rules_read ON public.reward_earning_rules;
CREATE POLICY reward_rules_read ON public.reward_earning_rules
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS reward_budget_read ON public.reward_budget_settings;
CREATE POLICY reward_budget_read ON public.reward_budget_settings
  FOR SELECT TO authenticated USING (public.has_admin_permission('rewards.configure') OR public.is_admin());

DROP POLICY IF EXISTS reward_campaigns_read ON public.reward_campaigns;
CREATE POLICY reward_campaigns_read ON public.reward_campaigns
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS review_claims_read ON public.review_reward_claims;
CREATE POLICY review_claims_read ON public.review_reward_claims
  FOR SELECT TO authenticated USING (
    customer_id = auth.uid() OR public.has_admin_permission('rewards.configure') OR public.is_admin()
  );

DROP POLICY IF EXISTS scoring_cfg_read ON public.scoring_configuration_versions;
CREATE POLICY scoring_cfg_read ON public.scoring_configuration_versions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS salon_scores_read ON public.salon_quality_scores;
CREATE POLICY salon_scores_read ON public.salon_quality_scores
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS salon_score_hist_read ON public.salon_score_history;
CREATE POLICY salon_score_hist_read ON public.salon_score_history
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS prof_scores_read ON public.professional_performance_scores;
CREATE POLICY prof_scores_read ON public.professional_performance_scores
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS badge_cfg_read ON public.badge_configuration;
CREATE POLICY badge_cfg_read ON public.badge_configuration
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS salon_badges_read ON public.salon_badges;
CREATE POLICY salon_badges_read ON public.salon_badges
  FOR SELECT TO authenticated USING (true);

-- ============================================================================
-- 7. BACKEND RPCs: VERIFIED FEEDBACK, REWARD ISSUANCE, SCORING & MODERATION
-- ============================================================================
CREATE OR REPLACE FUNCTION public.recalculate_salon_quality_score(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.scoring_configuration_versions%ROWTYPE;
  v_cutoff TIMESTAMPTZ;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(5,2);
  v_plat_avg NUMERIC(5,2) := 4.20;
  v_bayes NUMERIC(5,2);
  v_svc_q NUMERIC(5,2);
  v_hyg NUMERIC(5,2);
  v_beh NUMERIC(5,2);
  v_val NUMERIC(5,2);
  v_price_pct NUMERIC(5,2);
  v_wait_acc_pct NUMERIC(5,2);
  v_rec_pct NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2);
  v_returning_share NUMERIC(5,2);
  v_avg_wait NUMERIC(6,2);
  v_avg_svc NUMERIC(6,2);
  v_reliability_pct NUMERIC(5,2);
  v_score NUMERIC(6,2) := NULL;
  v_weight_sum NUMERIC := 0;
  v_weighted_sum NUMERIC := 0;
  v_w JSONB;
  v_class TEXT := 'New Salon';
BEGIN
  SELECT * INTO v_cfg
  FROM public.scoring_configuration_versions
  WHERE status = 'published'
  ORDER BY version_number DESC
  LIMIT 1;

  v_cutoff := now() - make_interval(days => COALESCE(v_cfg.analysis_period_days, 90));
  v_w := v_cfg.salon_weights;

  SELECT
    COUNT(*)::INTEGER,
    ROUND(AVG(r.rating)::numeric, 2),
    ROUND(AVG(c.service_quality) * 20, 2),
    ROUND(AVG(c.hygiene) * 20, 2),
    ROUND(AVG(c.staff_behaviour) * 20, 2),
    ROUND(AVG(c.value_for_money) * 20, 2),
    CASE WHEN COUNT(*) FILTER (WHERE c.price_correct IN ('yes','no')) > 0
      THEN ROUND((COUNT(*) FILTER (WHERE c.price_correct = 'yes')::numeric / COUNT(*) FILTER (WHERE c.price_correct IN ('yes','no'))) * 100, 2)
      ELSE NULL END,
    CASE WHEN COUNT(*) FILTER (WHERE c.would_recommend IN ('yes','no')) > 0
      THEN ROUND((COUNT(*) FILTER (WHERE c.would_recommend = 'yes')::numeric / COUNT(*) FILTER (WHERE c.would_recommend IN ('yes','no'))) * 100, 2)
      ELSE NULL END
  INTO
    v_review_count, v_star_avg, v_svc_q, v_hyg, v_beh, v_val, v_price_pct, v_rec_pct
  FROM public.shop_reviews r
  LEFT JOIN public.review_category_ratings c ON c.review_id = r.id
  WHERE r.shop_id = p_shop_id
    AND r.moderation_status = 'visible';

  SELECT COALESCE(AVG(rating), 4.20) INTO v_plat_avg
  FROM public.shop_reviews WHERE moderation_status = 'visible';

  IF v_review_count > 0 AND v_star_avg IS NOT NULL THEN
    v_bayes := ROUND(((v_review_count * v_star_avg) + (COALESCE(v_cfg.bayesian_confidence_m, 20) * v_plat_avg)) / (v_review_count + COALESCE(v_cfg.bayesian_confidence_m, 20)), 2);
  END IF;

  -- Visit & repeat customer metrics from completed queue_entries in period
  WITH visits AS (
    SELECT
      q.customer_id,
      q.created_at,
      q.service_started_at,
      q.completed_at,
      q.estimated_wait_minutes
    FROM public.queue_entries q
    WHERE q.shop_id = p_shop_id
      AND q.status = 'completed'
      AND q.created_at >= v_cutoff
      AND q.customer_id IS NOT NULL
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(*) AS cnt
    FROM visits
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(*)::INTEGER FROM visits),
    (SELECT COUNT(*)::INTEGER FROM cust_counts),
    (SELECT COUNT(*)::INTEGER FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (service_started_at - created_at)) / 60.0)::numeric, 2)
     FROM visits WHERE service_started_at IS NOT NULL AND service_started_at >= created_at),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 2)
     FROM visits WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at),
    (SELECT CASE WHEN COUNT(*) FILTER (WHERE estimated_wait_minutes IS NOT NULL AND service_started_at IS NOT NULL) > 0
      THEN ROUND((COUNT(*) FILTER (WHERE estimated_wait_minutes IS NOT NULL AND service_started_at IS NOT NULL AND EXTRACT(EPOCH FROM (service_started_at - created_at))/60.0 <= estimated_wait_minutes + COALESCE(v_cfg.wait_tolerance_minutes, 10))::numeric
        / COUNT(*) FILTER (WHERE estimated_wait_minutes IS NOT NULL AND service_started_at IS NOT NULL)) * 100, 2)
      ELSE NULL END FROM visits)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_wait, v_avg_svc, v_wait_acc_pct;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 2);
    SELECT ROUND((COUNT(DISTINCT q.customer_id)::numeric / v_unique_customers) * 100, 2)
    INTO v_returning_share
    FROM public.queue_entries q
    WHERE q.shop_id = p_shop_id
      AND q.status = 'completed'
      AND q.created_at >= v_cutoff
      AND q.customer_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.queue_entries prev
        WHERE prev.shop_id = p_shop_id AND prev.customer_id = q.customer_id AND prev.status = 'completed' AND prev.created_at < v_cutoff
      );
  END IF;

  -- Booking reliability (non-customer-cancelled confirmed appointments honoured)
  SELECT CASE WHEN COUNT(*) > 0
    THEN ROUND((COUNT(*) FILTER (WHERE status IN ('completed', 'checked_in'))::numeric / COUNT(*)) * 100, 2)
    ELSE NULL END
  INTO v_reliability_pct
  FROM public.appointments
  WHERE shop_id = p_shop_id
    AND created_at >= v_cutoff
    AND status IN ('completed', 'checked_in', 'confirmed');

  -- Fallback service quality to star_avg * 20 if category ratings not yet submitted
  IF v_svc_q IS NULL AND v_star_avg IS NOT NULL THEN
    v_svc_q := ROUND(v_star_avg * 20, 2);
  END IF;

  -- Weighted sum over available metrics (never assign 0 or 100 to missing metrics)
  IF v_svc_q IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_svc_q * COALESCE((v_w->>'service_quality')::numeric, 25);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'service_quality')::numeric, 25);
  END IF;
  IF v_hyg IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_hyg * COALESCE((v_w->>'hygiene')::numeric, 15);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'hygiene')::numeric, 15);
  END IF;
  IF v_beh IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_beh * COALESCE((v_w->>'staff_behaviour')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'staff_behaviour')::numeric, 10);
  END IF;
  IF v_val IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_val * COALESCE((v_w->>'value_for_money')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'value_for_money')::numeric, 10);
  END IF;
  IF v_price_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_price_pct * COALESCE((v_w->>'price_transparency')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'price_transparency')::numeric, 10);
  END IF;
  IF v_wait_acc_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_wait_acc_pct * COALESCE((v_w->>'waiting_accuracy')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'waiting_accuracy')::numeric, 10);
  END IF;
  IF v_reliability_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_reliability_pct * COALESCE((v_w->>'booking_reliability')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'booking_reliability')::numeric, 10);
  END IF;
  IF v_repeat_ratio IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_repeat_ratio * COALESCE((v_w->>'repeat_customer_ratio')::numeric, 5);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'repeat_customer_ratio')::numeric, 5);
  END IF;
  IF v_rec_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_rec_pct * COALESCE((v_w->>'recommendation_rate')::numeric, 5);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'recommendation_rate')::numeric, 5);
  END IF;

  IF v_review_count >= COALESCE(v_cfg.min_reviews_preliminary, 10) AND v_weight_sum > 0 THEN
    v_score := ROUND(v_weighted_sum / v_weight_sum, 2);
    v_class := CASE
      WHEN v_score >= 95 THEN 'Outstanding'
      WHEN v_score >= 90 THEN 'Excellent'
      WHEN v_score >= 80 THEN 'Very Good'
      WHEN v_score >= 70 THEN 'Good'
      WHEN v_score >= 60 THEN 'Average'
      ELSE 'Needs Improvement'
    END;
  ELSIF v_review_count = 0 THEN
    v_class := 'New Salon';
  ELSE
    v_class := 'Insufficient Data';
  END IF;

  INSERT INTO public.salon_quality_scores (
    shop_id, trimly_score, classification, star_average, bayesian_rating,
    verified_review_count, unique_customers, completed_visits, repeat_customers,
    repeat_customer_ratio, returning_customer_share, avg_wait_minutes, avg_service_minutes,
    booking_reliability_pct, price_transparency_pct, waiting_accuracy_pct, recommendation_pct,
    service_quality_pct, hygiene_pct, staff_behaviour_pct, value_for_money_pct,
    config_version_id, period_days, calculated_at
  ) VALUES (
    p_shop_id, v_score, v_class, v_star_avg, v_bayes,
    v_review_count, v_unique_customers, v_completed_visits, v_repeat_customers,
    v_repeat_ratio, v_returning_share, v_avg_wait, v_avg_svc,
    v_reliability_pct, v_price_pct, v_wait_acc_pct, v_rec_pct,
    v_svc_q, v_hyg, v_beh, v_val,
    v_cfg.id, COALESCE(v_cfg.analysis_period_days, 90), now()
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    trimly_score = EXCLUDED.trimly_score,
    classification = EXCLUDED.classification,
    star_average = EXCLUDED.star_average,
    bayesian_rating = EXCLUDED.bayesian_rating,
    verified_review_count = EXCLUDED.verified_review_count,
    unique_customers = EXCLUDED.unique_customers,
    completed_visits = EXCLUDED.completed_visits,
    repeat_customers = EXCLUDED.repeat_customers,
    repeat_customer_ratio = EXCLUDED.repeat_customer_ratio,
    returning_customer_share = EXCLUDED.returning_customer_share,
    avg_wait_minutes = EXCLUDED.avg_wait_minutes,
    avg_service_minutes = EXCLUDED.avg_service_minutes,
    booking_reliability_pct = EXCLUDED.booking_reliability_pct,
    price_transparency_pct = EXCLUDED.price_transparency_pct,
    waiting_accuracy_pct = EXCLUDED.waiting_accuracy_pct,
    recommendation_pct = EXCLUDED.recommendation_pct,
    service_quality_pct = EXCLUDED.service_quality_pct,
    hygiene_pct = EXCLUDED.hygiene_pct,
    staff_behaviour_pct = EXCLUDED.staff_behaviour_pct,
    value_for_money_pct = EXCLUDED.value_for_money_pct,
    config_version_id = EXCLUDED.config_version_id,
    period_days = EXCLUDED.period_days,
    calculated_at = EXCLUDED.calculated_at;

  RETURN jsonb_build_object(
    'shop_id', p_shop_id,
    'trimly_score', v_score,
    'classification', v_class,
    'verified_review_count', v_review_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_verified_feedback(
  p_shop_id UUID,
  p_queue_id UUID DEFAULT NULL,
  p_appointment_id UUID DEFAULT NULL,
  p_rating INTEGER DEFAULT 5,
  p_comment TEXT DEFAULT NULL,
  p_categories JSONB DEFAULT '{}'::jsonb,
  p_positive_tags TEXT[] DEFAULT '{}',
  p_negative_tags TEXT[] DEFAULT '{}',
  p_stylist_rating JSONB DEFAULT NULL,
  p_service_audience TEXT DEFAULT 'common',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer_id UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_barber_id UUID;
  v_completed_at TIMESTAMPTZ;
  v_existing public.shop_reviews%ROWTYPE;
  v_review_id UUID;
  v_is_update BOOLEAN := false;
  v_settings public.wallet_settings%ROWTYPE;
  v_rule public.reward_earning_rules%ROWTYPE;
  v_policy public.reward_policy_versions%ROWTYPE;
  v_wallet_id UUID;
  v_credits INTEGER := 0;
  v_paise INTEGER := 0;
  v_reward_status TEXT := 'not_eligible';
  v_claim_id UUID;
  v_prof_id UUID;
  v_tag TEXT;
  v_fraud_risk TEXT := 'low';
  v_fraud_signals TEXT[] := '{}';
  v_daily_count INTEGER := 0;
  v_monthly_count INTEGER := 0;
BEGIN
  IF v_customer_id IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found';
  END IF;

  -- Prevent owner or staff self-reviews
  IF v_shop.owner_id = v_customer_id OR EXISTS (
    SELECT 1 FROM public.shop_staff ss WHERE ss.shop_id = p_shop_id AND ss.user_id = v_customer_id
  ) THEN
    RAISE EXCEPTION 'Salon owners and staff cannot review their own salon';
  END IF;

  -- Verify completed service
  IF p_queue_id IS NOT NULL THEN
    SELECT q.barber_id, COALESCE(q.completed_at, q.updated_at, q.created_at)
    INTO v_barber_id, v_completed_at
    FROM public.queue_entries q
    WHERE q.id = p_queue_id AND q.shop_id = p_shop_id AND q.customer_id = v_customer_id AND q.status = 'completed';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only completed salon visits can be reviewed';
    END IF;
  ELSIF p_appointment_id IS NOT NULL THEN
    SELECT a.barber_id, COALESCE(a.updated_at, a.created_at)
    INTO v_barber_id, v_completed_at
    FROM public.appointments a
    WHERE a.id = p_appointment_id AND a.shop_id = p_shop_id AND a.customer_id = v_customer_id AND a.status = 'completed';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only completed appointments can be reviewed';
    END IF;
  ELSE
    RAISE EXCEPTION 'Verified completed visit reference is required';
  END IF;

  -- Check existing review for (customer_id, shop_id) -> ONE CUSTOMER, ONE SALON, ONE REVIEW
  SELECT * INTO v_existing
  FROM public.shop_reviews
  WHERE customer_id = v_customer_id AND shop_id = p_shop_id
  FOR UPDATE;

  IF FOUND THEN
    v_is_update := true;
    v_review_id := v_existing.id;

    -- Save previous version in review_revisions
    INSERT INTO public.review_revisions (
      review_id, queue_id, appointment_id, shop_id, customer_id,
      previous_rating, previous_comment, edit_reason
    ) VALUES (
      v_existing.id, v_existing.queue_id, v_existing.appointment_id, p_shop_id, v_customer_id,
      v_existing.rating, v_existing.comment, 'Customer updated review after verified visit'
    );

    UPDATE public.shop_reviews
    SET rating = p_rating,
        comment = NULLIF(left(trim(COALESCE(p_comment, '')), 1000), ''),
        appointment_id = COALESCE(p_appointment_id, appointment_id),
        service_audience = COALESCE(NULLIF(p_service_audience, ''), service_audience),
        edit_count = edit_count + 1,
        updated_at = now()
    WHERE id = v_review_id;
  ELSE
    INSERT INTO public.shop_reviews (
      queue_id, appointment_id, shop_id, customer_id, rating, comment, service_audience, is_verified_visit
    ) VALUES (
      p_queue_id, p_appointment_id, p_shop_id, v_customer_id, p_rating,
      NULLIF(left(trim(COALESCE(p_comment, '')), 1000), ''),
      COALESCE(NULLIF(p_service_audience, ''), 'common'),
      true
    )
    RETURNING id INTO v_review_id;
  END IF;

  -- Save category ratings
  INSERT INTO public.review_category_ratings (
    review_id, service_quality, hygiene, staff_behaviour, value_for_money, waiting_experience,
    price_correct, wait_reasonable, visit_again, would_recommend, info_accurate, updated_at
  ) VALUES (
    v_review_id,
    NULLIF((p_categories->>'service_quality')::smallint, 0),
    NULLIF((p_categories->>'hygiene')::smallint, 0),
    NULLIF((p_categories->>'staff_behaviour')::smallint, 0),
    NULLIF((p_categories->>'value_for_money')::smallint, 0),
    NULLIF((p_categories->>'waiting_experience')::smallint, 0),
    NULLIF(p_categories->>'price_correct', ''),
    NULLIF(p_categories->>'wait_reasonable', ''),
    NULLIF(p_categories->>'visit_again', ''),
    NULLIF(p_categories->>'would_recommend', ''),
    NULLIF(p_categories->>'info_accurate', ''),
    now()
  )
  ON CONFLICT (review_id) DO UPDATE SET
    service_quality = COALESCE(EXCLUDED.service_quality, public.review_category_ratings.service_quality),
    hygiene = COALESCE(EXCLUDED.hygiene, public.review_category_ratings.hygiene),
    staff_behaviour = COALESCE(EXCLUDED.staff_behaviour, public.review_category_ratings.staff_behaviour),
    value_for_money = COALESCE(EXCLUDED.value_for_money, public.review_category_ratings.value_for_money),
    waiting_experience = COALESCE(EXCLUDED.waiting_experience, public.review_category_ratings.waiting_experience),
    price_correct = COALESCE(EXCLUDED.price_correct, public.review_category_ratings.price_correct),
    wait_reasonable = COALESCE(EXCLUDED.wait_reasonable, public.review_category_ratings.wait_reasonable),
    visit_again = COALESCE(EXCLUDED.visit_again, public.review_category_ratings.visit_again),
    would_recommend = COALESCE(EXCLUDED.would_recommend, public.review_category_ratings.would_recommend),
    info_accurate = COALESCE(EXCLUDED.info_accurate, public.review_category_ratings.info_accurate),
    updated_at = now();

  -- Replace tags for this review
  DELETE FROM public.review_feedback_tags WHERE review_id = v_review_id;
  IF p_positive_tags IS NOT NULL THEN
    FOREACH v_tag IN ARRAY p_positive_tags LOOP
      INSERT INTO public.review_feedback_tags (review_id, tag, polarity)
      VALUES (v_review_id, v_tag, 'positive') ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;
  IF p_negative_tags IS NOT NULL THEN
    FOREACH v_tag IN ARRAY p_negative_tags LOOP
      INSERT INTO public.review_feedback_tags (review_id, tag, polarity)
      VALUES (v_review_id, v_tag, 'negative') ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  -- Record verification evidence
  INSERT INTO public.review_verification_evidence (
    review_id, queue_id, appointment_id, shop_id, customer_id, barber_id, service_audience, completed_at
  ) VALUES (
    v_review_id, p_queue_id, p_appointment_id, p_shop_id, v_customer_id, v_barber_id, COALESCE(p_service_audience, 'common'), v_completed_at
  );

  -- Optional individual stylist review (ONE CUSTOMER, ONE PROFESSIONAL)
  IF p_stylist_rating IS NOT NULL AND v_barber_id IS NOT NULL THEN
    SELECT pp.id INTO v_prof_id
    FROM public.barbers b
    JOIN public.professional_profiles pp ON pp.user_id = b.user_id
    WHERE b.id = v_barber_id;

    IF v_prof_id IS NOT NULL THEN
      INSERT INTO public.stylist_reviews (
        queue_id, appointment_id, shop_id, barber_id, professional_id, customer_id,
        rating, service_quality, communication, hygiene, professional_behaviour, overall_satisfaction
      ) VALUES (
        p_queue_id, p_appointment_id, p_shop_id, v_barber_id, v_prof_id, v_customer_id,
        COALESCE((p_stylist_rating->>'overall')::integer, p_rating),
        NULLIF((p_stylist_rating->>'service_quality')::smallint, 0),
        NULLIF((p_stylist_rating->>'communication')::smallint, 0),
        NULLIF((p_stylist_rating->>'hygiene')::smallint, 0),
        NULLIF((p_stylist_rating->>'behaviour')::smallint, 0),
        NULLIF((p_stylist_rating->>'overall')::smallint, 0)
      )
      ON CONFLICT (customer_id, professional_id) WHERE professional_id IS NOT NULL
      DO UPDATE SET
        rating = EXCLUDED.rating,
        service_quality = COALESCE(EXCLUDED.service_quality, public.stylist_reviews.service_quality),
        communication = COALESCE(EXCLUDED.communication, public.stylist_reviews.communication),
        hygiene = COALESCE(EXCLUDED.hygiene, public.stylist_reviews.hygiene),
        professional_behaviour = COALESCE(EXCLUDED.professional_behaviour, public.stylist_reviews.professional_behaviour),
        overall_satisfaction = COALESCE(EXCLUDED.overall_satisfaction, public.stylist_reviews.overall_satisfaction),
        updated_at = now();
    END IF;
  END IF;

  -- Reward issuance (ONLY for first-ever lifetime review for (customer_id, shop_id))
  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  SELECT * INTO v_rule FROM public.reward_earning_rules WHERE rule_key = 'first_verified_review';
  SELECT * INTO v_policy FROM public.reward_policy_versions WHERE is_active = true ORDER BY version_number DESC LIMIT 1;

  IF NOT v_is_update AND COALESCE(v_settings.feedback_rewards_enabled, false) AND COALESCE(v_rule.enabled, false) AND v_rule.reward_credits > 0 THEN
    -- Check daily & monthly caps
    SELECT COUNT(*)::integer INTO v_daily_count
    FROM public.review_reward_claims
    WHERE customer_id = v_customer_id AND created_at >= date_trunc('day', now()) AND status IN ('pending_verification', 'issued', 'held');

    SELECT COUNT(*)::integer INTO v_monthly_count
    FROM public.review_reward_claims
    WHERE customer_id = v_customer_id AND created_at >= date_trunc('month', now()) AND status IN ('pending_verification', 'issued', 'held');

    IF v_daily_count < v_rule.max_per_account_daily AND v_monthly_count < v_rule.max_per_account_monthly THEN
      v_credits := v_rule.reward_credits;
      v_paise := ROUND((v_credits::numeric / GREATEST(COALESCE(v_policy.credits_per_inr, 10), 1)) * 100)::integer;
      v_reward_status := CASE WHEN v_rule.holding_hours > 0 THEN 'pending_verification' ELSE 'issued' END;

      INSERT INTO public.review_reward_claims (
        review_id, customer_id, shop_id, reward_type, credits_awarded, inr_value_paise,
        policy_version_id, status, idempotency_key,
        hold_until, issued_at
      ) VALUES (
        v_review_id, v_customer_id, p_shop_id, 'first_verified_review', v_credits, v_paise,
        v_policy.id, v_reward_status,
        COALESCE(NULLIF(p_idempotency_key, ''), 'review_reward:' || v_customer_id::text || ':' || p_shop_id::text),
        CASE WHEN v_rule.holding_hours > 0 THEN now() + make_interval(hours => v_rule.holding_hours) ELSE NULL END,
        CASE WHEN v_rule.holding_hours = 0 THEN now() ELSE NULL END
      )
      ON CONFLICT (customer_id, shop_id, reward_type) DO NOTHING
      RETURNING id INTO v_claim_id;

      IF v_claim_id IS NOT NULL AND v_reward_status = 'issued' THEN
        INSERT INTO public.customer_wallets (customer_id, environment)
        VALUES (v_customer_id, 'live')
        ON CONFLICT (customer_id, environment) DO NOTHING;

        SELECT id INTO v_wallet_id FROM public.customer_wallets WHERE customer_id = v_customer_id AND environment = 'live' FOR UPDATE;

        INSERT INTO public.wallet_credit_grants (
          wallet_id, customer_id, source_type, source_ref_id,
          initial_paise, remaining_paise, credits_initial, credits_remaining,
          policy_version_id, credits_per_inr, expires_at
        ) VALUES (
          v_wallet_id, v_customer_id, 'feedback_reward', v_claim_id::text,
          v_paise, v_paise, v_credits, v_credits,
          v_policy.id, COALESCE(v_policy.credits_per_inr, 10),
          now() + make_interval(days => COALESCE(v_rule.expiry_days, 90))
        ) ON CONFLICT DO NOTHING;

        UPDATE public.customer_wallets
        SET credits_paise = credits_paise + v_paise, updated_at = now()
        WHERE id = v_wallet_id;

        INSERT INTO public.wallet_ledger_entries (
          wallet_id, customer_id, entry_type, direction, status,
          amount_paise, credits_component_paise, balance_before_paise, balance_after_paise,
          shop_id, idempotency_key, description, metadata
        )
        SELECT
          w.id, v_customer_id, 'promo_credit', 'credit', 'completed',
          v_paise, v_paise, (w.cash_paise + w.credits_paise - v_paise), (w.cash_paise + w.credits_paise),
          p_shop_id, 'ledger:feedback_reward:' || v_claim_id::text,
          'Verified feedback – ' || v_shop.name,
          jsonb_build_object('credits', v_credits, 'review_id', v_review_id, 'claim_id', v_claim_id)
        FROM public.customer_wallets w WHERE w.id = v_wallet_id
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;
    END IF;
  ELSIF v_is_update THEN
    v_reward_status := 'already_earned_or_updated';
  END IF;

  -- Recalculate salon score asynchronously/incrementally
  PERFORM public.recalculate_salon_quality_score(p_shop_id);

  RETURN jsonb_build_object(
    'ok', true,
    'review_id', v_review_id,
    'is_update', v_is_update,
    'reward_status', v_reward_status,
    'credits_awarded', v_credits,
    'inr_value_paise', v_paise
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_reply_to_review(p_review_id UUID, p_reply TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rev public.shop_reviews%ROWTYPE;
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_rev FROM public.shop_reviews WHERE id = p_review_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found'; END IF;
  IF NOT public.is_shop_owner(v_rev.shop_id) THEN RAISE EXCEPTION 'Salon owner required'; END IF;
  IF length(trim(COALESCE(p_reply, ''))) < 2 THEN RAISE EXCEPTION 'Reply cannot be empty'; END IF;

  UPDATE public.shop_reviews
  SET owner_reply = left(trim(p_reply), 600),
      owner_replied_at = now(),
      owner_replied_by = auth.uid()
  WHERE id = p_review_id;

  RETURN jsonb_build_object('ok', true, 'review_id', p_review_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_moderate_review_v2(
  p_review_id UUID,
  p_status TEXT,
  p_reason TEXT,
  p_reverse_reward BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rev public.shop_reviews%ROWTYPE;
  v_prev TEXT;
BEGIN
  IF NOT (public.has_admin_permission('reviews.moderate') OR public.is_admin()) THEN
    RAISE EXCEPTION 'Review moderation permission required';
  END IF;
  IF p_status NOT IN ('visible', 'flagged', 'hidden') THEN
    RAISE EXCEPTION 'Invalid moderation status';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Moderation reason is required';
  END IF;

  SELECT * INTO v_rev FROM public.shop_reviews WHERE id = p_review_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found'; END IF;
  v_prev := v_rev.moderation_status;

  UPDATE public.shop_reviews
  SET moderation_status = p_status,
      is_reported = (p_status = 'flagged')
  WHERE id = p_review_id;

  IF p_reverse_reward THEN
    UPDATE public.review_reward_claims
    SET status = 'reversed', reversed_at = now(), reversal_reason = left(trim(p_reason), 300)
    WHERE review_id = p_review_id AND status IN ('pending_verification', 'issued', 'held');
  END IF;

  INSERT INTO public.review_moderation_logs (review_id, moderator_id, action, previous_status, new_status, reason)
  VALUES (p_review_id, auth.uid(), 'MODERATED', v_prev, p_status, left(trim(p_reason), 500));

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'REVIEW_MODERATED_V2', 'shop_reviews', p_review_id::text, jsonb_build_object('status', p_status, 'reason', p_reason, 'reversed', p_reverse_reward));

  PERFORM public.recalculate_salon_quality_score(v_rev.shop_id);

  RETURN jsonb_build_object('ok', true, 'review_id', p_review_id, 'status', p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_salon_quality_score(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_salon_quality_score(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_verified_feedback(UUID, UUID, UUID, INTEGER, TEXT, JSONB, TEXT[], TEXT[], JSONB, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_verified_feedback(UUID, UUID, UUID, INTEGER, TEXT, JSONB, TEXT[], TEXT[], JSONB, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_reply_to_review(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_reply_to_review(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_moderate_review_v2(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_review_v2(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;

-- ============================================================================
-- Migration: 20261217000003_trimly_scoring_and_staff_rpcs.sql
-- ============================================================================

-- Trimly Trust, Analysis & Professional Performance RPCs
-- Migration: 20261217000003_trimly_scoring_and_staff_rpcs.sql

CREATE OR REPLACE FUNCTION public.recalculate_professional_score(p_professional_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.scoring_configuration_versions%ROWTYPE;
  v_prof public.professional_profiles%ROWTYPE;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(5,2);
  v_svc_q NUMERIC(5,2);
  v_sat NUMERIC(5,2);
  v_beh NUMERIC(5,2);
  v_hyg NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2);
  v_avg_svc NUMERIC(6,2);
  v_score NUMERIC(6,2);
  v_w JSONB;
  v_weight_sum NUMERIC := 0;
  v_weighted_sum NUMERIC := 0;
BEGIN
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = p_professional_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Professional profile not found'; END IF;

  SELECT * INTO v_cfg
  FROM public.scoring_configuration_versions
  WHERE status = 'published'
  ORDER BY version_number DESC
  LIMIT 1;
  v_w := v_cfg.staff_weights;

  SELECT
    COUNT(*)::integer,
    ROUND(AVG(rating)::numeric, 2),
    ROUND(AVG(service_quality) * 20, 2),
    ROUND(AVG(overall_satisfaction) * 20, 2),
    ROUND(AVG(professional_behaviour) * 20, 2),
    ROUND(AVG(hygiene) * 20, 2)
  INTO v_review_count, v_star_avg, v_svc_q, v_sat, v_beh, v_hyg
  FROM public.stylist_reviews
  WHERE professional_id = p_professional_id;

  WITH prof_visits AS (
    SELECT q.customer_id, q.service_started_at, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND q.customer_id IS NOT NULL
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(*) AS cnt FROM prof_visits GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(*)::integer FROM prof_visits),
    (SELECT COUNT(*)::integer FROM cust_counts),
    (SELECT COUNT(*)::integer FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 2)
     FROM prof_visits WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_svc;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 2);
  END IF;

  IF v_svc_q IS NULL AND v_star_avg IS NOT NULL THEN
    v_svc_q := ROUND(v_star_avg * 20, 2);
  END IF;

  IF v_svc_q IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_svc_q * COALESCE((v_w->>'service_quality')::numeric, 35);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'service_quality')::numeric, 35);
  END IF;
  IF v_sat IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_sat * COALESCE((v_w->>'overall_satisfaction')::numeric, 20);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'overall_satisfaction')::numeric, 20);
  END IF;
  IF v_beh IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_beh * COALESCE((v_w->>'behaviour')::numeric, 15);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'behaviour')::numeric, 15);
  END IF;
  IF v_hyg IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_hyg * COALESCE((v_w->>'hygiene')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'hygiene')::numeric, 10);
  END IF;
  IF v_repeat_ratio IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_repeat_ratio * COALESCE((v_w->>'repeat_customer_ratio')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'repeat_customer_ratio')::numeric, 10);
  END IF;

  IF v_review_count > 0 AND v_weight_sum > 0 THEN
    v_score := ROUND(v_weighted_sum / v_weight_sum, 2);
  END IF;

  INSERT INTO public.professional_performance_scores (
    professional_id, professional_score, star_average, verified_review_count,
    completed_visits, unique_customers, repeat_customers, repeat_customer_ratio,
    service_quality_pct, overall_satisfaction_pct, behaviour_pct, hygiene_pct,
    avg_service_minutes, config_version_id, calculated_at
  ) VALUES (
    p_professional_id, v_score, v_star_avg, v_review_count,
    v_completed_visits, v_unique_customers, v_repeat_customers, v_repeat_ratio,
    v_svc_q, v_sat, v_beh, v_hyg,
    v_avg_svc, v_cfg.id, now()
  )
  ON CONFLICT (professional_id) DO UPDATE SET
    professional_score = EXCLUDED.professional_score,
    star_average = EXCLUDED.star_average,
    verified_review_count = EXCLUDED.verified_review_count,
    completed_visits = EXCLUDED.completed_visits,
    unique_customers = EXCLUDED.unique_customers,
    repeat_customers = EXCLUDED.repeat_customers,
    repeat_customer_ratio = EXCLUDED.repeat_customer_ratio,
    service_quality_pct = EXCLUDED.service_quality_pct,
    overall_satisfaction_pct = EXCLUDED.overall_satisfaction_pct,
    behaviour_pct = EXCLUDED.behaviour_pct,
    hygiene_pct = EXCLUDED.hygiene_pct,
    avg_service_minutes = EXCLUDED.avg_service_minutes,
    config_version_id = EXCLUDED.config_version_id,
    calculated_at = EXCLUDED.calculated_at;

  RETURN jsonb_build_object(
    'professional_id', p_professional_id,
    'professional_score', v_score,
    'verified_review_count', v_review_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_request_professional_access(
  p_professional_code TEXT,
  p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_prof public.professional_profiles%ROWTYPE;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE upper(professional_code) = upper(trim(p_professional_code));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No Trimly professional found with code %', p_professional_code;
  END IF;

  INSERT INTO public.professional_profile_access_requests (
    professional_id, owner_id, shop_id, status
  ) VALUES (
    v_prof.id, v_owner_id, p_shop_id, 'pending'
  )
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req_id,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_respond_profile_access(
  p_request_id UUID,
  p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.professional_profile_access_requests%ROWTYPE;
  v_prof public.professional_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT * INTO v_req FROM public.professional_profile_access_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;

  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_req.professional_id;
  IF v_prof.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the professional can respond to this request';
  END IF;

  UPDATE public.professional_profile_access_requests
  SET status = p_decision,
      responded_at = CASE WHEN p_decision IN ('approved', 'rejected') THEN now() ELSE responded_at END,
      revoked_at = CASE WHEN p_decision = 'revoked' THEN now() ELSE revoked_at END
  WHERE id = p_request_id;

  RETURN jsonb_build_object('ok', true, 'request_id', p_request_id, 'status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_publish_scoring_config(
  p_salon_weights JSONB,
  p_staff_weights JSONB,
  p_bayesian_m INTEGER DEFAULT 20,
  p_period_days INTEGER DEFAULT 90
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_next_ver INTEGER;
  v_id UUID;
BEGIN
  IF NOT (public.has_admin_permission('scoring.configure') OR public.is_admin()) THEN
    RAISE EXCEPTION 'Scoring configuration permission required';
  END IF;

  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_next_ver FROM public.scoring_configuration_versions;

  UPDATE public.scoring_configuration_versions SET status = 'archived' WHERE status = 'published';

  INSERT INTO public.scoring_configuration_versions (
    version_number, status, salon_weights, staff_weights,
    bayesian_confidence_m, analysis_period_days, created_by, published_by, published_at
  ) VALUES (
    v_next_ver, 'published', p_salon_weights, p_staff_weights,
    GREATEST(1, COALESCE(p_bayesian_m, 20)),
    LEAST(365, GREATEST(7, COALESCE(p_period_days, 90))),
    auth.uid(), auth.uid(), now()
  )
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'SCORING_CONFIG_PUBLISHED', 'scoring_configuration_versions', v_id::text, jsonb_build_object('version', v_next_ver));

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'version_number', v_next_ver);
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_professional_score(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_professional_score(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_request_professional_access(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_request_professional_access(TEXT, UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.staff_respond_profile_access(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_respond_profile_access(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_publish_scoring_config(JSONB, JSONB, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_publish_scoring_config(JSONB, JSONB, INTEGER, INTEGER) TO authenticated;

-- ============================================================================
-- Migration: 20261219000001_fix_admin_role_assignment_and_rbac.sql
-- ============================================================================

-- Fix Admin Registration Role Bug & Harden 6-Role RBAC
-- Migration: 20261219000001_fix_admin_role_assignment_and_rbac.sql
-- Backward-compatible additive migration; does NOT modify existing production accounts.

-- 1. Remove dangerous DEFAULT 'super_admin' from profiles.admin_scope
ALTER TABLE public.profiles
  ALTER COLUMN admin_scope DROP NOT NULL;

ALTER TABLE public.profiles
  ALTER COLUMN admin_scope DROP DEFAULT;

-- 2. Ensure all 6 canonical admin roles + legacy compatibility scopes are valid
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_admin_scope_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_admin_scope_check
  CHECK (
    admin_scope IS NULL OR admin_scope IN (
      'super_admin',
      'operations_admin',
      'finance_admin',
      'support_admin',
      'account_admin',
      'analytics_admin',
      'review_admin',
      'read_only_analyst',
      'verification_admin',
      'regional_manager'
    )
  );

-- 3. Atomic RPC to promote a user to admin WITH an explicit validated admin_scope
-- Eliminates any possibility of defaulting to super_admin during registration.
CREATE OR REPLACE FUNCTION public.admin_provision_admin_role(
  p_user_id UUID,
  p_scope TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role TEXT;
  v_caller_scope TEXT;
  v_caller_state TEXT;
  v_target public.profiles%ROWTYPE;
BEGIN
  SELECT role, admin_scope, account_state
  INTO v_caller_role, v_caller_scope, v_caller_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'admin'
     OR v_caller_state IS DISTINCT FROM 'active'
     OR v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES (
      auth.uid(),
      'ADMIN_PROVISION_DENIED',
      'profiles',
      p_user_id::text,
      jsonb_build_object('requested_scope', p_scope, 'caller_scope', v_caller_scope)
    );
    RAISE EXCEPTION 'Active Super Admin privileges required to create or assign administrator roles';
  END IF;

  IF p_scope IS NULL OR p_scope NOT IN (
    'super_admin',
    'operations_admin',
    'finance_admin',
    'support_admin',
    'account_admin',
    'analytics_admin'
  ) THEN
    RAISE EXCEPTION 'Invalid or missing administrator role: %', COALESCE(p_scope, 'NULL');
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  UPDATE public.profiles
  SET role = 'admin',
      admin_scope = p_scope,
      updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'ADMIN_ROLE_PROVISIONED',
    'profiles',
    p_user_id::text,
    jsonb_build_object(
      'previous_role', v_target.role,
      'new_role', 'admin',
      'previous_scope', v_target.admin_scope,
      'new_scope', p_scope,
      'result', 'success'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'role', 'admin',
    'previous_scope', v_target.admin_scope,
    'admin_scope', p_scope
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_provision_admin_role(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_provision_admin_role(UUID, TEXT) TO authenticated;

-- 4. Hardened admin_set_admin_scope RPC with last-Super-Admin protection & full audit trail
CREATE OR REPLACE FUNCTION public.admin_set_admin_scope(p_user_id UUID, p_scope TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role TEXT;
  v_caller_scope TEXT;
  v_caller_state TEXT;
  v_target public.profiles%ROWTYPE;
  v_other_super_admins INTEGER;
BEGIN
  SELECT role, admin_scope, account_state
  INTO v_caller_role, v_caller_scope, v_caller_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'admin'
     OR v_caller_state IS DISTINCT FROM 'active'
     OR v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Active Super Admin scope required to change administrative roles';
  END IF;

  IF p_scope IS NULL OR p_scope NOT IN (
    'super_admin',
    'operations_admin',
    'finance_admin',
    'support_admin',
    'account_admin',
    'analytics_admin',
    'review_admin',
    'read_only_analyst'
  ) THEN
    RAISE EXCEPTION 'Invalid admin role: %', COALESCE(p_scope, 'NULL');
  END IF;

  PERFORM pg_advisory_xact_lock(19870221);

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_target.role <> 'admin' THEN
    RAISE EXCEPTION 'Target administrator not found';
  END IF;

  IF p_user_id = auth.uid() AND p_scope <> 'super_admin' THEN
    RAISE EXCEPTION 'You cannot downgrade your own Super Admin role';
  END IF;

  IF v_target.admin_scope = 'super_admin' AND v_target.account_state = 'active' AND p_scope <> 'super_admin' THEN
    SELECT COUNT(*)::integer INTO v_other_super_admins
    FROM public.profiles
    WHERE role = 'admin'
      AND account_state = 'active'
      AND admin_scope = 'super_admin'
      AND id <> p_user_id;

    IF v_other_super_admins < 1 THEN
      RAISE EXCEPTION 'Cannot downgrade the last active Super Admin';
    END IF;
  END IF;

  UPDATE public.profiles
  SET admin_scope = p_scope,
      updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'ADMIN_SCOPE_CHANGED',
    'profiles',
    p_user_id::text,
    jsonb_build_object(
      'previous_scope', v_target.admin_scope,
      'new_scope', p_scope,
      'result', 'success'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'previous_scope', v_target.admin_scope,
    'admin_scope', p_scope
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) TO authenticated;

-- 5. Safe read-only diagnostic query (do NOT auto-modify existing production accounts):
-- Run manually in SQL Editor to review any admins provisioned as super_admin when a different scope was requested:
--
-- SELECT
--   p.id,
--   p.full_name,
--   p.admin_scope AS current_scope,
--   p.account_state,
--   al.payload->>'admin_scope' AS requested_scope_in_audit,
--   al.created_at AS provisioned_at
-- FROM public.profiles p
-- LEFT JOIN public.audit_logs al
--   ON al.entity_id = p.id::text
--  AND al.action IN ('ACCOUNT_PROVISIONED_BY_ADMIN', 'ADMIN_ROLE_PROVISIONED')
-- WHERE p.role = 'admin'
-- ORDER BY p.created_at DESC;

-- ============================================================================
-- Migration: 20261219000002_rebrand_notification_titles_to_trimly.sql
-- ============================================================================

-- Rebrand active notification trigger titles from 'QuickCut' to 'Trimly'
-- Additive migration superseding public.notify_transaction() from 20261213000002_complete_platform_upgrade.sql.
-- Preserves all technical identifiers (event_key format, metadata schema, table/column names, and channel IDs).

CREATE OR REPLACE FUNCTION public.notify_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  msg TEXT;
  v_owner_id UUID;
BEGIN
  IF tg_op = 'UPDATE' AND old.status::text = new.status::text THEN RETURN new; END IF;

  IF new.customer_id IS NOT NULL THEN
    msg := CASE new.status::text
      WHEN 'waiting' THEN 'Queue ticket confirmed'
      WHEN 'called' THEN 'Your turn! Please proceed to the barber chair'
      WHEN 'in_service' THEN 'Service started'
      WHEN 'skipped' THEN 'Ticket skipped - please check with staff'
      WHEN 'cancelled' THEN 'Ticket cancelled'
      WHEN 'no_show' THEN 'Ticket closed'
      WHEN 'completed' THEN 'Service completed'
      WHEN 'paid' THEN 'Payment received'
      WHEN 'refund_pending' THEN 'Refund requested'
      WHEN 'refunded' THEN 'Refund processed'
    END;
    IF msg IS NOT NULL THEN
      INSERT INTO public.notifications(user_id, title, message, type, metadata)
        VALUES(new.customer_id, 'Trimly', msg, 'queue_update',
          jsonb_build_object('event_key', new.id::text || ':' || new.status::text,
            'screen', CASE WHEN tg_table_name = 'payment_orders' THEN 'history' ELSE 'queue' END))
        ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  IF tg_table_name = 'queue_entries' THEN
    IF tg_op = 'INSERT' AND NOT new.is_walkin THEN
      SELECT owner_id INTO v_owner_id FROM public.shops WHERE id = new.shop_id;
      IF v_owner_id IS NOT NULL THEN
        INSERT INTO public.notifications(user_id, title, message, type, metadata)
          VALUES(v_owner_id, 'Trimly', 'New customer joined your queue', 'queue_update',
            jsonb_build_object('event_key', 'owner:' || new.id::text, 'screen', 'queue'))
          ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN new;
END;
$$;

-- ============================================================================
-- Migration: 20261220000001_salon_cover_photos_and_image_settings.sql
-- ============================================================================

-- ============================================================================
-- Migration: 20261220000001_salon_cover_photos_and_image_settings.sql
-- Purpose: Dual Salon Image Management System (Salon Logo <= 10 KB + Shop Cover
--          Photo <= 50 KB; max 60 KB combined active storage per salon),
--          private 'salon-covers' bucket, independent admin moderation,
--          Super Admin image settings, storage analytics & cleanup audit log.
-- ============================================================================

-- 1. Additive columns on public.shops (preserving all existing salon logos & records)
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS logo_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cover_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS pending_cover_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_status TEXT NOT NULL DEFAULT 'none'
    CHECK (cover_photo_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS cover_photo_size_bytes INTEGER
    CHECK (cover_photo_size_bytes IS NULL OR (cover_photo_size_bytes > 0 AND cover_photo_size_bytes <= 50000)),
  ADD COLUMN IF NOT EXISTS cover_photo_width INTEGER
    CHECK (cover_photo_width IS NULL OR (cover_photo_width > 0 AND cover_photo_width <= 960)),
  ADD COLUMN IF NOT EXISTS cover_photo_height INTEGER
    CHECK (cover_photo_height IS NULL OR (cover_photo_height > 0 AND cover_photo_height <= 540)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_size_bytes INTEGER
    CHECK (pending_cover_photo_size_bytes IS NULL OR (pending_cover_photo_size_bytes > 0 AND pending_cover_photo_size_bytes <= 50000)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_width INTEGER
    CHECK (pending_cover_photo_width IS NULL OR (pending_cover_photo_width > 0 AND pending_cover_photo_width <= 960)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_height INTEGER
    CHECK (pending_cover_photo_height IS NULL OR (pending_cover_photo_height > 0 AND pending_cover_photo_height <= 540)),
  ADD COLUMN IF NOT EXISTS cover_photo_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cover_photo_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cover_photo_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cover_photo_reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cover_photo_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_version INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_shops_cover_photo_status
  ON public.shops (cover_photo_status)
  WHERE cover_photo_status IN ('pending', 'rejected');

-- 2. Private Storage Bucket: salon-covers (max 50,000 bytes, WebP/JPEG/PNG only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'salon-covers',
      'salon-covers',
      false,
      50000,
      ARRAY['image/webp', 'image/jpeg', 'image/png']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = 50000,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

    DROP POLICY IF EXISTS "salon_covers_admin_select" ON storage.objects;
    CREATE POLICY "salon_covers_admin_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'salon-covers' AND public.is_admin());

    DROP POLICY IF EXISTS "salon_covers_owner_select" ON storage.objects;
    CREATE POLICY "salon_covers_owner_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'salon-covers'
        AND EXISTS (
          SELECT 1 FROM public.shops s
          WHERE s.id::text = (storage.foldername(name))[1]
            AND s.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS "salon_covers_owner_insert" ON storage.objects;
    CREATE POLICY "salon_covers_owner_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'salon-covers'
        AND (
          public.is_admin()
          OR EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id::text = (storage.foldername(name))[1]
              AND s.owner_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "salon_covers_admin_delete" ON storage.objects;
    CREATE POLICY "salon_covers_admin_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'salon-covers'
        AND (
          public.is_admin()
          OR (
            EXISTS (
              SELECT 1 FROM public.shops s
              WHERE s.id::text = (storage.foldername(name))[1]
                AND s.owner_id = auth.uid()
                AND COALESCE(s.cover_photo_path, '') <> name
            )
          )
        )
      );
  END IF;
END $$;

-- 3. Authorization Helper: Only Super Admin & Operations Admin can moderate salon images
CREATE OR REPLACE FUNCTION public.can_moderate_salon_images()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND COALESCE(p.admin_scope, '') IN ('super_admin', 'operations_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.can_moderate_salon_images() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_moderate_salon_images() TO authenticated;

-- 4. Singleton Salon Image Settings Table (strict hard-limit enforcement)
CREATE TABLE IF NOT EXISTS public.salon_image_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  logo_upload_enabled BOOLEAN NOT NULL DEFAULT true,
  cover_photo_upload_enabled BOOLEAN NOT NULL DEFAULT true,
  require_logo_approval BOOLEAN NOT NULL DEFAULT true,
  require_cover_photo_approval BOOLEAN NOT NULL DEFAULT true,
  max_logo_size_bytes INTEGER NOT NULL DEFAULT 10000
    CHECK (max_logo_size_bytes > 0 AND max_logo_size_bytes <= 10000),
  max_cover_size_bytes INTEGER NOT NULL DEFAULT 50000
    CHECK (max_cover_size_bytes > 0 AND max_cover_size_bytes <= 50000),
  max_original_logo_bytes INTEGER NOT NULL DEFAULT 10485760
    CHECK (max_original_logo_bytes > 0 AND max_original_logo_bytes <= 10485760),
  max_original_cover_bytes INTEGER NOT NULL DEFAULT 15728640
    CHECK (max_original_cover_bytes > 0 AND max_original_cover_bytes <= 15728640),
  max_pending_per_type INTEGER NOT NULL DEFAULT 1
    CHECK (max_pending_per_type = 1),
  upload_cooldown_seconds INTEGER NOT NULL DEFAULT 30
    CHECK (upload_cooldown_seconds >= 0 AND upload_cooldown_seconds <= 86400),
  auto_cleanup_enabled BOOLEAN NOT NULL DEFAULT true,
  allow_replacement BOOLEAN NOT NULL DEFAULT true,
  storage_alert_thresholds JSONB NOT NULL DEFAULT '[50, 75, 90, 95]'::jsonb,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.salon_image_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.salon_image_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salon_image_settings_select" ON public.salon_image_settings;
CREATE POLICY "salon_image_settings_select" ON public.salon_image_settings
  FOR SELECT TO authenticated
  USING (true);

-- 5. Storage Cleanup Audit History Table
CREATE TABLE IF NOT EXISTS public.salon_image_cleanup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  bucket_name TEXT NOT NULL CHECK (bucket_name IN ('salon-logos', 'salon-covers', 'both')),
  files_removed INTEGER NOT NULL DEFAULT 0 CHECK (files_removed >= 0),
  bytes_reclaimed INTEGER NOT NULL DEFAULT 0 CHECK (bytes_reclaimed >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'partial', 'failed')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.salon_image_cleanup_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salon_image_cleanup_logs_admin_select" ON public.salon_image_cleanup_logs;
CREATE POLICY "salon_image_cleanup_logs_admin_select" ON public.salon_image_cleanup_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- 6. Trigger to protect cover photo moderation fields from direct client edits
CREATE OR REPLACE FUNCTION public.fn_protect_shop_cover_photo_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (
    OLD.cover_photo_status IS DISTINCT FROM NEW.cover_photo_status
    OR OLD.cover_photo_path IS DISTINCT FROM NEW.cover_photo_path
    OR OLD.cover_photo_url IS DISTINCT FROM NEW.cover_photo_url
    OR OLD.cover_photo_reviewed_by IS DISTINCT FROM NEW.cover_photo_reviewed_by
    OR OLD.cover_photo_reviewed_at IS DISTINCT FROM NEW.cover_photo_reviewed_at
    OR OLD.cover_photo_rejection_reason IS DISTINCT FROM NEW.cover_photo_rejection_reason
    OR OLD.cover_photo_version IS DISTINCT FROM NEW.cover_photo_version
  ) THEN
    IF NOT (
      public.can_moderate_salon_images()
      OR COALESCE(current_setting('trimly.cover_rpc_bypass', true), '') = 'on'
    ) THEN
      RAISE EXCEPTION 'Unauthorized: Shop cover photo moderation fields can only be updated through verified server operations.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_cover_photo_fields ON public.shops;
CREATE TRIGGER trg_protect_shop_cover_photo_fields
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_shop_cover_photo_fields();

-- 7. Owner RPC: Submit or Replace Pending Shop Cover Photo
CREATE OR REPLACE FUNCTION public.owner_submit_salon_cover_photo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  IF FOUND AND NOT v_settings.cover_photo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Shop cover photo uploads are currently disabled by platform administrators.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a shop cover photo.';
  END IF;

  IF v_shop.cover_photo_path IS NOT NULL AND FOUND AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Cover photo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000) THEN
    RAISE EXCEPTION 'Cover photo file size must be between 1 and % bytes.', LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000);
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 960 OR p_height > 540 THEN
    RAISE EXCEPTION 'Cover photo dimensions must be at most 960x540 pixels.';
  END IF;

  v_old_pending := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_cover_photo_path = trim(p_pending_path),
      pending_cover_photo_size_bytes = p_size_bytes,
      pending_cover_photo_width = p_width,
      pending_cover_photo_height = p_height,
      cover_photo_status = 'pending',
      cover_photo_uploaded_by = v_uid,
      cover_photo_uploaded_at = now(),
      cover_photo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_cover_photo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'cover_photo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 8. Owner RPC: Remove Shop Cover Photo (never affects salon logo)
CREATE OR REPLACE FUNCTION public.owner_remove_salon_cover_photo(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can remove this shop cover photo.';
  END IF;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET cover_photo_path = NULL,
      cover_photo_url = NULL,
      pending_cover_photo_path = NULL,
      cover_photo_status = 'none',
      cover_photo_size_bytes = NULL,
      cover_photo_width = NULL,
      cover_photo_height = NULL,
      pending_cover_photo_size_bytes = NULL,
      pending_cover_photo_width = NULL,
      pending_cover_photo_height = NULL,
      cover_photo_rejection_reason = NULL,
      cover_photo_uploaded_at = now(),
      cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_REMOVED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'removed_cover_photo_path', v_shop.cover_photo_path,
      'removed_pending_path', v_shop.pending_cover_photo_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'removed_cover_photo_path', v_shop.cover_photo_path,
    'removed_pending_path', v_shop.pending_cover_photo_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_remove_salon_cover_photo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_remove_salon_cover_photo(UUID) TO authenticated;

-- 9. Admin RPC: Independently Approve, Reject, or Remove Shop Cover Photo
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_cover_photo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_cover_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only Super Admin or Operations Admin can moderate shop cover photos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove', 'request_replacement') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_cover_path := v_shop.cover_photo_path;
  v_old_pending_path := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_cover_photo_path IS NULL THEN
      RAISE EXCEPTION 'No pending shop cover photo found to approve.';
    END IF;

    UPDATE public.shops
    SET cover_photo_path = v_shop.pending_cover_photo_path,
        cover_photo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), cover_photo_url),
        cover_photo_size_bytes = COALESCE(v_shop.pending_cover_photo_size_bytes, cover_photo_size_bytes),
        cover_photo_width = COALESCE(v_shop.pending_cover_photo_width, cover_photo_width),
        cover_photo_height = COALESCE(v_shop.pending_cover_photo_height, cover_photo_height),
        pending_cover_photo_path = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = 'approved',
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = NULL,
        cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Approved';
    v_notify_msg := format('Your shop cover photo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_cover_photo_path = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = CASE WHEN v_shop.cover_photo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Rejected';
    v_notify_msg := format('Your shop cover photo for %s was rejected: %s', v_shop.name, v_reason);
  ELSIF v_decision = 'request_replacement' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Please provide a reason for requesting a replacement.';
    END IF;

    UPDATE public.shops
    SET cover_photo_rejection_reason = v_reason,
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Replacement Shop Photo Requested';
    v_notify_msg := format('Trimly requested a replacement cover photo for %s: %s', v_shop.name, v_reason);
  ELSE
    UPDATE public.shops
    SET cover_photo_path = NULL,
        cover_photo_url = NULL,
        pending_cover_photo_path = NULL,
        cover_photo_size_bytes = NULL,
        cover_photo_width = NULL,
        cover_photo_height = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = 'rejected',
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Removed';
    v_notify_msg := format('The shop cover photo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_cover_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_COVER_PHOTO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_COVER_PHOTO_REJECTED'
      WHEN v_decision = 'request_replacement' THEN 'SALON_COVER_PHOTO_REPLACEMENT_REQUESTED'
      ELSE 'SALON_COVER_PHOTO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_cover_photo_path', v_old_cover_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_cover_path IS NOT NULL AND v_old_cover_path <> v_old_pending_path THEN jsonb_build_array(v_old_cover_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN COALESCE((
        SELECT jsonb_agg(p) FROM (VALUES (v_old_cover_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_cover_photo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_cover_photo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 10. Harden admin_moderate_salon_logo to enforce can_moderate_salon_images() and bump logo_version
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_logo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_logo_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only Super Admin or Operations Admin can moderate salon logos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove', 'request_replacement') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_logo_path := v_shop.logo_path;
  v_old_pending_path := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_logo_path IS NULL THEN
      RAISE EXCEPTION 'No pending logo found to approve.';
    END IF;

    UPDATE public.shops
    SET logo_path = v_shop.pending_logo_path,
        logo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), logo_url),
        logo_size_bytes = COALESCE(v_shop.pending_logo_size_bytes, logo_size_bytes),
        logo_width = COALESCE(v_shop.pending_logo_width, logo_width),
        logo_height = COALESCE(v_shop.pending_logo_height, logo_height),
        pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'approved',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = NULL,
        logo_version = COALESCE(logo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Approved';
    v_notify_msg := format('Your logo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = CASE WHEN v_shop.logo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Rejected';
    v_notify_msg := format('Your logo submission for %s was rejected: %s', v_shop.name, v_reason);
  ELSIF v_decision = 'request_replacement' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Please provide a reason for requesting a replacement.';
    END IF;

    UPDATE public.shops
    SET logo_rejection_reason = v_reason,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Replacement Salon Logo Requested';
    v_notify_msg := format('Trimly requested a replacement logo for %s: %s', v_shop.name, v_reason);
  ELSE
    UPDATE public.shops
    SET logo_path = NULL,
        logo_url = NULL,
        pending_logo_path = NULL,
        logo_size_bytes = NULL,
        logo_width = NULL,
        logo_height = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'rejected',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        logo_version = COALESCE(logo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Removed';
    v_notify_msg := format('The logo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_logo_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_LOGO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_LOGO_REJECTED'
      WHEN v_decision = 'request_replacement' THEN 'SALON_LOGO_REPLACEMENT_REQUESTED'
      ELSE 'SALON_LOGO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_logo_path', v_old_logo_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_logo_path IS NOT NULL AND v_old_logo_path <> v_old_pending_path THEN jsonb_build_array(v_old_logo_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN COALESCE((
        SELECT jsonb_agg(p) FROM (VALUES (v_old_logo_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 11. Admin RPC: Real Storage Analytics (from public.shops & cleanup logs)
CREATE OR REPLACE FUNCTION public.admin_get_salon_image_storage_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_stats JSONB;
  v_cleanup JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required.';
  END IF;

  SELECT jsonb_build_object(
    'total_salons', COUNT(*),
    'salons_with_logo', COUNT(*) FILTER (WHERE logo_path IS NOT NULL),
    'salons_without_logo', COUNT(*) FILTER (WHERE logo_path IS NULL),
    'salons_with_cover', COUNT(*) FILTER (WHERE cover_photo_path IS NOT NULL),
    'salons_without_cover', COUNT(*) FILTER (WHERE cover_photo_path IS NULL),
    'pending_logos', COUNT(*) FILTER (WHERE logo_status = 'pending' OR pending_logo_path IS NOT NULL),
    'pending_covers', COUNT(*) FILTER (WHERE cover_photo_status = 'pending' OR pending_cover_photo_path IS NOT NULL),
    'total_logo_bytes', COALESCE(SUM(logo_size_bytes) FILTER (WHERE logo_path IS NOT NULL), 0),
    'total_cover_bytes', COALESCE(SUM(cover_photo_size_bytes) FILTER (WHERE cover_photo_path IS NOT NULL), 0),
    'pending_logo_bytes', COALESCE(SUM(pending_logo_size_bytes) FILTER (WHERE pending_logo_path IS NOT NULL), 0),
    'pending_cover_bytes', COALESCE(SUM(pending_cover_photo_size_bytes) FILTER (WHERE pending_cover_photo_path IS NOT NULL), 0),
    'avg_logo_bytes', COALESCE(ROUND(AVG(logo_size_bytes) FILTER (WHERE logo_path IS NOT NULL)), 0),
    'avg_cover_bytes', COALESCE(ROUND(AVG(cover_photo_size_bytes) FILTER (WHERE cover_photo_path IS NOT NULL)), 0)
  ) INTO v_stats
  FROM public.shops;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_cleanup
  FROM (
    SELECT id, bucket_name, files_removed, bytes_reclaimed, status, created_at
    FROM public.salon_image_cleanup_logs
    ORDER BY created_at DESC
    LIMIT 10
  ) t;

  RETURN v_stats || jsonb_build_object(
    'total_managed_bytes',
      COALESCE((v_stats->>'total_logo_bytes')::bigint, 0) +
      COALESCE((v_stats->>'total_cover_bytes')::bigint, 0) +
      COALESCE((v_stats->>'pending_logo_bytes')::bigint, 0) +
      COALESCE((v_stats->>'pending_cover_bytes')::bigint, 0),
    'cleanup_history', v_cleanup
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_salon_image_storage_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_salon_image_storage_stats() TO authenticated;

-- 12. Super Admin RPC: Update Salon Image Settings (never exceeding hard limits)
CREATE OR REPLACE FUNCTION public.admin_update_salon_image_settings(
  p_logo_upload_enabled BOOLEAN,
  p_cover_photo_upload_enabled BOOLEAN,
  p_require_logo_approval BOOLEAN,
  p_require_cover_photo_approval BOOLEAN,
  p_max_logo_size_bytes INTEGER,
  p_max_cover_size_bytes INTEGER,
  p_max_original_logo_bytes INTEGER,
  p_max_original_cover_bytes INTEGER,
  p_upload_cooldown_seconds INTEGER,
  p_auto_cleanup_enabled BOOLEAN,
  p_allow_replacement BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_super BOOLEAN;
  v_row public.salon_image_settings%ROWTYPE;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'admin' AND admin_scope = 'super_admin'
  ) INTO v_is_super;

  IF NOT v_is_super THEN
    RAISE EXCEPTION 'Only Super Admin can update salon image settings.';
  END IF;

  IF p_max_logo_size_bytes < 1024 OR p_max_logo_size_bytes > 10000 THEN
    RAISE EXCEPTION 'Maximum logo size must be between 1,024 and 10,000 bytes.';
  END IF;
  IF p_max_cover_size_bytes < 5120 OR p_max_cover_size_bytes > 50000 THEN
    RAISE EXCEPTION 'Maximum cover photo size must be between 5,120 and 50,000 bytes.';
  END IF;

  UPDATE public.salon_image_settings
  SET logo_upload_enabled = COALESCE(p_logo_upload_enabled, logo_upload_enabled),
      cover_photo_upload_enabled = COALESCE(p_cover_photo_upload_enabled, cover_photo_upload_enabled),
      require_logo_approval = COALESCE(p_require_logo_approval, require_logo_approval),
      require_cover_photo_approval = COALESCE(p_require_cover_photo_approval, require_cover_photo_approval),
      max_logo_size_bytes = p_max_logo_size_bytes,
      max_cover_size_bytes = p_max_cover_size_bytes,
      max_original_logo_bytes = LEAST(GREATEST(p_max_original_logo_bytes, 102400), 10485760),
      max_original_cover_bytes = LEAST(GREATEST(p_max_original_cover_bytes, 204800), 15728640),
      upload_cooldown_seconds = LEAST(GREATEST(p_upload_cooldown_seconds, 0), 86400),
      auto_cleanup_enabled = COALESCE(p_auto_cleanup_enabled, auto_cleanup_enabled),
      allow_replacement = COALESCE(p_allow_replacement, allow_replacement),
      updated_by = v_uid,
      updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_IMAGE_SETTINGS_UPDATED',
    'salon_image_settings',
    '1',
    to_jsonb(v_row)
  );

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_salon_image_settings(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_salon_image_settings(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

-- ============================================================================
-- Migration: 20261220000002_fix_salon_image_submit_found_and_rpcs.sql
-- ============================================================================

-- ============================================================================
-- Migration: 20261220000002_fix_salon_image_submit_found_and_rpcs.sql
-- Purpose: Corrective additive migration fixing PL/pgSQL FOUND overwrite bug
--          in owner_submit_salon_cover_photo and aligning owner_submit_salon_logo
--          with salon_image_settings enforcement and can_moderate_salon_images().
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_submit_salon_cover_photo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_has_settings BOOLEAN := false;
  v_max_bytes INTEGER := 50000;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  v_has_settings := FOUND;

  IF v_has_settings AND NOT v_settings.cover_photo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Shop cover photo uploads are currently disabled by platform administrators.';
  END IF;

  IF v_has_settings THEN
    v_max_bytes := LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000);
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a shop cover photo.';
  END IF;

  IF v_shop.cover_photo_path IS NOT NULL AND v_has_settings AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Cover photo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'Cover photo file size must be between 1 and % bytes.', v_max_bytes;
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 960 OR p_height > 540 THEN
    RAISE EXCEPTION 'Cover photo dimensions must be at most 960x540 pixels.';
  END IF;

  v_old_pending := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_cover_photo_path = trim(p_pending_path),
      pending_cover_photo_size_bytes = p_size_bytes,
      pending_cover_photo_width = p_width,
      pending_cover_photo_height = p_height,
      cover_photo_status = 'pending',
      cover_photo_uploaded_by = v_uid,
      cover_photo_uploaded_at = now(),
      cover_photo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_cover_photo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'cover_photo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_submit_salon_logo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_has_settings BOOLEAN := false;
  v_max_bytes INTEGER := 10000;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  v_has_settings := FOUND;

  IF v_has_settings AND NOT v_settings.logo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Salon logo uploads are currently disabled by platform administrators.';
  END IF;

  IF v_has_settings THEN
    v_max_bytes := LEAST(COALESCE(v_settings.max_logo_size_bytes, 10000), 10000);
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a salon logo.';
  END IF;

  IF v_shop.logo_path IS NOT NULL AND v_has_settings AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Logo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'Logo file size must be between 1 and % bytes.', v_max_bytes;
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 256 OR p_height > 256 THEN
    RAISE EXCEPTION 'Logo dimensions must be at most 256x256 pixels.';
  END IF;

  v_old_pending := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_logo_path = trim(p_pending_path),
      pending_logo_size_bytes = p_size_bytes,
      pending_logo_width = p_width,
      pending_logo_height = p_height,
      logo_status = 'pending',
      logo_uploaded_by = v_uid,
      logo_updated_at = now(),
      logo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_logo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'logo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- ============================================================================
-- Migration: 20261220000003_fix_wallet_admin_authorization.sql
-- ============================================================================

-- ============================================================================
-- Migration: 20261220000003_fix_wallet_admin_authorization.sql
-- Purpose: Permanently fix `relation "public.admin_users" does not exist` across
--          all 8 wallet management RPCs by switching to Trimly's real
--          administrator authorization architecture (`public.profiles` with
--          role='admin', account_state='active', admin_scope, plus centralized
--          `public.admin_role_permissions` & `public.has_admin_permission()`).
-- Safety:  Additive & non-destructive. Does NOT create a duplicate admin_users
--          table, does NOT alter balances/ledger/grants, does NOT disable RLS,
--          and preserves exact RPC signatures and dual-control invariants.
-- ============================================================================

-- 1. Helper: returns normalized admin_scope ONLY for active admins (NULL otherwise)
CREATE OR REPLACE FUNCTION public.get_active_admin_scope()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_scope TEXT;
  v_state TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT role::text, admin_scope, account_state
  INTO v_role, v_scope, v_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_role IS DISTINCT FROM 'admin' OR v_state IS DISTINCT FROM 'active' THEN
    RETURN NULL;
  END IF;

  IF v_scope IN ('verification_admin', 'regional_manager') THEN
    RETURN 'operations_admin';
  END IF;

  RETURN v_scope;
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_admin_scope() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_admin_scope() TO authenticated;

-- 2. Seed granular wallet permissions (strict least-privilege across 6 admin roles)
--    operations_admin & account_admin receive ZERO wallet financial permissions.
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  -- Super Admin: full authorized wallet management
  ('super_admin', 'wallet.overview'),
  ('super_admin', 'wallet.directory'),
  ('super_admin', 'wallet.transactions'),
  ('super_admin', 'wallet.restrict'),
  ('super_admin', 'wallet.promo_issue'),
  ('super_admin', 'wallet.adjust_request'),
  ('super_admin', 'wallet.adjust_approve'),
  ('super_admin', 'wallet.settings'),
  ('super_admin', 'wallet.reconcile'),
  -- Finance Admin: authorized financial ops, restrictions & dual-control adjustment requests
  ('finance_admin', 'wallet.overview'),
  ('finance_admin', 'wallet.directory'),
  ('finance_admin', 'wallet.transactions'),
  ('finance_admin', 'wallet.restrict'),
  ('finance_admin', 'wallet.adjust_request'),
  ('finance_admin', 'wallet.reconcile'),
  -- Support Admin: limited transaction lookup for customer support
  ('support_admin', 'wallet.transactions'),
  -- Analytics Admin: read-only aggregated financial overview
  ('analytics_admin', 'wallet.overview')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- 3. Fix all 8 wallet RPC functions (exact signatures preserved)

-- 3.1 refund_wallet_booking_fee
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

  IF v_orig.customer_id <> v_uid AND NOT public.has_admin_permission('refunds.process') THEN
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

REVOKE ALL ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) TO authenticated;

-- 3.2 get_admin_wallet_summary
CREATE OR REPLACE FUNCTION public.get_admin_wallet_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (
    public.has_admin_permission('wallet.overview')
    OR public.has_admin_permission('wallet.transactions')
  ) THEN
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

REVOKE ALL ON FUNCTION public.get_admin_wallet_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_wallet_summary() TO authenticated;

-- 3.3 search_admin_wallet_transactions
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
  v_q TEXT := '%' || lower(trim(COALESCE(p_query, ''))) || '%';
  v_rows JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_admin_permission('wallet.transactions') THEN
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

REVOKE ALL ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) TO authenticated;

-- 3.4 admin_freeze_unfreeze_wallet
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
  v_role TEXT := public.get_active_admin_scope();
  v_wallet public.customer_wallets%ROWTYPE;
  v_next_status TEXT;
  v_next_rest TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.restrict') OR v_role IS NULL THEN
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

REVOKE ALL ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO authenticated;

-- 3.5 admin_issue_promo_credits (Super Admin only)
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
  v_role TEXT := public.get_active_admin_scope();
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_expires TIMESTAMPTZ;
  v_idem TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.promo_issue') OR v_role IS DISTINCT FROM 'super_admin' THEN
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

REVOKE ALL ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) TO authenticated;

-- 3.6 admin_request_wallet_adjustment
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
  v_role TEXT := public.get_active_admin_scope();
  v_wallet public.customer_wallets%ROWTYPE;
  v_adj_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.adjust_request') OR v_role IS NULL THEN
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

REVOKE ALL ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) TO authenticated;

-- 3.7 admin_decide_wallet_adjustment (Super Admin only; dual-control no self-approval!)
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
  v_role TEXT := public.get_active_admin_scope();
  v_adj public.wallet_adjustments%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_ledger_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.adjust_approve') OR v_role IS DISTINCT FROM 'super_admin' THEN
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

REVOKE ALL ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) TO authenticated;

-- 3.8 admin_update_wallet_settings (Super Admin only)
CREATE OR REPLACE FUNCTION public.admin_update_wallet_settings(p_patch JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.get_active_admin_scope();
  v_updated public.wallet_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.settings') OR v_role IS DISTINCT FROM 'super_admin' THEN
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

REVOKE ALL ON FUNCTION public.admin_update_wallet_settings(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_wallet_settings(JSONB) TO authenticated;

-- 4. Least-privilege read-only RLS policies for authorized wallet admin roles
--    (Preserves customer own-row SELECT policies; zero direct client mutations.)
DROP POLICY IF EXISTS customer_wallets_admin_select ON public.customer_wallets;
CREATE POLICY customer_wallets_admin_select ON public.customer_wallets
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.directory')
    OR public.has_admin_permission('wallet.transactions')
  );

DROP POLICY IF EXISTS wallet_ledger_admin_select ON public.wallet_ledger_entries;
CREATE POLICY wallet_ledger_admin_select ON public.wallet_ledger_entries
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.transactions')
    OR public.has_admin_permission('wallet.overview')
  );

DROP POLICY IF EXISTS wallet_refunds_admin_select ON public.wallet_refunds;
CREATE POLICY wallet_refunds_admin_select ON public.wallet_refunds
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('refunds.process')
    OR public.has_admin_permission('wallet.transactions')
  );

DROP POLICY IF EXISTS wallet_adjustments_admin_select ON public.wallet_adjustments;
CREATE POLICY wallet_adjustments_admin_select ON public.wallet_adjustments
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.adjust_request')
    OR public.has_admin_permission('wallet.adjust_approve')
  );

DROP POLICY IF EXISTS wallet_disputes_admin_select ON public.wallet_disputes;
CREATE POLICY wallet_disputes_admin_select ON public.wallet_disputes
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.transactions')
    OR public.has_admin_permission('support.manage')
  );

DROP POLICY IF EXISTS wallet_audit_logs_admin_select ON public.wallet_audit_logs;
CREATE POLICY wallet_audit_logs_admin_select ON public.wallet_audit_logs
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.directory')
    OR public.has_admin_permission('audit.view')
  );

DROP POLICY IF EXISTS wallet_reconciliation_admin_select ON public.wallet_reconciliation_records;
CREATE POLICY wallet_reconciliation_admin_select ON public.wallet_reconciliation_records
  FOR SELECT TO authenticated
  USING (public.has_admin_permission('wallet.reconcile'));

DROP POLICY IF EXISTS wallet_restrictions_admin_select ON public.wallet_restrictions;
CREATE POLICY wallet_restrictions_admin_select ON public.wallet_restrictions
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.restrict')
    OR public.has_admin_permission('wallet.directory')
  );

DROP POLICY IF EXISTS wallet_campaigns_admin_select ON public.wallet_campaigns;
CREATE POLICY wallet_campaigns_admin_select ON public.wallet_campaigns
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.promo_issue')
    OR public.has_admin_permission('wallet.overview')
  );

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

SELECT 'SUCCESS: Trimly consolidated database setup completed successfully! PostgREST schema cache reloaded.' AS result;


-- ============================================================================
-- 20261220000004_worker_id_search_joining_requests.sql
-- ============================================================================
-- Trimly Worker ID Search, Privacy, Professional Profile & Direct Joining Requests
-- Migration: 20261220000004_worker_id_search_joining_requests.sql
-- Additive, non-destructive migration reusing professional_profiles, staff_employment_history,
-- professional_profile_access_requests, professional_performance_scores, stylist_reviews,
-- shop_staff, barbers, shops, profiles, queue_entries, and appointments.

-- ============================================================================
-- 1. EXTEND EXISTING professional_profiles WITH PRIVACY & VERIFICATION FIELDS
-- ============================================================================
ALTER TABLE public.professional_profiles
  ADD COLUMN IF NOT EXISTS designation TEXT,
  ADD COLUMN IF NOT EXISTS show_photo BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_skills BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_performance_summary BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_employment_history BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'not_looking',
  ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS self_declared_experience_months INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_availability_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_availability_check
      CHECK (availability_status IN ('open_to_work', 'open_to_offers', 'not_looking'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_verification_status_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_verification_status_check
      CHECK (verification_status IN ('unverified', 'pending', 'verified', 'flagged', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_self_exp_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_self_exp_check
      CHECK (self_declared_experience_months >= 0);
  END IF;
END $$;

-- Auto-provision permanent unique TR-ST-XXXXXX Worker ID for every staff account
CREATE OR REPLACE FUNCTION public.ensure_professional_profile_for_user(p_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prof_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_prof_id FROM public.professional_profiles WHERE user_id = p_user_id;
  IF FOUND THEN
    RETURN v_prof_id;
  END IF;

  INSERT INTO public.professional_profiles (user_id, verified_since)
  VALUES (p_user_id, timezone('utc'::text, now()))
  ON CONFLICT (user_id) DO NOTHING
  RETURNING id INTO v_prof_id;

  IF v_prof_id IS NULL THEN
    SELECT id INTO v_prof_id FROM public.professional_profiles WHERE user_id = p_user_id;
  END IF;

  RETURN v_prof_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_auto_provision_staff_professional_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'profiles' THEN
    IF NEW.role = 'staff' THEN
      PERFORM public.ensure_professional_profile_for_user(NEW.id);
    END IF;
  ELSIF TG_TABLE_NAME = 'shop_staff' THEN
    PERFORM public.ensure_professional_profile_for_user(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_ensure_prof_profile ON public.profiles;
CREATE TRIGGER trg_profiles_ensure_prof_profile
  AFTER INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_auto_provision_staff_professional_profile();

DROP TRIGGER IF EXISTS trg_shop_staff_ensure_prof_profile ON public.shop_staff;
CREATE TRIGGER trg_shop_staff_ensure_prof_profile
  AFTER INSERT ON public.shop_staff
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_auto_provision_staff_professional_profile();

-- Backfill any existing staff accounts missing a permanent professional_profiles record
INSERT INTO public.professional_profiles (user_id, verified_since)
SELECT DISTINCT p.id, COALESCE(p.created_at, now())
FROM public.profiles p
WHERE p.role = 'staff'
   OR EXISTS (SELECT 1 FROM public.shop_staff ss WHERE ss.user_id = p.id)
   OR EXISTS (SELECT 1 FROM public.barbers b WHERE b.user_id = p.id)
ON CONFLICT (user_id) DO NOTHING;

-- ============================================================================
-- 2. DIRECT JOINING REQUESTS, RATE LIMITING & VERIFICATION AUDIT TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_joining_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  worker_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  proposed_role TEXT NOT NULL DEFAULT 'barber'
    CHECK (proposed_role IN ('barber', 'senior_barber', 'manager', 'receptionist')),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '24 hours'),
  responded_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_joining_requests_pending
  ON public.staff_joining_requests(professional_id, shop_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_staff_joining_requests_worker
  ON public.staff_joining_requests(worker_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_staff_joining_requests_shop
  ON public.staff_joining_requests(shop_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.worker_search_rate_limits (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  search_count INTEGER NOT NULL DEFAULT 0,
  blocked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.professional_verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_prof_verif_logs_prof
  ON public.professional_verification_logs(professional_id, created_at DESC);

-- ============================================================================
-- 3. RLS HARDENING (FAIL-CLOSED PRIVACY; NO OPEN DIRECTORY EXPOSURE)
-- ============================================================================
ALTER TABLE public.staff_joining_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_joining_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff_joining_requests TO authenticated;

DROP POLICY IF EXISTS staff_joining_requests_read ON public.staff_joining_requests;
CREATE POLICY staff_joining_requests_read ON public.staff_joining_requests
  FOR SELECT TO authenticated USING (
    worker_user_id = auth.uid()
    OR owner_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('accounts.view')
    OR public.has_admin_permission('trust.view')
    OR public.is_admin()
  );

ALTER TABLE public.worker_search_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.worker_search_rate_limits FROM PUBLIC, anon, authenticated;

ALTER TABLE public.professional_verification_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.professional_verification_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.professional_verification_logs TO authenticated;

DROP POLICY IF EXISTS prof_verif_logs_read ON public.professional_verification_logs;
CREATE POLICY prof_verif_logs_read ON public.professional_verification_logs
  FOR SELECT TO authenticated USING (
    public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin()
  );

-- Restrict direct SELECT on professional_profiles so private profiles cannot be enumerated
DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.user_id = professional_profiles.user_id
        AND public.is_shop_owner(ss.shop_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = professional_profiles.id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

-- Ensure employment history respects approved access OR worker's explicit sharing toggle
DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('trust.view')
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = staff_employment_history.professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

-- ============================================================================
-- 4. INTERNAL HELPER: NON-OVERLAPPING VERIFIED EXPERIENCE (MONTHS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.compute_verified_experience_months(p_professional_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH intervals AS (
    SELECT
      joined_at AS s,
      COALESCE(left_at, timezone('utc'::text, now())) AS e
    FROM public.staff_employment_history
    WHERE professional_id = p_professional_id
      AND COALESCE(left_at, timezone('utc'::text, now())) >= joined_at
  ),
  ordered AS (
    SELECT
      s, e,
      MAX(e) OVER (ORDER BY s, e ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_max_e
    FROM intervals
  ),
  islands AS (
    SELECT
      s, e,
      SUM(CASE WHEN prev_max_e IS NULL OR s > prev_max_e THEN 1 ELSE 0 END)
        OVER (ORDER BY s, e) AS grp
    FROM ordered
  ),
  merged AS (
    SELECT grp, MIN(s) AS ms, MAX(e) AS me
    FROM islands
    GROUP BY grp
  )
  SELECT COALESCE(
    FLOOR(SUM(EXTRACT(EPOCH FROM (me - ms)) / (86400.0 * 30.4375)))::integer,
    0
  )
  FROM merged;
$$;

-- ============================================================================
-- 5. INTERNAL HELPER: RATE LIMIT CHECK FOR WORKER ID SEARCHES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.check_worker_search_rate_limit(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_row public.worker_search_rate_limits%ROWTYPE;
BEGIN
  INSERT INTO public.worker_search_rate_limits (user_id, window_started_at, search_count, updated_at)
  VALUES (p_user_id, v_now, 0, v_now)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.worker_search_rate_limits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_row.blocked_until IS NOT NULL AND v_row.blocked_until > v_now THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'message', 'Too many searches. Please wait a few minutes before trying again.',
      'blocked_until', v_row.blocked_until
    );
  END IF;

  IF v_row.window_started_at < v_now - interval '10 minutes' THEN
    UPDATE public.worker_search_rate_limits
    SET window_started_at = v_now,
        search_count = 1,
        blocked_until = NULL,
        updated_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object('allowed', true);
  END IF;

  IF v_row.search_count >= 25 THEN
    UPDATE public.worker_search_rate_limits
    SET blocked_until = v_now + interval '15 minutes',
        updated_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'allowed', false,
      'message', 'Too many searches. Please wait 15 minutes before trying again.',
      'blocked_until', v_now + interval '15 minutes'
    );
  END IF;

  UPDATE public.worker_search_rate_limits
  SET search_count = search_count + 1,
      updated_at = v_now
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('allowed', true);
END;
$$;

-- ============================================================================
-- 6. STAFF SELF-SERVICE: GET OWN PROFESSIONAL PROFILE & UPDATE PRIVACY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_professional_profile()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_prof public.professional_profiles%ROWTYPE;
  v_pending_joining INTEGER := 0;
  v_pending_access INTEGER := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_prof_id;

  -- Expire overdue joining requests before counting
  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE worker_user_id = v_uid
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COUNT(*)::integer INTO v_pending_joining
  FROM public.staff_joining_requests
  WHERE worker_user_id = v_uid AND status = 'pending';

  SELECT COUNT(*)::integer INTO v_pending_access
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof_id AND status = 'pending' AND expires_at > timezone('utc'::text, now());

  RETURN jsonb_build_object(
    'success', true,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code,
    'designation', v_prof.designation,
    'is_discoverable', v_prof.is_discoverable,
    'show_photo', v_prof.show_photo,
    'show_skills', v_prof.show_skills,
    'show_performance_summary', v_prof.show_performance_summary,
    'show_employment_history', v_prof.show_employment_history,
    'availability_status', v_prof.availability_status,
    'is_verified', v_prof.is_verified,
    'verification_status', v_prof.verification_status,
    'self_declared_experience_months', v_prof.self_declared_experience_months,
    'verified_experience_months', public.compute_verified_experience_months(v_prof.id),
    'pending_joining_requests', v_pending_joining,
    'pending_access_requests', v_pending_access
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_my_professional_privacy(
  p_is_discoverable BOOLEAN DEFAULT NULL,
  p_show_photo BOOLEAN DEFAULT NULL,
  p_show_skills BOOLEAN DEFAULT NULL,
  p_show_performance_summary BOOLEAN DEFAULT NULL,
  p_show_employment_history BOOLEAN DEFAULT NULL,
  p_availability_status TEXT DEFAULT NULL,
  p_designation TEXT DEFAULT NULL,
  p_self_declared_experience_months INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_availability_status IS NOT NULL
     AND p_availability_status NOT IN ('open_to_work', 'open_to_offers', 'not_looking') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_AVAILABILITY', 'message', 'Invalid availability status.');
  END IF;

  IF p_self_declared_experience_months IS NOT NULL AND p_self_declared_experience_months < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_EXPERIENCE', 'message', 'Experience cannot be negative.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);

  UPDATE public.professional_profiles
  SET is_discoverable = COALESCE(p_is_discoverable, is_discoverable),
      show_photo = COALESCE(p_show_photo, show_photo),
      show_skills = COALESCE(p_show_skills, show_skills),
      show_performance_summary = COALESCE(p_show_performance_summary, show_performance_summary),
      show_employment_history = COALESCE(p_show_employment_history, show_employment_history),
      availability_status = COALESCE(p_availability_status, availability_status),
      designation = CASE WHEN p_designation IS NOT NULL THEN NULLIF(trim(p_designation), '') ELSE designation END,
      self_declared_experience_months = COALESCE(p_self_declared_experience_months, self_declared_experience_months),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_prof_id;

  RETURN public.get_my_professional_profile();
END;
$$;

-- ============================================================================
-- 7. OWNER: SEARCH WORKER BY EXACT PERMANENT ID & GET 4-TAB PROFILE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_professional_profile(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_score public.professional_performance_scores%ROWTYPE;
  v_already_member BOOLEAN := false;
  v_has_approved_access BOOLEAN := false;
  v_access_status TEXT := 'none';
  v_pending_invite_id UUID;
  v_exp_months INTEGER := 0;
  v_shops_worked INTEGER := 0;
  v_total_completed_services INTEGER := 0;
  v_lifetime_unique INTEGER := 0;
  v_lifetime_repeat INTEGER := 0;
  v_lifetime_repeat_ratio NUMERIC(5,2);
  v_90d_unique INTEGER := 0;
  v_90d_repeat INTEGER := 0;
  v_90d_repeat_ratio NUMERIC(5,2);
  v_shop_unique INTEGER := 0;
  v_shop_repeat INTEGER := 0;
  v_shop_repeat_ratio NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_recommend_pct NUMERIC(5,2);
  v_skills JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_reviews JSONB := '[]'::jsonb;
  v_rating_dist JSONB := '{}'::jsonb;
  v_can_view_perf BOOLEAN := false;
  v_can_view_skills BOOLEAN := false;
  v_can_view_history BOOLEAN := false;
  v_can_view_photo BOOLEAN := false;
  v_current_designation TEXT;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  v_is_admin := public.has_admin_permission('trust.view') OR public.has_admin_permission('accounts.view') OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_FORMAT', 'message', 'Invalid Worker ID format. Use e.g. TR-ST-100250.');
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF p_shop_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.shop_id = p_shop_id AND ss.user_id = v_prof.user_id
    ) INTO v_already_member;

    SELECT id INTO v_pending_invite_id
    FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id
      AND shop_id = p_shop_id
      AND status = 'pending'
      AND expires_at > timezone('utc'::text, now())
    LIMIT 1;
  END IF;

  -- Check approved full-profile access request
  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  -- If not discoverable and caller isn't current owner, admin, or approved requester, fail uniformly
  IF NOT v_prof.is_discoverable AND NOT v_already_member AND NOT v_is_admin AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  -- Refresh cached score gently if missing
  SELECT * INTO v_score FROM public.professional_performance_scores WHERE professional_id = v_prof.id;
  IF NOT FOUND THEN
    BEGIN
      PERFORM public.recalculate_professional_score(v_prof.id);
      SELECT * INTO v_score FROM public.professional_performance_scores WHERE professional_id = v_prof.id;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  v_exp_months := public.compute_verified_experience_months(v_prof.id);

  SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
  FROM public.staff_employment_history
  WHERE professional_id = v_prof.id;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  -- Lifetime, 90-day, and current-salon repeat ratios (deduplicating multi-service visits via queue_entries.id)
  WITH all_visits AS (
    SELECT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND q.customer_id IS NOT NULL
  ),
  life_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt FROM all_visits GROUP BY customer_id
  ),
  d90_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM all_visits WHERE completed_at >= now() - interval '90 days'
    GROUP BY customer_id
  ),
  shop_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM all_visits WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(DISTINCT visit_id)::integer FROM all_visits),
    (SELECT COUNT(*)::integer FROM life_c),
    (SELECT COUNT(*)::integer FROM life_c WHERE cnt >= 2),
    (SELECT COUNT(*)::integer FROM d90_c),
    (SELECT COUNT(*)::integer FROM d90_c WHERE cnt >= 2),
    (SELECT COUNT(*)::integer FROM shop_c),
    (SELECT COUNT(*)::integer FROM shop_c WHERE cnt >= 2)
  INTO v_completed_visits, v_lifetime_unique, v_lifetime_repeat,
       v_90d_unique, v_90d_repeat, v_shop_unique, v_shop_repeat;

  IF v_lifetime_unique > 0 THEN
    v_lifetime_repeat_ratio := ROUND((v_lifetime_repeat::numeric / v_lifetime_unique) * 100, 1);
  END IF;
  IF v_90d_unique > 0 THEN
    v_90d_repeat_ratio := ROUND((v_90d_repeat::numeric / v_90d_unique) * 100, 1);
  END IF;
  IF v_shop_unique > 0 THEN
    v_shop_repeat_ratio := ROUND((v_shop_repeat::numeric / v_shop_unique) * 100, 1);
  END IF;

  -- Completed services count (fall back to visits if queue_entry_services unavailable)
  BEGIN
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.barber_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed';
  EXCEPTION WHEN undefined_table THEN
    v_total_completed_services := v_completed_visits;
  END;
  IF v_total_completed_services < v_completed_visits THEN
    v_total_completed_services := v_completed_visits;
  END IF;

  -- Skills breakdown (actual verified services performed only)
  IF v_can_view_skills THEN
    BEGIN
      WITH svc_stats AS (
        SELECT
          s.name AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.barber_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
        GROUP BY s.name
        ORDER BY completed_count DESC
        LIMIT 20
      )
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'service_name', service_name,
          'completed_count', completed_count,
          'avg_rating', NULL,
          'performance_pct', NULL
        )
      ), '[]'::jsonb) INTO v_skills
      FROM svc_stats;
    EXCEPTION WHEN undefined_table THEN
      v_skills := '[]'::jsonb;
    END;
  END IF;

  -- Employment history (only when permitted)
  IF v_can_view_history THEN
    SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
    FROM (
      SELECT
        seh.id,
        sh.name AS shop_name,
        sh.logo_url AS shop_logo_url,
        seh.role,
        seh.joined_at,
        seh.left_at,
        seh.status,
        seh.verified_completed_services,
        seh.unique_customers_served,
        seh.repeat_customer_ratio,
        seh.rating_during_employment
      FROM public.staff_employment_history seh
      JOIN public.shops sh ON sh.id = seh.shop_id
      WHERE seh.professional_id = v_prof.id
      ORDER BY seh.joined_at DESC
    ) h;
  END IF;

  -- Anonymized stylist reviews & recommendation pct (NEVER expose customer identities/phone/email)
  IF v_can_view_perf THEN
    SELECT
      ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
    INTO v_recommend_pct
    FROM public.stylist_reviews
    WHERE professional_id = v_prof.id
      AND overall_satisfaction IS NOT NULL;

    SELECT jsonb_build_object(
      '5', COUNT(*) FILTER (WHERE rating = 5),
      '4', COUNT(*) FILTER (WHERE rating = 4),
      '3', COUNT(*) FILTER (WHERE rating = 3),
      '2', COUNT(*) FILTER (WHERE rating = 2),
      '1', COUNT(*) FILTER (WHERE rating = 1)
    ) INTO v_rating_dist
    FROM public.stylist_reviews
    WHERE professional_id = v_prof.id;

    SELECT COALESCE(jsonb_agg(row_to_json(rv)::jsonb), '[]'::jsonb) INTO v_reviews
    FROM (
      SELECT
        sr.id,
        sr.rating,
        sr.service_quality,
        sr.professional_behaviour,
        sr.hygiene,
        sr.communication,
        sr.overall_satisfaction,
        sr.comment,
        sr.created_at
      FROM public.stylist_reviews sr
      WHERE sr.professional_id = v_prof.id
      ORDER BY sr.created_at DESC
      LIMIT 25
    ) rv;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'worker', jsonb_build_object(
      'worker_id', v_prof.professional_code,
      'full_name', COALESCE(v_profile.full_name, 'Trimly Professional'),
      'avatar_url', CASE WHEN v_can_view_photo THEN v_profile.avatar_url ELSE NULL END,
      'designation', v_current_designation,
      'headline', v_prof.headline,
      'is_verified', v_prof.is_verified,
      'verification_status', v_prof.verification_status,
      'availability_status', v_prof.availability_status,
      'verified_experience_months', v_exp_months,
      'self_declared_experience_months', v_prof.self_declared_experience_months,
      'shops_worked', v_shops_worked,
      'customers_served', v_lifetime_unique,
      'skills_tags', CASE WHEN v_can_view_skills THEN to_jsonb(COALESCE(v_prof.skills, '{}'::text[])) ELSE '[]'::jsonb END
    ),
    'visibility', jsonb_build_object(
      'photo', v_can_view_photo,
      'skills', v_can_view_skills,
      'performance', v_can_view_perf,
      'history', v_can_view_history
    ),
    'overview', CASE WHEN v_can_view_perf THEN jsonb_build_object(
      'professional_score', v_score.professional_score,
      'star_average', v_score.star_average,
      'verified_review_count', COALESCE(v_score.verified_review_count, 0),
      'completed_visits', v_completed_visits,
      'completed_services', v_total_completed_services,
      'unique_customers', v_lifetime_unique,
      'repeat_customers', v_lifetime_repeat,
      'repeat_customer_ratio', v_lifetime_repeat_ratio,
      'repeat_90d_ratio', v_90d_repeat_ratio,
      'repeat_current_salon_ratio', v_shop_repeat_ratio,
      'avg_visits_per_customer', CASE WHEN v_lifetime_unique > 0 THEN ROUND(v_completed_visits::numeric / v_lifetime_unique, 2) ELSE NULL END,
      'service_quality_pct', v_score.service_quality_pct,
      'overall_satisfaction_pct', v_score.overall_satisfaction_pct,
      'behaviour_pct', v_score.behaviour_pct,
      'hygiene_pct', v_score.hygiene_pct,
      'recommendation_pct', v_recommend_pct,
      'avg_service_minutes', v_score.avg_service_minutes
    ) ELSE NULL END,
    'skills', v_skills,
    'history', v_history,
    'reviews', v_reviews,
    'rating_distribution', v_rating_dist
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.search_staff_by_worker_id(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_limit JSONB;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR (NOT public.is_shop_owner(p_shop_id) AND NOT public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_limit := public.check_worker_search_rate_limit(v_caller);
  IF COALESCE((v_limit->>'allowed')::boolean, false) IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'RATE_LIMITED',
      'message', COALESCE(v_limit->>'message', 'Too many searches. Please wait.')
    );
  END IF;

  RETURN public.get_professional_profile(p_worker_id, p_shop_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_employment_history(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile JSONB;
BEGIN
  v_profile := public.get_professional_profile(p_worker_id, p_shop_id);
  IF COALESCE((v_profile->>'success')::boolean, false) IS NOT TRUE THEN
    RETURN v_profile;
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'visible', COALESCE((v_profile->'visibility'->>'history')::boolean, false),
    'access_status', v_profile->>'access_status',
    'verified_experience_months', v_profile->'worker'->'verified_experience_months',
    'shops_worked', v_profile->'worker'->'shops_worked',
    'history', COALESCE(v_profile->'history', '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_performance_summary(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile JSONB;
BEGIN
  v_profile := public.get_professional_profile(p_worker_id, p_shop_id);
  IF COALESCE((v_profile->>'success')::boolean, false) IS NOT TRUE THEN
    RETURN v_profile;
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'visible', COALESCE((v_profile->'visibility'->>'performance')::boolean, false),
    'overview', v_profile->'overview',
    'rating_distribution', COALESCE(v_profile->'rating_distribution', '{}'::jsonb)
  );
END;
$$;

-- ============================================================================
-- 8. PROFILE ACCESS REQUESTS (OWNER REQUEST / STAFF RESPOND + AUDIT)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.request_professional_profile_access(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_existing UUID;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  SELECT * INTO v_prof FROM public.professional_profiles WHERE UPPER(professional_code) = v_clean;
  IF NOT FOUND OR NOT v_prof.is_discoverable THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT id INTO v_existing
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_owner_id
    AND status IN ('pending', 'approved')
    AND expires_at > timezone('utc'::text, now())
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'request_id', v_existing, 'already_exists', true, 'message', 'An active access request already exists.');
  END IF;

  INSERT INTO public.professional_profile_access_requests (professional_id, owner_id, shop_id, status)
  VALUES (v_prof.id, v_owner_id, p_shop_id, 'pending')
  RETURNING id INTO v_req_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_owner_id, 'PROF_ACCESS_REQUESTED', 'professional_profile_access_requests', v_req_id::text, jsonb_build_object('professional_code', v_prof.professional_code, 'shop_id', p_shop_id));

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'worker_id', v_prof.professional_code, 'message', 'Full profile access request sent.');
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_professional_profile_access(
  p_request_id UUID,
  p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_res JSONB;
BEGIN
  v_res := public.staff_respond_profile_access(p_request_id, p_decision);
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'PROF_ACCESS_DECISION', 'professional_profile_access_requests', p_request_id::text, jsonb_build_object('decision', p_decision));
  RETURN v_res;
END;
$$;

-- ============================================================================
-- 9. DIRECT STAFF JOINING REQUESTS (SEND / LIST / ACCEPT / DECLINE / REVOKE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.send_staff_joining_request(
  p_worker_id TEXT,
  p_shop_id UUID,
  p_proposed_role TEXT DEFAULT 'barber',
  p_message TEXT DEFAULT NULL,
  p_valid_hours INTEGER DEFAULT 24
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_hours INTEGER;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  IF p_proposed_role NOT IN ('barber', 'senior_barber', 'manager', 'receptionist') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_ROLE', 'message', 'Invalid proposed staff role.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_APPROVED', 'message', 'Only approved salons can send joining requests.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  SELECT * INTO v_prof FROM public.professional_profiles WHERE UPPER(professional_code) = v_clean;
  IF NOT FOUND OR NOT v_prof.is_discoverable OR v_prof.verification_status = 'suspended' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.shop_staff WHERE shop_id = p_shop_id AND user_id = v_prof.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ALREADY_MEMBER', 'message', 'This worker is already a member of your salon.');
  END IF;

  -- Expire stale pending request first so owner can resend after expiry
  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE professional_id = v_prof.id
    AND shop_id = p_shop_id
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  IF EXISTS (
    SELECT 1 FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id AND shop_id = p_shop_id AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DUPLICATE_REQUEST', 'message', 'A pending joining request already exists for this worker.');
  END IF;

  v_hours := LEAST(168, GREATEST(1, COALESCE(p_valid_hours, 24)));

  INSERT INTO public.staff_joining_requests (
    professional_id, worker_user_id, shop_id, owner_id, proposed_role, message, status, expires_at
  ) VALUES (
    v_prof.id,
    v_prof.user_id,
    p_shop_id,
    v_owner_id,
    p_proposed_role,
    NULLIF(left(trim(COALESCE(p_message, '')), 500), ''),
    'pending',
    timezone('utc'::text, now()) + make_interval(hours => v_hours)
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_owner_id, 'STAFF_JOINING_REQUEST_SENT', 'staff_joining_requests', v_req_id::text, jsonb_build_object(
    'worker_id', v_prof.professional_code,
    'shop_id', p_shop_id,
    'proposed_role', p_proposed_role,
    'valid_hours', v_hours
  ));

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req_id,
    'worker_id', v_prof.professional_code,
    'message', 'Joining request sent successfully.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_joining_requests(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_rows JSONB;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'requests', '[]'::jsonb);
  END IF;

  IF p_shop_id IS NULL OR (NOT public.is_shop_owner(p_shop_id) AND NOT public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'requests', '[]'::jsonb);
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE shop_id = p_shop_id
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      sjr.id,
      pp.professional_code AS worker_id,
      p.full_name AS worker_name,
      sh.name AS shop_name,
      sjr.proposed_role,
      sjr.message,
      sjr.status,
      sjr.created_at,
      sjr.expires_at,
      sjr.responded_at,
      sjr.revoked_at
    FROM public.staff_joining_requests sjr
    JOIN public.professional_profiles pp ON pp.id = sjr.professional_id
    JOIN public.profiles p ON p.id = sjr.worker_user_id
    JOIN public.shops sh ON sh.id = sjr.shop_id
    WHERE sjr.shop_id = p_shop_id
    ORDER BY sjr.created_at DESC
    LIMIT 100
  ) r;

  RETURN jsonb_build_object('success', true, 'requests', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_req public.staff_joining_requests%ROWTYPE;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Invitation not found.');
  END IF;

  IF NOT public.is_shop_owner(v_req.shop_id) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Not authorized to revoke this invitation.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'Only pending invitations can be revoked.');
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'revoked', revoked_at = timezone('utc'::text, now()), updated_at = timezone('utc'::text, now())
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_caller, 'STAFF_JOINING_REQUEST_REVOKED', 'staff_joining_requests', p_request_id::text, jsonb_build_object('shop_id', v_req.shop_id));

  RETURN jsonb_build_object('success', true, 'id', p_request_id, 'message', 'Invitation revoked.');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_joining_requests()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_joining JSONB;
  v_access JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'joining_requests', '[]'::jsonb, 'access_requests', '[]'::jsonb);
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);

  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE worker_user_id = v_uid
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_joining
  FROM (
    SELECT
      sjr.id,
      sjr.shop_id,
      sh.name AS shop_name,
      sh.logo_url AS shop_logo_url,
      sh.address AS shop_address,
      op.full_name AS owner_name,
      sjr.proposed_role,
      sjr.message,
      sjr.status,
      sjr.created_at,
      sjr.expires_at
    FROM public.staff_joining_requests sjr
    JOIN public.shops sh ON sh.id = sjr.shop_id
    LEFT JOIN public.profiles op ON op.id = sjr.owner_id
    WHERE sjr.worker_user_id = v_uid
    ORDER BY
      CASE WHEN sjr.status = 'pending' THEN 0 ELSE 1 END,
      sjr.created_at DESC
    LIMIT 50
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(a)::jsonb), '[]'::jsonb) INTO v_access
  FROM (
    SELECT
      ar.id,
      ar.shop_id,
      COALESCE(sh.name, 'Salon Owner') AS shop_name,
      op.full_name AS owner_name,
      ar.status,
      ar.requested_at,
      ar.expires_at,
      ar.responded_at
    FROM public.professional_profile_access_requests ar
    LEFT JOIN public.shops sh ON sh.id = ar.shop_id
    LEFT JOIN public.profiles op ON op.id = ar.owner_id
    WHERE ar.professional_id = v_prof_id
    ORDER BY
      CASE WHEN ar.status = 'pending' THEN 0 ELSE 1 END,
      ar.requested_at DESC
    LIMIT 50
  ) a;

  RETURN jsonb_build_object(
    'success', true,
    'joining_requests', v_joining,
    'access_requests', v_access
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_joining_requests%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_old_shop_id UUID;
  v_has_in_service BOOLEAN := false;
  v_staff_name TEXT;
  v_barber_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.worker_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Joining request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'This joining request is no longer active.');
  END IF;

  IF v_req.expires_at <= v_now THEN
    UPDATE public.staff_joining_requests SET status = 'expired', updated_at = v_now WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'error', 'EXPIRED', 'message', 'This joining request has expired.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = v_req.shop_id;
  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_UNAVAILABLE', 'message', 'This salon is not currently available.');
  END IF;

  -- Safety check: block transfer if worker has an active customer in their chair
  SELECT EXISTS (
    SELECT 1
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid
      AND q.status = 'in_service'
  ) INTO v_has_in_service;

  IF v_has_in_service THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_SERVICE',
      'message', 'Please complete your active customer service before switching salons.'
    );
  END IF;

  SELECT shop_id INTO v_old_shop_id
  FROM public.shop_staff
  WHERE user_id = v_uid
  LIMIT 1;

  -- Preserve previous employment record cleanly (never delete!)
  UPDATE public.staff_employment_history
  SET status = 'transferred',
      left_at = v_now,
      updated_at = v_now
  WHERE professional_id = v_req.professional_id
    AND status = 'active'
    AND shop_id <> v_req.shop_id;

  -- Move active shop assignment atomically while preserving permanent Worker ID, ratings & history
  DELETE FROM public.shop_staff WHERE user_id = v_uid AND shop_id <> v_req.shop_id;

  INSERT INTO public.shop_staff (shop_id, user_id, role)
  VALUES (v_req.shop_id, v_uid, v_req.proposed_role)
  ON CONFLICT (shop_id, user_id) DO UPDATE SET role = EXCLUDED.role;

  SELECT full_name INTO v_staff_name FROM public.profiles WHERE id = v_uid;

  SELECT id INTO v_barber_id
  FROM public.barbers
  WHERE shop_id = v_req.shop_id AND user_id = v_uid
  LIMIT 1;

  IF v_barber_id IS NULL THEN
    INSERT INTO public.barbers (shop_id, user_id, name, is_active)
    VALUES (v_req.shop_id, v_uid, COALESCE(NULLIF(trim(v_staff_name), ''), 'Stylist'), true)
    RETURNING id INTO v_barber_id;
  ELSE
    UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;
  END IF;

  -- Record new active employment period (preserves old periods if worker rejoined same salon)
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_employment_history
    WHERE professional_id = v_req.professional_id
      AND shop_id = v_req.shop_id
      AND status = 'active'
  ) THEN
    INSERT INTO public.staff_employment_history (
      professional_id, user_id, shop_id, barber_id, role, joined_at, status, verification_source
    ) VALUES (
      v_req.professional_id, v_uid, v_req.shop_id, v_barber_id, v_req.proposed_role, v_now, 'active', 'joining_request'
    );
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'accepted', responded_at = v_now, updated_at = v_now
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'STAFF_JOINING_REQUEST_ACCEPTED', 'staff_joining_requests', p_request_id::text, jsonb_build_object(
    'new_shop_id', v_req.shop_id,
    'old_shop_id', v_old_shop_id,
    'proposed_role', v_req.proposed_role
  ));

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', v_req.shop_id,
    'shop_name', v_shop.name,
    'staff_role', v_req.proposed_role,
    'message', 'You have joined ' || v_shop.name || '. Your Worker ID, ratings and history have been preserved.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_joining_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.worker_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Joining request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'This request is no longer pending.');
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'declined', responded_at = v_now, updated_at = v_now
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'STAFF_JOINING_REQUEST_DECLINED', 'staff_joining_requests', p_request_id::text, jsonb_build_object('shop_id', v_req.shop_id));

  RETURN jsonb_build_object('success', true, 'message', 'Joining request declined.');
END;
$$;

-- ============================================================================
-- 10. ADMIN CONTROLS: SEARCH PROFESSIONALS & VERIFY WITH DOCUMENTED REASON
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_search_professionals(
  p_query TEXT DEFAULT '',
  p_status TEXT DEFAULT 'all'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_q TEXT := UPPER(trim(COALESCE(p_query, '')));
  v_rows JSONB;
BEGIN
  IF v_scope IS NULL OR NOT (
    public.has_admin_permission('accounts.view')
    OR public.has_admin_permission('trust.view')
    OR v_scope = 'super_admin'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'professionals', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      pp.id,
      pp.professional_code AS worker_id,
      p.full_name,
      pp.designation,
      pp.is_verified,
      pp.verification_status,
      pp.is_discoverable,
      pp.availability_status,
      pps.professional_score,
      pps.star_average,
      COALESCE(pps.verified_review_count, 0) AS verified_review_count,
      (SELECT COUNT(DISTINCT seh.shop_id)::integer FROM public.staff_employment_history seh WHERE seh.professional_id = pp.id) AS shops_worked,
      (SELECT COUNT(*)::integer FROM public.staff_joining_requests sjr WHERE sjr.professional_id = pp.id AND sjr.status = 'pending') AS pending_requests,
      public.compute_verified_experience_months(pp.id) AS verified_experience_months
    FROM public.professional_profiles pp
    JOIN public.profiles p ON p.id = pp.user_id
    LEFT JOIN public.professional_performance_scores pps ON pps.professional_id = pp.id
    WHERE (
      v_q = ''
      OR UPPER(pp.professional_code) LIKE '%' || v_q || '%'
      OR UPPER(COALESCE(p.full_name, '')) LIKE '%' || v_q || '%'
    )
    AND (
      p_status = 'all'
      OR pp.verification_status = p_status
    )
    ORDER BY pp.updated_at DESC
    LIMIT 100
  ) r;

  RETURN jsonb_build_object('success', true, 'professionals', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_professional_verification(
  p_professional_id UUID,
  p_status TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_prof public.professional_profiles%ROWTYPE;
  v_clean_reason TEXT := trim(COALESCE(p_reason, ''));
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('fraud.manage')
    OR public.has_admin_permission('accounts.suspend')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Verification permission required.');
  END IF;

  IF p_status NOT IN ('unverified', 'pending', 'verified', 'flagged', 'suspended') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS', 'message', 'Invalid verification status.');
  END IF;

  IF length(v_clean_reason) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'REASON_REQUIRED', 'message', 'Please enter a documented reason (minimum 5 characters).');
  END IF;

  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = p_professional_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Professional record not found.');
  END IF;

  UPDATE public.professional_profiles
  SET verification_status = p_status,
      is_verified = (p_status = 'verified'),
      verified_by = CASE WHEN p_status = 'verified' THEN v_admin_id ELSE verified_by END,
      verified_at = CASE WHEN p_status = 'verified' THEN timezone('utc'::text, now()) ELSE verified_at END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_professional_id;

  INSERT INTO public.professional_verification_logs (professional_id, admin_id, previous_status, new_status, reason)
  VALUES (p_professional_id, v_admin_id, v_prof.verification_status, p_status, v_clean_reason);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_admin_id, 'PROF_VERIFICATION_UPDATED', 'professional_profiles', p_professional_id::text, jsonb_build_object(
    'worker_id', v_prof.professional_code,
    'previous_status', v_prof.verification_status,
    'new_status', p_status,
    'reason', v_clean_reason
  ));

  RETURN jsonb_build_object('success', true, 'professional_id', p_professional_id, 'verification_status', p_status);
END;
$$;

-- ============================================================================
-- 11. FUNCTION GRANTS (AUTHENTICATED ONLY; REVOKE FROM PUBLIC & ANON)
-- ============================================================================
REVOKE ALL ON FUNCTION public.ensure_professional_profile_for_user(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.compute_verified_experience_months(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_worker_search_rate_limit(UUID) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_professional_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_professional_profile() TO authenticated;

REVOKE ALL ON FUNCTION public.update_my_professional_privacy(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_professional_privacy(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.search_staff_by_worker_id(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_staff_by_worker_id(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_employment_history(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_employment_history(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_performance_summary(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_performance_summary(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.request_professional_profile_access(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_professional_profile_access(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_professional_profile_access(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_professional_profile_access(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.send_staff_joining_request(TEXT, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_staff_joining_request(TEXT, UUID, TEXT, TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.get_owner_joining_requests(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_joining_requests(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.revoke_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_joining_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_joining_requests() TO authenticated;

REVOKE ALL ON FUNCTION public.accept_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.decline_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_search_professionals(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_professionals(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_professional_verification(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_professional_verification(UUID, TEXT, TEXT) TO authenticated;



-- ============================================================================
-- 20261221000001_soft_staff_removal_and_fk_safety.sql
-- ============================================================================
-- Trimly Safe Soft Staff Removal & Foreign Key Integrity Fix
-- Migration: 20261221000001_soft_staff_removal_and_fk_safety.sql
--
-- Root cause fixed:
--   owner_release_staff_from_shop() and staff_leave_shop() previously executed
--   `DELETE FROM public.barbers`, which violated foreign key constraints
--   (staff_breaks_barber_id_fkey, payment_orders_barber_id_fkey) whenever the
--   worker had any historical break or payment record.
--
-- Solution:
--   Non-destructive soft removal. Marks public.barbers row as membership_status='former'
--   and is_active=false, records removed_at / removed_by / removal_reason, auto-closes
--   any open staff_breaks row while preserving all break history, checks active queue
--   and upcoming appointments, removes only the selected salon's shop_staff membership,
--   updates staff_employment_history, notifies the worker, and logs an audit entry.
--   NEVER deletes barbers, profiles, professional_profiles, reviews, breaks, or payments.

-- ============================================================================
-- 1. ADDITIVE MEMBERSHIP LIFECYCLE COLUMNS
-- ============================================================================
ALTER TABLE public.barbers
  ADD COLUMN IF NOT EXISTS membership_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS removed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS removal_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'barbers_membership_status_check'
  ) THEN
    ALTER TABLE public.barbers
      ADD CONSTRAINT barbers_membership_status_check
      CHECK (membership_status IN ('active', 'inactive', 'former'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_barbers_shop_membership
  ON public.barbers(shop_id, membership_status);

ALTER TABLE public.staff_employment_history
  ADD COLUMN IF NOT EXISTS removed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS removal_reason TEXT;

-- ============================================================================
-- 2. PREVENT FORMER STAFF FROM REACTIVATING THEIR OLD SALON CHAIR
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_chair_state(chair uuid, action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  b public.barbers;
BEGIN
  SELECT * INTO STRICT b FROM public.barbers WHERE id = chair AND user_id = auth.uid() FOR UPDATE;
  IF NOT public.account_active() OR NOT public.is_shop_staff(b.shop_id) THEN
    RAISE EXCEPTION 'You do not have permission to perform this action.';
  END IF;
  IF COALESCE(b.membership_status, 'active') = 'former' THEN
    RAISE EXCEPTION 'This worker is already inactive.';
  END IF;

  IF action = 'resume' THEN
    UPDATE public.staff_breaks
      SET ended_at = now()
      WHERE barber_id = chair AND user_id = auth.uid() AND ended_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Contact your owner to activate this chair.';
    END IF;
  ELSE
    IF NOT b.is_active OR EXISTS (
      SELECT 1 FROM public.queue_entries WHERE barber_id = chair AND status = 'in_service'
    ) THEN
      RAISE EXCEPTION 'Finish active service first.';
    END IF;
    INSERT INTO public.staff_breaks (shop_id, user_id, barber_id, kind)
    VALUES (b.shop_id, auth.uid(), chair, action);
  END IF;

  UPDATE public.barbers
    SET is_active = (action = 'resume'),
        membership_status = CASE WHEN action = 'resume' THEN 'active' ELSE 'inactive' END
    WHERE id = chair;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chair_state(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chair_state(uuid, text) TO authenticated;

-- ============================================================================
-- 3. PRE-REMOVAL PREVIEW RPC (PHOTO, WORKER ID, JOIN DATE, ACTIVE BOOKINGS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_staff_removal_preview(
  p_shop_id UUID,
  p_barber_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_barber public.barbers%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_worker_id TEXT;
  v_joined_at TIMESTAMPTZ;
  v_completed_services INTEGER := 0;
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
  v_on_break BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You do not have permission to perform this action.');
  END IF;

  SELECT * INTO v_barber FROM public.barbers WHERE id = p_barber_id AND shop_id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Staff member not found in this salon.');
  END IF;

  IF v_barber.user_id IS NOT NULL THEN
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_barber.user_id;
    SELECT professional_code INTO v_worker_id
    FROM public.professional_profiles
    WHERE user_id = v_barber.user_id;

    SELECT created_at INTO v_joined_at
    FROM public.shop_staff
    WHERE shop_id = p_shop_id AND user_id = v_barber.user_id
    LIMIT 1;
  END IF;

  SELECT COUNT(*)::integer INTO v_completed_services
  FROM public.queue_entries
  WHERE shop_id = p_shop_id
    AND barber_id = p_barber_id
    AND status = 'completed';

  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries
  WHERE shop_id = p_shop_id
    AND barber_id = p_barber_id
    AND status IN ('waiting', 'called', 'skipped', 'in_service');

  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments
  WHERE shop_id = p_shop_id
    AND assigned_stylist_id = p_barber_id
    AND appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND appointment_end > timezone('utc'::text, now());

  SELECT EXISTS (
    SELECT 1 FROM public.staff_breaks
    WHERE barber_id = p_barber_id AND ended_at IS NULL
  ) INTO v_on_break;

  RETURN jsonb_build_object(
    'success', true,
    'barber_id', v_barber.id,
    'staff_user_id', v_barber.user_id,
    'worker_name', COALESCE(NULLIF(trim(v_profile.full_name), ''), v_barber.name),
    'avatar_url', v_profile.avatar_url,
    'worker_id', v_worker_id,
    'joined_at', COALESCE(v_joined_at, v_barber.created_at),
    'completed_services', v_completed_services,
    'active_queue_count', v_active_queue,
    'active_appointment_count', v_active_appointments,
    'has_active_bookings', (v_active_queue + v_active_appointments) > 0,
    'on_active_break', v_on_break,
    'membership_status', COALESCE(v_barber.membership_status, 'active')
  );
END;
$$;

-- ============================================================================
-- 4. SAFE TRANSACTIONAL OWNER SOFT-REMOVAL RPC (NO DELETE FROM barbers!)
-- ============================================================================
DROP FUNCTION IF EXISTS public.owner_release_staff_from_shop(UUID, UUID, UUID);

CREATE OR REPLACE FUNCTION public.owner_release_staff_from_shop(
  p_shop_id UUID,
  p_barber_id UUID DEFAULT NULL,
  p_staff_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_barber public.barbers%ROWTYPE;
  v_barber_id UUID := p_barber_id;
  v_staff_user_id UUID := NULL;
  v_shop_name TEXT;
  v_worker_id TEXT;
  v_clean_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 400), '');
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
  v_closed_breaks INTEGER := 0;
  v_had_active_row BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  IF p_shop_id IS NULL OR NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You do not have permission to perform this action.'
    );
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHOP_NOT_FOUND',
      'message', 'Selected salon not found.'
    );
  END IF;

  IF p_barber_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers
    WHERE id = p_barber_id AND shop_id = p_shop_id
    FOR UPDATE;
    IF FOUND THEN
      v_barber_id := v_barber.id;
      v_staff_user_id := v_barber.user_id;
    END IF;
  END IF;

  IF p_staff_id IS NOT NULL AND v_staff_user_id IS NULL THEN
    SELECT user_id INTO v_staff_user_id
    FROM public.shop_staff
    WHERE id = p_staff_id AND shop_id = p_shop_id;
  END IF;

  IF v_barber_id IS NULL AND v_staff_user_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;
    IF FOUND THEN
      v_barber_id := v_barber.id;
    END IF;
  END IF;

  IF v_barber_id IS NULL AND v_staff_user_id IS NULL AND p_staff_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NOT_FOUND',
      'message', 'Staff member not found in this salon.'
    );
  END IF;

  -- Duplicate removal protection
  IF v_barber_id IS NOT NULL AND COALESCE(v_barber.membership_status, 'active') = 'former' THEN
    IF v_staff_user_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.shop_staff WHERE shop_id = p_shop_id AND user_id = v_staff_user_id
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'ALREADY_INACTIVE',
        'message', 'This worker is already inactive.'
      );
    END IF;
  END IF;

  -- Check ALL active queue assignments (in_service, waiting, called, skipped)
  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries qe
  WHERE qe.shop_id = p_shop_id
    AND qe.status IN ('waiting', 'called', 'skipped', 'in_service')
    AND (
      (v_barber_id IS NOT NULL AND qe.barber_id = v_barber_id)
      OR (
        v_staff_user_id IS NOT NULL
        AND qe.barber_id IN (
          SELECT b.id FROM public.barbers b
          WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
        )
      )
    );

  -- Check ALL upcoming/active appointments assigned to this worker
  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments a
  WHERE a.shop_id = p_shop_id
    AND a.appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND a.appointment_end > v_now
    AND (
      (v_barber_id IS NOT NULL AND a.assigned_stylist_id = v_barber_id)
      OR (
        v_staff_user_id IS NOT NULL
        AND a.assigned_stylist_id IN (
          SELECT b.id FROM public.barbers b
          WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
        )
      )
    );

  IF (v_active_queue + v_active_appointments) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_BOOKINGS',
      'message', 'This staff member has active bookings. Please reassign or complete them before removing the staff member.',
      'active_queue_count', v_active_queue,
      'active_appointment_count', v_active_appointments
    );
  END IF;

  -- Auto-close any open breaks WITHOUT deleting historical break records
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = p_shop_id
    AND ended_at IS NULL
    AND (
      (v_barber_id IS NOT NULL AND barber_id = v_barber_id)
      OR (v_staff_user_id IS NOT NULL AND user_id = v_staff_user_id)
    );
  GET DIAGNOSTICS v_closed_breaks = ROW_COUNT;

  -- Soft-remove barber chair(s) for THIS salon only (preserves ALL foreign keys & history!)
  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers
    SET is_active = false,
        membership_status = 'former',
        removed_at = v_now,
        removed_by = v_caller,
        removal_reason = v_clean_reason
    WHERE id = v_barber_id AND shop_id = p_shop_id;
    v_had_active_row := true;
  END IF;

  IF v_staff_user_id IS NOT NULL THEN
    UPDATE public.barbers
    SET is_active = false,
        membership_status = 'former',
        removed_at = COALESCE(removed_at, v_now),
        removed_by = COALESCE(removed_by, v_caller),
        removal_reason = COALESCE(removal_reason, v_clean_reason)
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id AND membership_status <> 'former';

    -- Remove salon operational access ONLY for this selected salon
    DELETE FROM public.shop_staff
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id;

    -- Preserve & close employment history record
    UPDATE public.staff_employment_history
    SET status = 'ended',
        left_at = v_now,
        removed_by = v_caller,
        removal_reason = v_clean_reason,
        updated_at = v_now
    WHERE user_id = v_staff_user_id
      AND shop_id = p_shop_id
      AND status = 'active';

    SELECT professional_code INTO v_worker_id
    FROM public.professional_profiles
    WHERE user_id = v_staff_user_id;

    -- Notify the removed worker (keeps personal account & permanent TR-ST ID!)
    INSERT INTO public.notifications (user_id, title, message, type, metadata)
    VALUES (
      v_staff_user_id,
      'Trimly',
      'You have been removed from ' || COALESCE(v_shop_name, 'a salon') || '. Your Trimly account, Worker ID, ratings and history remain preserved.',
      'staff_removed',
      jsonb_build_object(
        'event_key', 'staff_removed:' || p_shop_id::text || ':' || extract(epoch from v_now)::bigint::text,
        'shop_id', p_shop_id,
        'shop_name', v_shop_name,
        'worker_id', v_worker_id
      )
    )
    ON CONFLICT DO NOTHING;
  END IF;

  IF p_staff_id IS NOT NULL THEN
    DELETE FROM public.shop_staff
    WHERE id = p_staff_id AND shop_id = p_shop_id;
  END IF;

  -- Write immutable audit log
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_caller,
    'STAFF_REMOVED_FROM_SALON',
    'shop_staff',
    COALESCE(v_staff_user_id, v_barber_id, p_staff_id)::text,
    jsonb_build_object(
      'shop_id', p_shop_id,
      'barber_id', v_barber_id,
      'staff_user_id', v_staff_user_id,
      'worker_id', v_worker_id,
      'removed_by', v_caller,
      'reason', v_clean_reason,
      'closed_breaks_count', v_closed_breaks,
      'initiated_by', 'owner',
      'soft_removed', true,
      'account_preserved', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'barber_id', v_barber_id,
    'staff_user_id', v_staff_user_id,
    'worker_id', v_worker_id,
    'closed_breaks_count', v_closed_breaks,
    'had_active_row', v_had_active_row,
    'message', 'Staff member removed from your salon successfully.'
  );
END;
$$;

-- ============================================================================
-- 5. SAFE SOFT STAFF SELF-LEAVE RPC (NO DELETE FROM barbers!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_leave_shop(
  p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_shop_id UUID := p_shop_id;
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
BEGIN
  IF v_user_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF v_shop_id IS NULL THEN
    SELECT shop_id INTO v_shop_id
    FROM public.shop_staff
    WHERE user_id = v_user_id
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_shop_id IS NULL THEN
    SELECT shop_id INTO v_shop_id
    FROM public.barbers
    WHERE user_id = v_user_id AND membership_status <> 'former'
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_shop_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'shop_id', NULL, 'message', 'You are not currently assigned to any shop.');
  END IF;

  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries qe
  JOIN public.barbers b ON b.id = qe.barber_id
  WHERE qe.shop_id = v_shop_id
    AND b.shop_id = v_shop_id
    AND b.user_id = v_user_id
    AND qe.status IN ('waiting', 'called', 'skipped', 'in_service');

  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments a
  JOIN public.barbers b ON b.id = a.assigned_stylist_id
  WHERE a.shop_id = v_shop_id
    AND b.shop_id = v_shop_id
    AND b.user_id = v_user_id
    AND a.appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND a.appointment_end > v_now;

  IF (v_active_queue + v_active_appointments) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_BOOKINGS',
      'message', 'This staff member has active bookings. Please reassign or complete them before leaving the salon.'
    );
  END IF;

  -- Auto-close open breaks without deleting historical break rows
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = v_shop_id
    AND user_id = v_user_id
    AND ended_at IS NULL;

  -- Soft-remove barber chair so all historical FKs remain intact
  UPDATE public.barbers
  SET is_active = false,
      membership_status = 'former',
      removed_at = v_now,
      removed_by = v_user_id,
      removal_reason = 'Left salon voluntarily'
  WHERE shop_id = v_shop_id AND user_id = v_user_id;

  DELETE FROM public.shop_staff
  WHERE shop_id = v_shop_id AND user_id = v_user_id;

  UPDATE public.staff_employment_history
  SET status = 'ended',
      left_at = v_now,
      removed_by = v_user_id,
      removal_reason = 'Left salon voluntarily',
      updated_at = v_now
  WHERE user_id = v_user_id
    AND shop_id = v_shop_id
    AND status = 'active';

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_user_id,
    'STAFF_LEFT_OWNER_SHOP',
    'shop_staff',
    v_shop_id::text,
    jsonb_build_object(
      'shop_id', v_shop_id,
      'staff_user_id', v_user_id,
      'initiated_by', 'staff',
      'soft_removed', true,
      'account_preserved', true
    )
  );

  RETURN jsonb_build_object('success', true, 'shop_id', v_shop_id);
END;
$$;

-- ============================================================================
-- 6. REACTIVATING FORMER BARBER ROW CLEANLY WHEN ACCEPTING A NEW JOIN REQUEST
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_barber_reactivate_reset_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Whenever a former worker rejoins via accepted invitation or join code and
  -- is set back to is_active=true by an authoritative server path, clear removal fields
  -- only if membership_status is explicitly restored to 'active'.
  IF NEW.membership_status = 'active' AND OLD.membership_status = 'former' THEN
    NEW.removed_at := NULL;
    NEW.removed_by := NULL;
    NEW.removal_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_barbers_reactivate_cleanup ON public.barbers;
CREATE TRIGGER trg_barbers_reactivate_cleanup
  BEFORE UPDATE OF membership_status ON public.barbers
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_barber_reactivate_reset_removal();

-- Update accept_staff_joining_request to restore membership_status='active' on rejoin
DO $$
DECLARE
  v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.accept_staff_joining_request(uuid)'::regprocedure) INTO v_src;
  IF v_src IS NOT NULL AND v_src LIKE '%UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;%' THEN
    v_src := replace(
      v_src,
      'UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;',
      'UPDATE public.barbers SET is_active = true, membership_status = ''active'', removed_at = NULL, removed_by = NULL, removal_reason = NULL WHERE id = v_barber_id;'
    );
    EXECUTE v_src;
  END IF;
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

-- Update staff_redeem_shop_join_code to also reset membership_status='active' on rejoin
DO $$
DECLARE
  v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.staff_redeem_shop_join_code(text)'::regprocedure) INTO v_src;
  IF v_src IS NOT NULL AND v_src LIKE '%SET is_active = true,%' THEN
    v_src := replace(
      v_src,
      'SET is_active = true,',
      'SET is_active = true, membership_status = ''active'', removed_at = NULL, removed_by = NULL, removal_reason = NULL,'
    );
    EXECUTE v_src;
  END IF;
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

REVOKE ALL ON FUNCTION public.get_staff_removal_preview(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_removal_preview(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_leave_shop(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_leave_shop(UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';



-- ============================================================================
-- 20261221000002_fix_worker_profile_qes_column.sql
-- ============================================================================
-- Trimly Fix: Worker ID Search `column qes.barber_id does not exist`
-- Forward Migration: 20261221000002_fix_worker_profile_qes_column.sql
--
-- Root cause:
--   In public.get_professional_profile(), two queries on public.queue_entry_services (alias qes)
--   referenced qes.barber_id, which does not exist. The actual FK column referencing
--   public.barbers(id) is qes.assigned_stylist_id (20261214000001_salon_upgrade.sql:484).
--
-- Additional improvements:
--   - Uses COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service') with LEFT JOIN
--     so historical completed services remain intact even if a salon later deletes/renames a service.
--   - Excludes cancelled queue_entry_services rows from counts and skill breakdowns.
--   - Wraps statistics calculation in a resilient block so basic permitted worker profile still
--     returns cleanly with stats_unavailable=true if statistics ever fail.
--   - Preserves all existing data, RLS policies, privacy controls, and permanent TR-ST Worker IDs.

CREATE OR REPLACE FUNCTION public.get_professional_profile(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_score public.professional_performance_scores%ROWTYPE;
  v_already_member BOOLEAN := false;
  v_has_approved_access BOOLEAN := false;
  v_access_status TEXT := 'none';
  v_pending_invite_id UUID;
  v_exp_months INTEGER := 0;
  v_shops_worked INTEGER := 0;
  v_total_completed_services INTEGER := 0;
  v_lifetime_unique INTEGER := 0;
  v_lifetime_repeat INTEGER := 0;
  v_lifetime_repeat_ratio NUMERIC(5,2);
  v_90d_unique INTEGER := 0;
  v_90d_repeat INTEGER := 0;
  v_90d_repeat_ratio NUMERIC(5,2);
  v_shop_unique INTEGER := 0;
  v_shop_repeat INTEGER := 0;
  v_shop_repeat_ratio NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_recommend_pct NUMERIC(5,2);
  v_skills JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_reviews JSONB := '[]'::jsonb;
  v_rating_dist JSONB := '{}'::jsonb;
  v_can_view_perf BOOLEAN := false;
  v_can_view_skills BOOLEAN := false;
  v_can_view_history BOOLEAN := false;
  v_can_view_photo BOOLEAN := false;
  v_current_designation TEXT;
  v_stats_unavailable BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  v_is_admin := public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You must select a salon you own.'
    );
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_FORMAT',
      'message', 'Invalid Worker ID.'
    );
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF p_shop_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.shop_id = p_shop_id AND ss.user_id = v_prof.user_id
    ) INTO v_already_member;

    SELECT id INTO v_pending_invite_id
    FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id
      AND shop_id = p_shop_id
      AND status = 'pending'
      AND expires_at > timezone('utc'::text, now())
    LIMIT 1;
  END IF;

  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  IF NOT v_prof.is_discoverable
     AND NOT v_already_member
     AND NOT v_is_admin
     AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  BEGIN
    v_exp_months := public.compute_verified_experience_months(v_prof.id);
    SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
    FROM public.staff_employment_history
    WHERE professional_id = v_prof.id;
  EXCEPTION WHEN OTHERS THEN
    v_exp_months := 0;
    v_shops_worked := 0;
  END;

  -- Resilient performance & visit statistics block (never blocks basic permitted profile)
  BEGIN
    SELECT * INTO v_score
    FROM public.professional_performance_scores
    WHERE professional_id = v_prof.id;

    IF NOT FOUND THEN
      BEGIN
        PERFORM public.recalculate_professional_score(v_prof.id);
        SELECT * INTO v_score
        FROM public.professional_performance_scores
        WHERE professional_id = v_prof.id;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;

    -- Lifetime, 90-day, and current-salon repeat ratios (deduplicated by queue_entries.id)
    WITH all_visits AS (
      SELECT DISTINCT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
      FROM public.queue_entries q
      JOIN public.barbers b ON b.id = q.barber_id
      WHERE b.user_id = v_prof.user_id
        AND q.status = 'completed'
        AND q.customer_id IS NOT NULL
    ),
    life_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt FROM all_visits GROUP BY customer_id
    ),
    d90_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE completed_at >= now() - interval '90 days'
      GROUP BY customer_id
    ),
    shop_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
      GROUP BY customer_id
    )
    SELECT
      (SELECT COUNT(DISTINCT visit_id)::integer FROM all_visits),
      (SELECT COUNT(*)::integer FROM life_c),
      (SELECT COUNT(*)::integer FROM life_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM d90_c),
      (SELECT COUNT(*)::integer FROM d90_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM shop_c),
      (SELECT COUNT(*)::integer FROM shop_c WHERE cnt >= 2)
    INTO v_completed_visits, v_lifetime_unique, v_lifetime_repeat,
         v_90d_unique, v_90d_repeat, v_shop_unique, v_shop_repeat;

    IF v_lifetime_unique > 0 THEN
      v_lifetime_repeat_ratio := ROUND((v_lifetime_repeat::numeric / v_lifetime_unique) * 100, 1);
    END IF;
    IF v_90d_unique > 0 THEN
      v_90d_repeat_ratio := ROUND((v_90d_repeat::numeric / v_90d_unique) * 100, 1);
    END IF;
    IF v_shop_unique > 0 THEN
      v_shop_repeat_ratio := ROUND((v_shop_repeat::numeric / v_shop_unique) * 100, 1);
    END IF;

    -- FIXED: public.queue_entry_services uses `assigned_stylist_id`, NOT `barber_id`
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND COALESCE(qes.service_status, 'completed') <> 'cancelled';

    IF v_total_completed_services < v_completed_visits THEN
      v_total_completed_services := v_completed_visits;
    END IF;

    -- Skills breakdown using verified completed service snapshots (no fabricated ratings)
    IF v_can_view_skills THEN
      WITH svc_stats AS (
        SELECT
          COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service') AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        LEFT JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
          AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
        GROUP BY COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service')
        ORDER BY completed_count DESC
        LIMIT 20
      )
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'service_name', service_name,
          'completed_count', completed_count,
          'avg_rating', NULL,
          'performance_pct', NULL
        )
      ), '[]'::jsonb) INTO v_skills
      FROM svc_stats;
    END IF;

    -- Anonymized stylist reviews & recommendation rate
    IF v_can_view_perf THEN
      SELECT
        ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
      INTO v_recommend_pct
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id
        AND overall_satisfaction IS NOT NULL;

      SELECT jsonb_build_object(
        '5', COUNT(*) FILTER (WHERE rating = 5),
        '4', COUNT(*) FILTER (WHERE rating = 4),
        '3', COUNT(*) FILTER (WHERE rating = 3),
        '2', COUNT(*) FILTER (WHERE rating = 2),
        '1', COUNT(*) FILTER (WHERE rating = 1)
      ) INTO v_rating_dist
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id;

      SELECT COALESCE(jsonb_agg(row_to_json(rv)::jsonb), '[]'::jsonb) INTO v_reviews
      FROM (
        SELECT
          sr.id,
          sr.rating,
          sr.service_quality,
          sr.professional_behaviour,
          sr.hygiene,
          sr.communication,
          sr.overall_satisfaction,
          sr.comment,
          sr.created_at
        FROM public.stylist_reviews sr
        WHERE sr.professional_id = v_prof.id
        ORDER BY sr.created_at DESC
        LIMIT 25
      ) rv;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_stats_unavailable := true;
    v_skills := '[]'::jsonb;
    v_reviews := '[]'::jsonb;
    v_rating_dist := '{}'::jsonb;
  END;

  -- Employment history (only when permitted; independent of performance stats)
  IF v_can_view_history THEN
    BEGIN
      SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
      FROM (
        SELECT
          seh.id,
          sh.name AS shop_name,
          sh.logo_url AS shop_logo_url,
          seh.role,
          seh.joined_at,
          seh.left_at,
          seh.status,
          seh.verified_completed_services,
          seh.unique_customers_served,
          seh.repeat_customer_ratio,
          seh.rating_during_employment
        FROM public.staff_employment_history seh
        JOIN public.shops sh ON sh.id = seh.shop_id
        WHERE seh.professional_id = v_prof.id
        ORDER BY seh.joined_at DESC
      ) h;
    EXCEPTION WHEN OTHERS THEN
      v_history := '[]'::jsonb;
    END;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'stats_unavailable', v_stats_unavailable,
    'worker', jsonb_build_object(
      'worker_id', v_prof.professional_code,
      'full_name', COALESCE(v_profile.full_name, 'Trimly Professional'),
      'avatar_url', CASE WHEN v_can_view_photo THEN v_profile.avatar_url ELSE NULL END,
      'designation', v_current_designation,
      'headline', v_prof.headline,
      'is_verified', v_prof.is_verified,
      'verification_status', v_prof.verification_status,
      'availability_status', v_prof.availability_status,
      'verified_experience_months', v_exp_months,
      'self_declared_experience_months', v_prof.self_declared_experience_months,
      'shops_worked', v_shops_worked,
      'customers_served', v_lifetime_unique,
      'skills_tags', CASE WHEN v_can_view_skills THEN to_jsonb(COALESCE(v_prof.skills, '{}'::text[])) ELSE '[]'::jsonb END
    ),
    'visibility', jsonb_build_object(
      'photo', v_can_view_photo,
      'skills', v_can_view_skills,
      'performance', v_can_view_perf,
      'history', v_can_view_history
    ),
    'overview', CASE WHEN v_can_view_perf AND NOT v_stats_unavailable THEN jsonb_build_object(
      'professional_score', v_score.professional_score,
      'star_average', v_score.star_average,
      'verified_review_count', COALESCE(v_score.verified_review_count, 0),
      'completed_visits', v_completed_visits,
      'completed_services', v_total_completed_services,
      'unique_customers', v_lifetime_unique,
      'repeat_customers', v_lifetime_repeat,
      'repeat_customer_ratio', v_lifetime_repeat_ratio,
      'repeat_90d_ratio', v_90d_repeat_ratio,
      'repeat_current_salon_ratio', v_shop_repeat_ratio,
      'avg_visits_per_customer', CASE WHEN v_lifetime_unique > 0 THEN ROUND(v_completed_visits::numeric / v_lifetime_unique, 2) ELSE NULL END,
      'service_quality_pct', v_score.service_quality_pct,
      'overall_satisfaction_pct', v_score.overall_satisfaction_pct,
      'behaviour_pct', v_score.behaviour_pct,
      'hygiene_pct', v_score.hygiene_pct,
      'recommendation_pct', v_recommend_pct,
      'avg_service_minutes', v_score.avg_service_minutes
    ) ELSE NULL END,
    'skills', v_skills,
    'history', v_history,
    'reviews', v_reviews,
    'rating_distribution', v_rating_dist
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';


-- ============================================================================
-- 20261221000003_fix_worker_search_and_profile_rls.sql
-- ============================================================================
-- Trimly Corrective Migration: Fix Worker Search qes.barber_id & Infinite RLS Recursion
-- Migration: 20261221000003_fix_worker_search_and_profile_rls.sql
-- Also saved verbatim at repo root: fix_trimly_worker_search_and_profile_rls.sql
--
-- Confirmed live root causes on project wdmnmkhtavqgfgcnxpdd:
--   1. public.get_professional_profile(text, uuid) referenced qes.barber_id, which does NOT exist
--      on public.queue_entry_services. The real FK column is qes.assigned_stylist_id.
--   2. Circular RLS recursion between:
--        professional_profiles (prof_profiles_read) -> queries professional_profile_access_requests
--        professional_profile_access_requests (prof_access_read) -> queries professional_profiles
--        staff_employment_history (staff_emp_read) -> queries professional_profile_access_requests
--      Causing PostgreSQL 42P17: infinite recursion detected in policy for relation "professional_profiles".
--
-- Rollback instructions (run manually only if needed):
--   To revert policies, restore prior definitions from 20261217000002 / 20261220000004 (note: reverting
--   prof_profiles_read and prof_access_read together will reintroduce 42P17 recursion).
--   DROP FUNCTION IF EXISTS public.get_my_performance_stats(TEXT);
--   DROP FUNCTION IF EXISTS public.is_own_professional_profile(UUID);
--   DROP FUNCTION IF EXISTS public.has_approved_professional_access(UUID);
--   DROP FUNCTION IF EXISTS public.is_current_owner_of_worker(UUID);

-- ============================================================================
-- 1. NARROW, NON-RECURSIVE SECURITY DEFINER AUTHORIZATION HELPERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_own_professional_profile(p_professional_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_professional_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.professional_profiles pp
      WHERE pp.id = p_professional_id
        AND pp.user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.has_approved_professional_access(p_professional_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_professional_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.professional_profile_access_requests r
      WHERE r.professional_id = p_professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > timezone('utc'::text, now())
    );
$$;

CREATE OR REPLACE FUNCTION public.is_current_owner_of_worker(p_worker_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_worker_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.shop_staff ss
      JOIN public.shops sh ON sh.id = ss.shop_id
      WHERE ss.user_id = p_worker_user_id
        AND sh.owner_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_own_professional_profile(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_professional_profile(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.has_approved_professional_access(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_approved_professional_access(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_current_owner_of_worker(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_owner_of_worker(UUID) TO authenticated;

-- ============================================================================
-- 2. REBUILD AFFECTED RLS POLICIES (ZERO RECURSION, FAIL-CLOSED, RLS ENABLED)
-- ============================================================================
DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_current_owner_of_worker(user_id)
    OR public.has_approved_professional_access(id)
  );

DROP POLICY IF EXISTS prof_access_read ON public.professional_profile_access_requests;
CREATE POLICY prof_access_read ON public.professional_profile_access_requests
  FOR SELECT TO authenticated USING (
    owner_id = auth.uid()
    OR public.is_own_professional_profile(professional_id)
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
  );

DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
    OR public.has_approved_professional_access(professional_id)
  );

-- ============================================================================
-- 3. FIX public.get_professional_profile (qes.barber_id -> qes.assigned_stylist_id)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_professional_profile(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_score public.professional_performance_scores%ROWTYPE;
  v_already_member BOOLEAN := false;
  v_has_approved_access BOOLEAN := false;
  v_access_status TEXT := 'none';
  v_pending_invite_id UUID;
  v_exp_months INTEGER := 0;
  v_shops_worked INTEGER := 0;
  v_total_completed_services INTEGER := 0;
  v_lifetime_unique INTEGER := 0;
  v_lifetime_repeat INTEGER := 0;
  v_lifetime_repeat_ratio NUMERIC(5,2);
  v_90d_unique INTEGER := 0;
  v_90d_repeat INTEGER := 0;
  v_90d_repeat_ratio NUMERIC(5,2);
  v_shop_unique INTEGER := 0;
  v_shop_repeat INTEGER := 0;
  v_shop_repeat_ratio NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_recommend_pct NUMERIC(5,2);
  v_skills JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_reviews JSONB := '[]'::jsonb;
  v_rating_dist JSONB := '{}'::jsonb;
  v_can_view_perf BOOLEAN := false;
  v_can_view_skills BOOLEAN := false;
  v_can_view_history BOOLEAN := false;
  v_can_view_photo BOOLEAN := false;
  v_current_designation TEXT;
  v_stats_unavailable BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  v_is_admin := public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You must select a salon you own.'
    );
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_FORMAT',
      'message', 'Invalid Worker ID.'
    );
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF p_shop_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.shop_id = p_shop_id AND ss.user_id = v_prof.user_id
    ) INTO v_already_member;

    SELECT id INTO v_pending_invite_id
    FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id
      AND shop_id = p_shop_id
      AND status = 'pending'
      AND expires_at > timezone('utc'::text, now())
    LIMIT 1;
  END IF;

  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  IF NOT v_prof.is_discoverable
     AND NOT v_already_member
     AND NOT v_is_admin
     AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  BEGIN
    v_exp_months := public.compute_verified_experience_months(v_prof.id);
    SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
    FROM public.staff_employment_history
    WHERE professional_id = v_prof.id;
  EXCEPTION WHEN OTHERS THEN
    v_exp_months := 0;
    v_shops_worked := 0;
  END;

  BEGIN
    SELECT * INTO v_score
    FROM public.professional_performance_scores
    WHERE professional_id = v_prof.id;

    IF NOT FOUND THEN
      BEGIN
        PERFORM public.recalculate_professional_score(v_prof.id);
        SELECT * INTO v_score
        FROM public.professional_performance_scores
        WHERE professional_id = v_prof.id;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;

    WITH all_visits AS (
      SELECT DISTINCT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
      FROM public.queue_entries q
      JOIN public.barbers b ON b.id = q.barber_id
      WHERE b.user_id = v_prof.user_id
        AND q.status = 'completed'
        AND q.customer_id IS NOT NULL
    ),
    life_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt FROM all_visits GROUP BY customer_id
    ),
    d90_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE completed_at >= now() - interval '90 days'
      GROUP BY customer_id
    ),
    shop_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
      GROUP BY customer_id
    )
    SELECT
      (SELECT COUNT(DISTINCT visit_id)::integer FROM all_visits),
      (SELECT COUNT(*)::integer FROM life_c),
      (SELECT COUNT(*)::integer FROM life_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM d90_c),
      (SELECT COUNT(*)::integer FROM d90_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM shop_c),
      (SELECT COUNT(*)::integer FROM shop_c WHERE cnt >= 2)
    INTO v_completed_visits, v_lifetime_unique, v_lifetime_repeat,
         v_90d_unique, v_90d_repeat, v_shop_unique, v_shop_repeat;

    IF v_lifetime_unique > 0 THEN
      v_lifetime_repeat_ratio := ROUND((v_lifetime_repeat::numeric / v_lifetime_unique) * 100, 1);
    END IF;
    IF v_90d_unique > 0 THEN
      v_90d_repeat_ratio := ROUND((v_90d_repeat::numeric / v_90d_unique) * 100, 1);
    END IF;
    IF v_shop_unique > 0 THEN
      v_shop_repeat_ratio := ROUND((v_shop_repeat::numeric / v_shop_unique) * 100, 1);
    END IF;

    -- FIXED: public.queue_entry_services uses `assigned_stylist_id`, NOT `barber_id`
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND COALESCE(qes.service_status, 'completed') <> 'cancelled';

    IF v_total_completed_services < v_completed_visits THEN
      v_total_completed_services := v_completed_visits;
    END IF;

    IF v_can_view_skills THEN
      WITH svc_stats AS (
        SELECT
          COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service') AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        LEFT JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
          AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
        GROUP BY COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service')
        ORDER BY completed_count DESC
        LIMIT 20
      )
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'service_name', service_name,
          'completed_count', completed_count,
          'avg_rating', NULL,
          'performance_pct', NULL
        )
      ), '[]'::jsonb) INTO v_skills
      FROM svc_stats;
    END IF;

    IF v_can_view_perf THEN
      SELECT ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
      INTO v_recommend_pct
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id
        AND overall_satisfaction IS NOT NULL;

      SELECT jsonb_build_object(
        '5', COUNT(*) FILTER (WHERE rating = 5),
        '4', COUNT(*) FILTER (WHERE rating = 4),
        '3', COUNT(*) FILTER (WHERE rating = 3),
        '2', COUNT(*) FILTER (WHERE rating = 2),
        '1', COUNT(*) FILTER (WHERE rating = 1)
      ) INTO v_rating_dist
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id;

      SELECT COALESCE(jsonb_agg(row_to_json(rv)::jsonb), '[]'::jsonb) INTO v_reviews
      FROM (
        SELECT
          sr.id,
          sr.rating,
          sr.service_quality,
          sr.professional_behaviour,
          sr.hygiene,
          sr.communication,
          sr.overall_satisfaction,
          sr.comment,
          sr.created_at
        FROM public.stylist_reviews sr
        WHERE sr.professional_id = v_prof.id
        ORDER BY sr.created_at DESC
        LIMIT 25
      ) rv;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_stats_unavailable := true;
    v_skills := '[]'::jsonb;
    v_reviews := '[]'::jsonb;
    v_rating_dist := '{}'::jsonb;
  END;

  IF v_can_view_history THEN
    BEGIN
      SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
      FROM (
        SELECT
          seh.id,
          sh.name AS shop_name,
          sh.logo_url AS shop_logo_url,
          seh.role,
          seh.joined_at,
          seh.left_at,
          seh.status,
          seh.verified_completed_services,
          seh.unique_customers_served,
          seh.repeat_customer_ratio,
          seh.rating_during_employment
        FROM public.staff_employment_history seh
        JOIN public.shops sh ON sh.id = seh.shop_id
        WHERE seh.professional_id = v_prof.id
        ORDER BY seh.joined_at DESC
      ) h;
    EXCEPTION WHEN OTHERS THEN
      v_history := '[]'::jsonb;
    END;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'stats_unavailable', v_stats_unavailable,
    'worker', jsonb_build_object(
      'worker_id', v_prof.professional_code,
      'full_name', COALESCE(v_profile.full_name, 'Trimly Professional'),
      'avatar_url', CASE WHEN v_can_view_photo THEN v_profile.avatar_url ELSE NULL END,
      'designation', v_current_designation,
      'headline', v_prof.headline,
      'is_verified', v_prof.is_verified,
      'verification_status', v_prof.verification_status,
      'availability_status', v_prof.availability_status,
      'verified_experience_months', v_exp_months,
      'self_declared_experience_months', v_prof.self_declared_experience_months,
      'shops_worked', v_shops_worked,
      'customers_served', v_lifetime_unique,
      'skills_tags', CASE WHEN v_can_view_skills THEN to_jsonb(COALESCE(v_prof.skills, '{}'::text[])) ELSE '[]'::jsonb END
    ),
    'visibility', jsonb_build_object(
      'photo', v_can_view_photo,
      'skills', v_can_view_skills,
      'performance', v_can_view_perf,
      'history', v_can_view_history
    ),
    'overview', CASE WHEN v_can_view_perf AND NOT v_stats_unavailable THEN jsonb_build_object(
      'professional_score', v_score.professional_score,
      'star_average', v_score.star_average,
      'verified_review_count', COALESCE(v_score.verified_review_count, 0),
      'completed_visits', v_completed_visits,
      'completed_services', v_total_completed_services,
      'unique_customers', v_lifetime_unique,
      'repeat_customers', v_lifetime_repeat,
      'repeat_customer_ratio', v_lifetime_repeat_ratio,
      'repeat_90d_ratio', v_90d_repeat_ratio,
      'repeat_current_salon_ratio', v_shop_repeat_ratio,
      'avg_visits_per_customer', CASE WHEN v_lifetime_unique > 0 THEN ROUND(v_completed_visits::numeric / v_lifetime_unique, 2) ELSE NULL END,
      'service_quality_pct', v_score.service_quality_pct,
      'overall_satisfaction_pct', v_score.overall_satisfaction_pct,
      'behaviour_pct', v_score.behaviour_pct,
      'hygiene_pct', v_score.hygiene_pct,
      'recommendation_pct', v_recommend_pct,
      'avg_service_minutes', v_score.avg_service_minutes
    ) ELSE NULL END,
    'skills', v_skills,
    'history', v_history,
    'reviews', v_reviews,
    'rating_distribution', v_rating_dist
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

-- ============================================================================
-- 4. STAFF SELF-SERVICE PERIOD PERFORMANCE RPC (ALL 6 DATE FILTERS, TZ-AWARE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_performance_stats(
  p_period TEXT DEFAULT 'lifetime'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_prof public.professional_profiles%ROWTYPE;
  v_tz TEXT := 'Asia/Kolkata';
  v_since TIMESTAMPTZ := NULL;
  v_completed_visits INTEGER := 0;
  v_completed_services INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2) := NULL;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(4,2) := NULL;
  v_svc_q NUMERIC(5,2) := NULL;
  v_sat NUMERIC(5,2) := NULL;
  v_beh NUMERIC(5,2) := NULL;
  v_hyg NUMERIC(5,2) := NULL;
  v_prof_score NUMERIC(5,2) := NULL;
  v_shops_worked INTEGER := 0;
  v_exp_months INTEGER := 0;
  v_avg_minutes NUMERIC(6,2) := NULL;
  v_history JSONB := '[]'::jsonb;
  v_access_requests JSONB := '[]'::jsonb;
  v_period_norm TEXT := lower(trim(COALESCE(p_period, 'lifetime')));
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_prof_id;

  -- Pick active salon timezone if assigned
  SELECT COALESCE(NULLIF(trim(sh.timezone), ''), 'Asia/Kolkata') INTO v_tz
  FROM public.shop_staff ss
  JOIN public.shops sh ON sh.id = ss.shop_id
  WHERE ss.user_id = v_uid
  ORDER BY ss.created_at DESC
  LIMIT 1;
  v_tz := COALESCE(v_tz, 'Asia/Kolkata');

  -- Compute period boundary in business timezone
  v_since := CASE v_period_norm
    WHEN 'today' THEN date_trunc('day', timezone(v_tz, now())) AT TIME ZONE v_tz
    WHEN '7d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '6 days') AT TIME ZONE v_tz
    WHEN '30d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '29 days') AT TIME ZONE v_tz
    WHEN '90d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '89 days') AT TIME ZONE v_tz
    WHEN 'year' THEN date_trunc('year', timezone(v_tz, now())) AT TIME ZONE v_tz
    ELSE NULL
  END;

  -- Deduplicated completed visits & repeat customer ratio
  WITH p_visits AS (
    SELECT DISTINCT q.id AS visit_id, q.customer_id, q.service_started_at, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid
      AND q.status = 'completed'
      AND (v_since IS NULL OR COALESCE(q.completed_at, q.created_at) >= v_since)
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM p_visits
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(DISTINCT visit_id)::integer FROM p_visits),
    (SELECT COUNT(*)::integer FROM cust_counts),
    (SELECT COUNT(*)::integer FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 1)
     FROM p_visits
     WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_minutes;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 1);
  END IF;

  -- Completed services count (using qes.assigned_stylist_id, NOT barber_id)
  SELECT COUNT(*)::integer INTO v_completed_services
  FROM public.queue_entry_services qes
  JOIN public.queue_entries q ON q.id = qes.queue_entry_id
  LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
  WHERE b.user_id = v_uid
    AND q.status = 'completed'
    AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
    AND (v_since IS NULL OR COALESCE(q.completed_at, q.created_at) >= v_since);

  IF v_completed_services < v_completed_visits THEN
    v_completed_services := v_completed_visits;
  END IF;

  -- Verified stylist reviews within period
  SELECT
    COUNT(*)::integer,
    ROUND(AVG(rating)::numeric, 2),
    ROUND(AVG(service_quality) * 20, 1),
    ROUND(AVG(overall_satisfaction) * 20, 1),
    ROUND(AVG(professional_behaviour) * 20, 1),
    ROUND(AVG(hygiene) * 20, 1)
  INTO v_review_count, v_star_avg, v_svc_q, v_sat, v_beh, v_hyg
  FROM public.stylist_reviews
  WHERE professional_id = v_prof_id
    AND (v_since IS NULL OR created_at >= v_since);

  -- Use cached weighted professional score when lifetime, otherwise compute from available period metrics
  IF v_period_norm = 'lifetime' THEN
    BEGIN
      PERFORM public.recalculate_professional_score(v_prof_id);
      SELECT professional_score INTO v_prof_score
      FROM public.professional_performance_scores
      WHERE professional_id = v_prof_id;
    EXCEPTION WHEN OTHERS THEN
      v_prof_score := NULL;
    END;
  ELSIF v_review_count > 0 THEN
    v_prof_score := ROUND((COALESCE(v_svc_q, v_star_avg * 20) * 0.45
      + COALESCE(v_sat, v_star_avg * 20) * 0.25
      + COALESCE(v_beh, v_star_avg * 20) * 0.15
      + COALESCE(v_hyg, v_star_avg * 20) * 0.15)::numeric, 1);
  END IF;

  SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
  FROM public.staff_employment_history
  WHERE professional_id = v_prof_id;

  v_exp_months := public.compute_verified_experience_months(v_prof_id);

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT
      seh.id,
      seh.shop_id,
      sh.name AS shop_name,
      seh.role,
      seh.joined_at,
      seh.left_at,
      seh.status,
      seh.verified_completed_services,
      seh.repeat_customer_ratio
    FROM public.staff_employment_history seh
    JOIN public.shops sh ON sh.id = seh.shop_id
    WHERE seh.professional_id = v_prof_id
    ORDER BY seh.joined_at DESC
  ) h;

  SELECT COALESCE(jsonb_agg(row_to_json(ar)::jsonb), '[]'::jsonb) INTO v_access_requests
  FROM (
    SELECT
      r.id,
      COALESCE(op.full_name, 'Salon Owner') AS owner_name,
      sh.name AS shop_name,
      r.status,
      r.requested_at
    FROM public.professional_profile_access_requests r
    LEFT JOIN public.profiles op ON op.id = r.owner_id
    LEFT JOIN public.shops sh ON sh.id = r.shop_id
    WHERE r.professional_id = v_prof_id
      AND r.status IN ('pending', 'approved')
    ORDER BY r.requested_at DESC
  ) ar;

  RETURN jsonb_build_object(
    'success', true,
    'period', v_period_norm,
    'timezone', v_tz,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code,
    'verified_since', v_prof.verified_since,
    'designation', v_prof.designation,
    'skills', COALESCE(to_jsonb(v_prof.skills), '[]'::jsonb),
    'verified_experience_months', v_exp_months,
    'shops_worked', v_shops_worked,
    'score', jsonb_build_object(
      'professional_score', v_prof_score,
      'star_average', v_star_avg,
      'verified_review_count', v_review_count,
      'completed_visits', v_completed_visits,
      'completed_services', v_completed_services,
      'unique_customers', v_unique_customers,
      'repeat_customers', v_repeat_customers,
      'repeat_customer_ratio', v_repeat_ratio,
      'service_quality_pct', v_svc_q,
      'overall_satisfaction_pct', v_sat,
      'behaviour_pct', v_beh,
      'hygiene_pct', v_hyg,
      'avg_service_minutes', v_avg_minutes
    ),
    'history', v_history,
    'access_requests', v_access_requests
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_performance_stats(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_performance_stats(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';



-- ============================================================================
-- 20261221000004_staff_geofencing_smart_attendance.sql
-- ============================================================================
-- Trimly GPS Staff Location Restriction, Smart Attendance & Workplace Verification
-- Migration: 20261221000004_staff_geofencing_smart_attendance.sql
--
-- Reuses: public.shops, public.shop_holidays, public.shop_staff, public.barbers,
--         public.professional_profiles, public.staff_breaks, public.queue_entries,
--         public.appointments, public.notifications, public.audit_logs,
--         public.admin_role_permissions.
-- Security: Foreground verification only; zero recursive RLS policies; server-side
--           Haversine distance calculation; ephemeral SHA-256 QR tokens; privacy-minimal
--           approximate-distance event log (no raw GPS track history).
--
-- Rollback instructions (manual only if needed):
--   Drop added RPCs/tables listed below; existing staff_breaks, barbers, queue_entries,
--   appointments, and professional_profiles records remain completely untouched.

-- ============================================================================
-- 1. ADMIN RBAC PERMISSIONS (ALL 6 ROLES RESPECTED)
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'workforce.view'),
  ('super_admin', 'workforce.configure'),
  ('super_admin', 'workforce.analytics'),
  ('operations_admin', 'workforce.view'),
  ('operations_admin', 'workforce.configure'),
  ('operations_admin', 'workforce.analytics'),
  ('finance_admin', 'workforce.view'),
  ('finance_admin', 'workforce.analytics'),
  ('support_admin', 'workforce.view'),
  ('account_admin', 'workforce.view'),
  ('analytics_admin', 'workforce.analytics')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. GLOBAL & PER-SALON GEOFENCING CONFIGURATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.workforce_global_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  geofencing_enabled BOOLEAN NOT NULL DEFAULT true,
  default_allowed_radius_m INTEGER NOT NULL DEFAULT 100 CHECK (default_allowed_radius_m BETWEEN 50 AND 500),
  min_allowed_radius_m INTEGER NOT NULL DEFAULT 50 CHECK (min_allowed_radius_m >= 25),
  max_allowed_radius_m INTEGER NOT NULL DEFAULT 500 CHECK (max_allowed_radius_m <= 2000),
  default_warning_radius_m INTEGER NOT NULL DEFAULT 150,
  default_grace_period_minutes INTEGER NOT NULL DEFAULT 5 CHECK (default_grace_period_minutes BETWEEN 1 AND 60),
  max_gps_accuracy_m INTEGER NOT NULL DEFAULT 50 CHECK (max_gps_accuracy_m BETWEEN 10 AND 200),
  recheck_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (recheck_interval_minutes BETWEEN 1 AND 60),
  verification_expiry_seconds INTEGER NOT NULL DEFAULT 360 CHECK (verification_expiry_seconds BETWEEN 60 AND 3600),
  max_location_age_seconds INTEGER NOT NULL DEFAULT 60 CHECK (max_location_age_seconds BETWEEN 15 AND 300),
  qr_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  qr_validity_seconds INTEGER NOT NULL DEFAULT 60 CHECK (qr_validity_seconds BETWEEN 30 AND 300),
  temp_approval_enabled BOOLEAN NOT NULL DEFAULT true,
  max_temp_approval_minutes INTEGER NOT NULL DEFAULT 120 CHECK (max_temp_approval_minutes BETWEEN 15 AND 480),
  allow_owner_configuration BOOLEAN NOT NULL DEFAULT true,
  suspicious_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  location_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (location_retention_days BETWEEN 7 AND 365),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (default_warning_radius_m >= default_allowed_radius_m),
  CHECK (max_allowed_radius_m >= min_allowed_radius_m)
);

INSERT INTO public.workforce_global_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_geofencing_settings (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  allowed_radius_m INTEGER NOT NULL DEFAULT 100 CHECK (allowed_radius_m BETWEEN 50 AND 500),
  warning_radius_m INTEGER NOT NULL DEFAULT 150,
  grace_period_minutes INTEGER NOT NULL DEFAULT 5 CHECK (grace_period_minutes BETWEEN 1 AND 60),
  max_gps_accuracy_m INTEGER NOT NULL DEFAULT 50 CHECK (max_gps_accuracy_m BETWEEN 10 AND 200),
  recheck_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (recheck_interval_minutes BETWEEN 1 AND 60),
  qr_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  qr_fallback_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (warning_radius_m >= allowed_radius_m)
);

-- ============================================================================
-- 3. SMART ATTENDANCE, VERIFICATION EVENTS, QR, APPROVALS & CORRECTIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE SET NULL,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'checked_in' CHECK (status IN (
    'not_checked_in',
    'checked_in',
    'available',
    'busy',
    'on_break',
    'outside_salon',
    'location_unverified',
    'temporarily_approved',
    'checked_out'
  )),
  check_in_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  check_out_at TIMESTAMPTZ,
  total_break_minutes INTEGER NOT NULL DEFAULT 0,
  total_work_minutes INTEGER NOT NULL DEFAULT 0,
  late_arrival_minutes INTEGER NOT NULL DEFAULT 0,
  early_departure_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  verification_method TEXT NOT NULL DEFAULT 'gps' CHECK (verification_method IN ('gps', 'qr', 'owner_approval', 'gps_qr')),
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'warning', 'outside', 'unverified', 'temp_approved', 'missing_shop_location')),
  last_distance_m INTEGER,
  last_verified_at TIMESTAMPTZ,
  verification_expires_at TIMESTAMPTZ,
  grace_started_at TIMESTAMPTZ,
  outside_alert_sent_at TIMESTAMPTZ,
  active_approval_id UUID,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Prevent duplicate active shifts across ALL salons for the same worker
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_active_attendance_user
  ON public.staff_attendance_sessions(user_id)
  WHERE check_out_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_staff_attendance_shop_date
  ON public.staff_attendance_sessions(shop_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_user_date
  ON public.staff_attendance_sessions(user_id, attendance_date DESC);

-- Privacy-minimal verification event log (approximate rounded distance only, NO raw GPS coordinates)
CREATE TABLE IF NOT EXISTS public.location_verification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attendance_session_id UUID REFERENCES public.staff_attendance_sessions(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('gps', 'qr', 'owner_approval')),
  result TEXT NOT NULL CHECK (result IN ('verified', 'warning', 'outside', 'poor_accuracy', 'stale', 'missing_shop_location', 'qr_expired', 'qr_invalid', 'qr_duplicate', 'mock_detected', 'approved', 'rejected')),
  approx_distance_m INTEGER,
  accuracy_m INTEGER,
  risk_signals TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_loc_events_shop_created
  ON public.location_verification_events(shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_loc_events_user_created
  ON public.location_verification_events(user_id, created_at DESC);

-- Ephemeral dynamic QR attendance tokens (SHA-256 hash stored, never permanent credentials)
CREATE TABLE IF NOT EXISTS public.attendance_qr_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_att_qr_shop_active
  ON public.attendance_qr_sessions(shop_id, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.attendance_qr_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_session_id UUID NOT NULL REFERENCES public.attendance_qr_sessions(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_qr_redemption_once_per_worker UNIQUE (qr_session_id, user_id)
);

-- Owner temporary emergency operational access approvals
CREATE TABLE IF NOT EXISTS public.staff_temp_access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE SET NULL,
  attendance_session_id UUID REFERENCES public.staff_attendance_sessions(id) ON DELETE SET NULL,
  reason_category TEXT NOT NULL CHECK (reason_category IN (
    'gps_unavailable', 'poor_accuracy', 'device_issue',
    'wrong_salon_location', 'outdoor_service', 'other'
  )),
  details TEXT,
  approx_distance_m INTEGER,
  requested_minutes INTEGER NOT NULL DEFAULT 30 CHECK (requested_minutes BETWEEN 15 AND 480),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  approved_minutes INTEGER,
  decision_reason TEXT,
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_temp_access_shop_status
  ON public.staff_temp_access_requests(shop_id, status, created_at DESC);

-- Attendance correction requests (preserves original records immutably)
CREATE TABLE IF NOT EXISTS public.attendance_correction_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_session_id UUID NOT NULL REFERENCES public.staff_attendance_sessions(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_check_in_at TIMESTAMPTZ,
  requested_check_out_at TIMESTAMPTZ,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decision_reason TEXT,
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_att_corr_shop_status
  ON public.attendance_correction_requests(shop_id, status, created_at DESC);

-- ============================================================================
-- 4. NON-RECURSIVE ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'workforce_global_settings',
    'salon_geofencing_settings',
    'staff_attendance_sessions',
    'location_verification_events',
    'attendance_qr_sessions',
    'attendance_qr_redemptions',
    'staff_temp_access_requests',
    'attendance_correction_requests'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS wf_global_read ON public.workforce_global_settings;
CREATE POLICY wf_global_read ON public.workforce_global_settings
  FOR SELECT TO authenticated USING (public.account_active());

DROP POLICY IF EXISTS salon_geo_read ON public.salon_geofencing_settings;
CREATE POLICY salon_geo_read ON public.salon_geofencing_settings
  FOR SELECT TO authenticated USING (
    public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS staff_att_read ON public.staff_attendance_sessions;
CREATE POLICY staff_att_read ON public.staff_attendance_sessions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS loc_events_read ON public.location_verification_events;
CREATE POLICY loc_events_read ON public.location_verification_events
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_qr_read ON public.attendance_qr_sessions;
CREATE POLICY att_qr_read ON public.attendance_qr_sessions
  FOR SELECT TO authenticated USING (
    public.is_shop_owner(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_qr_red_read ON public.attendance_qr_redemptions;
CREATE POLICY att_qr_red_read ON public.attendance_qr_redemptions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS temp_access_read ON public.staff_temp_access_requests;
CREATE POLICY temp_access_read ON public.staff_temp_access_requests
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_corr_read ON public.attendance_correction_requests;
CREATE POLICY att_corr_read ON public.attendance_correction_requests
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

-- ============================================================================
-- 5. PURE SERVER-SIDE HAVERSINE DISTANCE (METRES)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.haversine_distance_meters(
  lat1 DOUBLE PRECISION,
  lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lon2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 2 * 6371000.0 * ASIN(SQRT(
    POWER(SIN(RADIANS(lat2 - lat1) / 2), 2) +
    COS(RADIANS(lat1)) * COS(RADIANS(lat2)) *
    POWER(SIN(RADIANS(lon2 - lon1) / 2), 2)
  ));
$$;

-- ============================================================================
-- 6. VERIFY WORKPLACE LOCATION (GPS) — NEVER TRUSTS CLIENT-COMPUTED DISTANCE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_staff_workplace_location(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_dist_m DOUBLE PRECISION;
  v_rounded_m INTEGER;
  v_risk TEXT[] := '{}';
  v_status TEXT;
  v_event_result TEXT;
  v_message TEXT;
  v_expires TIMESTAMPTZ;
  v_grace_expires TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Salon not found.');
  END IF;

  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT FOUND THEN
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  -- Check if platform-wide and salon geofencing are both active
  IF NOT COALESCE(v_global.geofencing_enabled, true) OR NOT v_cfg.enabled THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'verified',
      'geofencing_disabled', true,
      'distance_m', 0,
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'verification_expires_at', v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360)),
      'message', 'Location restrictions are disabled for this salon.'
    );
  END IF;

  -- Missing salon GPS coordinates guard (never silently grant unrestricted access!)
  IF v_shop.latitude IS NULL OR v_shop.longitude IS NULL THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'gps', 'missing_shop_location');

    INSERT INTO public.notifications (user_id, title, message, type, metadata)
    VALUES (
      v_shop.owner_id,
      'Trimly',
      'Salon location has not been configured for ' || v_shop.name || '. Please pin your salon on the map for staff GPS verification.',
      'workforce_alert',
      jsonb_build_object('event_key', 'missing_gps:' || p_shop_id::text || ':' || to_char(v_now, 'YYYY-MM-DD'), 'shop_id', p_shop_id)
    ) ON CONFLICT DO NOTHING;

    RETURN jsonb_build_object(
      'success', true,
      'status', 'missing_shop_location',
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'message', 'Salon location has not been configured.'
    );
  END IF;

  -- Validate latitude/longitude bounds
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_COORDS', 'message', 'Invalid location reading. Please try again.');
  END IF;

  -- Defensive mock location signal (risk flag — never auto-suspend!)
  IF COALESCE(p_is_mocked, false) THEN
    v_risk := array_append(v_risk, 'mock_location_indicator');
  END IF;

  -- Staleness check
  IF p_captured_at IS NOT NULL AND p_captured_at < v_now - make_interval(secs => COALESCE(v_global.max_location_age_seconds, 60)) THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
    VALUES (p_shop_id, v_uid, 'gps', 'stale', ROUND(COALESCE(p_accuracy_m, 0))::integer, array_append(v_risk, 'stale_gps'));
    RETURN jsonb_build_object(
      'success', true,
      'status', 'stale',
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'risk_signals', array_append(v_risk, 'stale_gps'),
      'message', 'Location reading is outdated. Please capture a fresh location.'
    );
  END IF;

  -- Poor GPS accuracy check
  IF p_accuracy_m IS NOT NULL AND p_accuracy_m > v_cfg.max_gps_accuracy_m THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
    VALUES (p_shop_id, v_uid, 'gps', 'poor_accuracy', ROUND(p_accuracy_m)::integer, array_append(v_risk, 'poor_accuracy'));
    RETURN jsonb_build_object(
      'success', true,
      'status', 'poor_accuracy',
      'accuracy_m', ROUND(p_accuracy_m)::integer,
      'max_accuracy_m', v_cfg.max_gps_accuracy_m,
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'message', 'GPS accuracy is low. Move near a window or retry verification.'
    );
  END IF;

  v_dist_m := public.haversine_distance_meters(p_lat, p_lng, v_shop.latitude, v_shop.longitude);
  v_rounded_m := GREATEST(0, ROUND(v_dist_m)::integer);

  IF v_rounded_m <= v_cfg.allowed_radius_m AND NOT COALESCE(p_is_mocked, false) THEN
    v_status := 'verified';
    v_event_result := 'verified';
    v_expires := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));
    v_message := 'Location verified.';
  ELSIF COALESCE(p_is_mocked, false) THEN
    v_status := 'unverified';
    v_event_result := 'mock_detected';
    v_message := 'Unable to verify physical location. Please use Salon QR Code or request owner approval.';
  ELSIF v_rounded_m <= v_cfg.warning_radius_m THEN
    v_status := 'warning';
    v_event_result := 'warning';
    v_message := 'You are near the edge of your salon zone (' || v_rounded_m || 'm).';
  ELSE
    v_status := 'outside';
    v_event_result := 'outside';
    v_message := 'You are outside your salon (' || v_rounded_m || 'm away).';
  END IF;

  -- Update active attendance session if one exists for this salon
  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  FOR UPDATE;

  IF FOUND THEN
    IF v_status = 'verified' THEN
      UPDATE public.staff_attendance_sessions
      SET verification_status = 'verified',
          verification_method = 'gps',
          last_distance_m = v_rounded_m,
          last_verified_at = v_now,
          verification_expires_at = v_expires,
          grace_started_at = NULL,
          outside_alert_sent_at = NULL,
          status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;
    ELSE
      v_grace_expires := COALESCE(v_sess.grace_started_at, v_now) + make_interval(mins => v_cfg.grace_period_minutes);
      UPDATE public.staff_attendance_sessions
      SET verification_status = CASE WHEN v_status = 'warning' THEN 'warning' ELSE 'outside' END,
          last_distance_m = v_rounded_m,
          grace_started_at = COALESCE(grace_started_at, v_now),
          status = CASE WHEN v_now >= v_grace_expires THEN 'outside_salon' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;

      -- Notify owner once per outside incident after grace period
      IF v_now >= v_grace_expires AND v_sess.outside_alert_sent_at IS NULL THEN
        UPDATE public.staff_attendance_sessions SET outside_alert_sent_at = v_now WHERE id = v_sess.id;
        INSERT INTO public.notifications (user_id, title, message, type, metadata)
        VALUES (
          v_shop.owner_id,
          'Trimly',
          'A checked-in staff member appears outside ' || v_shop.name || ' (' || v_rounded_m || 'm away).',
          'workforce_alert',
          jsonb_build_object('event_key', 'outside:' || v_sess.id::text || ':' || to_char(v_now, 'YYYY-MM-DD-HH24'), 'shop_id', p_shop_id)
        ) ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.location_verification_events (
    shop_id, user_id, attendance_session_id, method, result, approx_distance_m, accuracy_m, risk_signals
  ) VALUES (
    p_shop_id, v_uid, v_sess.id, 'gps', v_event_result, v_rounded_m,
    CASE WHEN p_accuracy_m IS NOT NULL THEN ROUND(p_accuracy_m)::integer ELSE NULL END,
    v_risk
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_status,
    'distance_m', v_rounded_m,
    'allowed_radius_m', v_cfg.allowed_radius_m,
    'warning_radius_m', v_cfg.warning_radius_m,
    'grace_expires_at', v_grace_expires,
    'verification_expires_at', v_expires,
    'risk_signals', v_risk,
    'message', v_message
  );
END;
$$;

-- ============================================================================
-- 7. SMART ATTENDANCE: CHECK-IN, CHECK-OUT (ALWAYS ALLOWED), BREAKS & GATE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_check_in(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_shop public.shops%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
  v_existing public.staff_attendance_sessions%ROWTYPE;
  v_verif JSONB;
  v_tz TEXT;
  v_local_date DATE;
  v_local_time TIME;
  v_late_min INTEGER := 0;
  v_sess_id UUID;
  v_approval public.staff_temp_access_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_existing
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.shop_id = p_shop_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'ALREADY_CHECKED_IN', 'message', 'You are already checked in.', 'session_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'SHIFT_ACTIVE_ELSEWHERE', 'message', 'Please check out from your other salon before checking in here.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  -- Check active temporary owner approval first
  SELECT * INTO v_approval
  FROM public.staff_temp_access_requests
  WHERE shop_id = p_shop_id AND user_id = v_uid AND status = 'approved' AND expires_at > v_now
  ORDER BY expires_at DESC
  LIMIT 1;

  IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
    v_verif := public.verify_staff_workplace_location(p_shop_id, p_lat, p_lng, p_accuracy_m, p_captured_at, p_is_mocked);
  ELSIF v_approval.id IS NOT NULL THEN
    v_verif := jsonb_build_object('success', true, 'status', 'temp_approved', 'verification_expires_at', v_approval.expires_at);
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'LOCATION_REQUIRED', 'message', 'Location verification is required to check in.');
  END IF;

  IF COALESCE((v_verif->>'status'), '') NOT IN ('verified', 'temp_approved') AND v_approval.id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'VERIFICATION_FAILED',
      'verification', v_verif,
      'message', COALESCE(v_verif->>'message', 'You must be inside your salon to check in.')
    );
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid ORDER BY created_at ASC LIMIT 1;

  v_tz := COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata');
  v_local_date := (timezone(v_tz, v_now))::date;
  v_local_time := (timezone(v_tz, v_now))::time;

  IF v_shop.opening_time IS NOT NULL AND v_local_time > v_shop.opening_time THEN
    v_late_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_local_time - v_shop.opening_time)) / 60)::integer);
  END IF;

  INSERT INTO public.staff_attendance_sessions (
    shop_id, user_id, professional_id, barber_id, attendance_date, status,
    check_in_at, late_arrival_minutes, verification_method, verification_status,
    last_distance_m, last_verified_at, verification_expires_at, active_approval_id, approved_by
  ) VALUES (
    p_shop_id, v_uid, v_prof_id, v_barber_id, v_local_date,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temporarily_approved' ELSE 'checked_in' END,
    v_now, v_late_min,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'owner_approval' ELSE 'gps' END,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temp_approved' ELSE 'verified' END,
    (v_verif->>'distance_m')::integer,
    v_now,
    COALESCE((v_verif->>'verification_expires_at')::timestamptz, v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360))),
    v_approval.id,
    v_approval.decided_by
  )
  RETURNING id INTO v_sess_id;

  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = true, membership_status = 'active' WHERE id = v_barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_sess_id,
    'check_in_at', v_now,
    'distance_m', (v_verif->>'distance_m')::integer,
    'message', 'Checked in successfully.'
  );
END;
$$;

-- Check-out is ALWAYS allowed from anywhere (protects active services!)
CREATE OR REPLACE FUNCTION public.staff_check_out(p_shop_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_break_mins INTEGER := 0;
  v_total_mins INTEGER := 0;
  v_work_mins INTEGER := 0;
  v_early_min INTEGER := 0;
  v_over_min INTEGER := 0;
  v_tz TEXT;
  v_local_time TIME;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid
    AND (p_shop_id IS NULL OR shop_id = p_shop_id)
    AND check_out_at IS NULL
  ORDER BY check_in_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_CHECKED_IN', 'message', 'No active check-in session found.');
  END IF;

  -- Preserve active in-chair services cleanly; warn instead of auto-cancelling
  IF EXISTS (
    SELECT 1 FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid AND q.shop_id = v_sess.shop_id AND q.status = 'in_service'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_SERVICE',
      'message', 'Please finish or hand over your active customer service before checking out.'
    );
  END IF;

  -- Auto-close any open break for this worker
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = v_sess.shop_id AND user_id = v_uid AND ended_at IS NULL;

  SELECT COALESCE(FLOOR(SUM(EXTRACT(EPOCH FROM (COALESCE(ended_at, v_now) - started_at)) / 60.0))::integer, 0)
  INTO v_break_mins
  FROM public.staff_breaks
  WHERE shop_id = v_sess.shop_id
    AND user_id = v_uid
    AND started_at >= v_sess.check_in_at;

  v_total_mins := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - v_sess.check_in_at)) / 60.0)::integer);
  v_work_mins := GREATEST(0, v_total_mins - v_break_mins);

  SELECT * INTO v_shop FROM public.shops WHERE id = v_sess.shop_id;
  v_tz := COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata');
  v_local_time := (timezone(v_tz, v_now))::time;

  IF v_shop.closing_time IS NOT NULL THEN
    IF v_local_time < v_shop.closing_time THEN
      v_early_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_shop.closing_time - v_local_time)) / 60.0)::integer);
    ELSE
      v_over_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_local_time - v_shop.closing_time)) / 60.0)::integer);
    END IF;
  END IF;

  UPDATE public.staff_attendance_sessions
  SET status = 'checked_out',
      check_out_at = v_now,
      total_break_minutes = v_break_mins,
      total_work_minutes = v_work_mins,
      early_departure_minutes = v_early_min,
      overtime_minutes = v_over_min,
      updated_at = v_now
  WHERE id = v_sess.id;

  IF v_sess.barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = false WHERE id = v_sess.barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'check_out_at', v_now,
    'total_work_minutes', v_work_mins,
    'total_break_minutes', v_break_mins,
    'message', 'Checked out successfully.'
  );
END;
$$;

-- Operational permission validator (callable inside RPCs and UI)
CREATE OR REPLACE FUNCTION public.validate_staff_operational_permission(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'UNAUTHENTICATED');
  END IF;
  IF public.is_shop_owner(p_shop_id) OR public.is_admin() THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'OWNER_OR_ADMIN');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_STAFF');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT COALESCE(v_global.geofencing_enabled, true) OR (FOUND AND NOT v_cfg.enabled) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'GEOFENCING_DISABLED');
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_CHECKED_IN', 'message', 'Please check in at your salon first.');
  END IF;

  IF v_sess.verification_expires_at IS NOT NULL AND v_sess.verification_expires_at > v_now THEN
    RETURN jsonb_build_object('allowed', true, 'reason', v_sess.verification_status, 'session_id', v_sess.id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff_temp_access_requests
    WHERE user_id = v_uid AND shop_id = p_shop_id AND status = 'approved' AND expires_at > v_now
  ) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'TEMP_APPROVED', 'session_id', v_sess.id);
  END IF;

  RETURN jsonb_build_object('allowed', false, 'reason', 'VERIFICATION_EXPIRED', 'message', 'Please verify your salon location again.');
END;
$$;

-- ============================================================================
-- 8. DYNAMIC 60-SECOND SALON ATTENDANCE QR (OWNER GENERATE / STAFF REDEEM)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_generate_attendance_qr(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_token TEXT;
  v_hash TEXT;
  v_exp TIMESTAMPTZ;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can generate this QR.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.qr_verification_enabled, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'QR verification is currently disabled.');
  END IF;

  UPDATE public.attendance_qr_sessions
  SET revoked_at = v_now
  WHERE shop_id = p_shop_id AND revoked_at IS NULL;

  v_token := 'TRATT-' || upper(encode(gen_random_bytes(12), 'hex'));
  v_hash := encode(digest(v_token, 'sha256'), 'hex');
  v_exp := v_now + make_interval(secs => COALESCE(v_global.qr_validity_seconds, 60));

  INSERT INTO public.attendance_qr_sessions (shop_id, token_hash, created_by, expires_at)
  VALUES (p_shop_id, v_hash, v_uid, v_exp)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'success', true,
    'qr_session_id', v_id,
    'token', v_token,
    'expires_at', v_exp,
    'validity_seconds', COALESCE(v_global.qr_validity_seconds, 60)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_redeem_attendance_qr(
  p_shop_id UUID,
  p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_hash TEXT := encode(digest(trim(COALESCE(p_token, '')), 'sha256'), 'hex');
  v_qr public.attendance_qr_sessions%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_exp TIMESTAMPTZ;
  v_shop public.shops%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'This QR code is not for your assigned salon.');
  END IF;

  SELECT * INTO v_qr
  FROM public.attendance_qr_sessions
  WHERE shop_id = p_shop_id AND token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND OR v_qr.revoked_at IS NOT NULL THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    RETURN jsonb_build_object('success', false, 'error', 'QR_INVALID', 'message', 'Invalid or revoked salon QR code.');
  END IF;

  IF v_qr.expires_at <= v_now THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_expired');
    RETURN jsonb_build_object('success', false, 'error', 'QR_EXPIRED', 'message', 'This QR code has expired. Please scan the latest code.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance_qr_redemptions WHERE qr_session_id = v_qr.id AND user_id = v_uid) THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_duplicate');
    RETURN jsonb_build_object('success', false, 'error', 'QR_DUPLICATE', 'message', 'You have already redeemed this QR code.');
  END IF;

  INSERT INTO public.attendance_qr_redemptions (qr_session_id, shop_id, user_id)
  VALUES (v_qr.id, p_shop_id, v_uid);

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_exp := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.staff_attendance_sessions
    SET verification_method = CASE WHEN verification_method = 'gps' THEN 'gps_qr' ELSE 'qr' END,
        verification_status = 'verified',
        last_verified_at = v_now,
        verification_expires_at = v_exp,
        grace_started_at = NULL,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
        updated_at = v_now
    WHERE id = v_sess.id;
  ELSE
    SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
    v_prof_id := public.ensure_professional_profile_for_user(v_uid);
    SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid LIMIT 1;

    INSERT INTO public.staff_attendance_sessions (
      shop_id, user_id, professional_id, barber_id, attendance_date,
      status, check_in_at, verification_method, verification_status,
      last_verified_at, verification_expires_at
    ) VALUES (
      p_shop_id, v_uid, v_prof_id, v_barber_id,
      (timezone(COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata'), v_now))::date,
      'checked_in', v_now, 'qr', 'verified', v_now, v_exp
    );
  END IF;

  INSERT INTO public.location_verification_events (shop_id, user_id, attendance_session_id, method, result)
  VALUES (p_shop_id, v_uid, v_sess.id, 'qr', 'verified');

  RETURN jsonb_build_object(
    'success', true,
    'verification_expires_at', v_exp,
    'message', 'Salon QR verified successfully.'
  );
END;
$$;

-- ============================================================================
-- 9. TEMPORARY OWNER APPROVALS & ATTENDANCE CORRECTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_request_temp_access(
  p_shop_id UUID,
  p_reason_category TEXT,
  p_details TEXT DEFAULT NULL,
  p_approx_distance_m INTEGER DEFAULT NULL,
  p_requested_minutes INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_prof_id UUID;
  v_shop public.shops%ROWTYPE;
  v_mins INTEGER;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.temp_approval_enabled, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'Temporary approvals are disabled.');
  END IF;

  v_mins := LEAST(COALESCE(v_global.max_temp_approval_minutes, 120), GREATEST(15, COALESCE(p_requested_minutes, 30)));
  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;

  INSERT INTO public.staff_temp_access_requests (
    shop_id, user_id, professional_id, reason_category, details, approx_distance_m, requested_minutes
  ) VALUES (
    p_shop_id, v_uid, v_prof_id, p_reason_category, NULLIF(left(trim(COALESCE(p_details, '')), 400), ''), p_approx_distance_m, v_mins
  )
  RETURNING id INTO v_id;

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    'Trimly',
    'Temporary attendance access requested for ' || v_shop.name || ' (' || v_mins || ' min).',
    'workforce_alert',
    jsonb_build_object('event_key', 'temp_req:' || v_id::text, 'shop_id', p_shop_id)
  ) ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_id, 'message', 'Approval request sent to your salon owner.');
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_decide_temp_access(
  p_request_id UUID,
  p_decision TEXT,
  p_approved_minutes INTEGER DEFAULT 30,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_temp_access_requests%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_mins INTEGER;
  v_exp TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  SELECT * INTO v_req FROM public.staff_temp_access_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Request not found.');
  END IF;
  IF v_req.user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'SELF_APPROVAL_BLOCKED', 'message', 'You cannot approve your own request.');
  END IF;
  IF NOT (public.is_shop_owner(v_req.shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can decide this request.');
  END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_DECISION', 'message', 'Invalid decision.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_mins := LEAST(COALESCE(v_global.max_temp_approval_minutes, 120), GREATEST(15, COALESCE(p_approved_minutes, v_req.requested_minutes)));
  v_exp := CASE WHEN p_decision = 'approved' THEN v_now + make_interval(mins => v_mins) ELSE v_now END;

  UPDATE public.staff_temp_access_requests
  SET status = p_decision,
      approved_minutes = CASE WHEN p_decision = 'approved' THEN v_mins ELSE approved_minutes END,
      decision_reason = NULLIF(left(trim(COALESCE(p_reason, '')), 300), ''),
      decided_by = v_uid,
      decided_at = v_now,
      expires_at = v_exp
  WHERE id = p_request_id;

  IF p_decision = 'approved' THEN
    UPDATE public.staff_attendance_sessions
    SET verification_status = 'temp_approved',
        verification_method = 'owner_approval',
        verification_expires_at = v_exp,
        active_approval_id = p_request_id,
        approved_by = v_uid,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'temporarily_approved' ELSE status END,
        updated_at = v_now
    WHERE user_id = v_req.user_id AND shop_id = v_req.shop_id AND check_out_at IS NULL;
  ELSIF p_decision = 'revoked' THEN
    UPDATE public.staff_attendance_sessions
    SET verification_expires_at = v_now,
        verification_status = 'unverified',
        status = 'location_unverified',
        updated_at = v_now
    WHERE active_approval_id = p_request_id AND check_out_at IS NULL;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'TEMP_ACCESS_' || upper(p_decision), 'staff_temp_access_requests', p_request_id::text, jsonb_build_object(
    'shop_id', v_req.shop_id, 'staff_user_id', v_req.user_id, 'approved_minutes', v_mins, 'reason', p_reason
  ));

  RETURN jsonb_build_object('success', true, 'status', p_decision, 'expires_at', v_exp);
END;
$$;

-- ============================================================================
-- 10. STAFF MY ATTENDANCE, OWNER DASHBOARD & ADMIN WORKFORCE CONTROL RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_attendance_summary(p_month TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_month_start DATE;
  v_month_end DATE;
  v_shop_id UUID;
  v_tz TEXT := 'Asia/Kolkata';
  v_weekly_holidays INTEGER[] := '{}';
  v_holidays JSONB := '[]'::jsonb;
  v_today JSONB;
  v_sessions JSONB := '[]'::jsonb;
  v_corrections JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  SELECT ss.shop_id, COALESCE(NULLIF(trim(sh.timezone), ''), 'Asia/Kolkata'), COALESCE(sh.weekly_holidays, '{}'::integer[])
  INTO v_shop_id, v_tz, v_weekly_holidays
  FROM public.shop_staff ss
  JOIN public.shops sh ON sh.id = ss.shop_id
  WHERE ss.user_id = v_uid
  ORDER BY ss.created_at DESC
  LIMIT 1;

  v_month_start := COALESCE(
    CASE WHEN p_month ~ '^[0-9]{4}-[0-9]{2}$' THEN to_date(p_month || '-01', 'YYYY-MM-DD') ELSE NULL END,
    date_trunc('month', timezone(v_tz, now()))::date
  );
  v_month_end := (v_month_start + interval '1 month' - interval '1 day')::date;

  SELECT to_jsonb(s) INTO v_today
  FROM (
    SELECT * FROM public.staff_attendance_sessions
    WHERE user_id = v_uid
    ORDER BY (check_out_at IS NULL) DESC, check_in_at DESC
    LIMIT 1
  ) s;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_sessions
  FROM (
    SELECT
      a.id, a.attendance_date, a.status, a.check_in_at, a.check_out_at,
      a.total_break_minutes, a.total_work_minutes, a.late_arrival_minutes,
      a.early_departure_minutes, a.overtime_minutes, a.verification_method,
      a.verification_status, sh.name AS shop_name
    FROM public.staff_attendance_sessions a
    JOIN public.shops sh ON sh.id = a.shop_id
    WHERE a.user_id = v_uid
      AND a.attendance_date BETWEEN v_month_start AND v_month_end
    ORDER BY a.attendance_date DESC, a.check_in_at DESC
  ) r;

  IF v_shop_id IS NOT NULL THEN
    BEGIN
      SELECT COALESCE(jsonb_agg(holiday_date::text), '[]'::jsonb) INTO v_holidays
      FROM public.shop_holidays
      WHERE shop_id = v_shop_id AND holiday_date BETWEEN v_month_start AND v_month_end;
    EXCEPTION WHEN undefined_table THEN
      v_holidays := '[]'::jsonb;
    END;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb), '[]'::jsonb) INTO v_corrections
  FROM (
    SELECT id, attendance_session_id, requested_check_in_at, requested_check_out_at, reason, status, decision_reason, created_at
    FROM public.attendance_correction_requests
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 20
  ) c;

  RETURN jsonb_build_object(
    'success', true,
    'timezone', v_tz,
    'month', to_char(v_month_start, 'YYYY-MM'),
    'weekly_holidays', to_jsonb(v_weekly_holidays),
    'holidays', v_holidays,
    'today', v_today,
    'sessions', v_sessions,
    'corrections', v_corrections
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.request_attendance_correction(
  p_session_id UUID,
  p_requested_check_in TIMESTAMPTZ,
  p_requested_check_out TIMESTAMPTZ,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sess public.staff_attendance_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  SELECT * INTO v_sess FROM public.staff_attendance_sessions WHERE id = p_session_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Attendance record not found.');
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'REASON_REQUIRED', 'message', 'Please explain the correction needed.');
  END IF;

  INSERT INTO public.attendance_correction_requests (
    attendance_session_id, shop_id, user_id, requested_check_in_at, requested_check_out_at, reason
  ) VALUES (
    p_session_id, v_sess.shop_id, v_uid, p_requested_check_in, p_requested_check_out, trim(p_reason)
  );
  RETURN jsonb_build_object('success', true, 'message', 'Correction request submitted for owner review.');
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_get_workforce_dashboard(
  p_shop_id UUID,
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_from DATE := COALESCE(p_date_from, CURRENT_DATE - 7);
  v_to DATE := COALESCE(p_date_to, CURRENT_DATE);
  v_pending_approvals JSONB := '[]'::jsonb;
  v_pending_corrections JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_live_counts JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT FOUND THEN
    v_cfg.shop_id := p_shop_id;
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.recheck_interval_minutes := COALESCE(v_global.recheck_interval_minutes, 5);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  SELECT jsonb_build_object(
    'total_staff', (SELECT COUNT(*)::integer FROM public.shop_staff WHERE shop_id = p_shop_id),
    'checked_in', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL),
    'available', (SELECT COUNT(*)::integer FROM public.barbers WHERE shop_id = p_shop_id AND is_active = true AND COALESCE(membership_status, 'active') <> 'former'),
    'on_break', (SELECT COUNT(*)::integer FROM public.staff_breaks WHERE shop_id = p_shop_id AND ended_at IS NULL),
    'outside_salon', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL AND verification_status = 'outside'),
    'pending_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE shop_id = p_shop_id AND status = 'pending'),
    'checked_out_today', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND attendance_date = CURRENT_DATE AND check_out_at IS NOT NULL)
  ) INTO v_live_counts;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_pending_approvals
  FROM (
    SELECT
      t.id, t.user_id, p.full_name AS worker_name, p.avatar_url,
      pp.professional_code AS worker_id, t.reason_category, t.details,
      t.approx_distance_m, t.requested_minutes, t.status, t.expires_at, t.created_at
    FROM public.staff_temp_access_requests t
    JOIN public.profiles p ON p.id = t.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = t.professional_id
    WHERE t.shop_id = p_shop_id AND t.status IN ('pending', 'approved')
    ORDER BY (t.status = 'pending') DESC, t.created_at DESC
    LIMIT 30
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb), '[]'::jsonb) INTO v_pending_corrections
  FROM (
    SELECT
      cr.id, cr.attendance_session_id, p.full_name AS worker_name,
      cr.requested_check_in_at, cr.requested_check_out_at, cr.reason, cr.status, cr.created_at
    FROM public.attendance_correction_requests cr
    JOIN public.profiles p ON p.id = cr.user_id
    WHERE cr.shop_id = p_shop_id AND cr.status = 'pending'
    ORDER BY cr.created_at DESC
    LIMIT 20
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT
      a.id, p.full_name AS worker_name, pp.professional_code AS worker_id,
      a.attendance_date, a.check_in_at, a.check_out_at,
      a.total_work_minutes, a.total_break_minutes,
      a.late_arrival_minutes, a.early_departure_minutes, a.overtime_minutes,
      a.verification_method, a.verification_status, a.status
    FROM public.staff_attendance_sessions a
    JOIN public.profiles p ON p.id = a.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = a.professional_id
    WHERE a.shop_id = p_shop_id
      AND a.attendance_date BETWEEN v_from AND v_to
    ORDER BY a.attendance_date DESC, a.check_in_at DESC
    LIMIT 200
  ) h;

  RETURN jsonb_build_object(
    'success', true,
    'settings', to_jsonb(v_cfg),
    'limits', jsonb_build_object(
      'min_radius_m', COALESCE(v_global.min_allowed_radius_m, 50),
      'max_radius_m', COALESCE(v_global.max_allowed_radius_m, 500),
      'max_temp_approval_minutes', COALESCE(v_global.max_temp_approval_minutes, 120),
      'allow_owner_configuration', COALESCE(v_global.allow_owner_configuration, true)
    ),
    'live', v_live_counts,
    'approvals', v_pending_approvals,
    'corrections', v_pending_corrections,
    'history', v_history
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_update_geofencing_settings(
  p_shop_id UUID,
  p_enabled BOOLEAN,
  p_allowed_radius_m INTEGER,
  p_warning_radius_m INTEGER,
  p_grace_period_minutes INTEGER,
  p_max_gps_accuracy_m INTEGER,
  p_qr_verification_enabled BOOLEAN,
  p_qr_fallback_enabled BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can update these settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.allow_owner_configuration, true) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'LOCKED_BY_ADMIN', 'message', 'Location settings are managed by platform administrators.');
  END IF;
  IF p_allowed_radius_m < COALESCE(v_global.min_allowed_radius_m, 50) OR p_allowed_radius_m > COALESCE(v_global.max_allowed_radius_m, 500) THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_RADIUS', 'message', 'Allowed radius must be within platform limits (50–500 m).');
  END IF;
  IF p_warning_radius_m < p_allowed_radius_m THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_WARNING', 'message', 'Warning radius must be greater than or equal to the allowed radius.');
  END IF;

  INSERT INTO public.salon_geofencing_settings (
    shop_id, enabled, allowed_radius_m, warning_radius_m,
    grace_period_minutes, max_gps_accuracy_m, qr_verification_enabled,
    qr_fallback_enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, p_enabled, p_allowed_radius_m, p_warning_radius_m,
    LEAST(60, GREATEST(1, p_grace_period_minutes)),
    LEAST(200, GREATEST(10, p_max_gps_accuracy_m)),
    p_qr_verification_enabled, p_qr_fallback_enabled, v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    allowed_radius_m = EXCLUDED.allowed_radius_m,
    warning_radius_m = EXCLUDED.warning_radius_m,
    grace_period_minutes = EXCLUDED.grace_period_minutes,
    max_gps_accuracy_m = EXCLUDED.max_gps_accuracy_m,
    qr_verification_enabled = EXCLUDED.qr_verification_enabled,
    qr_fallback_enabled = EXCLUDED.qr_fallback_enabled,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  RETURN jsonb_build_object('success', true, 'message', 'Location and attendance settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_workforce_control()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_global public.workforce_global_settings%ROWTYPE;
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('workforce.view')
    OR public.has_admin_permission('workforce.analytics')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  RETURN jsonb_build_object(
    'success', true,
    'can_configure', (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')),
    'settings', to_jsonb(v_global),
    'analytics', jsonb_build_object(
      'salons_with_geofencing', (SELECT COUNT(*)::integer FROM public.salon_geofencing_settings WHERE enabled = true),
      'checked_in_staff', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE check_out_at IS NULL),
      'gps_passed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'gps_failed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result IN ('outside', 'poor_accuracy', 'stale', 'mock_detected') AND created_at >= now() - interval '30 days'),
      'qr_verifications', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'qr' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'temp_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE status = 'approved' AND created_at >= now() - interval '30 days'),
      'suspicious_events', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE array_length(risk_signals, 1) > 0 AND created_at >= now() - interval '30 days'),
      'salons_missing_gps', (SELECT COUNT(*)::integer FROM public.shops WHERE status = 'approved' AND (latitude IS NULL OR longitude IS NULL))
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_workforce_global_settings(p_settings JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_allowed INTEGER;
  v_warn INTEGER;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;

  v_allowed := LEAST(500, GREATEST(50, COALESCE((p_settings->>'default_allowed_radius_m')::integer, 100)));
  v_warn := GREATEST(v_allowed, COALESCE((p_settings->>'default_warning_radius_m')::integer, 150));

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = COALESCE((p_settings->>'geofencing_enabled')::boolean, geofencing_enabled),
      default_allowed_radius_m = v_allowed,
      default_warning_radius_m = v_warn,
      default_grace_period_minutes = LEAST(60, GREATEST(1, COALESCE((p_settings->>'default_grace_period_minutes')::integer, default_grace_period_minutes))),
      max_gps_accuracy_m = LEAST(200, GREATEST(10, COALESCE((p_settings->>'max_gps_accuracy_m')::integer, max_gps_accuracy_m))),
      qr_verification_enabled = COALESCE((p_settings->>'qr_verification_enabled')::boolean, qr_verification_enabled),
      qr_validity_seconds = LEAST(300, GREATEST(30, COALESCE((p_settings->>'qr_validity_seconds')::integer, qr_validity_seconds))),
      temp_approval_enabled = COALESCE((p_settings->>'temp_approval_enabled')::boolean, temp_approval_enabled),
      max_temp_approval_minutes = LEAST(480, GREATEST(15, COALESCE((p_settings->>'max_temp_approval_minutes')::integer, max_temp_approval_minutes))),
      allow_owner_configuration = COALESCE((p_settings->>'allow_owner_configuration')::boolean, allow_owner_configuration),
      suspicious_alerts_enabled = COALESCE((p_settings->>'suspicious_alerts_enabled')::boolean, suspicious_alerts_enabled),
      location_retention_days = LEAST(365, GREATEST(7, COALESCE((p_settings->>'location_retention_days')::integer, location_retention_days))),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'WORKFORCE_SETTINGS_UPDATED', 'workforce_global_settings', '1', p_settings);

  RETURN jsonb_build_object('success', true, 'message', 'Platform workforce settings updated.');
END;
$$;

-- ============================================================================
-- 11. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.verify_staff_workplace_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_staff_workplace_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_check_in(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_in(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_check_out(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_out(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.validate_staff_operational_permission(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_staff_operational_permission(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_generate_attendance_qr(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_generate_attendance_qr(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_request_temp_access(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_request_temp_access(UUID, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_decide_temp_access(UUID, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_decide_temp_access(UUID, TEXT, INTEGER, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_attendance_summary(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_attendance_summary(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.request_attendance_correction(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_attendance_correction(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_get_workforce_dashboard(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_get_workforce_dashboard(UUID, DATE, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_workforce_control() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_workforce_control() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_workforce_global_settings(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_workforce_global_settings(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_decide_attendance_correction(
  p_correction_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_cr public.attendance_correction_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  SELECT * INTO v_cr FROM public.attendance_correction_requests WHERE id = p_correction_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Correction request not found.');
  END IF;
  IF v_cr.user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'SELF_APPROVAL_BLOCKED', 'message', 'You cannot approve your own correction.');
  END IF;
  IF NOT (public.is_shop_owner(v_cr.shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can review corrections.');
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_DECISION', 'message', 'Invalid decision.');
  END IF;

  UPDATE public.attendance_correction_requests
  SET status = p_decision,
      decision_reason = NULLIF(left(trim(COALESCE(p_reason, '')), 300), ''),
      decided_by = v_uid,
      decided_at = v_now
  WHERE id = p_correction_id;

  IF p_decision = 'approved' THEN
    UPDATE public.staff_attendance_sessions
    SET check_in_at = COALESCE(v_cr.requested_check_in_at, check_in_at),
        check_out_at = COALESCE(v_cr.requested_check_out_at, check_out_at),
        updated_at = v_now
    WHERE id = v_cr.attendance_session_id;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'ATTENDANCE_CORRECTION_' || upper(p_decision), 'attendance_correction_requests', p_correction_id::text, jsonb_build_object(
    'session_id', v_cr.attendance_session_id,
    'staff_user_id', v_cr.user_id,
    'requested_check_in_at', v_cr.requested_check_in_at,
    'requested_check_out_at', v_cr.requested_check_out_at,
    'reason', p_reason
  ));

  RETURN jsonb_build_object('success', true, 'status', p_decision);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_decide_attendance_correction(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_decide_attendance_correction(UUID, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- 20261222000001_master_location_control_and_overrides.sql
-- ============================================================================
-- Trimly Centralized Master Staff Location Restriction Switch, Feature Toggles,
-- Individual Salon Overrides, Settings Change History & Realtime Sync
-- Migration: 20261222000001_master_location_control_and_overrides.sql
--
-- Reuses: workforce_global_settings, salon_geofencing_settings, staff_attendance_sessions,
--         location_verification_events, attendance_qr_sessions, staff_temp_access_requests,
--         shops, profiles, audit_logs, admin_role_permissions.
-- Security: ONLY super_admin can toggle global master switch (geofencing_enabled) or reset
--           defaults. All errors fail closed (UI never treats errors as Master OFF).
--           Settings change history is retained even when location_audit_logs_enabled = false.
--           Customer App discovery/maps untouched. Existing attendance records preserved.

-- ============================================================================
-- 1. EXTEND workforce_global_settings WITH ALL INDIVIDUAL FEATURE SWITCHES
-- ============================================================================
ALTER TABLE public.workforce_global_settings
  ADD COLUMN IF NOT EXISTS gps_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_attendance_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS mock_location_detection_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_reverification_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS outside_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS location_audit_logs_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS default_temp_approval_minutes INTEGER NOT NULL DEFAULT 30;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workforce_global_default_temp_mins_chk'
  ) THEN
    ALTER TABLE public.workforce_global_settings
      ADD CONSTRAINT workforce_global_default_temp_mins_chk
      CHECK (default_temp_approval_minutes BETWEEN 15 AND 480);
  END IF;
END $$;

-- ============================================================================
-- 2. EXTEND salon_geofencing_settings WITH 3-STATE INDIVIDUAL SALON OVERRIDE
-- ============================================================================
ALTER TABLE public.salon_geofencing_settings
  ADD COLUMN IF NOT EXISTS override_mode TEXT NOT NULL DEFAULT 'global';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'salon_geo_override_mode_chk'
  ) THEN
    ALTER TABLE public.salon_geofencing_settings
      ADD CONSTRAINT salon_geo_override_mode_chk
      CHECK (override_mode IN ('global', 'enabled', 'disabled'));
  END IF;
END $$;

-- Backfill override_mode safely for any existing rows (preserve disabled rows)
UPDATE public.salon_geofencing_settings
SET override_mode = CASE WHEN enabled = false THEN 'disabled' ELSE 'global' END
WHERE override_mode IS NULL;

-- ============================================================================
-- 3. ALLOW MANUAL ATTENDANCE WHEN MASTER SWITCH / OVERRIDE IS OFF
-- ============================================================================
ALTER TABLE public.staff_attendance_sessions
  DROP CONSTRAINT IF EXISTS staff_attendance_sessions_verification_method_check;
ALTER TABLE public.staff_attendance_sessions
  ADD CONSTRAINT staff_attendance_sessions_verification_method_check
  CHECK (verification_method IN ('gps', 'qr', 'owner_approval', 'gps_qr', 'manual'));

ALTER TABLE public.staff_attendance_sessions
  DROP CONSTRAINT IF EXISTS staff_attendance_sessions_verification_status_check;
ALTER TABLE public.staff_attendance_sessions
  ADD CONSTRAINT staff_attendance_sessions_verification_status_check
  CHECK (verification_status IN (
    'verified', 'warning', 'outside', 'unverified', 'temp_approved',
    'missing_shop_location', 'manual', 'restriction_off'
  ));

-- ============================================================================
-- 4. IMMUTABLE ADMINISTRATIVE SETTINGS CHANGE HISTORY
--    (Always retained even when location_audit_logs_enabled = false)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.workforce_settings_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_name TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('global', 'salon')),
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  shop_name TEXT,
  setting_name TEXT NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_wf_settings_hist_created
  ON public.workforce_settings_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wf_settings_hist_shop
  ON public.workforce_settings_history(shop_id, created_at DESC)
  WHERE shop_id IS NOT NULL;

ALTER TABLE public.workforce_settings_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.workforce_settings_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.workforce_settings_history TO authenticated;

DROP POLICY IF EXISTS wf_settings_hist_read ON public.workforce_settings_history;
CREATE POLICY wf_settings_hist_read ON public.workforce_settings_history
  FOR SELECT TO authenticated USING (
    public.is_admin()
    OR public.has_admin_permission('workforce.view')
    OR public.has_admin_permission('audit.view')
    OR (shop_id IS NOT NULL AND public.is_shop_owner(shop_id))
  );

-- ============================================================================
-- 5. ENABLE SUPABASE REALTIME FOR SETTINGS TABLES (SAFE / IDEMPOTENT)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.workforce_global_settings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.salon_geofencing_settings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- ============================================================================
-- 6. EFFECTIVE WORKFORCE POLICY RESOLVER (SINGLE SOURCE OF TRUTH)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_effective_workforce_settings(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_has_cfg BOOLEAN := false;
  v_override_mode TEXT := 'global';
  v_effective_enabled BOOLEAN;
  v_effective_reason TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  IF p_shop_id IS NULL OR NOT (
    public.is_shop_staff(p_shop_id)
    OR public.is_shop_owner(p_shop_id)
    OR public.is_admin()
    OR public.has_admin_permission('workforce.view')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_MISSING');
  END IF;

  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  v_has_cfg := FOUND;
  IF v_has_cfg THEN
    v_override_mode := COALESCE(v_cfg.override_mode, CASE WHEN v_cfg.enabled = false THEN 'disabled' ELSE 'global' END);
  END IF;

  -- Global Master OFF ALWAYS overrides every individual salon override
  IF NOT COALESCE(v_global.geofencing_enabled, true) THEN
    v_effective_enabled := false;
    v_effective_reason := 'global_master_off';
  ELSIF v_override_mode = 'disabled' THEN
    v_effective_enabled := false;
    v_effective_reason := 'salon_override_disabled';
  ELSIF v_override_mode = 'enabled' THEN
    v_effective_enabled := true;
    v_effective_reason := 'salon_override_enabled';
  ELSE
    v_effective_enabled := true;
    v_effective_reason := 'global_master_on';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'global_master_enabled', COALESCE(v_global.geofencing_enabled, true),
    'override_mode', v_override_mode,
    'effective_enabled', v_effective_enabled,
    'effective_reason', v_effective_reason,
    'gps_verification_enabled', COALESCE(v_global.gps_verification_enabled, true),
    'qr_verification_enabled', COALESCE(v_global.qr_verification_enabled, true) AND (NOT v_has_cfg OR COALESCE(v_cfg.qr_verification_enabled, true)),
    'qr_fallback_enabled', CASE WHEN v_has_cfg THEN COALESCE(v_cfg.qr_fallback_enabled, false) ELSE false END,
    'auto_attendance_enabled', COALESCE(v_global.auto_attendance_enabled, true),
    'mock_location_detection_enabled', COALESCE(v_global.mock_location_detection_enabled, true),
    'temp_approval_enabled', COALESCE(v_global.temp_approval_enabled, true),
    'allow_owner_configuration', COALESCE(v_global.allow_owner_configuration, true),
    'auto_reverification_enabled', COALESCE(v_global.auto_reverification_enabled, true),
    'outside_notifications_enabled', COALESCE(v_global.outside_notifications_enabled, true),
    'location_audit_logs_enabled', COALESCE(v_global.location_audit_logs_enabled, true),
    'allowed_radius_m', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.allowed_radius_m ELSE COALESCE(v_global.default_allowed_radius_m, 100) END,
    'warning_radius_m', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.warning_radius_m ELSE COALESCE(v_global.default_warning_radius_m, 150) END,
    'grace_period_minutes', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.grace_period_minutes ELSE COALESCE(v_global.default_grace_period_minutes, 5) END,
    'max_gps_accuracy_m', CASE WHEN v_has_cfg AND COALESCE(v_global.allow_owner_configuration, true) THEN v_cfg.max_gps_accuracy_m ELSE COALESCE(v_global.max_gps_accuracy_m, 50) END,
    'recheck_interval_minutes', COALESCE(v_global.recheck_interval_minutes, 5),
    'default_temp_approval_minutes', COALESCE(v_global.default_temp_approval_minutes, 30),
    'max_temp_approval_minutes', COALESCE(v_global.max_temp_approval_minutes, 120),
    'qr_validity_seconds', COALESCE(v_global.qr_validity_seconds, 60),
    'updated_at', GREATEST(v_global.updated_at, COALESCE(v_cfg.updated_at, v_global.updated_at))
  );
END;
$$;

-- ============================================================================
-- 7. UPDATE LOCATION VERIFICATION, CHECK-IN, QR & OPERATIONAL GATE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_staff_workplace_location(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
  v_global public.workforce_global_settings%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_dist_m DOUBLE PRECISION;
  v_rounded_m INTEGER;
  v_allowed_m INTEGER;
  v_warning_m INTEGER;
  v_grace_m INTEGER;
  v_max_acc_m INTEGER;
  v_mock_on BOOLEAN;
  v_notify_on BOOLEAN;
  v_audit_on BOOLEAN;
  v_risk TEXT[] := '{}';
  v_status TEXT;
  v_event_result TEXT;
  v_message TEXT;
  v_expires TIMESTAMPTZ;
  v_grace_expires TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', COALESCE(v_eff->>'error', 'SETTINGS_ERROR'), 'message', 'Unable to load location verification settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Salon not found.');
  END IF;

  v_allowed_m := COALESCE((v_eff->>'allowed_radius_m')::integer, 100);
  v_warning_m := COALESCE((v_eff->>'warning_radius_m')::integer, 150);
  v_grace_m := COALESCE((v_eff->>'grace_period_minutes')::integer, 5);
  v_max_acc_m := COALESCE((v_eff->>'max_gps_accuracy_m')::integer, 50);
  v_mock_on := COALESCE((v_eff->>'mock_location_detection_enabled')::boolean, true);
  v_notify_on := COALESCE((v_eff->>'outside_notifications_enabled')::boolean, true);
  v_audit_on := COALESCE((v_eff->>'location_audit_logs_enabled')::boolean, true);

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'verified',
      'geofencing_disabled', true,
      'override_reason', v_eff->>'effective_reason',
      'distance_m', NULL,
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'Location restrictions are currently disabled.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'gps_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'unverified',
      'gps_disabled', true,
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'GPS verification is disabled. Please scan the Salon QR code or request owner approval.'
    );
  END IF;

  IF v_shop.latitude IS NULL OR v_shop.longitude IS NULL THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'gps', 'missing_shop_location');
    END IF;
    IF v_notify_on THEN
      INSERT INTO public.notifications (user_id, title, message, type, metadata)
      VALUES (
        v_shop.owner_id,
        'Trimly',
        'Salon location has not been configured for ' || v_shop.name || '. Please pin your salon on the map for staff GPS verification.',
        'workforce_alert',
        jsonb_build_object('event_key', 'missing_gps:' || p_shop_id::text || ':' || to_char(v_now, 'YYYY-MM-DD'), 'shop_id', p_shop_id)
      ) ON CONFLICT DO NOTHING;
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'status', 'missing_shop_location',
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'Salon location has not been configured.'
    );
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_COORDS', 'message', 'Invalid location reading. Please try again.');
  END IF;

  IF v_mock_on AND COALESCE(p_is_mocked, false) THEN
    v_risk := array_append(v_risk, 'mock_location_indicator');
  END IF;

  IF p_captured_at IS NOT NULL AND p_captured_at < v_now - make_interval(secs => COALESCE(v_global.max_location_age_seconds, 60)) THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
      VALUES (p_shop_id, v_uid, 'gps', 'stale', ROUND(COALESCE(p_accuracy_m, 0))::integer, array_append(v_risk, 'stale_gps'));
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'status', 'stale',
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'risk_signals', array_append(v_risk, 'stale_gps'),
      'message', 'Location reading is outdated. Please capture a fresh location.'
    );
  END IF;

  IF p_accuracy_m IS NOT NULL AND p_accuracy_m > v_max_acc_m THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
      VALUES (p_shop_id, v_uid, 'gps', 'poor_accuracy', ROUND(p_accuracy_m)::integer, array_append(v_risk, 'poor_accuracy'));
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'status', 'poor_accuracy',
      'accuracy_m', ROUND(p_accuracy_m)::integer,
      'max_accuracy_m', v_max_acc_m,
      'allowed_radius_m', v_allowed_m,
      'warning_radius_m', v_warning_m,
      'message', 'GPS accuracy is low. Move near a window or retry verification.'
    );
  END IF;

  v_dist_m := public.haversine_distance_meters(p_lat, p_lng, v_shop.latitude, v_shop.longitude);
  v_rounded_m := GREATEST(0, ROUND(v_dist_m)::integer);

  IF v_mock_on AND COALESCE(p_is_mocked, false) THEN
    v_status := 'unverified';
    v_event_result := 'mock_detected';
    v_message := 'Unable to verify physical location. Please use Salon QR Code or request owner approval.';
  ELSIF v_rounded_m <= v_allowed_m THEN
    v_status := 'verified';
    v_event_result := 'verified';
    v_expires := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));
    v_message := 'Location verified.';
  ELSIF v_rounded_m <= v_warning_m THEN
    v_status := 'warning';
    v_event_result := 'warning';
    v_message := 'You are near the edge of your salon zone (' || v_rounded_m || 'm).';
  ELSE
    v_status := 'outside';
    v_event_result := 'outside';
    v_message := 'You are outside your salon (' || v_rounded_m || 'm away).';
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  FOR UPDATE;

  IF FOUND THEN
    IF v_status = 'verified' THEN
      UPDATE public.staff_attendance_sessions
      SET verification_status = 'verified',
          verification_method = 'gps',
          last_distance_m = v_rounded_m,
          last_verified_at = v_now,
          verification_expires_at = v_expires,
          grace_started_at = NULL,
          outside_alert_sent_at = NULL,
          status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;
    ELSE
      v_grace_expires := COALESCE(v_sess.grace_started_at, v_now) + make_interval(mins => v_grace_m);
      UPDATE public.staff_attendance_sessions
      SET verification_status = CASE WHEN v_status = 'warning' THEN 'warning' ELSE 'outside' END,
          last_distance_m = v_rounded_m,
          grace_started_at = COALESCE(grace_started_at, v_now),
          status = CASE WHEN v_now >= v_grace_expires THEN 'outside_salon' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;

      IF v_notify_on AND v_now >= v_grace_expires AND v_sess.outside_alert_sent_at IS NULL THEN
        UPDATE public.staff_attendance_sessions SET outside_alert_sent_at = v_now WHERE id = v_sess.id;
        INSERT INTO public.notifications (user_id, title, message, type, metadata)
        VALUES (
          v_shop.owner_id,
          'Trimly',
          'A checked-in staff member appears outside ' || v_shop.name || ' (' || v_rounded_m || 'm away).',
          'workforce_alert',
          jsonb_build_object('event_key', 'outside:' || v_sess.id::text || ':' || to_char(v_now, 'YYYY-MM-DD-HH24'), 'shop_id', p_shop_id)
        ) ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  IF v_audit_on THEN
    INSERT INTO public.location_verification_events (
      shop_id, user_id, attendance_session_id, method, result, approx_distance_m, accuracy_m, risk_signals
    ) VALUES (
      p_shop_id, v_uid, v_sess.id, 'gps', v_event_result, v_rounded_m,
      CASE WHEN p_accuracy_m IS NOT NULL THEN ROUND(p_accuracy_m)::integer ELSE NULL END,
      v_risk
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'status', v_status,
    'distance_m', v_rounded_m,
    'allowed_radius_m', v_allowed_m,
    'warning_radius_m', v_warning_m,
    'grace_expires_at', v_grace_expires,
    'verification_expires_at', v_expires,
    'risk_signals', v_risk,
    'message', v_message
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_check_in(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_shop public.shops%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_eff JSONB;
  v_effective_enabled BOOLEAN;
  v_prof_id UUID;
  v_barber_id UUID;
  v_existing public.staff_attendance_sessions%ROWTYPE;
  v_verif JSONB;
  v_tz TEXT;
  v_local_date DATE;
  v_local_time TIME;
  v_late_min INTEGER := 0;
  v_sess_id UUID;
  v_approval public.staff_temp_access_requests%ROWTYPE;
  v_method TEXT := 'gps';
  v_vstatus TEXT := 'verified';
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_existing
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND check_out_at IS NULL
  LIMIT 1;
  IF FOUND THEN
    IF v_existing.shop_id = p_shop_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'ALREADY_CHECKED_IN', 'message', 'You are already checked in.', 'session_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'SHIFT_ACTIVE_ELSEWHERE', 'message', 'Please check out from your other salon before checking in here.');
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_ERROR', 'message', 'Unable to verify attendance settings. Please try again.');
  END IF;
  v_effective_enabled := COALESCE((v_eff->>'effective_enabled')::boolean, true);

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  IF NOT v_effective_enabled THEN
    -- Manual attendance allowed when Master OFF or salon override Disabled
    v_method := 'manual';
    v_vstatus := 'restriction_off';
    v_verif := jsonb_build_object('success', true, 'status', 'verified', 'distance_m', NULL);
  ELSE
    SELECT * INTO v_approval
    FROM public.staff_temp_access_requests
    WHERE shop_id = p_shop_id AND user_id = v_uid AND status = 'approved' AND expires_at > v_now
    ORDER BY expires_at DESC
    LIMIT 1;

    IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
      v_verif := public.verify_staff_workplace_location(p_shop_id, p_lat, p_lng, p_accuracy_m, p_captured_at, p_is_mocked);
    ELSIF v_approval.id IS NOT NULL THEN
      v_verif := jsonb_build_object('success', true, 'status', 'temp_approved', 'verification_expires_at', v_approval.expires_at);
    ELSE
      RETURN jsonb_build_object('success', false, 'error', 'LOCATION_REQUIRED', 'message', 'Location verification is required to check in.');
    END IF;

    IF COALESCE((v_verif->>'status'), '') NOT IN ('verified', 'temp_approved') AND v_approval.id IS NULL THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'VERIFICATION_FAILED',
        'verification', v_verif,
        'message', COALESCE(v_verif->>'message', 'You must be inside your salon to check in.')
      );
    END IF;

    v_method := CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'owner_approval' ELSE 'gps' END;
    v_vstatus := CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temp_approved' ELSE 'verified' END;
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid ORDER BY created_at ASC LIMIT 1;

  v_tz := COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata');
  v_local_date := (timezone(v_tz, v_now))::date;
  v_local_time := (timezone(v_tz, v_now))::time;

  IF v_shop.opening_time IS NOT NULL AND v_local_time > v_shop.opening_time THEN
    v_late_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_local_time - v_shop.opening_time)) / 60)::integer);
  END IF;

  INSERT INTO public.staff_attendance_sessions (
    shop_id, user_id, professional_id, barber_id, attendance_date, status,
    check_in_at, late_arrival_minutes, verification_method, verification_status,
    last_distance_m, last_verified_at, verification_expires_at, active_approval_id, approved_by
  ) VALUES (
    p_shop_id, v_uid, v_prof_id, v_barber_id, v_local_date,
    CASE WHEN v_vstatus = 'temp_approved' THEN 'temporarily_approved' ELSE 'checked_in' END,
    v_now, v_late_min, v_method, v_vstatus,
    (v_verif->>'distance_m')::integer,
    v_now,
    CASE
      WHEN NOT v_effective_enabled THEN v_now + interval '24 hours'
      ELSE COALESCE((v_verif->>'verification_expires_at')::timestamptz, v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360)))
    END,
    v_approval.id,
    v_approval.decided_by
  )
  RETURNING id INTO v_sess_id;

  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = true, membership_status = 'active'
    WHERE id = v_barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_sess_id,
    'check_in_at', v_now,
    'verification_method', v_method,
    'distance_m', (v_verif->>'distance_m')::integer,
    'message', CASE WHEN v_method = 'manual' THEN 'Checked in manually.' ELSE 'Checked in successfully.' END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_staff_operational_permission(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
  v_sess public.staff_attendance_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'UNAUTHENTICATED');
  END IF;
  IF public.is_shop_owner(p_shop_id) OR public.is_admin() THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'OWNER_OR_ADMIN');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_STAFF');
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'SETTINGS_ERROR', 'message', 'Unable to verify location policy.');
  END IF;

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', COALESCE(v_eff->>'effective_reason', 'RESTRICTION_DISABLED'));
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_CHECKED_IN', 'message', 'Please check in at your salon first.');
  END IF;

  IF v_sess.verification_expires_at IS NOT NULL AND v_sess.verification_expires_at > v_now THEN
    RETURN jsonb_build_object('allowed', true, 'reason', v_sess.verification_status, 'session_id', v_sess.id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff_temp_access_requests
    WHERE user_id = v_uid AND shop_id = p_shop_id AND status = 'approved' AND expires_at > v_now
  ) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'TEMP_APPROVED', 'session_id', v_sess.id);
  END IF;

  RETURN jsonb_build_object('allowed', false, 'reason', 'VERIFICATION_EXPIRED', 'message', 'Please verify your salon location again.');
END;
$$;

-- ============================================================================
-- 8. UPDATE ADMIN WORKFORCE CONTROL RPCs (STRICT SUPER_ADMIN MASTER SWITCH,
--    SALON OVERRIDES, RESET DEFAULTS & CHANGE HISTORY)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_get_workforce_control()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_global public.workforce_global_settings%ROWTYPE;
  v_salons JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('workforce.view')
    OR public.has_admin_permission('workforce.analytics')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  SELECT COALESCE(jsonb_agg(row_to_json(s)::jsonb), '[]'::jsonb) INTO v_salons
  FROM (
    SELECT
      sh.id,
      sh.name,
      sh.address,
      sh.status,
      (sh.latitude IS NOT NULL AND sh.longitude IS NOT NULL) AS has_gps,
      COALESCE(sg.override_mode, CASE WHEN sg.enabled = false THEN 'disabled' ELSE 'global' END) AS override_mode,
      COALESCE(sg.allowed_radius_m, v_global.default_allowed_radius_m) AS allowed_radius_m,
      COALESCE(sg.warning_radius_m, v_global.default_warning_radius_m) AS warning_radius_m,
      COALESCE(sg.qr_verification_enabled, v_global.qr_verification_enabled) AS qr_verification_enabled,
      sg.updated_at AS override_updated_at
    FROM public.shops sh
    LEFT JOIN public.salon_geofencing_settings sg ON sg.shop_id = sh.id
    ORDER BY sh.name ASC
    LIMIT 300
  ) s;

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT id, admin_id, admin_name, scope_type, shop_id, shop_name, setting_name, previous_value, new_value, reason, created_at
    FROM public.workforce_settings_history
    ORDER BY created_at DESC
    LIMIT 50
  ) h;

  RETURN jsonb_build_object(
    'success', true,
    'is_super_admin', (v_scope = 'super_admin'),
    'can_toggle_master', (v_scope = 'super_admin'),
    'can_configure', (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')),
    'settings', to_jsonb(v_global),
    'salons', v_salons,
    'history', v_history,
    'analytics', jsonb_build_object(
      'salons_with_geofencing', (
        SELECT COUNT(*)::integer FROM public.shops sh
        LEFT JOIN public.salon_geofencing_settings sg ON sg.shop_id = sh.id
        WHERE COALESCE(v_global.geofencing_enabled, true) = true
          AND COALESCE(sg.override_mode, CASE WHEN sg.enabled = false THEN 'disabled' ELSE 'global' END) <> 'disabled'
      ),
      'checked_in_staff', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE check_out_at IS NULL),
      'gps_passed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'gps_failed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result IN ('outside', 'poor_accuracy', 'stale', 'mock_detected') AND created_at >= now() - interval '30 days'),
      'qr_verifications', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'qr' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'temp_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE status = 'approved' AND created_at >= now() - interval '30 days'),
      'suspicious_events', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE array_length(risk_signals, 1) > 0 AND created_at >= now() - interval '30 days'),
      'salons_missing_gps', (SELECT COUNT(*)::integer FROM public.shops WHERE status = 'approved' AND (latitude IS NULL OR longitude IS NULL))
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_workforce_global_settings(
  p_settings JSONB,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_admin_name TEXT;
  v_old public.workforce_global_settings%ROWTYPE;
  v_new public.workforce_global_settings%ROWTYPE;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;

  SELECT * INTO v_old FROM public.workforce_global_settings WHERE id = 1 FOR UPDATE;
  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name FROM public.profiles WHERE id = v_uid;

  -- Strictly restrict Master Switch toggle to Super Admin ONLY
  IF (p_settings ? 'geofencing_enabled')
     AND (p_settings->>'geofencing_enabled')::boolean IS DISTINCT FROM v_old.geofencing_enabled
     AND v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SUPER_ADMIN_ONLY',
      'message', 'Only a Super Admin can turn the global Staff Location Restriction switch ON or OFF.'
    );
  END IF;

  v_new := v_old;
  v_new.geofencing_enabled := COALESCE((p_settings->>'geofencing_enabled')::boolean, v_old.geofencing_enabled);
  v_new.gps_verification_enabled := COALESCE((p_settings->>'gps_verification_enabled')::boolean, v_old.gps_verification_enabled);
  v_new.qr_verification_enabled := COALESCE((p_settings->>'qr_verification_enabled')::boolean, v_old.qr_verification_enabled);
  v_new.auto_attendance_enabled := COALESCE((p_settings->>'auto_attendance_enabled')::boolean, v_old.auto_attendance_enabled);
  v_new.mock_location_detection_enabled := COALESCE((p_settings->>'mock_location_detection_enabled')::boolean, v_old.mock_location_detection_enabled);
  v_new.temp_approval_enabled := COALESCE((p_settings->>'temp_approval_enabled')::boolean, v_old.temp_approval_enabled);
  v_new.allow_owner_configuration := COALESCE((p_settings->>'allow_owner_configuration')::boolean, v_old.allow_owner_configuration);
  v_new.auto_reverification_enabled := COALESCE((p_settings->>'auto_reverification_enabled')::boolean, v_old.auto_reverification_enabled);
  v_new.outside_notifications_enabled := COALESCE((p_settings->>'outside_notifications_enabled')::boolean, v_old.outside_notifications_enabled);
  v_new.location_audit_logs_enabled := COALESCE((p_settings->>'location_audit_logs_enabled')::boolean, v_old.location_audit_logs_enabled);
  v_new.suspicious_alerts_enabled := COALESCE((p_settings->>'suspicious_alerts_enabled')::boolean, v_old.suspicious_alerts_enabled);
  v_new.default_allowed_radius_m := LEAST(500, GREATEST(50, COALESCE((p_settings->>'default_allowed_radius_m')::integer, v_old.default_allowed_radius_m)));
  v_new.default_warning_radius_m := GREATEST(v_new.default_allowed_radius_m, COALESCE((p_settings->>'default_warning_radius_m')::integer, v_old.default_warning_radius_m));
  v_new.default_grace_period_minutes := LEAST(60, GREATEST(1, COALESCE((p_settings->>'default_grace_period_minutes')::integer, v_old.default_grace_period_minutes)));
  v_new.max_gps_accuracy_m := LEAST(200, GREATEST(10, COALESCE((p_settings->>'max_gps_accuracy_m')::integer, v_old.max_gps_accuracy_m)));
  v_new.recheck_interval_minutes := LEAST(60, GREATEST(1, COALESCE((p_settings->>'recheck_interval_minutes')::integer, v_old.recheck_interval_minutes)));
  v_new.default_temp_approval_minutes := LEAST(480, GREATEST(15, COALESCE((p_settings->>'default_temp_approval_minutes')::integer, v_old.default_temp_approval_minutes)));
  v_new.max_temp_approval_minutes := GREATEST(v_new.default_temp_approval_minutes, LEAST(480, GREATEST(15, COALESCE((p_settings->>'max_temp_approval_minutes')::integer, v_old.max_temp_approval_minutes))));
  v_new.qr_validity_seconds := LEAST(300, GREATEST(30, COALESCE((p_settings->>'qr_validity_seconds')::integer, v_old.qr_validity_seconds)));
  v_new.location_retention_days := LEAST(365, GREATEST(7, COALESCE((p_settings->>'location_retention_days')::integer, v_old.location_retention_days)));

  -- Prevent invalid configuration: restriction ON without any verification method
  IF v_new.geofencing_enabled AND NOT v_new.gps_verification_enabled AND NOT v_new.qr_verification_enabled THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NO_VERIFICATION_METHOD',
      'message', 'Enable at least GPS verification or Dynamic QR verification before enabling Staff Location Restriction.'
    );
  END IF;

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = v_new.geofencing_enabled,
      gps_verification_enabled = v_new.gps_verification_enabled,
      qr_verification_enabled = v_new.qr_verification_enabled,
      auto_attendance_enabled = v_new.auto_attendance_enabled,
      mock_location_detection_enabled = v_new.mock_location_detection_enabled,
      temp_approval_enabled = v_new.temp_approval_enabled,
      allow_owner_configuration = v_new.allow_owner_configuration,
      auto_reverification_enabled = v_new.auto_reverification_enabled,
      outside_notifications_enabled = v_new.outside_notifications_enabled,
      location_audit_logs_enabled = v_new.location_audit_logs_enabled,
      suspicious_alerts_enabled = v_new.suspicious_alerts_enabled,
      default_allowed_radius_m = v_new.default_allowed_radius_m,
      default_warning_radius_m = v_new.default_warning_radius_m,
      default_grace_period_minutes = v_new.default_grace_period_minutes,
      max_gps_accuracy_m = v_new.max_gps_accuracy_m,
      recheck_interval_minutes = v_new.recheck_interval_minutes,
      default_temp_approval_minutes = v_new.default_temp_approval_minutes,
      max_temp_approval_minutes = v_new.max_temp_approval_minutes,
      qr_validity_seconds = v_new.qr_validity_seconds,
      location_retention_days = v_new.location_retention_days,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  -- Record every changed setting in immutable history (ignores location_audit_logs_enabled)
  IF v_new.geofencing_enabled IS DISTINCT FROM v_old.geofencing_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Enable Staff Location Restriction', v_old.geofencing_enabled::text, v_new.geofencing_enabled::text, v_reason);
  END IF;
  IF v_new.gps_verification_enabled IS DISTINCT FROM v_old.gps_verification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'GPS Verification', v_old.gps_verification_enabled::text, v_new.gps_verification_enabled::text, v_reason);
  END IF;
  IF v_new.qr_verification_enabled IS DISTINCT FROM v_old.qr_verification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Dynamic QR Verification', v_old.qr_verification_enabled::text, v_new.qr_verification_enabled::text, v_reason);
  END IF;
  IF v_new.auto_attendance_enabled IS DISTINCT FROM v_old.auto_attendance_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Automatic Attendance', v_old.auto_attendance_enabled::text, v_new.auto_attendance_enabled::text, v_reason);
  END IF;
  IF v_new.mock_location_detection_enabled IS DISTINCT FROM v_old.mock_location_detection_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Mock Location Detection', v_old.mock_location_detection_enabled::text, v_new.mock_location_detection_enabled::text, v_reason);
  END IF;
  IF v_new.temp_approval_enabled IS DISTINCT FROM v_old.temp_approval_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Emergency Approval', v_old.temp_approval_enabled::text, v_new.temp_approval_enabled::text, v_reason);
  END IF;
  IF v_new.allow_owner_configuration IS DISTINCT FROM v_old.allow_owner_configuration THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Location Customization', v_old.allow_owner_configuration::text, v_new.allow_owner_configuration::text, v_reason);
  END IF;
  IF v_new.auto_reverification_enabled IS DISTINCT FROM v_old.auto_reverification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Automatic Location Reverification', v_old.auto_reverification_enabled::text, v_new.auto_reverification_enabled::text, v_reason);
  END IF;
  IF v_new.outside_notifications_enabled IS DISTINCT FROM v_old.outside_notifications_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Outside Salon Notifications', v_old.outside_notifications_enabled::text, v_new.outside_notifications_enabled::text, v_reason);
  END IF;
  IF v_new.location_audit_logs_enabled IS DISTINCT FROM v_old.location_audit_logs_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Location Verification Audit Logs', v_old.location_audit_logs_enabled::text, v_new.location_audit_logs_enabled::text, v_reason);
  END IF;
  IF v_new.default_allowed_radius_m IS DISTINCT FROM v_old.default_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Allowed Radius (m)', v_old.default_allowed_radius_m::text, v_new.default_allowed_radius_m::text, v_reason);
  END IF;
  IF v_new.default_warning_radius_m IS DISTINCT FROM v_old.default_warning_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Warning Radius (m)', v_old.default_warning_radius_m::text, v_new.default_warning_radius_m::text, v_reason);
  END IF;
  IF v_new.default_grace_period_minutes IS DISTINCT FROM v_old.default_grace_period_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Grace Period (min)', v_old.default_grace_period_minutes::text, v_new.default_grace_period_minutes::text, v_reason);
  END IF;
  IF v_new.max_gps_accuracy_m IS DISTINCT FROM v_old.max_gps_accuracy_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'GPS Accuracy Threshold (m)', v_old.max_gps_accuracy_m::text, v_new.max_gps_accuracy_m::text, v_reason);
  END IF;
  IF v_new.recheck_interval_minutes IS DISTINCT FROM v_old.recheck_interval_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Reverification Interval (min)', v_old.recheck_interval_minutes::text, v_new.recheck_interval_minutes::text, v_reason);
  END IF;
  IF v_new.default_temp_approval_minutes IS DISTINCT FROM v_old.default_temp_approval_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Temporary Approval Duration (min)', v_old.default_temp_approval_minutes::text, v_new.default_temp_approval_minutes::text, v_reason);
  END IF;
  IF v_new.qr_validity_seconds IS DISTINCT FROM v_old.qr_validity_seconds THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'QR Expiration (sec)', v_old.qr_validity_seconds::text, v_new.qr_validity_seconds::text, v_reason);
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'WORKFORCE_SETTINGS_UPDATED', 'workforce_global_settings', '1', jsonb_build_object('settings', p_settings, 'reason', v_reason));

  RETURN jsonb_build_object('success', true, 'message', 'Location & attendance settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_salon_location_override(
  p_shop_id UUID,
  p_override_mode TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_admin_name TEXT;
  v_shop_name TEXT;
  v_old_mode TEXT := 'global';
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;
  IF p_override_mode NOT IN ('global', 'enabled', 'disabled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_MODE', 'message', 'Override mode must be global, enabled, or disabled.');
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Salon not found.');
  END IF;

  SELECT COALESCE(override_mode, CASE WHEN enabled = false THEN 'disabled' ELSE 'global' END)
  INTO v_old_mode
  FROM public.salon_geofencing_settings
  WHERE shop_id = p_shop_id;
  v_old_mode := COALESCE(v_old_mode, 'global');

  INSERT INTO public.salon_geofencing_settings (
    shop_id, override_mode, enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, p_override_mode, (p_override_mode <> 'disabled'), v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    override_mode = EXCLUDED.override_mode,
    enabled = (EXCLUDED.override_mode <> 'disabled'),
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name FROM public.profiles WHERE id = v_uid;

  IF v_old_mode IS DISTINCT FROM p_override_mode THEN
    INSERT INTO public.workforce_settings_history (
      admin_id, admin_name, scope_type, shop_id, shop_name, setting_name, previous_value, new_value, reason
    ) VALUES (
      v_uid, v_admin_name, 'salon', p_shop_id, v_shop_name, 'Salon Location Restriction', v_old_mode, p_override_mode, v_reason
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'override_mode', p_override_mode, 'message', 'Salon override updated.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_workforce_defaults(p_reason TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only a Super Admin can reset workforce settings to defaults.');
  END IF;

  RETURN public.admin_update_workforce_global_settings(
    jsonb_build_object(
      'geofencing_enabled', true,
      'gps_verification_enabled', true,
      'qr_verification_enabled', true,
      'auto_attendance_enabled', true,
      'mock_location_detection_enabled', true,
      'temp_approval_enabled', true,
      'allow_owner_configuration', true,
      'auto_reverification_enabled', true,
      'outside_notifications_enabled', true,
      'location_audit_logs_enabled', true,
      'suspicious_alerts_enabled', true,
      'default_allowed_radius_m', 100,
      'default_warning_radius_m', 150,
      'default_grace_period_minutes', 5,
      'max_gps_accuracy_m', 50,
      'recheck_interval_minutes', 5,
      'default_temp_approval_minutes', 30,
      'max_temp_approval_minutes', 120,
      'qr_validity_seconds', 60,
      'location_retention_days', 30
    ),
    COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Reset to platform defaults')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_update_geofencing_settings(
  p_shop_id UUID,
  p_enabled BOOLEAN,
  p_allowed_radius_m INTEGER,
  p_warning_radius_m INTEGER,
  p_grace_period_minutes INTEGER,
  p_max_gps_accuracy_m INTEGER,
  p_qr_verification_enabled BOOLEAN,
  p_qr_fallback_enabled BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_shop_name TEXT;
  v_old_mode TEXT := 'global';
  v_new_mode TEXT;
  v_actor_name TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can update these settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.geofencing_enabled, true) AND p_enabled AND NOT public.is_admin() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'GLOBAL_MASTER_OFF',
      'message', 'Staff location restriction is currently turned OFF globally by Trimly Super Admin.'
    );
  END IF;
  IF NOT COALESCE(v_global.allow_owner_configuration, true) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'LOCKED_BY_ADMIN', 'message', 'Location settings are managed by platform administrators.');
  END IF;
  IF p_allowed_radius_m < COALESCE(v_global.min_allowed_radius_m, 50) OR p_allowed_radius_m > COALESCE(v_global.max_allowed_radius_m, 500) THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_RADIUS', 'message', 'Allowed radius must be within platform limits (50–500 m).');
  END IF;
  IF p_warning_radius_m < p_allowed_radius_m THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_WARNING', 'message', 'Warning radius must be greater than or equal to the allowed radius.');
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  SELECT COALESCE(override_mode, CASE WHEN enabled = false THEN 'disabled' ELSE 'global' END)
  INTO v_old_mode FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  v_old_mode := COALESCE(v_old_mode, 'global');
  v_new_mode := CASE WHEN p_enabled THEN 'enabled' ELSE 'disabled' END;

  INSERT INTO public.salon_geofencing_settings (
    shop_id, override_mode, enabled, allowed_radius_m, warning_radius_m,
    grace_period_minutes, max_gps_accuracy_m, qr_verification_enabled,
    qr_fallback_enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, v_new_mode, p_enabled, p_allowed_radius_m, p_warning_radius_m,
    LEAST(60, GREATEST(1, p_grace_period_minutes)),
    LEAST(200, GREATEST(10, p_max_gps_accuracy_m)),
    p_qr_verification_enabled, p_qr_fallback_enabled, v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    override_mode = EXCLUDED.override_mode,
    enabled = EXCLUDED.enabled,
    allowed_radius_m = EXCLUDED.allowed_radius_m,
    warning_radius_m = EXCLUDED.warning_radius_m,
    grace_period_minutes = EXCLUDED.grace_period_minutes,
    max_gps_accuracy_m = EXCLUDED.max_gps_accuracy_m,
    qr_verification_enabled = EXCLUDED.qr_verification_enabled,
    qr_fallback_enabled = EXCLUDED.qr_fallback_enabled,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Owner') INTO v_actor_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.workforce_settings_history (
    admin_id, admin_name, scope_type, shop_id, shop_name, setting_name, previous_value, new_value, reason
  ) VALUES (
    v_uid, v_actor_name, 'salon', p_shop_id, v_shop_name, 'Owner Salon Geofence Update',
    v_old_mode, v_new_mode || ' (' || p_allowed_radius_m || 'm/' || p_warning_radius_m || 'm)', 'Updated from Owner App'
  );

  RETURN jsonb_build_object('success', true, 'message', 'Location and attendance settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_get_workforce_dashboard(
  p_shop_id UUID,
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_eff JSONB;
  v_from DATE := COALESCE(p_date_from, CURRENT_DATE - 7);
  v_to DATE := COALESCE(p_date_to, CURRENT_DATE);
  v_pending_approvals JSONB := '[]'::jsonb;
  v_pending_corrections JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_live_counts JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT FOUND THEN
    v_cfg.shop_id := p_shop_id;
    v_cfg.override_mode := 'global';
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.recheck_interval_minutes := COALESCE(v_global.recheck_interval_minutes, 5);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);

  SELECT jsonb_build_object(
    'total_staff', (SELECT COUNT(*)::integer FROM public.shop_staff WHERE shop_id = p_shop_id),
    'checked_in', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL),
    'available', (SELECT COUNT(*)::integer FROM public.barbers WHERE shop_id = p_shop_id AND is_active = true AND COALESCE(membership_status, 'active') <> 'former'),
    'on_break', (SELECT COUNT(*)::integer FROM public.staff_breaks WHERE shop_id = p_shop_id AND ended_at IS NULL),
    'outside_salon', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL AND verification_status = 'outside'),
    'pending_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE shop_id = p_shop_id AND status = 'pending'),
    'checked_out_today', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND attendance_date = CURRENT_DATE AND check_out_at IS NOT NULL)
  ) INTO v_live_counts;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_pending_approvals
  FROM (
    SELECT
      t.id, t.user_id, p.full_name AS worker_name, p.avatar_url,
      pp.professional_code AS worker_id, t.reason_category, t.details,
      t.approx_distance_m, t.requested_minutes, t.status, t.expires_at, t.created_at
    FROM public.staff_temp_access_requests t
    JOIN public.profiles p ON p.id = t.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = t.professional_id
    WHERE t.shop_id = p_shop_id AND t.status IN ('pending', 'approved')
    ORDER BY (t.status = 'pending') DESC, t.created_at DESC
    LIMIT 30
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb), '[]'::jsonb) INTO v_pending_corrections
  FROM (
    SELECT
      cr.id, cr.attendance_session_id, p.full_name AS worker_name,
      cr.requested_check_in_at, cr.requested_check_out_at, cr.reason, cr.status, cr.created_at
    FROM public.attendance_correction_requests cr
    JOIN public.profiles p ON p.id = cr.user_id
    WHERE cr.shop_id = p_shop_id AND cr.status = 'pending'
    ORDER BY cr.created_at DESC
    LIMIT 20
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT
      a.id, p.full_name AS worker_name, pp.professional_code AS worker_id,
      a.attendance_date, a.check_in_at, a.check_out_at,
      a.total_work_minutes, a.total_break_minutes,
      a.late_arrival_minutes, a.early_departure_minutes, a.overtime_minutes,
      a.verification_method, a.verification_status, a.status
    FROM public.staff_attendance_sessions a
    JOIN public.profiles p ON p.id = a.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = a.professional_id
    WHERE a.shop_id = p_shop_id
      AND a.attendance_date BETWEEN v_from AND v_to
    ORDER BY a.attendance_date DESC, a.check_in_at DESC
    LIMIT 200
  ) h;

  RETURN jsonb_build_object(
    'success', true,
    'settings', to_jsonb(v_cfg),
    'effective', v_eff,
    'limits', jsonb_build_object(
      'min_radius_m', COALESCE(v_global.min_allowed_radius_m, 50),
      'max_radius_m', COALESCE(v_global.max_allowed_radius_m, 500),
      'max_temp_approval_minutes', COALESCE(v_global.max_temp_approval_minutes, 120),
      'allow_owner_configuration', COALESCE(v_global.allow_owner_configuration, true),
      'global_master_enabled', COALESCE(v_global.geofencing_enabled, true)
    ),
    'live', v_live_counts,
    'approvals', v_pending_approvals,
    'corrections', v_pending_corrections,
    'history', v_history
  );
END;
$$;

-- ============================================================================
-- 9. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.get_effective_workforce_settings(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_effective_workforce_settings(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_salon_location_override(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_salon_location_override(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_workforce_defaults(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_workforce_defaults(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_generate_attendance_qr(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
  v_global public.workforce_global_settings%ROWTYPE;
  v_token TEXT;
  v_hash TEXT;
  v_exp TIMESTAMPTZ;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can generate this QR.');
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF NOT COALESCE((v_eff->>'global_master_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'MASTER_OFF', 'message', 'Staff location restriction is currently turned OFF globally.');
  END IF;
  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'Dynamic QR verification is currently disabled.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  UPDATE public.attendance_qr_sessions
  SET revoked_at = v_now
  WHERE shop_id = p_shop_id AND revoked_at IS NULL;

  v_token := 'TRATT-' || upper(encode(gen_random_bytes(12), 'hex'));
  v_hash := encode(digest(v_token, 'sha256'), 'hex');
  v_exp := v_now + make_interval(secs => COALESCE(v_global.qr_validity_seconds, 60));

  INSERT INTO public.attendance_qr_sessions (shop_id, token_hash, created_by, expires_at)
  VALUES (p_shop_id, v_hash, v_uid, v_exp)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'success', true,
    'qr_session_id', v_id,
    'token', v_token,
    'expires_at', v_exp,
    'validity_seconds', COALESCE(v_global.qr_validity_seconds, 60)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_redeem_attendance_qr(
  p_shop_id UUID,
  p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
  v_audit_on BOOLEAN := true;
  v_hash TEXT := encode(digest(trim(COALESCE(p_token, '')), 'sha256'), 'hex');
  v_qr public.attendance_qr_sessions%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_exp TIMESTAMPTZ;
  v_shop public.shops%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'This QR code is not for your assigned salon.');
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_ERROR', 'message', 'Unable to verify location settings.');
  END IF;
  v_audit_on := COALESCE((v_eff->>'location_audit_logs_enabled')::boolean, true);

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', true, 'message', 'Location restrictions are disabled. QR verification is not required.');
  END IF;
  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'QR verification is currently disabled.');
  END IF;

  SELECT * INTO v_qr
  FROM public.attendance_qr_sessions
  WHERE shop_id = p_shop_id AND token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND OR v_qr.revoked_at IS NOT NULL THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'QR_INVALID', 'message', 'Invalid or revoked salon QR code.');
  END IF;

  IF v_qr.expires_at <= v_now THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_expired');
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'QR_EXPIRED', 'message', 'This QR code has expired. Please scan the latest code.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance_qr_redemptions WHERE qr_session_id = v_qr.id AND user_id = v_uid) THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_duplicate');
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'QR_DUPLICATE', 'message', 'You have already redeemed this QR code.');
  END IF;

  INSERT INTO public.attendance_qr_redemptions (qr_session_id, shop_id, user_id)
  VALUES (v_qr.id, p_shop_id, v_uid);

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_exp := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.staff_attendance_sessions
    SET verification_method = CASE WHEN verification_method = 'gps' THEN 'gps_qr' ELSE 'qr' END,
        verification_status = 'verified',
        last_verified_at = v_now,
        verification_expires_at = v_exp,
        grace_started_at = NULL,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
        updated_at = v_now
    WHERE id = v_sess.id;
  ELSE
    SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
    v_prof_id := public.ensure_professional_profile_for_user(v_uid);
    SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid LIMIT 1;

    INSERT INTO public.staff_attendance_sessions (
      shop_id, user_id, professional_id, barber_id, attendance_date,
      status, check_in_at, verification_method, verification_status,
      last_verified_at, verification_expires_at
    ) VALUES (
      p_shop_id, v_uid, v_prof_id, v_barber_id,
      (timezone(COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata'), v_now))::date,
      'checked_in', v_now, 'qr', 'verified', v_now, v_exp
    );
  END IF;

  IF v_audit_on THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, attendance_session_id, method, result)
    VALUES (p_shop_id, v_uid, v_sess.id, 'qr', 'verified');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'verification_expires_at', v_exp,
    'message', 'Salon QR verified successfully.'
  );
END;
$$;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- 20261222000002_expand_geofence_limits_and_owner_bounds.sql
-- ============================================================================
-- Trimly Flexible Geofencing Limits (10m–10km Allowed, 10m–15km Warning),
-- Independent Owner Min/Max Bounds, and Independent Master Switch Toggle
-- Migration: 20261222000002_expand_geofence_limits_and_owner_bounds.sql
--
-- Updates ONLY constraints and RPC validations; preserves all existing settings,
-- salon overrides, audit history, and attendance records.

-- ============================================================================
-- 1. DROP OLD 500m / RESTRICTIVE CHECK CONSTRAINTS & APPLY FLEXIBLE RANGES
-- ============================================================================
DO $$
DECLARE
  r RECORD;
BEGIN
  -- Safely drop existing auto-named CHECK constraints on workforce_global_settings
  -- that reference the old 500m/30s/10m/1m limits, keeping id = 1 check intact.
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.workforce_global_settings'::regclass
      AND contype = 'c'
      AND conname NOT IN ('workforce_global_settings_id_check')
      AND pg_get_constraintdef(oid) ~ '(default_allowed_radius_m|min_allowed_radius_m|max_allowed_radius_m|default_warning_radius_m|default_grace_period_minutes|max_gps_accuracy_m|recheck_interval_minutes|qr_validity_seconds)'
  LOOP
    EXECUTE format('ALTER TABLE public.workforce_global_settings DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.salon_geofencing_settings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~ '(allowed_radius_m|warning_radius_m|grace_period_minutes|max_gps_accuracy_m|recheck_interval_minutes)'
  LOOP
    EXECUTE format('ALTER TABLE public.salon_geofencing_settings DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.workforce_global_settings
  ADD CONSTRAINT wf_global_allowed_radius_chk
    CHECK (default_allowed_radius_m BETWEEN 10 AND 10000),
  ADD CONSTRAINT wf_global_min_radius_chk
    CHECK (min_allowed_radius_m BETWEEN 10 AND 10000),
  ADD CONSTRAINT wf_global_max_radius_chk
    CHECK (max_allowed_radius_m BETWEEN 10 AND 10000 AND max_allowed_radius_m >= min_allowed_radius_m),
  ADD CONSTRAINT wf_global_warning_radius_chk
    CHECK (default_warning_radius_m BETWEEN 10 AND 15000 AND default_warning_radius_m >= default_allowed_radius_m),
  ADD CONSTRAINT wf_global_grace_period_chk
    CHECK (default_grace_period_minutes BETWEEN 0 AND 60),
  ADD CONSTRAINT wf_global_gps_accuracy_chk
    CHECK (max_gps_accuracy_m BETWEEN 5 AND 200),
  ADD CONSTRAINT wf_global_recheck_interval_chk
    CHECK (recheck_interval_minutes BETWEEN 1 AND 120),
  ADD CONSTRAINT wf_global_qr_validity_chk
    CHECK (qr_validity_seconds BETWEEN 15 AND 600);

ALTER TABLE public.salon_geofencing_settings
  ADD CONSTRAINT salon_geo_allowed_radius_chk
    CHECK (allowed_radius_m BETWEEN 10 AND 10000),
  ADD CONSTRAINT salon_geo_warning_radius_chk
    CHECK (warning_radius_m BETWEEN 10 AND 15000 AND warning_radius_m >= allowed_radius_m),
  ADD CONSTRAINT salon_geo_grace_period_chk
    CHECK (grace_period_minutes BETWEEN 0 AND 60),
  ADD CONSTRAINT salon_geo_gps_accuracy_chk
    CHECK (max_gps_accuracy_m BETWEEN 5 AND 200),
  ADD CONSTRAINT salon_geo_recheck_interval_chk
    CHECK (recheck_interval_minutes BETWEEN 1 AND 120);

-- ============================================================================
-- 2. INDEPENDENT MASTER SWITCH RPC (NEVER BLOCKED BY UNSAVED DRAFT RADII)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_set_master_location_switch(
  p_enabled BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_old public.workforce_global_settings%ROWTYPE;
  v_admin_name TEXT;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SUPER_ADMIN_ONLY',
      'message', 'Only a Super Admin can turn the global Staff Location Restriction switch ON or OFF.'
    );
  END IF;

  SELECT * INTO v_old FROM public.workforce_global_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SETTINGS_MISSING', 'message', 'Global settings record not found.');
  END IF;

  -- When enabling, require at least one saved verification method
  IF p_enabled AND NOT v_old.gps_verification_enabled AND NOT v_old.qr_verification_enabled THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NO_VERIFICATION_METHOD',
      'message', 'Enable at least GPS Verification or Dynamic QR Verification before enabling Staff Location Restriction.'
    );
  END IF;

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = p_enabled,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  IF v_old.geofencing_enabled IS DISTINCT FROM p_enabled THEN
    SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name
    FROM public.profiles WHERE id = v_uid;

    INSERT INTO public.workforce_settings_history (
      admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason
    ) VALUES (
      v_uid, v_admin_name, 'global', 'Enable Staff Location Restriction',
      v_old.geofencing_enabled::text, p_enabled::text,
      COALESCE(v_reason, CASE WHEN p_enabled THEN 'Master switch enabled' ELSE 'Master switch disabled' END)
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'geofencing_enabled', p_enabled,
    'message', CASE WHEN p_enabled THEN 'Staff location restriction enabled.' ELSE 'Staff location restriction disabled globally.' END
  );
END;
$$;

-- ============================================================================
-- 3. UPDATED admin_update_workforce_global_settings (STRICT VALIDATION, NO 500m CAP)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_update_workforce_global_settings(
  p_settings JSONB,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_admin_name TEXT;
  v_old public.workforce_global_settings%ROWTYPE;
  v_new public.workforce_global_settings%ROWTYPE;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;

  SELECT * INTO v_old FROM public.workforce_global_settings WHERE id = 1 FOR UPDATE;
  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_admin_name FROM public.profiles WHERE id = v_uid;

  IF (p_settings ? 'geofencing_enabled')
     AND (p_settings->>'geofencing_enabled')::boolean IS DISTINCT FROM v_old.geofencing_enabled
     AND v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SUPER_ADMIN_ONLY',
      'message', 'Only a Super Admin can turn the global Staff Location Restriction switch ON or OFF.'
    );
  END IF;

  -- If turning master switch OFF, preserve all previously saved valid settings cleanly
  IF (p_settings ? 'geofencing_enabled') AND (p_settings->>'geofencing_enabled')::boolean = false THEN
    RETURN public.admin_set_master_location_switch(false, v_reason);
  END IF;

  v_new := v_old;
  v_new.geofencing_enabled := COALESCE((p_settings->>'geofencing_enabled')::boolean, v_old.geofencing_enabled);
  v_new.gps_verification_enabled := COALESCE((p_settings->>'gps_verification_enabled')::boolean, v_old.gps_verification_enabled);
  v_new.qr_verification_enabled := COALESCE((p_settings->>'qr_verification_enabled')::boolean, v_old.qr_verification_enabled);
  v_new.auto_attendance_enabled := COALESCE((p_settings->>'auto_attendance_enabled')::boolean, v_old.auto_attendance_enabled);
  v_new.mock_location_detection_enabled := COALESCE((p_settings->>'mock_location_detection_enabled')::boolean, v_old.mock_location_detection_enabled);
  v_new.temp_approval_enabled := COALESCE((p_settings->>'temp_approval_enabled')::boolean, v_old.temp_approval_enabled);
  v_new.allow_owner_configuration := COALESCE((p_settings->>'allow_owner_configuration')::boolean, v_old.allow_owner_configuration);
  v_new.auto_reverification_enabled := COALESCE((p_settings->>'auto_reverification_enabled')::boolean, v_old.auto_reverification_enabled);
  v_new.outside_notifications_enabled := COALESCE((p_settings->>'outside_notifications_enabled')::boolean, v_old.outside_notifications_enabled);
  v_new.location_audit_logs_enabled := COALESCE((p_settings->>'location_audit_logs_enabled')::boolean, v_old.location_audit_logs_enabled);
  v_new.suspicious_alerts_enabled := COALESCE((p_settings->>'suspicious_alerts_enabled')::boolean, v_old.suspicious_alerts_enabled);

  v_new.default_allowed_radius_m := COALESCE((p_settings->>'default_allowed_radius_m')::integer, v_old.default_allowed_radius_m);
  v_new.default_warning_radius_m := COALESCE((p_settings->>'default_warning_radius_m')::integer, v_old.default_warning_radius_m);
  v_new.min_allowed_radius_m := COALESCE((p_settings->>'min_allowed_radius_m')::integer, v_old.min_allowed_radius_m);
  v_new.max_allowed_radius_m := COALESCE((p_settings->>'max_allowed_radius_m')::integer, v_old.max_allowed_radius_m);
  v_new.default_grace_period_minutes := COALESCE((p_settings->>'default_grace_period_minutes')::integer, v_old.default_grace_period_minutes);
  v_new.max_gps_accuracy_m := COALESCE((p_settings->>'max_gps_accuracy_m')::integer, v_old.max_gps_accuracy_m);
  v_new.recheck_interval_minutes := COALESCE((p_settings->>'recheck_interval_minutes')::integer, v_old.recheck_interval_minutes);
  v_new.default_temp_approval_minutes := COALESCE((p_settings->>'default_temp_approval_minutes')::integer, v_old.default_temp_approval_minutes);
  v_new.max_temp_approval_minutes := COALESCE((p_settings->>'max_temp_approval_minutes')::integer, v_old.max_temp_approval_minutes);
  v_new.qr_validity_seconds := COALESCE((p_settings->>'qr_validity_seconds')::integer, v_old.qr_validity_seconds);
  v_new.location_retention_days := COALESCE((p_settings->>'location_retention_days')::integer, v_old.location_retention_days);

  -- Explicit validation errors (never silently clamp bad inputs!)
  IF v_new.geofencing_enabled AND NOT v_new.gps_verification_enabled AND NOT v_new.qr_verification_enabled THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NO_VERIFICATION_METHOD',
      'message', 'Enable at least GPS verification or Dynamic QR verification before enabling Staff Location Restriction.'
    );
  END IF;

  IF v_new.default_allowed_radius_m < 10 OR v_new.default_allowed_radius_m > 10000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_ALLOWED_RADIUS',
      'message', 'Allowed radius must be between 10 and 10,000 metres (10 km).'
    );
  END IF;

  IF v_new.default_warning_radius_m < 10 OR v_new.default_warning_radius_m > 15000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_WARNING_RADIUS',
      'message', 'Warning radius must be between 10 and 15,000 metres (15 km).'
    );
  END IF;

  IF v_new.default_warning_radius_m < v_new.default_allowed_radius_m THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'WARNING_BELOW_ALLOWED',
      'message', 'Warning radius must be greater than or equal to the allowed radius.'
    );
  END IF;

  IF v_new.min_allowed_radius_m < 10 OR v_new.min_allowed_radius_m > 10000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_OWNER_MIN_RADIUS',
      'message', 'Owner minimum radius limit must be between 10 and 10,000 metres.'
    );
  END IF;

  IF v_new.max_allowed_radius_m < v_new.min_allowed_radius_m OR v_new.max_allowed_radius_m > 10000 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_OWNER_MAX_RADIUS',
      'message', 'Owner maximum radius limit must be between the owner minimum and 10,000 metres.'
    );
  END IF;

  IF v_new.default_grace_period_minutes < 0 OR v_new.default_grace_period_minutes > 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GRACE_PERIOD', 'message', 'Grace period must be between 0 and 60 minutes.');
  END IF;

  IF v_new.max_gps_accuracy_m < 5 OR v_new.max_gps_accuracy_m > 200 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GPS_ACCURACY', 'message', 'GPS accuracy threshold must be between 5 and 200 metres.');
  END IF;

  IF v_new.recheck_interval_minutes < 1 OR v_new.recheck_interval_minutes > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_RECHECK_INTERVAL', 'message', 'Reverification interval must be between 1 and 120 minutes.');
  END IF;

  IF v_new.qr_validity_seconds < 15 OR v_new.qr_validity_seconds > 600 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_QR_EXPIRATION', 'message', 'QR expiration must be between 15 and 600 seconds.');
  END IF;

  v_new.default_temp_approval_minutes := LEAST(480, GREATEST(15, v_new.default_temp_approval_minutes));
  v_new.max_temp_approval_minutes := GREATEST(v_new.default_temp_approval_minutes, LEAST(480, v_new.max_temp_approval_minutes));
  v_new.location_retention_days := LEAST(365, GREATEST(7, v_new.location_retention_days));

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = v_new.geofencing_enabled,
      gps_verification_enabled = v_new.gps_verification_enabled,
      qr_verification_enabled = v_new.qr_verification_enabled,
      auto_attendance_enabled = v_new.auto_attendance_enabled,
      mock_location_detection_enabled = v_new.mock_location_detection_enabled,
      temp_approval_enabled = v_new.temp_approval_enabled,
      allow_owner_configuration = v_new.allow_owner_configuration,
      auto_reverification_enabled = v_new.auto_reverification_enabled,
      outside_notifications_enabled = v_new.outside_notifications_enabled,
      location_audit_logs_enabled = v_new.location_audit_logs_enabled,
      suspicious_alerts_enabled = v_new.suspicious_alerts_enabled,
      default_allowed_radius_m = v_new.default_allowed_radius_m,
      default_warning_radius_m = v_new.default_warning_radius_m,
      min_allowed_radius_m = v_new.min_allowed_radius_m,
      max_allowed_radius_m = v_new.max_allowed_radius_m,
      default_grace_period_minutes = v_new.default_grace_period_minutes,
      max_gps_accuracy_m = v_new.max_gps_accuracy_m,
      recheck_interval_minutes = v_new.recheck_interval_minutes,
      default_temp_approval_minutes = v_new.default_temp_approval_minutes,
      max_temp_approval_minutes = v_new.max_temp_approval_minutes,
      qr_validity_seconds = v_new.qr_validity_seconds,
      location_retention_days = v_new.location_retention_days,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  -- Immutable settings change history (retained even when location_audit_logs_enabled = false)
  IF v_new.geofencing_enabled IS DISTINCT FROM v_old.geofencing_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Enable Staff Location Restriction', v_old.geofencing_enabled::text, v_new.geofencing_enabled::text, v_reason);
  END IF;
  IF v_new.default_allowed_radius_m IS DISTINCT FROM v_old.default_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Allowed Radius (m)', v_old.default_allowed_radius_m::text, v_new.default_allowed_radius_m::text, v_reason);
  END IF;
  IF v_new.default_warning_radius_m IS DISTINCT FROM v_old.default_warning_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Warning Radius (m)', v_old.default_warning_radius_m::text, v_new.default_warning_radius_m::text, v_reason);
  END IF;
  IF v_new.min_allowed_radius_m IS DISTINCT FROM v_old.min_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Min Radius (m)', v_old.min_allowed_radius_m::text, v_new.min_allowed_radius_m::text, v_reason);
  END IF;
  IF v_new.max_allowed_radius_m IS DISTINCT FROM v_old.max_allowed_radius_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Max Radius (m)', v_old.max_allowed_radius_m::text, v_new.max_allowed_radius_m::text, v_reason);
  END IF;
  IF v_new.default_grace_period_minutes IS DISTINCT FROM v_old.default_grace_period_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Grace Period (min)', v_old.default_grace_period_minutes::text, v_new.default_grace_period_minutes::text, v_reason);
  END IF;
  IF v_new.max_gps_accuracy_m IS DISTINCT FROM v_old.max_gps_accuracy_m THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'GPS Accuracy Threshold (m)', v_old.max_gps_accuracy_m::text, v_new.max_gps_accuracy_m::text, v_reason);
  END IF;
  IF v_new.recheck_interval_minutes IS DISTINCT FROM v_old.recheck_interval_minutes THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Reverification Interval (min)', v_old.recheck_interval_minutes::text, v_new.recheck_interval_minutes::text, v_reason);
  END IF;
  IF v_new.qr_validity_seconds IS DISTINCT FROM v_old.qr_validity_seconds THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'QR Expiration (sec)', v_old.qr_validity_seconds::text, v_new.qr_validity_seconds::text, v_reason);
  END IF;

  IF v_new.gps_verification_enabled IS DISTINCT FROM v_old.gps_verification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'GPS Verification', v_old.gps_verification_enabled::text, v_new.gps_verification_enabled::text, v_reason);
  END IF;
  IF v_new.qr_verification_enabled IS DISTINCT FROM v_old.qr_verification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Dynamic QR Verification', v_old.qr_verification_enabled::text, v_new.qr_verification_enabled::text, v_reason);
  END IF;
  IF v_new.auto_attendance_enabled IS DISTINCT FROM v_old.auto_attendance_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Automatic Attendance', v_old.auto_attendance_enabled::text, v_new.auto_attendance_enabled::text, v_reason);
  END IF;
  IF v_new.mock_location_detection_enabled IS DISTINCT FROM v_old.mock_location_detection_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Mock Location Detection', v_old.mock_location_detection_enabled::text, v_new.mock_location_detection_enabled::text, v_reason);
  END IF;
  IF v_new.temp_approval_enabled IS DISTINCT FROM v_old.temp_approval_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Emergency Approval', v_old.temp_approval_enabled::text, v_new.temp_approval_enabled::text, v_reason);
  END IF;
  IF v_new.allow_owner_configuration IS DISTINCT FROM v_old.allow_owner_configuration THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Owner Location Customization', v_old.allow_owner_configuration::text, v_new.allow_owner_configuration::text, v_reason);
  END IF;
  IF v_new.auto_reverification_enabled IS DISTINCT FROM v_old.auto_reverification_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Automatic Location Reverification', v_old.auto_reverification_enabled::text, v_new.auto_reverification_enabled::text, v_reason);
  END IF;
  IF v_new.outside_notifications_enabled IS DISTINCT FROM v_old.outside_notifications_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Outside Salon Notifications', v_old.outside_notifications_enabled::text, v_new.outside_notifications_enabled::text, v_reason);
  END IF;
  IF v_new.location_audit_logs_enabled IS DISTINCT FROM v_old.location_audit_logs_enabled THEN
    INSERT INTO public.workforce_settings_history (admin_id, admin_name, scope_type, setting_name, previous_value, new_value, reason)
    VALUES (v_uid, v_admin_name, 'global', 'Location Verification Audit Logs', v_old.location_audit_logs_enabled::text, v_new.location_audit_logs_enabled::text, v_reason);
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'WORKFORCE_SETTINGS_UPDATED', 'workforce_global_settings', '1', jsonb_build_object('settings', p_settings, 'reason', v_reason));

  RETURN jsonb_build_object('success', true, 'message', 'Location & attendance settings saved.');
END;
$$;

-- ============================================================================
-- 4. UPDATED owner_update_geofencing_settings (ENFORCES ADMIN-ASSIGNED BOUNDS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_update_geofencing_settings(
  p_shop_id UUID,
  p_enabled BOOLEAN,
  p_allowed_radius_m INTEGER,
  p_warning_radius_m INTEGER,
  p_grace_period_minutes INTEGER,
  p_max_gps_accuracy_m INTEGER,
  p_qr_verification_enabled BOOLEAN,
  p_qr_fallback_enabled BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_shop_name TEXT;
  v_old_mode TEXT := 'global';
  v_new_mode TEXT;
  v_actor_name TEXT;
  v_min_r INTEGER;
  v_max_r INTEGER;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can update these settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.geofencing_enabled, true) AND p_enabled AND NOT public.is_admin() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'GLOBAL_MASTER_OFF',
      'message', 'Staff location restriction is currently turned OFF globally by Trimly Super Admin.'
    );
  END IF;
  IF NOT COALESCE(v_global.allow_owner_configuration, true) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'LOCKED_BY_ADMIN', 'message', 'Location settings are managed by platform administrators.');
  END IF;

  v_min_r := CASE WHEN public.is_admin() THEN 10 ELSE COALESCE(v_global.min_allowed_radius_m, 10) END;
  v_max_r := CASE WHEN public.is_admin() THEN 10000 ELSE COALESCE(v_global.max_allowed_radius_m, 500) END;

  IF p_allowed_radius_m < v_min_r OR p_allowed_radius_m > v_max_r THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_RADIUS',
      'message', 'Allowed radius must be between ' || v_min_r || ' and ' || v_max_r || ' metres.'
    );
  END IF;
  IF p_warning_radius_m < 10 OR p_warning_radius_m > 15000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_WARNING', 'message', 'Warning radius must be between 10 and 15,000 metres.');
  END IF;
  IF p_warning_radius_m < p_allowed_radius_m THEN
    RETURN jsonb_build_object('success', false, 'error', 'WARNING_BELOW_ALLOWED', 'message', 'Warning radius must be greater than or equal to the allowed radius.');
  END IF;
  IF p_grace_period_minutes < 0 OR p_grace_period_minutes > 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GRACE_PERIOD', 'message', 'Grace period must be between 0 and 60 minutes.');
  END IF;
  IF p_max_gps_accuracy_m < 5 OR p_max_gps_accuracy_m > 200 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_GPS_ACCURACY', 'message', 'GPS accuracy threshold must be between 5 and 200 metres.');
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  SELECT COALESCE(override_mode, CASE WHEN enabled = false THEN 'disabled' ELSE 'global' END)
  INTO v_old_mode FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  v_old_mode := COALESCE(v_old_mode, 'global');
  v_new_mode := CASE WHEN p_enabled THEN 'enabled' ELSE 'disabled' END;

  INSERT INTO public.salon_geofencing_settings (
    shop_id, override_mode, enabled, allowed_radius_m, warning_radius_m,
    grace_period_minutes, max_gps_accuracy_m, qr_verification_enabled,
    qr_fallback_enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, v_new_mode, p_enabled, p_allowed_radius_m, p_warning_radius_m,
    p_grace_period_minutes, p_max_gps_accuracy_m,
    p_qr_verification_enabled, p_qr_fallback_enabled, v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    override_mode = EXCLUDED.override_mode,
    enabled = EXCLUDED.enabled,
    allowed_radius_m = EXCLUDED.allowed_radius_m,
    warning_radius_m = EXCLUDED.warning_radius_m,
    grace_period_minutes = EXCLUDED.grace_period_minutes,
    max_gps_accuracy_m = EXCLUDED.max_gps_accuracy_m,
    qr_verification_enabled = EXCLUDED.qr_verification_enabled,
    qr_fallback_enabled = EXCLUDED.qr_fallback_enabled,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Owner') INTO v_actor_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.workforce_settings_history (
    admin_id, admin_name, scope_type, shop_id, shop_name, setting_name, previous_value, new_value, reason
  ) VALUES (
    v_uid, v_actor_name, 'salon', p_shop_id, v_shop_name, 'Owner Salon Geofence Update',
    v_old_mode, v_new_mode || ' (' || p_allowed_radius_m || 'm/' || p_warning_radius_m || 'm)', 'Updated from Owner App'
  );

  RETURN jsonb_build_object('success', true, 'message', 'Location and attendance settings saved.');
END;
$$;

-- ============================================================================
-- 5. GRANTS
-- ============================================================================
REVOKE ALL ON FUNCTION public.admin_set_master_location_switch(BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_master_location_switch(BOOLEAN, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_workforce_global_settings(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- 20261222000003_fix_attendance_qr_pgcrypto_and_expiry.sql
-- ============================================================================
-- Trimly Fix: Live Staff Attendance QR Generation & Redemption (pgcrypto schema fix)
-- Migration: 20261222000003_fix_attendance_qr_pgcrypto_and_expiry.sql
--
-- ROOT CAUSE:
--   On Supabase PostgreSQL, `pgcrypto` functions (`gen_random_bytes` and `digest`) live
--   in the `extensions` schema. Previous `owner_generate_attendance_qr` and
--   `staff_redeem_attendance_qr` used `SET search_path = public, pg_temp`, causing
--   runtime errors (`function gen_random_bytes(integer) does not exist` /
--   `function digest(text, unknown) does not exist`).
--
-- FIX:
--   - Add `extensions` to `search_path` on both RPCs (`SET search_path = public, extensions, pg_temp`).
--   - Enforce dynamic Admin `qr_validity_seconds` (15–600s, default 60s).
--   - Return clear structured error codes (`MASTER_OFF`, `DISABLED`, `FORBIDDEN`, `UNAUTHENTICATED`).
--   - Allow multiple distinct staff members to scan the same active salon QR independently
--     while preventing duplicate attendance sessions for the same worker.
--   - Return "Workplace Verified Successfully" on valid scan.

CREATE OR REPLACE FUNCTION public.owner_generate_attendance_qr(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_eff JSONB;
  v_global public.workforce_global_settings%ROWTYPE;
  v_shop_name TEXT;
  v_validity INTEGER := 60;
  v_token TEXT;
  v_hash TEXT;
  v_exp TIMESTAMPTZ;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Your session has expired. Please sign in again.'
    );
  END IF;

  IF p_shop_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_SHOP',
      'message', 'No salon selected.'
    );
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHOP_NOT_FOUND',
      'message', 'Selected salon was not found.'
    );
  END IF;

  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'Only the salon owner can generate this attendance QR code.'
    );
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', COALESCE(v_eff->>'error', 'SETTINGS_ERROR'),
      'message', 'Unable to verify QR attendance settings. Please try again.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'global_master_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'MASTER_OFF',
      'message', 'QR attendance verification has been disabled by the administrator.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'DISABLED',
      'message', 'QR attendance verification has been disabled by the administrator.'
    );
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_validity := LEAST(600, GREATEST(15, COALESCE(v_global.qr_validity_seconds, 60)));

  -- Revoke previous active QR sessions for this salon only
  UPDATE public.attendance_qr_sessions
  SET revoked_at = v_now
  WHERE shop_id = p_shop_id AND revoked_at IS NULL;

  -- Generate ephemeral cryptographic token (never embeds credentials or PII)
  v_token := 'TRATT-' || upper(encode(gen_random_bytes(16), 'hex'));
  v_hash := encode(digest(v_token, 'sha256'), 'hex');
  v_exp := v_now + make_interval(secs => v_validity);

  INSERT INTO public.attendance_qr_sessions (shop_id, token_hash, created_by, expires_at)
  VALUES (p_shop_id, v_hash, v_uid, v_exp)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'success', true,
    'qr_session_id', v_id,
    'shop_id', p_shop_id,
    'shop_name', v_shop_name,
    'token', v_token,
    'issued_at', v_now,
    'expires_at', v_exp,
    'validity_seconds', v_validity
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_redeem_attendance_qr(
  p_shop_id UUID,
  p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_clean_token TEXT := upper(trim(COALESCE(p_token, '')));
  v_eff JSONB;
  v_audit_on BOOLEAN := true;
  v_hash TEXT;
  v_qr public.attendance_qr_sessions%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_other_sess public.staff_attendance_sessions%ROWTYPE;
  v_exp TIMESTAMPTZ;
  v_shop public.shops%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
  v_sess_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Your session has expired. Please sign in again.'
    );
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You are not an active staff member of this salon.'
    );
  END IF;

  IF v_clean_token = '' OR length(v_clean_token) < 12 OR v_clean_token NOT LIKE 'TRATT-%' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_INVALID',
      'message', 'Invalid salon attendance QR code.'
    );
  END IF;

  v_eff := public.get_effective_workforce_settings(p_shop_id);
  IF COALESCE((v_eff->>'success')::boolean, false) = false THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SETTINGS_ERROR',
      'message', 'Unable to verify location settings. Please try again.'
    );
  END IF;
  v_audit_on := COALESCE((v_eff->>'location_audit_logs_enabled')::boolean, true);

  IF NOT COALESCE((v_eff->>'effective_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', true,
      'restriction_off', true,
      'message', 'Location restrictions are currently disabled. QR verification is not required.'
    );
  END IF;

  IF NOT COALESCE((v_eff->>'qr_verification_enabled')::boolean, true) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'DISABLED',
      'message', 'QR attendance verification has been disabled by the administrator.'
    );
  END IF;

  v_hash := encode(digest(v_clean_token, 'sha256'), 'hex');

  SELECT * INTO v_qr
  FROM public.attendance_qr_sessions
  WHERE shop_id = p_shop_id AND token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_INVALID',
      'message', 'This QR code is invalid or belongs to a different salon.'
    );
  END IF;

  IF v_qr.revoked_at IS NOT NULL THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_REVOKED',
      'message', 'This QR code has been replaced. Please scan the latest code.'
    );
  END IF;

  IF v_qr.expires_at <= v_now THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_expired');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_EXPIRED',
      'message', 'This QR code has expired. Please scan the latest code.'
    );
  END IF;

  -- Prevent duplicate redemption by the same worker while allowing other staff to scan independently
  IF EXISTS (
    SELECT 1 FROM public.attendance_qr_redemptions
    WHERE qr_session_id = v_qr.id AND user_id = v_uid
  ) THEN
    IF v_audit_on THEN
      INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
      VALUES (p_shop_id, v_uid, 'qr', 'qr_duplicate');
    END IF;
    RETURN jsonb_build_object(
      'success', false,
      'error', 'QR_DUPLICATE',
      'message', 'You have already used this QR code. Please wait for the next code to refresh.'
    );
  END IF;

  -- Prevent duplicate active attendance across different salons
  SELECT * INTO v_other_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id <> p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHIFT_ACTIVE_ELSEWHERE',
      'message', 'Please check out from your other salon before checking in here.'
    );
  END IF;

  INSERT INTO public.attendance_qr_redemptions (qr_session_id, shop_id, user_id)
  VALUES (v_qr.id, p_shop_id, v_uid);

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_exp := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_sess_id := v_sess.id;
    UPDATE public.staff_attendance_sessions
    SET verification_method = CASE WHEN verification_method = 'gps' THEN 'gps_qr' ELSE 'qr' END,
        verification_status = 'verified',
        last_verified_at = v_now,
        verification_expires_at = v_exp,
        grace_started_at = NULL,
        outside_alert_sent_at = NULL,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
        updated_at = v_now
    WHERE id = v_sess.id;
  ELSE
    SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
    v_prof_id := public.ensure_professional_profile_for_user(v_uid);
    SELECT id INTO v_barber_id
    FROM public.barbers
    WHERE shop_id = p_shop_id AND user_id = v_uid AND COALESCE(membership_status, 'active') <> 'former'
    ORDER BY created_at ASC LIMIT 1;

    INSERT INTO public.staff_attendance_sessions (
      shop_id, user_id, professional_id, barber_id, attendance_date,
      status, check_in_at, verification_method, verification_status,
      last_verified_at, verification_expires_at
    ) VALUES (
      p_shop_id, v_uid, v_prof_id, v_barber_id,
      (timezone(COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata'), v_now))::date,
      'checked_in', v_now, 'qr', 'verified', v_now, v_exp
    )
    RETURNING id INTO v_sess_id;

    IF v_barber_id IS NOT NULL THEN
      UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;
    END IF;
  END IF;

  IF v_audit_on THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, attendance_session_id, method, result)
    VALUES (p_shop_id, v_uid, v_sess_id, 'qr', 'verified');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_sess_id,
    'verification_expires_at', v_exp,
    'message', 'Workplace Verified Successfully'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_generate_attendance_qr(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_generate_attendance_qr(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- 20261222000004_internal_system_health_monitoring.sql
-- ============================================================================
-- Trimly Internal System Health, Error Monitoring, Incident Management & Diagnostics
-- Migration: 20261222000004_internal_system_health_monitoring.sql
--
-- Zero external monitoring SaaS. Reuses existing Supabase PostgreSQL, RLS, Realtime,
-- platform_settings.maintenance_mode, admin_role_permissions, and audit_logs.
-- Safe & read-only checks only: never creates real bookings, payments, or queue rows.
-- Privacy-first: strict redaction, bounded payloads, non-recursive RLS, separate from
-- financial tables. Retention cleanup never deletes financial or security audit logs.

-- ============================================================================
-- 1. ADMIN RBAC PERMISSIONS (ALL 6 TRIMLY ADMIN ROLES)
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'health.view'),
  ('super_admin', 'health.manage_incidents'),
  ('super_admin', 'health.configure'),
  ('super_admin', 'health.maintenance'),
  ('operations_admin', 'health.view'),
  ('operations_admin', 'health.manage_incidents'),
  ('finance_admin', 'health.view'),
  ('support_admin', 'health.view'),
  ('support_admin', 'health.manage_incidents'),
  ('account_admin', 'health.view'),
  ('analytics_admin', 'health.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. SETTINGS, SERVICE STATUS, HEALTH CHECKS & SCHEDULER HEARTBEATS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_health_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_health_checks_enabled BOOLEAN NOT NULL DEFAULT true,
  customer_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  owner_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  staff_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  admin_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  database_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  auth_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  queue_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  booking_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  wallet_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  payment_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  storage_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  attendance_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  performance_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  error_collection_enabled BOOLEAN NOT NULL DEFAULT true,
  realtime_updates_enabled BOOLEAN NOT NULL DEFAULT true,
  critical_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  recovery_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_incidents_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_cleanup_enabled BOOLEAN NOT NULL DEFAULT true,
  check_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (check_interval_minutes IN (1, 5, 10, 15, 30, 60)),
  slow_api_warning_ms INTEGER NOT NULL DEFAULT 2000 CHECK (slow_api_warning_ms BETWEEN 200 AND 30000),
  critical_api_ms INTEGER NOT NULL DEFAULT 5000 CHECK (critical_api_ms BETWEEN 500 AND 60000),
  failed_checks_before_incident INTEGER NOT NULL DEFAULT 3 CHECK (failed_checks_before_incident BETWEEN 1 AND 20),
  success_checks_before_recovery INTEGER NOT NULL DEFAULT 2 CHECK (success_checks_before_recovery BETWEEN 1 AND 20),
  alert_cooldown_minutes INTEGER NOT NULL DEFAULT 15 CHECK (alert_cooldown_minutes BETWEEN 1 AND 180),
  raw_error_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (raw_error_retention_days BETWEEN 7 AND 365),
  aggregate_retention_days INTEGER NOT NULL DEFAULT 90 CHECK (aggregate_retention_days BETWEEN 30 AND 730),
  weights JSONB NOT NULL DEFAULT jsonb_build_object(
    'database', 20, 'authentication', 15, 'queue', 15, 'appointments', 15,
    'payments_wallets', 15, 'staff_attendance', 10, 'storage', 5, 'notifications', 5
  ),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (critical_api_ms >= slow_api_warning_ms)
);

INSERT INTO public.system_health_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.system_service_status (
  service_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'database', 'authentication', 'queue', 'appointments',
    'payments_wallets', 'staff_attendance', 'storage', 'notifications',
    'edge_functions', 'realtime', 'schema', 'scheduler'
  )),
  app_scope TEXT NOT NULL DEFAULT 'platform' CHECK (app_scope IN ('platform', 'customer', 'owner', 'staff', 'admin')),
  weight_pct INTEGER NOT NULL DEFAULT 5 CHECK (weight_pct BETWEEN 0 AND 100),
  is_essential BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('healthy', 'degraded', 'warning', 'critical', 'unknown', 'maintenance')),
  last_checked_at TIMESTAMPTZ,
  last_response_ms INTEGER,
  error_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  consecutive_successes INTEGER NOT NULL DEFAULT 0,
  last_error_summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_service_status (service_key, display_name, category, app_scope, weight_pct, is_essential)
VALUES
  ('database_core', 'PostgreSQL Database', 'database', 'platform', 20, true),
  ('auth_service', 'Authentication & Sessions', 'authentication', 'platform', 15, true),
  ('queue_engine', 'Live Queue Management', 'queue', 'customer', 15, true),
  ('appointment_engine', 'Appointment Booking', 'appointments', 'customer', 15, true),
  ('payments_wallets', 'Payments & Trimly Wallet', 'payments_wallets', 'customer', 15, true),
  ('staff_attendance', 'Staff, Worker ID & Attendance', 'staff_attendance', 'staff', 10, false),
  ('storage_service', 'Salon Logo & Cover Storage', 'storage', 'owner', 5, false),
  ('notifications_service', 'Notifications & Realtime', 'notifications', 'platform', 5, false),
  ('schema_compatibility', 'Database Schema & RPC Parity', 'schema', 'admin', 0, true),
  ('scheduler_heartbeat', 'Background Health Scheduler', 'scheduler', 'admin', 0, false)
ON CONFLICT (service_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.system_health_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('cron', 'manual', 'admin_open', 'edge_function')),
  overall_status TEXT NOT NULL CHECK (overall_status IN ('healthy', 'degraded', 'warning', 'critical', 'unknown', 'maintenance')),
  health_score NUMERIC(5,2),
  coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  checked_services INTEGER NOT NULL DEFAULT 0,
  healthy_services INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_health_checks_created
  ON public.system_health_checks(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_scheduler_heartbeats (
  scheduler_name TEXT PRIMARY KEY,
  last_started_at TIMESTAMPTZ,
  last_completed_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'unknown' CHECK (last_status IN ('healthy', 'degraded', 'failed', 'unknown')),
  last_duration_ms INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_scheduler_heartbeats (scheduler_name)
VALUES ('internal_health_check'), ('monitoring_cleanup')
ON CONFLICT (scheduler_name) DO NOTHING;

-- ============================================================================
-- 3. ERROR GROUPS, ERROR LOGS, INCIDENTS & TIMELINE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_error_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint TEXT NOT NULL UNIQUE,
  app_name TEXT NOT NULL CHECK (app_name IN ('customer', 'owner', 'staff', 'admin', 'backend')),
  module_name TEXT NOT NULL,
  screen_name TEXT,
  operation_name TEXT,
  error_category TEXT NOT NULL DEFAULT 'runtime',
  sanitized_message TEXT NOT NULL,
  sanitized_code TEXT,
  latest_stack TEXT,
  app_version TEXT,
  os_version TEXT,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'unresolved' CHECK (status IN ('unresolved', 'acknowledged', 'investigating', 'resolved', 'ignored')),
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  affected_sessions INTEGER NOT NULL DEFAULT 1,
  assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_err_groups_status_sev
  ON public.system_error_groups(status, severity, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_err_groups_app_mod
  ON public.system_error_groups(app_name, module_name, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS public.system_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.system_error_groups(id) ON DELETE CASCADE,
  app_name TEXT NOT NULL,
  module_name TEXT NOT NULL,
  screen_name TEXT,
  operation_name TEXT,
  error_category TEXT NOT NULL DEFAULT 'runtime',
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  sanitized_message TEXT NOT NULL,
  sanitized_code TEXT,
  sanitized_stack TEXT,
  session_hash TEXT,
  app_version TEXT,
  build_number TEXT,
  os_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_err_logs_created
  ON public.system_error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_err_logs_group
  ON public.system_error_logs(group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  app_name TEXT NOT NULL DEFAULT 'platform',
  module_name TEXT NOT NULL,
  service_key TEXT REFERENCES public.system_service_status(service_key) ON DELETE SET NULL,
  error_group_id UUID REFERENCES public.system_error_groups(id) ON DELETE SET NULL,
  severity TEXT NOT NULL DEFAULT 'high' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'acknowledged', 'investigating', 'fix_in_progress', 'monitoring', 'resolved', 'reopened')),
  assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  downtime_seconds INTEGER,
  summary TEXT,
  recommended_action TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_incidents_status_sev
  ON public.system_incidents(status, severity, detected_at DESC);

CREATE TABLE IF NOT EXISTS public.system_incident_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.system_incidents(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_inc_hist_inc
  ON public.system_incident_history(incident_id, created_at DESC);

-- ============================================================================
-- 4. PERFORMANCE, ALERTS, DAILY AGGREGATES, AUDIT & MODULE MAINTENANCE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_performance_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_name TEXT NOT NULL CHECK (app_name IN ('customer', 'owner', 'staff', 'admin', 'backend')),
  module_name TEXT NOT NULL,
  operation_name TEXT NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0 AND duration_ms <= 120000),
  succeeded BOOLEAN NOT NULL DEFAULT true,
  app_version TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_perf_recorded
  ON public.system_performance_metrics(recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_perf_app_mod
  ON public.system_performance_metrics(app_name, module_name, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.system_monitoring_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_key TEXT,
  incident_id UUID REFERENCES public.system_incidents(id) ON DELETE SET NULL,
  app_name TEXT NOT NULL DEFAULT 'platform',
  module_name TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  acknowledged_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_alerts_created
  ON public.system_monitoring_alerts(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_daily_aggregates (
  metric_date DATE PRIMARY KEY,
  total_checks INTEGER NOT NULL DEFAULT 0,
  successful_checks INTEGER NOT NULL DEFAULT 0,
  uptime_pct NUMERIC(5,2),
  total_errors INTEGER NOT NULL DEFAULT 0,
  critical_errors INTEGER NOT NULL DEFAULT 0,
  avg_response_ms INTEGER,
  p95_response_ms INTEGER,
  max_response_ms INTEGER,
  app_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Always retained even when monitoring_enabled = false
CREATE TABLE IF NOT EXISTS public.system_monitoring_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_name TEXT NOT NULL,
  action TEXT NOT NULL,
  setting_name TEXT,
  previous_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_mon_audit_created
  ON public.system_monitoring_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_module_maintenance (
  module_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  affected_apps TEXT[] NOT NULL DEFAULT ARRAY['customer', 'owner', 'staff'],
  message TEXT,
  scheduled_start_at TIMESTAMPTZ,
  expected_recovery_at TIMESTAMPTZ,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_module_maintenance (module_key, display_name, affected_apps, message)
VALUES
  ('global_platform', 'Global Platform Maintenance', ARRAY['customer','owner','staff'], 'Trimly is briefly undergoing scheduled maintenance. Please check back soon.'),
  ('appointment_booking', 'Appointment Booking', ARRAY['customer','owner'], 'Appointment booking is temporarily paused for maintenance.'),
  ('wallet_recharge', 'Wallet Recharge', ARRAY['customer'], 'Wallet recharges are temporarily unavailable. Existing balances remain safe.'),
  ('qr_attendance', 'QR Attendance Verification', ARRAY['owner','staff'], 'QR attendance verification is temporarily under maintenance.'),
  ('new_queue_entries', 'New Live Queue Entries', ARRAY['customer','staff'], 'New queue entries are temporarily paused. Active customers continue normally.')
ON CONFLICT (module_key) DO NOTHING;

-- ============================================================================
-- 5. NON-RECURSIVE ROW LEVEL SECURITY (ADMINS ONLY FOR DIAGNOSTICS)
-- ============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'system_health_settings',
    'system_service_status',
    'system_health_checks',
    'system_scheduler_heartbeats',
    'system_error_groups',
    'system_error_logs',
    'system_incidents',
    'system_incident_history',
    'system_performance_metrics',
    'system_monitoring_alerts',
    'system_daily_aggregates',
    'system_monitoring_audit_logs',
    'system_module_maintenance'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

-- Module maintenance notices are safe to read by all active users
DROP POLICY IF EXISTS sys_mod_maint_read ON public.system_module_maintenance;
CREATE POLICY sys_mod_maint_read ON public.system_module_maintenance
  FOR SELECT TO authenticated USING (public.account_active());

-- All diagnostic & monitoring tables restricted to authorized admins ONLY
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'system_health_settings',
    'system_service_status',
    'system_health_checks',
    'system_scheduler_heartbeats',
    'system_error_groups',
    'system_error_logs',
    'system_incidents',
    'system_incident_history',
    'system_performance_metrics',
    'system_monitoring_alerts',
    'system_daily_aggregates',
    'system_monitoring_audit_logs'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_read', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_admin() OR public.has_admin_permission(''health.view''))',
      t || '_admin_read', t
    );
  END LOOP;
END $$;

-- Enable Supabase Realtime safely for live Admin Health Dashboard
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_service_status;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_incidents;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_monitoring_alerts;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- ============================================================================
-- 6. SAFE, READ-ONLY INTERNAL HEALTH CHECK ENGINE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.run_internal_health_check(
  p_trigger_type TEXT DEFAULT 'manual'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_cron BOOLEAN := (p_trigger_type IN ('cron', 'edge_function') AND current_user IN ('postgres', 'service_role', 'supabase_admin'));
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_start TIMESTAMPTZ := clock_timestamp();
  v_cfg public.system_health_settings%ROWTYPE;
  v_t0 TIMESTAMPTZ;
  v_ms INTEGER;
  v_status TEXT;
  v_err TEXT;
  v_count INTEGER;
  v_missing TEXT[] := '{}';
  v_weighted_sum NUMERIC := 0;
  v_active_weight NUMERIC := 0;
  v_total_weight NUMERIC := 0;
  v_score NUMERIC;
  v_coverage NUMERIC := 0;
  v_overall TEXT := 'unknown';
  v_checked INTEGER := 0;
  v_healthy INTEGER := 0;
  v_essential_down BOOLEAN := false;
  v_svc RECORD;
  v_inc_id UUID;
BEGIN
  IF NOT v_is_cron AND NOT (public.is_admin() OR public.has_admin_permission('health.view')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Admin health permission required.');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;

  -- Check 1: Database core read latency
  v_t0 := clock_timestamp();
  BEGIN
    PERFORM 1 FROM public.platform_settings WHERE id = 1;
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE
      WHEN v_ms >= v_cfg.critical_api_ms THEN 'critical'
      WHEN v_ms >= v_cfg.slow_api_warning_ms THEN 'degraded'
      ELSE 'healthy'
    END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Database core query failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'database_core';

  -- Check 2: Auth service tables reachability
  v_t0 := clock_timestamp();
  BEGIN
    SELECT COUNT(*)::integer INTO v_count FROM public.profiles LIMIT 1;
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Profile/auth linkage check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'auth_service';

  -- Check 3: Queue management (read-only count, never creates queue entries)
  v_t0 := clock_timestamp();
  BEGIN
    PERFORM COUNT(*) FROM public.queue_entries WHERE status = 'waiting';
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Queue read check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'queue_engine';

  -- Check 4: Appointment booking read check
  v_t0 := clock_timestamp();
  BEGIN
    IF EXISTS (SELECT 1 FROM public.system_module_maintenance WHERE module_key = 'appointment_booking' AND is_enabled = true) THEN
      v_status := 'maintenance'; v_ms := 0; v_err := 'Under scheduled maintenance';
    ELSE
      PERFORM COUNT(*) FROM public.appointments WHERE appointment_start >= v_now - interval '1 day';
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
      v_err := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Appointments read check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'appointment_engine';

  -- Check 5: Payments & Wallet integrity (negative balance guard!)
  v_t0 := clock_timestamp();
  BEGIN
    IF to_regclass('public.customer_wallets') IS NOT NULL THEN
      SELECT COUNT(*)::integer INTO v_count FROM public.customer_wallets WHERE cash_balance_paise < 0 OR promo_balance_paise < 0;
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      IF v_count > 0 THEN
        v_status := 'critical'; v_err := v_count || ' wallet(s) have negative balance';
      ELSE
        v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
        v_err := NULL;
      END IF;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Wallet table not deployed yet';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Wallet integrity check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'payments_wallets';

  -- Check 6: Staff & Attendance read check
  v_t0 := clock_timestamp();
  BEGIN
    IF to_regclass('public.staff_attendance_sessions') IS NOT NULL THEN
      PERFORM COUNT(*) FROM public.staff_attendance_sessions WHERE check_out_at IS NULL;
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := 'healthy'; v_err := NULL;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Attendance table not deployed yet';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Attendance check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'staff_attendance';

  -- Check 7: Storage buckets availability (metadata only)
  v_t0 := clock_timestamp();
  BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
      SELECT COUNT(*)::integer INTO v_count FROM storage.buckets WHERE id IN ('salon-logos', 'salon-covers');
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := CASE WHEN v_count >= 2 THEN 'healthy' WHEN v_count >= 1 THEN 'warning' ELSE 'degraded' END;
      v_err := CASE WHEN v_count < 2 THEN 'Expected salon-logos and salon-covers buckets' ELSE NULL END;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Storage schema unavailable';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Storage metadata check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'storage_service';

  -- Check 8: Notifications & Realtime publication check
  v_t0 := clock_timestamp();
  BEGIN
    SELECT COUNT(*)::integer INTO v_count FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public';
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_count >= 3 THEN 'healthy' ELSE 'warning' END;
    v_err := CASE WHEN v_count < 3 THEN 'Realtime publication missing tables' ELSE NULL END;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Realtime check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'notifications_service';

  -- Check 9: Schema & RPC compatibility (no SQL leaked!)
  v_missing := '{}';
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='queue_entry_services' AND column_name='assigned_stylist_id') THEN
    v_missing := array_append(v_missing, 'queue_entry_services.assigned_stylist_id');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='get_professional_profile') THEN
    v_missing := array_append(v_missing, 'rpc:get_professional_profile');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='owner_generate_attendance_qr') THEN
    v_missing := array_append(v_missing, 'rpc:owner_generate_attendance_qr');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='get_effective_workforce_settings') THEN
    v_missing := array_append(v_missing, 'rpc:get_effective_workforce_settings');
  END IF;
  UPDATE public.system_service_status
  SET status = CASE WHEN array_length(v_missing, 1) IS NULL THEN 'healthy' ELSE 'warning' END,
      last_checked_at = v_now,
      last_response_ms = 0,
      last_error_summary = CASE WHEN array_length(v_missing, 1) IS NULL THEN NULL ELSE array_length(v_missing, 1) || ' required object(s) missing' END,
      updated_at = v_now
  WHERE service_key = 'schema_compatibility';

  -- Check 10: Scheduler heartbeat
  UPDATE public.system_scheduler_heartbeats
  SET last_started_at = v_start, last_completed_at = v_now, last_status = 'healthy',
      last_duration_ms = GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_start)) * 1000)::integer),
      consecutive_failures = 0, last_error = NULL, updated_at = v_now
  WHERE scheduler_name = 'internal_health_check';

  UPDATE public.system_service_status
  SET status = 'healthy', last_checked_at = v_now, last_response_ms = 0, last_error_summary = NULL, updated_at = v_now
  WHERE service_key = 'scheduler_heartbeat';

  -- Compute weighted overall health score (excludes unknown & maintenance from denominator; shows coverage separately!)
  FOR v_svc IN SELECT * FROM public.system_service_status LOOP
    IF v_svc.weight_pct > 0 THEN
      v_total_weight := v_total_weight + v_svc.weight_pct;
      IF v_svc.status NOT IN ('unknown', 'maintenance') THEN
        v_active_weight := v_active_weight + v_svc.weight_pct;
        v_weighted_sum := v_weighted_sum + v_svc.weight_pct * CASE v_svc.status
          WHEN 'healthy' THEN 1.0
          WHEN 'degraded' THEN 0.7
          WHEN 'warning' THEN 0.45
          ELSE 0.0
        END;
      END IF;
    END IF;
    IF v_svc.status <> 'unknown' THEN
      v_checked := v_checked + 1;
    END IF;
    IF v_svc.status = 'healthy' THEN
      v_healthy := v_healthy + 1;
    END IF;
    IF v_svc.is_essential AND v_svc.status = 'critical' THEN
      v_essential_down := true;
    END IF;

    -- Auto-incident creation & auto-recovery
    IF v_cfg.auto_incidents_enabled THEN
      IF v_svc.status IN ('critical', 'warning') AND v_svc.consecutive_failures >= v_cfg.failed_checks_before_incident THEN
        SELECT id INTO v_inc_id FROM public.system_incidents
        WHERE service_key = v_svc.service_key AND status NOT IN ('resolved') LIMIT 1;
        IF NOT FOUND THEN
          INSERT INTO public.system_incidents (title, app_name, module_name, service_key, severity, status, summary, recommended_action)
          VALUES (
            v_svc.display_name || ' ' || upper(v_svc.status),
            v_svc.app_scope,
            v_svc.category,
            v_svc.service_key,
            CASE WHEN v_svc.status = 'critical' THEN 'critical' ELSE 'high' END,
            'new',
            COALESCE(v_svc.last_error_summary, 'Consecutive health checks failed.'),
            'Run a full health check, inspect recent error logs, and verify Supabase service health.'
          )
          RETURNING id INTO v_inc_id;

          INSERT INTO public.system_incident_history (incident_id, actor_name, action, new_status, note)
          VALUES (v_inc_id, 'Trimly Health Monitor', 'AUTO_CREATED', 'new', COALESCE(v_svc.last_error_summary, 'Failure threshold reached'));

          IF v_cfg.critical_alerts_enabled AND NOT EXISTS (
            SELECT 1 FROM public.system_monitoring_alerts
            WHERE service_key = v_svc.service_key AND created_at >= v_now - make_interval(mins => v_cfg.alert_cooldown_minutes)
          ) THEN
            INSERT INTO public.system_monitoring_alerts (service_key, incident_id, app_name, module_name, severity, title, message)
            VALUES (
              v_svc.service_key, v_inc_id, v_svc.app_scope, v_svc.category,
              CASE WHEN v_svc.status = 'critical' THEN 'critical' ELSE 'high' END,
              v_svc.display_name || ' Issue Detected',
              COALESCE(v_svc.last_error_summary, 'Repeated check failures detected.')
            );
          END IF;
        END IF;
      ELSIF v_svc.status = 'healthy' AND v_svc.consecutive_successes >= v_cfg.success_checks_before_recovery THEN
        FOR v_inc_id IN
          SELECT id FROM public.system_incidents
          WHERE service_key = v_svc.service_key AND status NOT IN ('resolved')
        LOOP
          UPDATE public.system_incidents
          SET status = 'resolved', resolved_at = v_now,
              downtime_seconds = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - detected_at)))::integer),
              updated_at = v_now
          WHERE id = v_inc_id;
          INSERT INTO public.system_incident_history (incident_id, actor_name, action, new_status, note)
          VALUES (v_inc_id, 'Trimly Health Monitor', 'AUTO_RECOVERED', 'resolved', 'Service passed required consecutive healthy checks.');
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  IF v_total_weight > 0 THEN
    v_coverage := ROUND((v_active_weight / v_total_weight) * 100, 1);
  END IF;
  IF v_active_weight > 0 THEN
    v_score := ROUND((v_weighted_sum / v_active_weight) * 100, 1);
  ELSE
    v_score := NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.system_module_maintenance WHERE module_key = 'global_platform' AND is_enabled = true) THEN
    v_overall := 'maintenance';
  ELSIF v_essential_down THEN
    v_overall := 'critical';
  ELSIF v_score IS NULL THEN
    v_overall := 'unknown';
  ELSIF v_score >= 95 THEN
    v_overall := 'healthy';
  ELSIF v_score >= 75 THEN
    v_overall := 'degraded';
  ELSIF v_score >= 50 THEN
    v_overall := 'warning';
  ELSE
    v_overall := 'critical';
  END IF;

  INSERT INTO public.system_health_checks (
    trigger_type, overall_status, health_score, coverage_pct,
    checked_services, healthy_services, duration_ms, details, created_by
  ) VALUES (
    p_trigger_type, v_overall, v_score, v_coverage,
    v_checked, v_healthy,
    GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_start)) * 1000)::integer),
    jsonb_build_object('missing_objects_count', COALESCE(array_length(v_missing, 1), 0)),
    v_uid
  );

  -- Update daily aggregate row
  INSERT INTO public.system_daily_aggregates (metric_date, total_checks, successful_checks, uptime_pct, updated_at)
  VALUES (
    CURRENT_DATE, 1,
    CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END,
    CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 100.0 ELSE 0.0 END,
    v_now
  )
  ON CONFLICT (metric_date) DO UPDATE SET
    total_checks = public.system_daily_aggregates.total_checks + 1,
    successful_checks = public.system_daily_aggregates.successful_checks + CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END,
    uptime_pct = ROUND(
      ((public.system_daily_aggregates.successful_checks + CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END)::numeric
        / GREATEST(1, public.system_daily_aggregates.total_checks + 1)) * 100, 2
    ),
    updated_at = v_now;

  RETURN jsonb_build_object(
    'success', true,
    'overall_status', v_overall,
    'health_score', v_score,
    'coverage_pct', v_coverage,
    'checked_services', v_checked,
    'healthy_services', v_healthy,
    'checked_at', v_now
  );
END;
$$;

-- ============================================================================
-- 7. BATCHED CLIENT ERROR & PERFORMANCE INGESTION (RATE-LIMITED & REDACTED)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.report_client_system_error(p_events JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg public.system_health_settings%ROWTYPE;
  v_ev JSONB;
  v_idx INTEGER := 0;
  v_accepted INTEGER := 0;
  v_fp TEXT;
  v_app TEXT;
  v_mod TEXT;
  v_msg TEXT;
  v_sev TEXT;
  v_gid UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.monitoring_enabled, true) OR NOT COALESCE(v_cfg.error_collection_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'accepted', 0, 'skipped', 'monitoring_disabled');
  END IF;

  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  FOR v_ev IN SELECT * FROM jsonb_array_elements(p_events) LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_idx > 20; -- Strict batch cap to protect DB storage

    v_app := lower(COALESCE(v_ev->>'app_name', 'customer'));
    IF v_app NOT IN ('customer', 'owner', 'staff', 'admin', 'backend') THEN
      CONTINUE;
    END IF;
    v_mod := left(COALESCE(NULLIF(trim(v_ev->>'module_name'), ''), 'general'), 80);
    v_msg := left(COALESCE(NULLIF(trim(v_ev->>'sanitized_message'), ''), 'Unexpected error'), 400);
    v_sev := lower(COALESCE(v_ev->>'severity', 'medium'));
    IF v_sev NOT IN ('critical', 'high', 'medium', 'low') THEN v_sev := 'medium'; END IF;
    v_fp := left(COALESCE(NULLIF(trim(v_ev->>'fingerprint'), ''), md5(v_app || ':' || v_mod || ':' || v_msg)), 120);

    INSERT INTO public.system_error_groups (
      fingerprint, app_name, module_name, screen_name, operation_name,
      error_category, sanitized_message, sanitized_code, latest_stack,
      app_version, os_version, severity, status, occurrence_count, affected_sessions
    ) VALUES (
      v_fp, v_app, v_mod, left(v_ev->>'screen_name', 80), left(v_ev->>'operation_name', 80),
      left(COALESCE(v_ev->>'error_category', 'runtime'), 40), v_msg, left(v_ev->>'sanitized_code', 60),
      left(v_ev->>'sanitized_stack', 1500), left(v_ev->>'app_version', 30), left(v_ev->>'os_version', 40),
      v_sev, 'unresolved', 1, 1
    )
    ON CONFLICT (fingerprint) DO UPDATE SET
      occurrence_count = public.system_error_groups.occurrence_count + 1,
      last_seen_at = timezone('utc'::text, now()),
      status = CASE WHEN public.system_error_groups.status = 'resolved' THEN 'unresolved' ELSE public.system_error_groups.status END,
      latest_stack = COALESCE(EXCLUDED.latest_stack, public.system_error_groups.latest_stack)
    RETURNING id INTO v_gid;

    INSERT INTO public.system_error_logs (
      group_id, app_name, module_name, screen_name, operation_name,
      error_category, severity, sanitized_message, sanitized_code, sanitized_stack,
      session_hash, app_version, build_number, os_version
    ) VALUES (
      v_gid, v_app, v_mod, left(v_ev->>'screen_name', 80), left(v_ev->>'operation_name', 80),
      left(COALESCE(v_ev->>'error_category', 'runtime'), 40), v_sev, v_msg,
      left(v_ev->>'sanitized_code', 60), left(v_ev->>'sanitized_stack', 1500),
      left(v_ev->>'session_hash', 64), left(v_ev->>'app_version', 30),
      left(v_ev->>'build_number', 20), left(v_ev->>'os_version', 40)
    );

    v_accepted := v_accepted + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'accepted', v_accepted);
END;
$$;

CREATE OR REPLACE FUNCTION public.report_client_perf_sample(p_samples JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg public.system_health_settings%ROWTYPE;
  v_s JSONB;
  v_idx INTEGER := 0;
  v_accepted INTEGER := 0;
  v_app TEXT;
  v_dur INTEGER;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.monitoring_enabled, true) OR NOT COALESCE(v_cfg.performance_monitoring_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'accepted', 0);
  END IF;
  IF p_samples IS NULL OR jsonb_typeof(p_samples) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  FOR v_s IN SELECT * FROM jsonb_array_elements(p_samples) LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_idx > 20;
    v_app := lower(COALESCE(v_s->>'app_name', 'customer'));
    IF v_app NOT IN ('customer', 'owner', 'staff', 'admin', 'backend') THEN CONTINUE; END IF;
    v_dur := LEAST(120000, GREATEST(0, COALESCE((v_s->>'duration_ms')::integer, 0)));
    INSERT INTO public.system_performance_metrics (app_name, module_name, operation_name, duration_ms, succeeded, app_version)
    VALUES (v_app, left(COALESCE(v_s->>'module_name', 'general'), 60), left(COALESCE(v_s->>'operation_name', 'op'), 60), v_dur, COALESCE((v_s->>'succeeded')::boolean, true), left(v_s->>'app_version', 30));
    v_accepted := v_accepted + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'accepted', v_accepted);
END;
$$;

-- ============================================================================
-- 8. ADMIN DASHBOARD, INCIDENTS, MAINTENANCE, SETTINGS & CLEANUP RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_get_system_health_dashboard(
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_from DATE := COALESCE(p_date_from, CURRENT_DATE - 7);
  v_to DATE := COALESCE(p_date_to, CURRENT_DATE);
  v_cfg public.system_health_settings%ROWTYPE;
  v_latest JSONB;
  v_services JSONB;
  v_errors JSONB;
  v_incidents JSONB;
  v_alerts JSONB;
  v_heartbeats JSONB;
  v_maintenance JSONB;
  v_aggregates JSONB;
  v_audit JSONB;
  v_perf JSONB;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.view')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  SELECT to_jsonb(c) INTO v_latest FROM (
    SELECT * FROM public.system_health_checks ORDER BY created_at DESC LIMIT 1
  ) c;
  SELECT COALESCE(jsonb_agg(row_to_json(s)::jsonb ORDER BY weight_pct DESC, display_name ASC), '[]'::jsonb)
    INTO v_services FROM public.system_service_status s;
  SELECT COALESCE(jsonb_agg(row_to_json(e)::jsonb), '[]'::jsonb) INTO v_errors FROM (
    SELECT * FROM public.system_error_groups ORDER BY last_seen_at DESC LIMIT 60
  ) e;
  SELECT COALESCE(jsonb_agg(row_to_json(i)::jsonb), '[]'::jsonb) INTO v_incidents FROM (
    SELECT * FROM public.system_incidents ORDER BY detected_at DESC LIMIT 40
  ) i;
  SELECT COALESCE(jsonb_agg(row_to_json(a)::jsonb), '[]'::jsonb) INTO v_alerts FROM (
    SELECT * FROM public.system_monitoring_alerts WHERE acknowledged_at IS NULL ORDER BY created_at DESC LIMIT 20
  ) a;
  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_heartbeats FROM public.system_scheduler_heartbeats h;
  SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb ORDER BY module_key), '[]'::jsonb) INTO v_maintenance FROM public.system_module_maintenance m;
  SELECT COALESCE(jsonb_agg(row_to_json(g)::jsonb ORDER BY metric_date ASC), '[]'::jsonb) INTO v_aggregates FROM (
    SELECT * FROM public.system_daily_aggregates WHERE metric_date BETWEEN v_from AND v_to
  ) g;
  SELECT COALESCE(jsonb_agg(row_to_json(l)::jsonb), '[]'::jsonb) INTO v_audit FROM (
    SELECT * FROM public.system_monitoring_audit_logs ORDER BY created_at DESC LIMIT 40
  ) l;

  SELECT jsonb_build_object(
    'sample_count', COUNT(*)::integer,
    'avg_ms', ROUND(AVG(duration_ms))::integer,
    'median_ms', ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms))::integer,
    'p95_ms', ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms))::integer,
    'max_ms', MAX(duration_ms)::integer,
    'error_rate_pct', CASE WHEN COUNT(*) > 0 THEN ROUND((COUNT(*) FILTER (WHERE NOT succeeded)::numeric / COUNT(*)) * 100, 2) ELSE NULL END
  ) INTO v_perf
  FROM public.system_performance_metrics
  WHERE recorded_at::date BETWEEN v_from AND v_to;

  RETURN jsonb_build_object(
    'success', true,
    'is_super_admin', (v_scope = 'super_admin'),
    'can_configure', (v_scope = 'super_admin'),
    'can_manage_incidents', (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')),
    'can_manage_maintenance', (v_scope = 'super_admin'),
    'settings', to_jsonb(v_cfg),
    'latest_check', v_latest,
    'services', v_services,
    'error_groups', v_errors,
    'incidents', v_incidents,
    'alerts', v_alerts,
    'heartbeats', v_heartbeats,
    'maintenance', v_maintenance,
    'daily_aggregates', v_aggregates,
    'perf_summary', v_perf,
    'audit_logs', v_audit,
    'kpi', jsonb_build_object(
      'errors_today', (SELECT COALESCE(SUM(occurrence_count), 0)::integer FROM public.system_error_groups WHERE last_seen_at::date = CURRENT_DATE),
      'critical_errors', (SELECT COUNT(*)::integer FROM public.system_error_groups WHERE severity = 'critical' AND status = 'unresolved'),
      'active_incidents', (SELECT COUNT(*)::integer FROM public.system_incidents WHERE status <> 'resolved'),
      'resolved_incidents', (SELECT COUNT(*)::integer FROM public.system_incidents WHERE status = 'resolved'),
      'measured_uptime_pct', (SELECT ROUND(AVG(uptime_pct), 2) FROM public.system_daily_aggregates WHERE metric_date BETWEEN v_from AND v_to AND total_checks > 0)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_incident_status(
  p_incident_id UUID,
  p_status TEXT,
  p_severity TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_inc public.system_incidents%ROWTYPE;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  IF p_status NOT IN ('new', 'acknowledged', 'investigating', 'fix_in_progress', 'monitoring', 'resolved', 'reopened') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS');
  END IF;
  SELECT * INTO v_inc FROM public.system_incidents WHERE id = p_incident_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND'); END IF;

  UPDATE public.system_incidents
  SET status = p_status,
      severity = COALESCE(p_severity, severity),
      acknowledged_at = CASE WHEN p_status = 'acknowledged' AND acknowledged_at IS NULL THEN timezone('utc'::text, now()) ELSE acknowledged_at END,
      resolved_at = CASE WHEN p_status = 'resolved' THEN timezone('utc'::text, now()) WHEN p_status = 'reopened' THEN NULL ELSE resolved_at END,
      downtime_seconds = CASE WHEN p_status = 'resolved' THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (timezone('utc'::text, now()) - detected_at)))::integer) ELSE downtime_seconds END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_incident_id;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_incident_history (incident_id, actor_id, actor_name, action, previous_status, new_status, note)
  VALUES (p_incident_id, v_uid, v_name, 'STATUS_UPDATED', v_inc.status, p_status, NULLIF(left(trim(COALESCE(p_note, '')), 400), ''));

  RETURN jsonb_build_object('success', true, 'status', p_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_error_group_status(
  p_group_id UUID,
  p_status TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  IF p_status NOT IN ('unresolved', 'acknowledged', 'investigating', 'resolved', 'ignored') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS');
  END IF;
  UPDATE public.system_error_groups
  SET status = p_status,
      resolution_notes = COALESCE(NULLIF(left(trim(COALESCE(p_note, '')), 400), ''), resolution_notes)
  WHERE id = p_group_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_acknowledge_health_alert(p_alert_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  UPDATE public.system_monitoring_alerts
  SET acknowledged_by = v_uid, acknowledged_at = timezone('utc'::text, now())
  WHERE id = p_alert_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_system_health_settings(
  p_settings JSONB,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_old public.system_health_settings%ROWTYPE;
  v_warn INTEGER;
  v_crit INTEGER;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only Super Admin can change global monitoring settings.');
  END IF;
  SELECT * INTO v_old FROM public.system_health_settings WHERE id = 1 FOR UPDATE;
  v_warn := LEAST(30000, GREATEST(200, COALESCE((p_settings->>'slow_api_warning_ms')::integer, v_old.slow_api_warning_ms)));
  v_crit := GREATEST(v_warn, LEAST(60000, GREATEST(500, COALESCE((p_settings->>'critical_api_ms')::integer, v_old.critical_api_ms))));

  UPDATE public.system_health_settings
  SET monitoring_enabled = COALESCE((p_settings->>'monitoring_enabled')::boolean, monitoring_enabled),
      auto_health_checks_enabled = COALESCE((p_settings->>'auto_health_checks_enabled')::boolean, auto_health_checks_enabled),
      customer_monitoring_enabled = COALESCE((p_settings->>'customer_monitoring_enabled')::boolean, customer_monitoring_enabled),
      owner_monitoring_enabled = COALESCE((p_settings->>'owner_monitoring_enabled')::boolean, owner_monitoring_enabled),
      staff_monitoring_enabled = COALESCE((p_settings->>'staff_monitoring_enabled')::boolean, staff_monitoring_enabled),
      admin_monitoring_enabled = COALESCE((p_settings->>'admin_monitoring_enabled')::boolean, admin_monitoring_enabled),
      database_monitoring_enabled = COALESCE((p_settings->>'database_monitoring_enabled')::boolean, database_monitoring_enabled),
      auth_monitoring_enabled = COALESCE((p_settings->>'auth_monitoring_enabled')::boolean, auth_monitoring_enabled),
      queue_monitoring_enabled = COALESCE((p_settings->>'queue_monitoring_enabled')::boolean, queue_monitoring_enabled),
      booking_monitoring_enabled = COALESCE((p_settings->>'booking_monitoring_enabled')::boolean, booking_monitoring_enabled),
      wallet_monitoring_enabled = COALESCE((p_settings->>'wallet_monitoring_enabled')::boolean, wallet_monitoring_enabled),
      payment_monitoring_enabled = COALESCE((p_settings->>'payment_monitoring_enabled')::boolean, payment_monitoring_enabled),
      storage_monitoring_enabled = COALESCE((p_settings->>'storage_monitoring_enabled')::boolean, storage_monitoring_enabled),
      attendance_monitoring_enabled = COALESCE((p_settings->>'attendance_monitoring_enabled')::boolean, attendance_monitoring_enabled),
      performance_monitoring_enabled = COALESCE((p_settings->>'performance_monitoring_enabled')::boolean, performance_monitoring_enabled),
      error_collection_enabled = COALESCE((p_settings->>'error_collection_enabled')::boolean, error_collection_enabled),
      realtime_updates_enabled = COALESCE((p_settings->>'realtime_updates_enabled')::boolean, realtime_updates_enabled),
      critical_alerts_enabled = COALESCE((p_settings->>'critical_alerts_enabled')::boolean, critical_alerts_enabled),
      recovery_notifications_enabled = COALESCE((p_settings->>'recovery_notifications_enabled')::boolean, recovery_notifications_enabled),
      auto_incidents_enabled = COALESCE((p_settings->>'auto_incidents_enabled')::boolean, auto_incidents_enabled),
      auto_cleanup_enabled = COALESCE((p_settings->>'auto_cleanup_enabled')::boolean, auto_cleanup_enabled),
      check_interval_minutes = CASE WHEN (p_settings->>'check_interval_minutes')::integer IN (1,5,10,15,30,60) THEN (p_settings->>'check_interval_minutes')::integer ELSE check_interval_minutes END,
      slow_api_warning_ms = v_warn,
      critical_api_ms = v_crit,
      failed_checks_before_incident = LEAST(20, GREATEST(1, COALESCE((p_settings->>'failed_checks_before_incident')::integer, failed_checks_before_incident))),
      success_checks_before_recovery = LEAST(20, GREATEST(1, COALESCE((p_settings->>'success_checks_before_recovery')::integer, success_checks_before_recovery))),
      alert_cooldown_minutes = LEAST(180, GREATEST(1, COALESCE((p_settings->>'alert_cooldown_minutes')::integer, alert_cooldown_minutes))),
      raw_error_retention_days = LEAST(365, GREATEST(7, COALESCE((p_settings->>'raw_error_retention_days')::integer, raw_error_retention_days))),
      aggregate_retention_days = LEAST(730, GREATEST(30, COALESCE((p_settings->>'aggregate_retention_days')::integer, aggregate_retention_days))),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_monitoring_audit_logs (admin_id, admin_name, action, setting_name, previous_value, new_value, reason)
  VALUES (v_uid, v_name, 'SETTINGS_UPDATED', 'system_health_settings', v_old.monitoring_enabled::text, COALESCE(p_settings->>'monitoring_enabled', v_old.monitoring_enabled::text), v_reason);

  RETURN jsonb_build_object('success', true, 'message', 'System monitoring settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_module_maintenance(
  p_module_key TEXT,
  p_enabled BOOLEAN,
  p_message TEXT DEFAULT NULL,
  p_expected_recovery TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_old BOOLEAN := false;
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only Super Admin can change maintenance mode.');
  END IF;
  SELECT is_enabled INTO v_old FROM public.system_module_maintenance WHERE module_key = p_module_key;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND'); END IF;

  UPDATE public.system_module_maintenance
  SET is_enabled = p_enabled,
      message = COALESCE(NULLIF(left(trim(COALESCE(p_message, '')), 300), ''), message),
      expected_recovery_at = p_expected_recovery,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE module_key = p_module_key;

  IF p_module_key = 'global_platform' THEN
    UPDATE public.platform_settings SET maintenance_mode = p_enabled, updated_by = v_uid, updated_at = now() WHERE id = 1;
  END IF;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_monitoring_audit_logs (admin_id, admin_name, action, setting_name, previous_value, new_value, reason)
  VALUES (v_uid, v_name, 'MAINTENANCE_CHANGED', p_module_key, v_old::text, p_enabled::text, left(COALESCE(p_message, ''), 200));

  RETURN jsonb_build_object('success', true, 'is_enabled', p_enabled);
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_monitoring_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.system_health_settings%ROWTYPE;
  v_raw INTEGER := 0;
  v_perf INTEGER := 0;
  v_chk INTEGER := 0;
  v_agg INTEGER := 0;
BEGIN
  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.auto_cleanup_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'skipped', true);
  END IF;

  DELETE FROM public.system_error_logs WHERE created_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_raw = ROW_COUNT;
  DELETE FROM public.system_performance_metrics WHERE recorded_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_perf = ROW_COUNT;
  DELETE FROM public.system_health_checks WHERE created_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_chk = ROW_COUNT;
  DELETE FROM public.system_daily_aggregates WHERE metric_date < CURRENT_DATE - COALESCE(v_cfg.aggregate_retention_days, 90);
  GET DIAGNOSTICS v_agg = ROW_COUNT;

  UPDATE public.system_scheduler_heartbeats
  SET last_completed_at = timezone('utc'::text, now()), last_status = 'healthy', last_error = NULL, updated_at = timezone('utc'::text, now())
  WHERE scheduler_name = 'monitoring_cleanup';

  RETURN jsonb_build_object('success', true, 'deleted_error_logs', v_raw, 'deleted_perf', v_perf, 'deleted_checks', v_chk, 'deleted_aggregates', v_agg);
END;
$$;

-- ============================================================================
-- 9. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.run_internal_health_check(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_internal_health_check(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.report_client_system_error(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_client_system_error(JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.report_client_perf_sample(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_client_perf_sample(JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_system_health_dashboard(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_system_health_dashboard(DATE, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_incident_status(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_incident_status(UUID, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_error_group_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_error_group_status(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_acknowledge_health_alert(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_acknowledge_health_alert(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_system_health_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_system_health_settings(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_module_maintenance(TEXT, BOOLEAN, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_module_maintenance(TEXT, BOOLEAN, TEXT, TIMESTAMPTZ) TO authenticated;

REVOKE ALL ON FUNCTION public.cleanup_expired_monitoring_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_monitoring_data() TO service_role;

-- Optional pg_cron schedule (safe no-op if extension not enabled on project)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('trimly-health-check-5m', '*/5 * * * *', $job$SELECT public.run_internal_health_check('cron');$job$);
    PERFORM cron.schedule('trimly-monitoring-cleanup-daily', '15 3 * * *', $job$SELECT public.cleanup_expired_monitoring_data();$job$);
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
